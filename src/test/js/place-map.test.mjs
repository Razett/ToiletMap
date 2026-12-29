// Run with Node.js 22.7+ from the repository root: node --test src/test/js/place-map.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createCamera, createPlacePin, directionLinks, groupPins } from '../../../web/js/core/map.js';
import { loadPlaces } from '../../../web/js/domains/toilet/api/place.js';
import { toPlace } from '../../../web/js/domains/toilet/api/mapper.js';

class Point {
    constructor(x, y) { Object.assign(this, { x, y }); }
}
const projection = { fromCoordToOffset: p => p, fromOffsetToCoord: p => p };

test('nearby and search use the same place shape, including unsaved results', () => {
    const place = { title: '역', roadAddress: '주소', latitude: '37', longitude: '127', placeId: '1' };
    const data = { id: 3, placeInfoDTO: place };
    const hit = { id: '1', place_name: '역', address_name: '주소', x: '127', y: '37' };
    const nearby = toPlace(data, false);
    assert.deepEqual(nearby.place, place);
    assert.equal(nearby.data.id, data.id);
    assert.deepEqual(toPlace({ ...hit, toiletDTO: data }, true), nearby);
    assert.deepEqual(toPlace(hit, true), { place, data: undefined });
});

test('filter, paging, search end flags and cancellation are forwarded', async () => {
    const center = { lat: 37, lng: 127 };
    const signal = new AbortController().signal;
    const args = { center, count: 1, filter: 'PAPER', page: 0, signal };
    const calls = [];
    const request = async (...args) => { calls.push(args); return [{ is_end: true }]; };
    assert.equal((await loadPlaces(args, request)).ended, false);
    assert.equal((await loadPlaces({ ...args, keyword: '역' }, request)).ended, true);
    assert.deepEqual(calls, [
        ['/rest/place/nearby', { ...center, page: 0, count: 1, filter: 'PAPER' }, signal],
        ['/rest/place/search', { keyword: '역', latitude: '37', longitude: '127', start: 0, count: 1 }, signal],
    ]);
});

test('at zoom 16 only identical coordinates merge', () => {
    const pins = [0, 0, 10].map(x => ({ pos: { lat: 37, lng: 127 + x / 10000 }, position: new Point(x, 0) }));
    assert.deepEqual(groupPins(pins, projection, 16, 16, Point).map(g => g.items.length), [2, 1]);
    assert.equal(groupPins(pins, projection, 15, 16, Point).length, 1);
});

test('list and GPS focus never zoom out and compensate for the sheet at the arrival zoom', () => {
    for (const zoom of [12, 16, 18, 20]) {
        const calls = [];
        const map = {
            getZoom: () => zoom, getProjection: () => projection,
            setZoom: z => calls.push(z), setCenter: p => calls.push(p.y),
        };
        const camera = createCamera({
            map, maps: { Point }, point: () => new Point(0, 0), reduced: { matches: true },
            container: { hidden: false }, getOffset: () => [0, 128],
        });
        camera.pan({ lat: 37, lng: 127 }, true, true);
        assert.deepEqual(calls, zoom < 18 ? [18, 128 / 2 ** (18 - zoom)] : [128]);
    }
});

test('all imported page modules are in the PWA cache', () => {
    const root = new URL('../../../web/', import.meta.url);
    const cache = readFileSync(new URL('serviceworker.js', root), 'utf8');
    const seen = new Set();
    function visit(url) {
        if (seen.has(url.href)) return;
        seen.add(url.href);
        const path = '/' + url.href.slice(root.href.length);
        assert.ok(cache.includes("'" + path + "'"), path);
        for (const match of readFileSync(url, 'utf8').matchAll(/from ['"]([.][^'"]+)['"]/g))
            visit(new URL(match[1], url));
    }
    visit(new URL('js/pages/map.js', root));
    visit(new URL('js/pages/login.js', root));
});

test('page scripts and shared startup scripts exist and are cached', () => {
    const root = new URL('../../../web/', import.meta.url);
    const cache = readFileSync(new URL('serviceworker.js', root), 'utf8');
    const templates = readdirSync(new URL('html/', root), { recursive: true })
        .filter(file => file.endsWith('.html'))
        .map(file => 'html/' + file.replaceAll('\\', '/'));
    for (const file of [...templates, 'asset/offline.html']) {
        const html = readFileSync(new URL(file, root), 'utf8');
        for (const [, template] of html.matchAll(/~\{([\w/-]+)\s*::/g))
            assert.ok(templates.includes('html/' + template + '.html'), file + ' → ' + template);
        for (const [, path] of html.matchAll(/src="(\/js\/[^"]+)"/g)) {
            assert.match(path, /^\/js\/(core|pages)\//);
            assert.ok(readFileSync(new URL(path.slice(1), root)).length);
            assert.ok(cache.includes("'" + path + "'"), path);
        }
    }
});

test('place pins accept a different domain without toilet fields or card HTML', () => {
    const maps = { LatLng: Point };
    const domain = {
        markerLabel: (place, data) => place.title + (data?.open ? ' 영업 중' : ''),
        markerIcon: (_, data, active) => ({ content: active ? 'selected' : data ? 'shop' : 'search' }),
    };
    const place = { title: '붕어빵', roadAddress: '역 앞', latitude: '37', longitude: '127' };
    const data = { open: true };
    const pin = createPlacePin(maps, domain, place, data);
    assert.deepEqual(pin.position, new Point(37, 127));
    assert.equal(pin.label, '붕어빵 영업 중');
    assert.equal(pin.address, '역 앞');
    assert.equal(pin.icon(false).content, 'shop');
    assert.equal(pin.icon(true).content, 'selected');
    data.open = false;
    assert.equal(pin.label, '붕어빵');
    const hit = createPlacePin(maps, domain, place, undefined);
    assert.equal(hit.icon(false).content, 'search');
    assert.equal(groupPins([pin, hit], null, 18, 16, Point).length, 1);
    assert.equal(createPlacePin(maps, domain, { ...place, latitude: 'invalid' }, data), null);
});

test('위치 조회 실패 시 목적지만 전달하고 출발지는 지도 서비스에 맡긴다', () => {
    const title = '서울역 1층 & A/B #2';
    const links = directionLinks({ title, latitude: '37.55', longitude: '126.97' }, 'https://test.local');
    const app = new URL(links.app);
    assert.equal(app.searchParams.get('dname'), title);
    assert.equal(app.searchParams.get('dlat'), '37.55');
    assert.equal(app.searchParams.get('dlng'), '126.97');
    assert.equal(app.searchParams.has('slat'), false);
    assert.ok(links.web.startsWith('https://map.naver.com/p/directions/-/'));
    assert.equal(links.kakaoApp, 'kakaomap://route?ep=37.55,126.97&by=foot');
    assert.equal(links.kakao, 'https://map.kakao.com/link/to/' + encodeURIComponent(title) + ',37.55,126.97');
    assert.equal(new URL(links.google).searchParams.get('destination'), '37.55,126.97');
});

test('좌표가 비어 있거나 범위를 벗어나면 길찾기 링크를 만들지 않는다', () => {
    for (const latitude of [null, undefined, '', ' ', 'x', 91])
        assert.equal(directionLinks({ latitude, longitude: 127 }), null);
    assert.equal(directionLinks({ latitude: 37, longitude: 181 }), null);
});

test('길찾기에서 기기 위치를 출발지로, 선택한 장소를 목적지로 전달한다', () => {
    const place = { title: '역', latitude: 37.55, longitude: 126.97 };
    const coords = { latitude: 37.51, longitude: 127.02 };
    const links = directionLinks(place, 'https://test.local', coords);
    const app = new URL(links.app).searchParams;
    assert.equal(app.get('slat'), '37.51');
    assert.equal(app.get('slng'), '127.02');
    assert.equal(app.get('sname'), '현위치');
    assert.equal(app.get('dlat'), '37.55');
    assert.match(decodeURIComponent(links.web), /directions\/[^/]+,현위치,,\/[^/]+,역,,\/-\/walk$/);
    assert.equal(links.kakaoApp, 'kakaomap://route?sp=37.51,127.02&ep=37.55,126.97&by=foot');
    assert.equal(decodeURIComponent(links.kakao), 'https://map.kakao.com/link/from/현위치,37.51,127.02/to/역,37.55,126.97');
    const google = new URL(links.google).searchParams;
    assert.equal(google.get('origin'), '37.51,127.02');
    assert.equal(google.get('destination'), '37.55,126.97');
});

test('카카오맵 모바일 웹은 위치 권한과 관계없이 HTTPS로 도보 길찾기를 연다', () => {
    const place = { latitude: 37.55, longitude: 126.97 };
    for (const coords of [undefined, { latitude: 37.51, longitude: 127.02 }]) {
        const { kakaoMobile, kakaoApp } = directionLinks(place, 'https://test.local', coords);
        const web = new URL(kakaoMobile);
        assert.equal(web.origin + web.pathname, 'https://m.map.kakao.com/scheme/route');
        assert.equal(web.search, new URL(kakaoApp).search);
    }
});

test('먼 장소까지 부드럽게 이동하고 도착 배율의 시트 여백을 반영한다', t => {
    class LatLng {
        constructor(lat, lng) { this.lat = () => lat; this.lng = () => lng; }
    }
    let frame;
    const previous = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = fn => { frame = fn; return 1; };
    t.after(() => {
        if (previous) globalThis.requestAnimationFrame = previous;
        else delete globalThis.requestAnimationFrame;
    });
    for (const zoom of [17, 19]) {
        const calls = [];
        const map = {
            getZoom: () => zoom, getCenter: () => new LatLng(37, 127),
            getSize: () => ({ width: 390, height: 844 }),
            getProjection: () => ({
                fromCoordToOffset: p => new Point(p.lng() * 10000, -p.lat() * 10000),
                fromOffsetToCoord: p => new LatLng(-p.y / 10000, p.x / 10000),
            }),
            morph: (p, z) => calls.push([p.lat(), p.lng(), z]),
            setCenter: p => calls.push([p.lat(), p.lng()]),
        };
        const camera = createCamera({
            map, maps: { Point, LatLng }, point: p => new LatLng(p.lat, p.lng), reduced: { matches: false },
            container: {}, getOffset: () => [0, 120],
        });
        camera.pan({ lat: 36, lng: 128 }, true, true);
        assert.equal(calls.length, 0);
        const now = performance.now();
        frame(now + 400);
        assert.ok(calls[0][1] > 127 && calls[0][1] < 128);
        frame(now + 900);
        assert.deepEqual(calls[1], zoom < 18 ? [35.994, 128, 18] : [35.988, 128]);
    }
});

test('공통 지도 스타일은 화장실 전용 ID나 컨트롤에 의존하지 않는다', () => {
    const css = new URL('../../../web/css/', import.meta.url);
    const core = readdirSync(new URL('core/', css)).filter(name => name.endsWith('.css'));
    const domainSelectors = /#(?:toilet-filter|editor|reports|report-form|inbox|add|floor)\b|\.(?:report-action|access-fields|access-segments|floor-stepper|memo-field|star-slider)\b/;
    for (const file of [...core.map(name => 'core/' + name), 'pages/map.css']) {
        const source = readFileSync(new URL(file, css), 'utf8');
        assert.doesNotMatch(source, domainSelectors, file);
    }
});
