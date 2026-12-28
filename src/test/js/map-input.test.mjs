import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocationTracker } from '../../../web/js/core/location.js';
import { bindMouseZoom } from '../../../web/js/core/map.js';

test('초기 GPS 성공, 거부, 미지원, 시간 초과 시 기준 위치를 한 번만 결정한다', t => {
    const results = [];
    const original = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
    globalThis.document = { addEventListener() {}, querySelector: () => ({ setAttribute() {} }) };
    globalThis.window = { addEventListener() {} };
    t.after(() => {
        delete globalThis.document;
        delete globalThis.window;
        if (original) Object.defineProperty(navigator, 'geolocation', original);
        else delete navigator.geolocation;
    });
    let success, fail, timeout;
    t.mock.method(globalThis, 'setTimeout', (fn, ms) => {
        assert.equal(ms, 5000);
        timeout = fn;
        return 1;
    });
    t.mock.method(globalThis, 'clearTimeout', () => {});
    Object.defineProperty(navigator, 'geolocation', {
        configurable: true, writable: true,
        value: { getCurrentPosition(ok, error) { success = ok; fail = error; } },
    });
    const tracker = createLocationTracker({ camera: {}, onInitialLocation: pos => results.push(pos) });
    const fix = { coords: { latitude: 37.4, longitude: 127 } };
    tracker.locate(true);
    assert.deepEqual(results, []);
    success(fix);
    timeout();
    tracker.locate(true);
    fail();
    tracker.locate(true);
    timeout();
    success(fix);
    navigator.geolocation = undefined;
    tracker.locate(true);
    assert.deepEqual(results, [{ lat: 37.4, lng: 127 }, undefined, undefined, undefined]);
});

test('휠 연속 입력 제한 및 오른쪽 드래그 단계와 고정점', t => {
    let time = 0;
    t.mock.method(performance, 'now', () => time);
    const handlers = {}, steps = [];
    const surface = {
        addEventListener(name, handler) { handlers[name] = handler; },
        getBoundingClientRect: () => ({ left: 5, top: 10 }),
        setPointerCapture() {},
    };
    const map = {
        getProjection: () => ({ fromOffsetToCoord: ({ x, y }) => [x, y] }),
        zoomBy: (...step) => steps.push(step),
    };
    const Point = class { constructor(x, y) { Object.assign(this, { x, y }); } };
    bindMouseZoom(surface, map, { Point }, { matches: false }, () => {});
    const mouse = { pointerType: 'mouse', pointerId: 2, clientX: 55, clientY: 110, preventDefault() {} };
    for (let i = 0; i < 5; i++) handlers.wheel({ ...mouse, deltaY: -100 });
    time += 300;
    handlers.pointerdown({ ...mouse, button: 0 });
    handlers.pointermove({ ...mouse, clientY: 170 });
    handlers.pointerdown({ ...mouse, button: 2 });
    handlers.pointermove({ ...mouse, clientY: 140 });
    handlers.pointermove({ ...mouse, clientY: 170 });
    time += 300;
    handlers.pointermove({ ...mouse, clientY: 90 });
    handlers.lostpointercapture(mouse);
    time += 300;
    handlers.pointermove({ ...mouse, clientY: 20 });
    assert.deepEqual(steps, [[1, [50, 100], true], [-1, [50, 100], true], [1, [50, 100], true]]);
});
