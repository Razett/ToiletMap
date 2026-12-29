// Lucian UX/UI Prompt #336 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#336
import { $ } from './common.js';

// 목록 스와이프 · 한 번에 한 행만 열고, 버튼의 표시 상태를 도메인에 알린다.
function createSwipeActions() {
    let opened;
    function closeActions() {
        opened?.(false);
        opened = null;
    }
    document.addEventListener(
        'pointerdown',
        (e) => {
            if (!e.target.closest('.revealed')) closeActions();
        },
        { capture: true }
    );
    // 목록 스와이프 · 왼쪽으로 밀면 카드 뒤에 있는 버튼이 드러난다. 버튼 구성은 도메인의 attachActions에서 정한다.
    function attachSwipe(row, content, actions, onVisibility) {
        const pick = content.querySelector('.pick');
        pick.setAttribute('aria-keyshortcuts', 'ArrowLeft');
        const offset = -(actions.childElementCount * 72 + 8);
        if (offset !== -152) row.style.setProperty('--action-offset', offset + 'px');
        row.append(actions);
        row.classList.add('editable');
        let actionRevealTimer, actionRevealEnd;
        function clearActionReveal() {
            clearTimeout(actionRevealTimer);
            if (actionRevealEnd) content.removeEventListener('transitionend', actionRevealEnd);
            actionRevealEnd = null;
        }
        function toggle(show, deferActions = false, keepActionsExpanded = false) {
            clearActionReveal();
            row.classList.toggle('actions-pending', deferActions);
            row.classList.toggle('actions-closing', deferActions && !show);
            row.classList.toggle('actions-static', deferActions && keepActionsExpanded);
            row.classList.toggle('revealed', show);
            pick.setAttribute('aria-expanded', String(show));
            actions.inert = !show || deferActions;
            row.style.removeProperty('--slide');
            if (deferActions) {
                actionRevealEnd = (event) => {
                    if (event && (event.target !== content || event.propertyName !== 'transform')) return;
                    clearActionReveal();
                    row.classList.remove('actions-pending');
                    row.classList.remove('actions-closing');
                    row.classList.remove('actions-static');
                    actions.inert = !row.classList.contains('revealed');
                };
                content.addEventListener('transitionend', actionRevealEnd);
                const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
                actionRevealTimer = setTimeout(actionRevealEnd, reducedMotion ? 0 : 260);
            }
            if (show) opened = toggle;
            else if (opened === toggle) opened = null;
            onVisibility(show);
        }
        toggle(false);
        row.onkeydown = (e) => {
            if (e.key === 'ArrowLeft' && e.target === pick) {
                e.preventDefault();
                closeActions();
                toggle(true);
                actions.firstElementChild.focus({ preventScroll: true });
            } else if (opened === toggle && (e.key === 'Escape' || e.key === 'ArrowRight')) {
                e.preventDefault();
                toggle(false);
                pick.focus({ preventScroll: true });
            }
        };
        let start,
            blockClick = false;
        content.onpointerdown = (e) => {
            if (e.button !== 0) return;
            blockClick = false;
            start = { x: e.clientX, y: e.clientY, id: e.pointerId, offset: opened === toggle ? offset : 0 };
        };
        // 세로로 움직이면 목록을 스크롤하고, 가로 움직임이 더 크면 카드를 손가락에 맞춰 이동한다.
        content.onpointermove = (e) => {
            if (!start || start.id !== e.pointerId) return;
            const dx = e.clientX - start.x,
                dy = e.clientY - start.y;
            if (!blockClick) {
                if (Math.max(Math.abs(dx), Math.abs(dy)) < 7) return;
                if (Math.abs(dx) <= Math.abs(dy)) {
                    start = null;
                    return;
                }
                blockClick = true;
                content.setPointerCapture(e.pointerId);
                content.classList.add('sliding');
                row.classList.toggle('actions-static', start.offset < 0);
                actions.inert = true;
            }
            row.classList.toggle('actions-closing', start.offset < 0 && dx > 0);
            start.value = Math.max(offset, Math.min(0, start.offset + dx));
            row.style.setProperty('--slide', start.value + 'px');
        };
        // 손을 떼면 이동 거리에 따라 버튼을 열거나 닫는다. 제스처가 취소되면 이전 상태로 돌아간다.
        content.onpointerup = content.onpointercancel = (e) => {
            if (!start || e.pointerId !== start.id) return;
            content.classList.remove('sliding');
            if (blockClick) {
                const show = e.type === 'pointercancel' ? start.offset < 0 : start.value < Math.max(-60, offset / 2);
                toggle(show, true, start.offset < 0);
            }
            start = null;
        };
        // 스와이프 직후 발생하는 클릭으로 장소가 선택되는 것을 막는다.
        content.addEventListener(
            'click',
            (e) => {
                if ((blockClick && e.detail) || opened === toggle) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!blockClick) closeActions();
                    blockClick = false;
                }
            },
            true
        );
    }
    return { closeActions, attachSwipe };
}

// 바텀시트 · 손잡이를 누르거나 드래그해 목록 높이를 조절한다.
export function createSheet({ desktop, reduced, positionCredits, checkMore, revealSelection, hasPendingReveal }) {
    const { closeActions, attachSwipe } = createSwipeActions();
    const sheet = $('#sheet'),
        sheetShadow = $('.sheet-shadow'),
        rim = sheet.querySelector('.sheet-rim'),
        solid = sheet.querySelector('.sheet-solid'),
        feed = $('#feed'),
        rows = $('#rows'),
        handle = $('#handle');
    const nav = $('.u027');
    const popupScroll = $('.u027-scroll');
    const searchLayer = nav.closest('.page-layer');
    let controlsHeight, sheetHeight, compactHeight, pixelRatio;
    let level = 1, drag, stops;
    const dim = $('.u336-dim');
    const spacer = document.createElement('div');
    feed.append(spacer);
    const omega = Math.sqrt(320 - 12.5 ** 2);
    let y = 0,
        target = 0,
        velocity = 0,
        frame = 0,
        last = 0,
        initial = true;
    let moving = false,
        settledOffset = 0,
        lastOffset, lastFold, lastOpacity;

    // 시트가 가려진 영역 뒤로 이동하는 동안에도 목록의 스크롤 범위를 유지한다.
    function startMotion() {
        if (moving) return;
        moving = true;
        sheet.classList.remove('fully-open');
        spacer.style.height = settledOffset + 'px';
        feed.style.height = '';
    }
    function paintSheet() {
        // 최소 높이 아래로 튕겨도 하단 곡선을 침범하지 않는다.
        // 변환으로 움직이는 내용과 레이아웃으로 그리는 테두리를 같은 물리 픽셀에 맞춘다.
        const renderedY = desktop.matches ? y : Math.min(Math.round(y * pixelRatio) / pixelRatio, stops[0]);
        if (renderedY === lastOffset) return;
        const firstPaint = lastOffset === undefined;
        lastOffset = renderedY;
        const offset = renderedY.toFixed(2) + 'px';
        sheet.style.transform = 'translate3d(0,' + offset + ',0)';
        sheetShadow.style.marginTop = offset;
        if (!desktop.matches) {
            // 본체의 이동량을 그대로 빼서 하단 경계와 테두리가 같은 위치에 남도록 한다.
            rim.style.setProperty('--rim-offset', offset);
            const visible = Math.max(0, sheetHeight - renderedY);
            // 스프링과 드래그 모두 남은 목록 높이에 맞춰 같은 속도로 접는다.
            const progress = Math.max(0, Math.min(1, (visible - compactHeight) / 80));
            const fold = (1 - progress).toFixed(3);
            if (fold !== lastFold) {
                sheet.parentElement.style.setProperty('--sheet-collapse', fold);
                sheetShadow.style.setProperty('--sheet-collapse', fold);
                lastFold = fold;
            }
            positionCredits(Math.round(visible), fold);
            sheet.classList.toggle('near-header', renderedY < 28);
        }
        // 목록 전체에 상속되는 색상 변수를 바꾸지 않고 두 배경의 투명도만 갱신한다.
        const opacity = Math.max(0, Math.min(1, (stops[1] - renderedY) / Math.max(1, stops[1])));
        if (opacity !== lastOpacity) {
            if (!desktop.matches) dim.style.opacity = (opacity * 0.4).toFixed(3);
            solid.style.opacity = opacity.toFixed(3);
            lastOpacity = opacity;
        }
        if (firstPaint) searchLayer.classList.add('sheet-ready');
    }
    function settle() {
        moving = false;
        velocity = 0;
        y = settledOffset = target;
        paintSheet();
        // 스프링이 최대 높이를 오갈 때 블러 레이어를 반복해서 만들지 않는다.
        sheet.classList.toggle('fully-open', lastOpacity === 1);
        feed.style.height = 'calc(100% - ' + controlsHeight + 'px - ' + settledOffset + 'px)';
        spacer.style.height = '';
        if (level) requestAnimationFrame(checkMore);
        if (hasPendingReveal()) requestAnimationFrame(revealSelection);
    }
    function tick(timestamp) {
        frame = 0;
        if (drag) {
            paintSheet();
            return;
        }
        // 화면 주사율에 따라 움직임이 달라지지 않도록 경과 시간으로 스프링 위치를 계산한다.
        const now = timestamp ?? performance.now();
        const dt = Math.max(0, (now - last) / 1000);
        last = Math.max(last, now);
        const decay = Math.exp(-12.5 * dt);
        const cos = Math.cos(omega * dt),
            sin = Math.sin(omega * dt) / omega;
        const delta = y - target;
        y = target + decay * (delta * cos + (velocity + 12.5 * delta) * sin);
        velocity = decay * (velocity * cos - (320 * delta + 12.5 * velocity) * sin);
        if (reduced.matches || (Math.abs(y - target) < 0.3 && Math.abs(velocity) < 6)) {
            settle();
            return;
        }
        paintSheet();
        frame = requestAnimationFrame(tick);
    }
    function moveSheet(value) {
        if (drag) return;
        if (!initial && !moving && value === target && y === value && !velocity) return;
        target = value;
        if (initial || reduced.matches || (Math.abs(y - target) < 0.3 && !velocity)) {
            if (frame) cancelAnimationFrame(frame);
            frame = 0;
            initial = false;
            settle();
            return;
        }
        startMotion();
        if (!frame) {
            last = performance.now();
            frame = requestAnimationFrame(tick);
        }
    }
    function snap(next) {
        level = Math.min(2, Math.max(0, next));

        handle.setAttribute('aria-label', ['목록 펼치기', '목록 크게 보기', '목록 중간 높이로 줄이기'][level]);
        feed.inert = level === 0;
        fitSheet();
    }
    function resize() {
        const max = sheet.clientHeight;
        sheetHeight = max;
        pixelRatio = window.devicePixelRatio || 1;
        lastOffset = lastFold = lastOpacity = undefined;
        const safe = desktop.matches ? parseFloat(getComputedStyle(feed).paddingBottom) || 0 : 0;
        controlsHeight = handle.offsetHeight + sheet.querySelector('header').offsetHeight;
        compactHeight = controlsHeight + safe;
        searchLayer.style.setProperty('--pill-radius', compactHeight / 2 + 'px');
        stops = [
            Math.max(0, max - compactHeight),
            Math.max(0, Math.min(max - 215, max * (desktop.matches ? 0.28 : 0.52))),
            0,
        ];
        initial = true;
        snap(level);
    }
    // 탭은 기본 높이와 최대 높이 사이만 전환한다. 최소화는 드래그로만 한다.
    function toggleHeight() {
        snap(level === 1 ? 2 : 1);
    }
    for (const grip of [handle, sheet.querySelector('header')]) {
        grip.onpointerdown = (e) => {
            if (drag || e.button !== 0 || e.target.closest('.sheet-filter')) return;
            grip.setPointerCapture(e.pointerId);
            if (frame) cancelAnimationFrame(frame);
            frame = velocity = 0;
            drag = {
                id: e.pointerId,
                start: e.clientY,
                origin: y,
                moved: false,
                history: [[performance.now(), y]],
            };
        };
        grip.onpointermove = (e) => {
            if (!drag || drag.id !== e.pointerId) return;
            const dy = e.clientY - drag.start;
            if (Math.abs(dy) > 4) drag.moved = true;
            const raw = drag.origin + dy;
            y = raw < 0 ? raw * 0.25 : raw > stops[0] ? stops[0] + (raw - stops[0]) * 0.25 : raw;
            startMotion();
            if (!frame) frame = requestAnimationFrame(tick);
            drag.history.push([performance.now(), y]);
            if (drag.history.length > 6) drag.history.shift();
        };
        // 손을 뗀 위치와 속도로 시트가 멈출 높이를 정한다.
        grip.onpointerup = (e) => {
            if (!drag || drag.id !== e.pointerId) return;
            if (frame) cancelAnimationFrame(frame);
            frame = 0;
            const { history, moved } = drag;
            drag = null;
            if (!moved) return toggleHeight();
            const [time, from] = history[0],
                [end, to] = history.at(-1);
            velocity =
                end - time > 1 && performance.now() - end < 90 ? ((to - from) * 1000) / (end - time) : 0;
            const projected = y + velocity * 0.2;
            snap(
                stops.reduce(
                    (best, value, i) =>
                        Math.abs(value - projected) < Math.abs(stops[best] - projected) ? i : best,
                    0
                )
            );
        };
        grip.onpointercancel = grip.onlostpointercapture = (e) => {
            if (!drag || drag.id !== e.pointerId) return;
            if (frame) cancelAnimationFrame(frame);
            frame = 0;
            drag = null;
            snap(level);
        };
    }
    handle.onclick = (e) => {
        if (!e.detail) toggleHeight();
    };
    handle.onkeydown = (e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            if (e.key === 'ArrowUp') snap(level + 1);
            else if (level === 2) snap(1);
        }
    };

    function fitSheet() {
        if (!stops || searchLayer.classList.contains('search-keyboard')) return;
        const inset = desktop.matches ? 132 : 74;
        const needsSpace = nav.classList.contains('suggest');
        const gap = needsSpace ? 72 + popupScroll.offsetHeight + 12 - inset : 0;
        const overlap = needsSpace ? gap + 56 : 0;
        const offset = Math.max(gap, Math.min(stops[0], Math.max(stops[level], overlap)));
        moveSheet(offset);
        $('#locate').hidden = (!desktop.matches && level === 2) || overlap > offset;
    }
    // 움직이는 바깥 패널 대신 높이가 제한된 내부 스크롤 영역을 측정한다.
    if (window.ResizeObserver) new ResizeObserver(fitSheet).observe(popupScroll);

    function mount() {
        // 홈 화면 실행 모드가 적용된 뒤 높이를 측정한다.
        // 창 크기 변경 이벤트 없이 안전 영역이나 화면 높이가 바뀌는 경우도 감지한다.
        window.addEventListener('resize', resize);
        window.addEventListener('pageshow', resize);
        // 접는 동안 폭만 바뀌는 경우 스프링을 초기화하지 않는다.
        if (window.ResizeObserver) new ResizeObserver(() => {
            if (sheet.clientHeight !== sheetHeight) resize();
        }).observe(sheet);
        resize();
    }
    function fitRow(expandedHeight, fromList) {
        if (fromList && !desktop.matches && level === 2) return snap(1);
        const halfHeight = sheet.clientHeight - stops[1] - controlsHeight;
        const padding = parseFloat(getComputedStyle(feed).paddingBottom) || 0;
        snap(expandedHeight + padding > halfHeight ? 2 : level || 1);
    }
    function getOffset() {
        return desktop.matches || sheet.offsetWidth < innerWidth * 0.75
            ? [-Math.round(sheet.offsetWidth / 2), 0]
            : [0, Math.round((sheet.clientHeight - stops[level] - $('nav').offsetHeight) / 2)];
    }
    return {
        sheet, feed, rows, snap, fitSheet, fitRow, getOffset, mount, closeActions, attachSwipe,
        get level() { return level; },
        get busy() { return !!(moving || drag); },
        get animating() { return !!(moving || drag || frame); },
    };
}

// Lucian UX/UI Prompt 384 · MIT © 2026 Seokwoooo
// 목록 필터 · 메뉴를 열고 닫거나 키보드로 항목을 선택한다.
export function createFilter({ domain, panel, onChange }) {
    const viewport = window.visualViewport;
    const { snap, closeActions } = panel;
    const filter = $(domain.filterSelector);
    const filterLabel = filter.closest('.sheet-filter');
    const filterMenu = $('#filter-menu');
    const options = [...filterMenu.querySelectorAll('button')];
    function closeFilter(restoreFocus = false) {
        filterMenu.hidden = true;
        filter.setAttribute('aria-expanded', 'false');
        if (restoreFocus) filter.focus({ preventScroll: true });
    }
    function openFilter() {
        closeActions();
        filterMenu.hidden = false;
        const rect = filter.getBoundingClientRect();
        const bottom = viewport ? viewport.offsetTop + viewport.height : innerHeight;
        filterMenu.classList.toggle('above', bottom - rect.bottom < filterMenu.offsetHeight + 12);
        filter.setAttribute('aria-expanded', 'true');
        filterMenu.querySelector('[aria-checked="true"]').focus({ preventScroll: true });
    }
    filter.onclick = () => filterMenu.hidden ? openFilter() : closeFilter(true);
    for (const option of options) {
        // 선택 표시와 접근성 문구를 바꾼 뒤 지도에 목록 갱신을 요청한다.
        option.onclick = () => {
            closeFilter(true);
            if (!panel.level) snap(1);
            if (filter.value === option.value) return;
            for (const item of options) item.setAttribute('aria-checked', String(item === option));
            filter.value = option.value;
            filter.querySelector('span').textContent = option.textContent;
            filter.setAttribute('aria-label', domain.labels.filter + ', ' + option.textContent);
            onChange();
        };
    }
    filterLabel.onkeydown = (event) => {
        const { key } = event;
        if (key === 'Escape' && !filterMenu.hidden) {
            event.preventDefault();
            closeFilter(true);
            return;
        }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return;
        event.preventDefault();
        if (filterMenu.hidden) openFilter();
        const index = options.indexOf(document.activeElement);
        let next = index;
        if (key === 'Home') next = 0;
        else if (key === 'End') next = options.length - 1;
        else if (event.target !== filter)
            next = (index + (key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
        options[next].focus({ preventScroll: true });
    };
    function dismissFilter(event) {
        if (!filterMenu.hidden && !filterLabel.contains(event.target)) closeFilter();
    }
    document.addEventListener('pointerdown', dismissFilter, true);
    document.addEventListener('focusin', dismissFilter);
    window.addEventListener('resize', () => closeFilter());
    return { filter, filterLabel, closeFilter };
}

// 편집·신고 시트의 헤더만 끌 수 있게 해 본문 스크롤과 분리한다.
export function bindSheetDismiss(sheet) {
    const header = sheet.querySelector('header');
    const close = header.querySelector('.sheet-close');
    let drag;

    // 기본 닫기 동작으로 시트가 사라지기 전에 현재 위치에서 끝까지 내린다.
    close.onclick = async () => {
        if (!sheet.open || close.disabled || sheet.inert) return;
        sheet.inert = true;
        reset();
        sheet.classList.add('closing');
        const slide = sheet.getAnimations().find(animation => animation.transitionProperty === 'translate');
        if (slide) await slide.finished.catch(() => {});
        sheet.close();
        sheet.classList.remove('closing');
        sheet.inert = false;
    };
    sheet.oncancel = event => {
        event.preventDefault();
        close.click();
    };

    function reset() {
        drag = null;
        sheet.classList.remove('pulling');
        sheet.style.removeProperty('--pull-y');
    }
    header.onpointerdown = event => {
        if (drag || event.button !== 0 || close.disabled || event.target.closest('button')) return;
        header.setPointerCapture(event.pointerId);
        drag = { id: event.pointerId, start: event.clientY, time: event.timeStamp };
    };
    header.onpointermove = event => {
        if (drag?.id !== event.pointerId) return;
        const distance = Math.max(0, event.clientY - drag.start);
        sheet.classList.add('pulling');
        sheet.style.setProperty('--pull-y', distance + 'px');
    };
    header.onpointerup = event => {
        if (drag?.id !== event.pointerId) return;
        const distance = event.clientY - drag.start;
        const flick = distance > 36 && distance > (event.timeStamp - drag.time) * .7;
        const dismiss = flick || distance >= Math.min(120, sheet.offsetHeight * .25);
        reset();
        if (dismiss && !close.disabled) close.click();
    };
    header.onpointercancel = header.onlostpointercapture = event => {
        if (drag?.id === event.pointerId) reset();
    };
    sheet.addEventListener('close', reset);
}
