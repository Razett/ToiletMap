import test from 'node:test';
import assert from 'node:assert/strict';
import { bindSuggestionGlass } from '../../../web/js/core/search.js';

test('검색 배경은 제목을 포함하고 키보드와 결과 높이에 맞춰 바뀌며 닫을 때 사라진다', t => {
    let resize, open = true, closing = false;
    globalThis.window = {
        addEventListener() {},
        ResizeObserver: class {
            constructor(callback) { resize = callback; }
            observe(target) { assert.equal(target, scroll); }
        },
    };
    globalThis.getComputedStyle = () => ({ borderRadius: '20px' });
    t.after(() => {
        delete globalThis.window;
        delete globalThis.getComputedStyle;
    });
    const nav = { offsetLeft: 14, offsetTop: 73, classList: { contains: name => name === 'suggest' ? open : closing } };
    const style = () => ({
        setProperty(key, value) { this[key] = value; },
        removeProperty(key) { delete this[key]; },
    });
    const popup = { offsetTop: 72, offsetLeft: 0, offsetWidth: 370, style: style() };
    const scroll = { offsetHeight: 410 };
    const glass = { hidden: true, style: style() };
    const sync = bindSuggestionGlass(nav, popup, glass, scroll);
    sync();
    assert.equal(glass.hidden, false);
    assert.equal(glass.style.top, '145px');
    assert.equal(glass.style.left, '14px');
    assert.equal(glass.style.width, '370px');
    assert.equal(glass.style['--results-height'], '410px');
    assert.equal(popup.style['--results-height'], glass.style['--results-height']);
    // 갱신 도중 잠시 0으로 측정돼도 이전 배경을 유지한다.
    scroll.offsetHeight = 0;
    resize();
    assert.equal(glass.hidden, false);
    assert.equal(glass.style['--results-height'], '410px');
    assert.equal(popup.style['--results-height'], '410px');
    scroll.offsetHeight = 338;
    resize();
    assert.equal(glass.style['--results-height'], '338px');
    assert.equal(popup.style['--results-height'], glass.style['--results-height']);
    scroll.offsetHeight = 410;
    resize();
    assert.equal(popup.style['--results-height'], '410px');
    open = false;
    closing = true;
    scroll.offsetHeight = 200;
    resize();
    assert.equal(glass.hidden, false);
    assert.equal(glass.style['--results-height'], '410px');
    closing = false;
    sync();
    assert.equal(glass.hidden, true);
});
