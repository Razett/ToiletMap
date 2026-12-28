import { $, element } from './common.js';

export function createSearch({ panel, reduced, state, stopFollowing, onSearch, useMapCenter, reload }) {
    const { sheet, rows, snap, fitSheet } = panel;
    const field = $('#query'),
        nav = $('.u027'),
        popup = $('.u027-pop'),
        popupScroll = $('.u027-scroll'),
        list = $('#suggestions'),
        emptySearch = $('.search-empty'),
        recent = $('.u027-recent');
    let terms = [],
        active = -1;
    const isSearchOpen = () => nav.classList.contains('open');
    const viewport = window.visualViewport;
    if (viewport) {
        function fitDialogs() {
            if (viewport.scale !== 1) return;
            const style = document.documentElement.style;
            style.setProperty('--visible-height', viewport.height + 'px');
            style.setProperty('--visible-top', viewport.offsetTop + 'px');
        }
        fitDialogs();
        viewport.addEventListener('resize', () => {
            fitDialogs();
            const field = document.activeElement;
            if (viewport.scale === 1 && field?.matches('dialog[open] .modal-body :is(input, textarea)')) {
                requestAnimationFrame(() => {
                    if (field === document.activeElement) field.scrollIntoView({ block: 'nearest' });
                });
            }
        });
        viewport.addEventListener('scroll', fitDialogs);
    }
    // 검색창에 키보드가 올라와도 지도 좌표와 화면 위치의 대응 관계를 유지한다.
    const searchLayer = nav.closest('.page-layer');
    const mapFrame = $('.u336-map');
    let searchSize, searchReset;
    function setSearchKeyboard(visible) {
        if (visible === searchLayer.classList.contains('search-keyboard')) return;
        searchLayer.classList.toggle('search-keyboard', visible);
        sheet.inert = visible;
        if (!visible) fitSheet();
    }
    function resetSearchViewport() {
        clearTimeout(searchReset);
        searchSize = null;
        mapFrame.style.removeProperty('min-height');
        searchLayer.style.removeProperty('translate');
        popup.style.removeProperty('--search-height');
        setSearchKeyboard(false);
    }
    function alignSearch() {
        if (!searchSize) return;
        const { width, height } = searchSize;
        const visibleHeight = viewport?.height ?? innerHeight;
        if (searchLayer.clientWidth !== width || $('dialog[open]') ||
            (document.activeElement !== field && searchLayer.clientHeight >= height &&
                visibleHeight >= innerHeight - 1 && !viewport?.offsetTop)) {
            return resetSearchViewport();
        }
        // 키보드가 밀어낸 거리만 보정하고 두 손가락으로 확대한 화면은 그대로 둔다.
        const offset = viewport?.scale === 1 ? viewport.offsetTop : 0;
        searchLayer.style.translate = offset ? '0 ' + offset + 'px' : '';
        if (viewport && viewport.scale !== 1) return;
        popup.style.setProperty('--search-height', visibleHeight + 'px');
        // 주소창 등 브라우저 영역을 제외하고 입력창에 포커스하기 전의 화면 크기와 비교한다.
        setSearchKeyboard(searchSize.visibleHeight - visibleHeight > 100);
    }
    function prepareSearch() {
        clearTimeout(searchReset);
        if (!navigator.maxTouchPoints || searchSize || (viewport && viewport.scale !== 1)) return;
        searchSize = {
            width: searchLayer.clientWidth,
            height: searchLayer.clientHeight,
            visibleHeight: viewport?.height ?? innerHeight,
        };
        mapFrame.style.minHeight = searchSize.height + 'px';
    }
    field.addEventListener('focus', () => {
        prepareSearch();
        alignSearch();
    });
    field.addEventListener('blur', () => {
        if (!searchSize) return;
        // 키보드를 닫은 뒤 주소창 때문에 화면 높이가 달라질 수 있다.
        searchReset = setTimeout(resetSearchViewport, 600);
        requestAnimationFrame(alignSearch);
    });
    window.addEventListener('resize', alignSearch);
    viewport?.addEventListener('resize', alignSearch);
    viewport?.addEventListener('scroll', alignSearch);
    function remember(term) {
        if (term) terms = [term, ...terms.filter((t) => t !== term)].slice(0, 3);
    }
    let popupResize;
    function resizePopup(from, to) {
        popupResize?.cancel();
        popupResize = null;
        if (from === to || reduced.matches || !popup.animate) return;
        popupResize = popup.animate(
            [{ height: from + 'px' }, { height: to + 'px' }],
            { duration: 240, easing: 'cubic-bezier(0.22, 0.8, 0.26, 1)' }
        );
    }
    function showPopup(show, from = popup.offsetHeight) {
        const wasOpen = nav.classList.contains('suggest');
        // 검색 패널이 접히고 키보드가 내려가는 동안 내부 목록 높이를 유지한다.
        if (show) popup.style.removeProperty('max-height');
        else if (wasOpen) popup.style.maxHeight = popupScroll.offsetHeight + 'px';
        popup.removeAttribute('aria-busy');
        nav.classList.toggle('suggest', show);
        if (show || wasOpen) resizePopup(from, show ? popupScroll.offsetHeight : 0);
        popup.inert = !show;
        fitSheet();
        field.setAttribute('aria-expanded', String(show && list.childElementCount > 0));
        field.removeAttribute('aria-activedescendant');
        active = -1;
    }
    function renderSuggestions() {
        const term = field.value.trim();
        $('#cancel').setAttribute('aria-label', term ? '검색어 지우기' : '검색 닫기');
        if (!isSearchOpen() || document.activeElement !== field) return showPopup(false);
        // 검색 제안 · 입력 대기와 조회 중에는 이전 높이를 유지하되 오래된 결과는 선택하지 못하게 한다.
        if (term && term !== state.keyword && nav.classList.contains('suggest')) {
            popup.inert = true;
            popup.setAttribute('aria-busy', 'true');
            field.setAttribute('aria-expanded', 'false');
            field.removeAttribute('aria-activedescendant');
            active = -1;
            return;
        }
        const from = popup.offsetHeight;
        recent.replaceChildren();
        recent.hidden = !!term || !terms.length;
        if (!recent.hidden) {
            recent.append(element('span', '최근 검색'));
            for (const text of terms) {
                const chip = element('div', '', 'recent-chip');
                const select = element('button', text);
                const remove = element('button', '', 'recent-remove');
                select.type = remove.type = 'button';
                // 최근 검색어를 누르면 해당 단어로 다시 검색한다.
                select.onclick = () => {
                    field.value = text;
                    searchPlaces(true);
                };
                remove.setAttribute('aria-label', text + ' 검색 기록 삭제');
                // 최근 검색어에서 선택한 항목만 삭제한다.
                remove.onclick = () => {
                    terms = terms.filter((term) => term !== text);
                    if (document.activeElement === field) renderSuggestions();
                    else field.focus({ preventScroll: true });
                };
                chip.append(select, remove);
                recent.append(chip);
            }
        }
        list.replaceChildren();
        if (term === state.keyword) {
            for (const pick of [...rows.querySelectorAll('.pick')].slice(0, 8)) {
                const option = element('li', '');
                option.id = 'suggestion-' + list.childElementCount;
                option.setAttribute('role', 'option');
                option.setAttribute('aria-selected', 'false');
                for (const tag of ['strong', 'small']) {
                    const text = pick.querySelector(tag).textContent;
                    const part = element(tag, text);
                    const i = term ? text.toLowerCase().indexOf(term.toLowerCase()) : -1;
                    if (i >= 0)
                        part.replaceChildren(
                            text.slice(0, i),
                            element('mark', text.slice(i, i + term.length)),
                            text.slice(i + term.length)
                        );
                    option.append(part);
                }
                option.onclick = () => pick.click();
                list.append(option);
            }
        }
        $('.u027-caption').textContent = list.childElementCount ? (term ? '검색 결과' : '주변 장소') : '';
        const empty = term !== '' && term === state.keyword && state.ended && !state.pending && !state.failed && !rows.childElementCount;
        emptySearch.hidden = !empty;
        const show = empty || !recent.hidden || !!list.childElementCount;
        showPopup(show, from);
    }
    popup.onmousedown = (e) => e.preventDefault();
    nav.onfocusout = (e) => {
        if (!nav.contains(e.relatedTarget)) showPopup(false);
    };
    field.onfocus = renderSuggestions;
    function toggleSearch(open) {
        if (open) {
            stopFollowing();
            prepareSearch();
        }
        nav.classList.toggle('open', open);
        $('.u027-nav').inert = open;
        field.inert = $('#cancel').inert = !open;
        $('#find').setAttribute('aria-expanded', String(open));
        if (open) field.focus({ preventScroll: true });
        else showPopup(false);
    }
    function closeSearch() {
        submittedTerm = undefined;
        clearTimeout(searchTimer);
        field.value = '';
        toggleSearch(false);
        reload();
    }
    let searchTimer, submittedTerm;
    function finishSearch() {
        if (submittedTerm === state.keyword && field.value.trim() === state.keyword && rows.childElementCount) {
            field.blur();
            showPopup(false);
        } else {
            renderSuggestions();
        }
        submittedTerm = undefined;
    }
    function searchPlaces(submit) {
        clearTimeout(searchTimer);
        const term = field.value.trim();
        if (!term) {
            if (state.keyword) reload();
            if (submit) field.focus({ preventScroll: true });
            return;
        }
        stopFollowing();
        onSearch();
        if (submit) {
            remember(term);
            submittedTerm = term;
            if (document.activeElement !== field) field.focus({ preventScroll: true });
        }
        if (term !== state.keyword || state.failed || (!state.pending && !rows.childElementCount && !state.ended)) {
            useMapCenter();
            reload(term);
        } else if (submit && !state.pending) {
            finishSearch();
        }
        snap(1);
    }
    function scheduleSearch() {
        if (!isSearchOpen()) return;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => searchPlaces(false), 380);
    }
    field.oninput = (event) => {
        submittedTerm = undefined;
        clearTimeout(searchTimer);

        renderSuggestions();
        if (!event.isComposing) scheduleSearch();
    };
    field.oncompositionend = scheduleSearch;
    // 검색 실행 · 키보드의 검색 버튼으로도 장소를 조회한다.
    $('#search').onsubmit = (e) => {
        e.preventDefault();
        if (!isSearchOpen()) return toggleSearch(true);
        searchPlaces(true);
    };
    // 검색 취소 · 검색어가 있으면 입력값만 지우고, 비어 있으면 검색창을 닫는다.
    $('#cancel').onclick = () => {
        if (!field.value) return closeSearch();
        field.value = '';
        clearTimeout(searchTimer);
        if (state.keyword) reload();
        field.focus({ preventScroll: true });
        renderSuggestions();
    };
    field.onkeydown = (e) => {
        if (e.isComposing || e.keyCode === 229) return;
        if (!popup.inert && list.childElementCount) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                const size = list.childElementCount;
                active = e.key === 'ArrowDown' ? (active + 1) % size : active <= 0 ? size - 1 : active - 1;
                for (const item of list.children)
                    item.setAttribute('aria-selected', String(item === list.children[active]));
                field.setAttribute('aria-activedescendant', list.children[active].id);
                list.children[active].scrollIntoView({ block: 'nearest' });
            } else if (e.key === 'Enter' && active >= 0) {
                e.preventDefault();
                list.children[active].click();
            }
        }
        if (e.key === 'Escape') {
            e.preventDefault();
            closeSearch();
            $('#find').focus();
        }
    };
    return {
        nav, isSearchOpen, closeSearch, finishSearch,
        isEditing: () => isSearchOpen() && field.value.trim() !== state.keyword,
        selectResult() {
            remember(state.keyword);
            showPopup(false);
            field.blur();
        },
    };
}
