import test from 'node:test';
import assert from 'node:assert/strict';
import { bindSheetDismiss, createSheet } from '../../../web/js/core/sheet.js';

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
    let firstPaint;
    get('.page-layer').classList.add = name => {
        if (name === 'sheet-ready') firstPaint = [
            get('#sheet').style.transform,
            get('.sheet-shadow').style.marginTop,
            get('.sheet-rim').style['--rim-offset'],
        ];
    };
    panel.mount();
    assert.deepEqual(firstPaint, ['translate3d(0,364.00px,0)', '364.00px', '364.00px']);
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

test('편집·신고 시트는 아래로 충분히 당기거나 빠르게 쓸면 닫히고 취소·저장 중에는 복귀한다', () => {
    let count = 0, offset;
    const close = { click() { count++; }, disabled: false };
    const header = { setPointerCapture() {}, querySelector: () => close };
    bindSheetDismiss({
        querySelector: () => header, offsetHeight: 640, addEventListener() {},
        classList: { add() {}, remove() {} },
        style: { setProperty(_, value) { offset = value; }, removeProperty() { offset = undefined; } },
    });
    const event = (y, time) => ({
        pointerId: 1, button: 0, clientY: y, timeStamp: time, target: { closest: () => null },
    });
    function pull(y, time, end = header.onpointerup) {
        header.onpointerdown(event(0, 0));
        header.onpointermove(event(y, time));
        assert.equal(offset, Math.max(0, y) + 'px');
        end(event(y, time));
        assert.equal(offset, undefined);
    }
    pull(50, 300);
    pull(-140, 100);
    pull(150, 200, header.onpointercancel);
    assert.equal(count, 0);
    pull(130, 500);
    pull(60, 70);
    assert.equal(count, 2);
    header.onpointerdown(event(0, 0));
    close.disabled = true;
    header.onpointerup(event(180, 150));
    assert.equal(count, 2);
});

test('X 버튼은 시트가 내려간 뒤 닫고 전환이 없으면 즉시 닫는다', async () => {
    const button = {};
    const classes = new Set();
    let finish;
    const finished = new Promise(resolve => { finish = resolve; });
    const sheet = {
        open: true, querySelector: () => ({ querySelector: () => button }),
        classList: { add: key => classes.add(key), remove: key => classes.delete(key) },
        style: { removeProperty() {} }, addEventListener() {},
        getAnimations: () => [{ transitionProperty: 'translate', finished }],
        close() { this.open = false; },
    };
    bindSheetDismiss(sheet);
    const pending = button.onclick();
    assert.ok(classes.has('closing') && sheet.open);
    finish();
    await pending;
    assert.ok(!sheet.open && !sheet.inert && !classes.has('closing'));
    sheet.open = true;
    sheet.getAnimations = () => [];
    await button.onclick();
    assert.equal(sheet.open, false);
});
