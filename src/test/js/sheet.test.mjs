import test from 'node:test';
import assert from 'node:assert/strict';
import { createSheet } from '../../../web/js/core/sheet.js';

test('모바일 시트의 드래그, 탭, 목록 선택과 스프링 정착을 검증한다', t => {
    const nodes = new Map();
    const reduced = { matches: true };
    const frames = [];
    const fullChanges = [];
    function get(selector) {
        if (!nodes.has(selector)) nodes.set(selector, {
            style: { setProperty(name, value) { this[name] = value; } },
            classList: {
                contains: () => false,
                remove(name) { this.toggle(name, false); },
                toggle(name, enabled) {
                    if (name === 'fully-open') fullChanges.push(enabled);
                },
            },
            querySelector: get, closest: get, append() {}, setAttribute() {}, setPointerCapture() {},
        });
        return nodes.get(selector);
    }
    Object.assign(globalThis, {
        document: { querySelector: get, createElement: get, addEventListener() {} },
        window: { addEventListener() {} }, innerWidth: 390,
        getComputedStyle: () => ({ paddingBottom: '32px' }),
        cancelAnimationFrame(id) { frames[id - 1] = () => {}; },
        requestAnimationFrame(fn) { frames.push(fn); return frames.length; },
    });
    t.after(() => {
        for (const key of ['document', 'window', 'innerWidth', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'])
            delete globalThis[key];
    });
    Object.assign(get('#sheet'), { clientHeight: 700, offsetWidth: 374, parentElement: get('.sheet-frame') });
    get('#handle').offsetHeight = 20;
    get('header').offsetHeight = 48;
    get('nav').offsetHeight = 60;
    let height, creditFold;
    const panel = createSheet({
        desktop: { matches: false }, reduced,
        positionCredits: (value, fold) => { height = value; creditFold = fold; },
        checkMore() {}, hasPendingReveal: () => false,
    });
    panel.mount();
    const initial = panel.getOffset();
    const handle = get('#handle');
    const pointer = { button: 0, pointerId: 1, clientY: 100, target: { closest: () => null } };
    function tap(grip) {
        grip.onpointerdown(pointer);
        grip.onpointerup(pointer);
    }
    tap(handle);
    assert.equal(panel.level, 2);
    tap(get('header'));
    assert.equal(panel.level, 1);
    handle.onkeydown({ key: 'ArrowDown', preventDefault() {} });
    assert.equal(panel.level, 1);
    handle.onpointerdown(pointer);
    handle.onpointermove({ ...pointer, clientY: 370 });
    handle.onpointerup(pointer);
    assert.equal(panel.level, 0);
    assert.equal(height, 68);
    const rimOffset = () => get('.sheet-rim').style['--rim-offset'];
    assert.equal(rimOffset(), '632.00px');
    assert.equal(get('.sheet-shadow').style['--sheet-collapse'], creditFold);
    assert.equal(get('.sheet-frame').style['--sheet-collapse'], creditFold);
    assert.equal(get('.page-layer').style['--pill-radius'], '34px');
    assert.ok(!get('.sheet-filter').inert);
    assert.equal(Number(get('.sheet-frame').style['--sheet-collapse']), 1);
    tap(get('header'));
    assert.equal(panel.level, 1);
    handle.onclick({ detail: 0 });
    assert.equal(panel.level, 2);
    assert.equal(rimOffset(), '0.00px');
    panel.fitRow(450, true);
    assert.equal(rimOffset(), '364.00px');
    assert.equal(panel.level, 1);
    assert.deepEqual(panel.getOffset(), initial);
    assert.equal(Number(get('.sheet-frame').style['--sheet-collapse']), 0);

    // 최대 높이를 넘나드는 동안에는 블러를 유지하고 정착할 때만 비활성화한다.
    reduced.matches = false;
    frames.length = fullChanges.length = 0;
    tap(handle);
    const start = performance.now();
    let overshot = false;
    for (let i = 1; frames.length && i <= 120; i++) {
        frames.shift()(start + i * 1000 / 120);
        if (parseFloat(rimOffset()) < 0) overshot = true;
    }
    assert.ok(overshot);
    assert.equal(panel.animating, false);
    assert.deepEqual(fullChanges, [false, true]);
    assert.equal(get('.sheet-solid').style.opacity, '1.000');
    assert.equal(get('.u336-dim').style.opacity, '0.400');
    assert.equal(rimOffset(), '0.00px');
});
