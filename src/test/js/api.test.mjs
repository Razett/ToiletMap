import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { login, getApproximateLocation } from '../../../web/js/core/api/service.js';
import { endpoints } from '../../../web/js/core/api/endpoints.js';
import { fromLocation, loginError } from '../../../web/js/core/api/mapper.js';
import { loadPlaces, createPlace, updatePlace, deletePlace } from '../../../web/js/domains/toilet/api/place.js';
import { fromPage, toPlace } from '../../../web/js/domains/toilet/api/mapper.js';
import * as reports from '../../../web/js/domains/toilet/api/report.js';

// Exercise the actual HTTP serializer without contacting the server.
function mockServer(t, ...responses) {
    const calls = [];
    globalThis.document = { querySelector: () => ({ content: 'test-token' }) };
    t.after(() => { delete globalThis.document; });
    t.mock.method(console, 'warn', () => {});
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        const { method, headers, body, signal } = options;
        calls.push({ url, method, headers, body: String(body), signal });
        signal?.throwIfAborted();
        const next = responses.shift();
        return next instanceof Response ? next : Response.json(next);
    });
    return calls;
}

const empty = () => new Response(null, { status: 204 });
const place = { placeId: 'P9', title: '역', latitude: '37.5', longitude: '127', roadAddress: '도로' };
const fields = {
    floor: -1, score: 3.5, memo: '메모', paperAvailable: true,
    manNeedKey: true, manPW: '', womanNeedKey: false, womanPW: '123',
};
const dto = { ...fields, id: 7, editable: true, reportPending: false, placeInfoDTO: place };
const requests = calls => calls.map(c => [c.url, JSON.parse(c.body)]);

test('login preserves native form action, form encoding, CSRF and 204', async t => {
    const calls = mockServer(t, empty());
    const html = readFileSync(new URL('../../../web/html/login.html', import.meta.url), 'utf8');
    assert.ok(html.includes('action="' + endpoints.login + '"'));
    assert.equal(await login({ username: 'a b', password: 'a&+!' }), null);
    assert.equal(calls[0].url, '/rest/auth/login');
    assert.equal(calls[0].method, 'POST');
    assert.equal(calls[0].headers['X-XSRF-TOKEN'], 'test-token');
    assert.equal(calls[0].headers['Content-Type'], 'application/x-www-form-urlencoded');
    assert.equal(calls[0].body, 'username=a+b&password=a%26%2B%21');
});

test('login failure counts and retry timer remain distinct from session expiration', async t => {
    const headers = { 'X-Login-Failures': '5/5', 'Retry-After': '12', 'X-Login-Lock-Seconds': '60' };
    mockServer(t, new Response(null, { status: 401, headers }), new Response(null, { status: 429, headers }));
    t.mock.method(Date, 'now', () => 1000);
    await assert.rejects(login({}), /5\/5/);
    await assert.rejects(login({}), err => {
        assert.deepEqual(err.wait, { until: 13000, duration: 60000, countLabel: ' (5/5)' });
        return true;
    });
    assert.equal(loginError(new Response(null, { status: 429 })).wait, undefined);
});

test('IP fallback accepts both longitude keys and rejects invalid coordinates', async t => {
    const calls = mockServer(t, { lat: '37', long: '127' });
    assert.deepEqual(await getApproximateLocation(), { lat: 37, lng: 127 });
    assert.deepEqual(requests(calls), [['/rest/location/location', {}]]);
    assert.deepEqual(fromLocation({ lat: '37', lng: '127' }), { lat: 37, lng: 127 });
    for (const bad of [{}, { lat: 91, lng: 5 }, { lat: 1, long: 'bad' }])
        assert.throws(() => fromLocation(bad));
});

test('nearby, search and report detail share a model and discard unrelated DTO fields', async t => {
    const hit = { id: 'P9', place_name: '역', x: '127', y: '37.5', address_name: '도로', toiletDTO: dto };
    const calls = mockServer(t, [{ ...dto, users: { name: 'unused' } }], [hit], dto);
    const args = { center: { lat: 37, lng: 127 }, page: 0, count: 12, filter: 'ALL' };
    const row = (await loadPlaces(args)).items[0];
    assert.deepEqual((await loadPlaces({ ...args, keyword: '역' })).items[0], row);
    assert.deepEqual(await reports.reportEntry({ id: 2, recordId: 7 }), row);
    assert.equal(row.data.rating, 3.5);
    assert.equal(row.data.hasPaper, true);
    assert.equal(row.data.access.man.needsKey, true);
    assert.equal(row.data.access.woman.password, '123');
    assert.ok(!('users' in row.data || 'placeInfoDTO' in row.data));
    assert.deepEqual(requests(calls)[2], ['/rest/reports/entry', { id: 2, toiletId: 7 }]);
    for (const key of ['_end', 'is_end'])
        assert.equal(fromPage([{ ...hit, [key]: true }], { keyword: '역', count: 1, page: 0 }).ended, true);
    assert.equal(fromPage([hit], { keyword: '역', count: 1, page: 44 }).ended, true);
});

test('save and delete preserve place ID, record ID and optional report ID', async t => {
    const calls = mockServer(t, 7, dto, empty(), { id: 99 });
    const model = { ...toPlace(dto, false).data, place };
    const { placeId, ...rest } = place;
    const body = { ...rest, place_id: placeId, ...fields };
    await createPlace(model);
    assert.deepEqual(await updatePlace(model, '7', 2), toPlace(dto, false).data);
    await deletePlace(7);
    assert.deepEqual(requests(calls), [
        ['/rest/place/add', body],
        ['/rest/place/update', { ...body, id: '7', reportId: 2 }],
        ['/rest/place/delete', { id: 7 }],
    ]);
    await assert.rejects(updatePlace(model, '7'), /수정 결과/);
});

test('report calls map count, inbox, pending, submit and resolve', async t => {
    const calls = mockServer(t, 1, [{ id: 2, toiletId: 7, title: null }], false, empty(), empty());
    const signal = new AbortController().signal;
    assert.equal(await reports.reportCount(signal), 1);
    assert.equal(calls[0].signal, signal);
    const inbox = await reports.reportInbox(3);
    assert.equal(inbox.hasMore, false);
    assert.equal(inbox.items[0].recordId, 7);
    assert.equal(inbox.items[0].title, null);
    assert.equal(await reports.pendingReport(7), false);
    assert.equal(await reports.submitReport(7, '내용'), '신고가 접수됐습니다.');
    await reports.resolveReport(2, 7);
    assert.deepEqual(requests(calls), [
        ['/rest/reports/count', {}], ['/rest/reports/inbox?page=3', {}],
        ['/rest/reports/pending', { toiletId: 7 }],
        ['/rest/reports/submit', { toiletId: 7, message: '내용' }],
        ['/rest/reports/resolve', { id: 2, toiletId: 7 }],
    ]);
});

test('duplicate, stale, search failure and abort follow separate paths', async t => {
    mockServer(t, ...[409, 404, 502].map(status => new Response(null, { status })));
    assert.match(await reports.submitReport(7, '내용'), /이미 신고/);
    await assert.rejects(reports.resolveReport(2, 7), /이미 처리/);
    const args = { keyword: '역', center: { lat: 37, lng: 127 } };
    await assert.rejects(loadPlaces(args), /장소 검색 서비스/);
    await assert.rejects(loadPlaces({ ...args, signal: AbortSignal.abort() }), { name: 'AbortError' });
});
