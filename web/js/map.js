// Lucian UX/UI Prompt #336 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#336
'use strict';
(() => {
    const sheet = $('#sheet'),
        feed = $('#feed'),
        rows = $('#rows'),
        handle = $('#handle');
    const desktop = matchMedia('(min-width:760px)');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let level = 1,
        drag,
        stops,
        toastTimer;
    function notify(message) {
        clearTimeout(toastTimer);
        $('#toast').textContent = message;
        toastTimer = setTimeout(() => ($('#toast').textContent = ''), 3200);
    }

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
        lastOpacity = -1;

    // Keep the scroll range stable while the full-height sheet travels behind its clip.
    function startMotion() {
        if (moving) return;
        moving = true;
        spacer.style.height = settledOffset + 'px';
        feed.style.height = '';
    }
    function paintSheet() {
        sheet.style.transform = 'translate3d(0,' + y.toFixed(2) + 'px,0)';
        const opacity = 0.4 * Math.max(0, Math.min(1, (stops[1] - y) / Math.max(1, stops[1])));
        if (opacity !== lastOpacity) {
            dim.style.opacity = opacity.toFixed(3);
            lastOpacity = opacity;
        }
    }
    function settle() {
        moving = false;
        velocity = 0;
        y = settledOffset = target;
        paintSheet();
        feed.style.height = 'calc(100% - 92px - ' + settledOffset + 'px)';
        spacer.style.height = '';
        if (level) requestAnimationFrame(checkMore);
        if (pendingReveal) requestAnimationFrame(revealSelection);
    }
    function tick(timestamp) {
        frame = 0;
        if (drag) {
            paintSheet();
            return;
        }
        // Exact damped spring (stiffness 320, damping 25), independent of refresh rate.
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

        handle.setAttribute('aria-label', ['목록 펼치기', '목록 크게 보기', '목록 접기'][level]);
        feed.inert = level === 0;
        fitSheet();
    }
    function resize() {
        const max = sheet.clientHeight;
        const safe = parseFloat(getComputedStyle(feed).paddingBottom) || 0;
        stops = [
            Math.max(0, max - handle.offsetHeight - sheet.querySelector('header').offsetHeight - safe),
            Math.max(0, Math.min(max - 215, max * (desktop.matches ? 0.28 : 0.52))),
            0,
        ];
        initial = true;
        snap(level);
    }
    for (const grip of [handle, sheet.querySelector('header')]) {
        grip.onpointerdown = (e) => {
            if (drag || e.button !== 0) return;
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
        grip.onpointerup = (e) => {
            if (!drag || drag.id !== e.pointerId) return;
            if (frame) cancelAnimationFrame(frame);
            frame = 0;
            const { history, moved } = drag;
            drag = null;
            if (!moved) return snap(grip === handle ? (level + 1) % 3 : level);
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
        if (!e.detail) snap((level + 1) % 3);
    };
    handle.onkeydown = (e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            snap(level + (e.key === 'ArrowUp' ? 1 : -1));
        }
    };

    const DEFAULT_ZOOM = 16;
    const maps = window.naver?.maps;
    let center = { lat: 37.5665, lng: 126.978 };
    const point = (p) => new maps.LatLng(+p.lat, +p.lng);
    let map;
    if (!$('#map').hidden && maps?.LatLng && maps.Map) {
        try {
            map = new maps.Map('map', { center: point(center), zoom: DEFAULT_ZOOM });
        } catch (error) {
            console.warn('지도 초기화 실패', error);
        }
    }
    let gps,
        selected,
        moved = false;
    // Lucian UX/UI Prompt #381 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#381
    const pins = [];
    const chooser = $('#cluster-places');
    let groups = [],
        paintedZoom;
    function clearPins() {
        if (chooser.open) chooser.close();
        $('#cluster-options').replaceChildren();
        for (const group of groups) group.marker?.setMap(null);
        groups = [];
        pins.length = 0;
        paintedZoom = undefined;
    }
    function chooseGroup(group) {
        moved = true;
        clearSelection();
        const zoom = map.getZoom();
        const coincident = group.items.every(
            (pin) => pin.pos.lat === group.items[0].pos.lat && pin.pos.lng === group.items[0].pos.lng
        );
        if (!coincident && zoom < (map.getMaxZoom?.() ?? map.getOptions?.('maxZoom') ?? 21)) {
            map.setCenter(group.position);
            map.setZoom(zoom + 1, !reduced.matches);
            return;
        }
        const options = $('#cluster-options');
        options.replaceChildren();
        for (const pin of group.items) {
            const button = element('button', pin.label);
            button.append(element('small', pin.address));
            button.onclick = () => {
                chooser.close();
                pin.pick();
            };
            options.append(button);
        }
        chooser.showModal();
    }
    function groupPins(projection, zoom) {
        if (!projection || zoom >= DEFAULT_ZOOM) {
            const locations = new Map();
            for (const pin of pins) {
                const key = `${pin.pos.lat},${pin.pos.lng}`;
                if (!locations.has(key)) {
                    const { x, y } = projection?.fromCoordToOffset(pin.position) ?? {};
                    locations.set(key, { items: [], position: pin.position, x, y });
                }
                locations.get(key).items.push(pin);
            }
            return [...locations.values()];
        }
        const cells = new Map();
        const origin = projection.fromCoordToOffset(pins[0].position);
        function merge(a, b) {
            const weight = b.items.length / (a.items.length + b.items.length);
            a.x += (b.x - a.x) * weight;
            a.y += (b.y - a.y) * weight;
            a.items.push(...b.items);
        }
        for (const pin of pins) {
            const { x, y } = projection.fromCoordToOffset(pin.position);
            const key = Math.floor((x - origin.x) / 54) + ',' + Math.floor((y - origin.y) / 54);
            const group = { x, y, items: [pin] };
            if (cells.has(key)) merge(cells.get(key), group);
            else cells.set(key, group);
        }
        // Merge across cell edges too, checking the new centroid after each merge.
        const result = [];
        for (const group of [...cells.values()].sort((a, b) => b.items.length - a.items.length)) {
            let i;
            while (
                (i = result.findIndex((other) => Math.hypot(group.x - other.x, group.y - other.y) < 48)) !==
                -1
            ) {
                merge(group, result.splice(i, 1)[0]);
            }
            group.position =
                group.items.length === 1
                    ? group.items[0].position
                    : projection.fromOffsetToCoord(new maps.Point(group.x, group.y));
            result.push(group);
        }
        return result;
    }
    function clusterIcon(count) {
        return {
            content: `<div class="pin-target u381-count">${count}</div>`,
            size: new maps.Size(44, 46),
            anchor: new maps.Point(22, 46),
        };
    }
    function renderPins() {
        if (!map || !pins.length || $('#map').hidden) return;
        const projection = map.getProjection();
        if (!projection && map.getZoom) return;
        const zoom = map.getZoom?.();
        const next = groupPins(projection, zoom);
        const previous = new Set(groups);
        const animate = projection && !reduced.matches && paintedZoom != null && paintedZoom !== zoom;
        for (const group of next) {
            const pin = group.items[0],
                count = group.items.length;
            const old = pin.group;
            if (old && old.items.length === count && group.items.every((item) => item.group === old)) {
                previous.delete(old);
                group.marker = old.marker;
                group.items = old.items;
                group.position = old.position;
                continue;
            }
            const icon = count === 1 ? pin.icon(false) : clusterIcon(count);
            if (animate && old) {
                const origins = new Set(group.items.map((item) => item.group).filter(Boolean));
                let ghosts = '';
                for (const source of origins) {
                    const from = projection.fromCoordToOffset(source.position);
                    const style = `--dx:${Math.round(from.x - group.x)}px;--dy:${Math.round(
                        from.y - group.y
                    )}px`;
                    if (origins.size === 1) {
                        icon.content = `<div class="u381-split" style="${style}">${icon.content}</div>`;
                    } else {
                        const prior =
                            source.items.length === 1
                                ? source.items[0].icon(false)
                                : clusterIcon(source.items.length);
                        ghosts += `<div aria-hidden="true" class="u381-merge" style="${style}">${prior.content}</div>`;
                    }
                }
                if (ghosts)
                    icon.content =
                        '<div class="u381-stack">' +
                        ghosts +
                        '<div class="u381-arrive">' +
                        icon.content +
                        '</div></div>';
            }
            group.marker = new maps.Marker({
                map,
                position: group.position,
                icon,
                title: count === 1 ? pin.label : count + '개 장소',
            });
            maps.Event.addListener(group.marker, 'click', () =>
                count === 1 ? pin.pick() : chooseGroup(group)
            );
        }
        for (const old of previous) old.marker.setMap(null);
        groups = next;
        paintedZoom = zoom;
        for (const group of groups) {
            for (const pin of group.items) {
                pin.group = group;
                if (pin.row === activeRow) pin.highlight(true);
            }
        }
    }
    function refreshPins() {
        try {
            renderPins();
        } catch (error) {
            console.warn('지도 마커 갱신 실패', error);
        }
    }

    let activeRow, pendingReveal;
    function clearSelection() {
        selected?.(false);
        activeRow = pendingReveal = selected = null;
    }
    function revealSelection() {
        if (!pendingReveal || moving || drag || frame || pendingReveal !== activeRow) return;
        const row = pendingReveal;
        pendingReveal = null;
        const rect = row.getBoundingClientRect(),
            box = feed.getBoundingClientRect();
        const safe = parseFloat(getComputedStyle(feed).paddingBottom) || 0;
        const bottom = box.bottom - safe;
        let delta = rect.bottom - bottom;
        if (rect.height > bottom - box.top) {
            const memo = row.querySelector('.detail');
            const top = memo.hidden ? rect.top : memo.getBoundingClientRect().top;
            delta = top - box.top;
        } else if (rect.top < box.top) delta = rect.top - box.top;
        else if (delta <= 0) return;
        feed.scrollTo({ top: feed.scrollTop + delta, behavior: reduced.matches ? 'instant' : 'smooth' });
    }
    $('#map').addEventListener(
        'pointerdown',
        (e) => {
            if (!e.target.closest('.pin-target')) clearSelection();
        },
        true
    );
    $('#map').addEventListener('wheel', clearSelection, { passive: true });
    // Lucian UX/UI Prompt 262 · MIT © 2026 Seokwoooo
    function pan(p, focused = false) {
        if (!map || $('#map').hidden || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return;
        const target = point(p);
        const offset =
            desktop.matches || sheet.offsetWidth < innerWidth * 0.75
                ? [-Math.round(sheet.offsetWidth / 2), 0]
                : [0, Math.round((sheet.clientHeight - stops[level] - $('nav').offsetHeight) / 2)];
        const projection = map.getProjection();
        let destination = target;
        if (projection && focused) {
            const pixel = projection.fromCoordToOffset(target);
            destination = projection.fromOffsetToCoord(
                new maps.Point(pixel.x + offset[0], pixel.y + offset[1])
            );
        }
        if (reduced.matches) map.setCenter(destination);
        else map.panTo(destination, { duration: 360 });
    }
    function locate(auto = false) {
        const useApproximateLocation = async () => {
            if (auto && (moved || keyword || isSearchOpen() || feed.scrollTop > 0)) return;
            try {
                const result = await post('/rest/location/location', {});
                const pos = { lat: Number(result.lat), lng: Number(result.long ?? result.lng) };
                if (
                    !result.lat ||
                    !(result.long ?? result.lng) ||
                    !(Math.abs(pos.lat) <= 90 && Math.abs(pos.lng) <= 180)
                )
                    throw Error();
                if (auto && (moved || keyword || isSearchOpen() || feed.scrollTop > 0)) return;
                center = pos;
                if (!auto) closeSearch();
                else reload();
                snap(1);
                pan(pos, true);
                notify('IP 기준의 대략적인 위치입니다.');
            } catch {
                notify('현재 위치를 확인할 수 없습니다. 위치 권한을 확인해 주세요.');
            }
        };
        if (!navigator.geolocation) return useApproximateLocation();
        navigator.geolocation.getCurrentPosition(
            ({ coords }) => {
                const pos = { lat: coords.latitude, lng: coords.longitude };
                if (map && !$('#map').hidden) {
                    gps?.setMap(null);
                    gps = new maps.Marker({
                        map,
                        position: point(pos),
                        icon: {
                            content: '<div class="gps" aria-label="현재 위치"></div>',
                            anchor: new maps.Point(10, 10),
                        },
                    });
                }
                if (auto && (moved || keyword || isSearchOpen() || feed.scrollTop > 0)) return;
                center = pos;
                if (!auto) closeSearch();
                else reload();
                snap(1);
                pan(pos, true);
            },
            useApproximateLocation,
            { timeout: 9000, maximumAge: 30000 }
        );
    }
    $('#locate').onclick = () => {
        clearSelection();
        locate();
    };
    if (map && !$('#map').hidden) {
        maps.Event.addListener(map, 'zoom_changed', clearSelection);
        maps.Event.addListener(map, 'idle', () => {
            if (paintedZoom !== map.getZoom?.() || !groups.length) refreshPins();
        });
        maps.Event.addListener(map, 'dragstart', () => {
            clearSelection();
            moved = true;
        });
        maps.Event.addListener(map, 'click', () => {
            clearSelection();
            moved = true;
            snap(0);
        });
    } else if (!$('#map').hidden) notify('지도를 불러오지 못했습니다. 목록은 계속 사용할 수 있습니다.');

    const field = $('#query'),
        nav = $('.u027'),
        popup = $('.u027-pop'),
        list = $('#suggestions'),
        recent = $('.u027-recent');
    let terms = [],
        active = -1;
    const isSearchOpen = () => nav.classList.contains('open');
    function remember(term) {
        if (term) terms = [term, ...terms.filter((t) => t !== term)].slice(0, 3);
    }
    function fitSheet() {
        if (!stops) return;
        const inset = desktop.matches ? 132 : 74;
        const needsSpace = nav.classList.contains('suggest');
        const gap = needsSpace ? 72 + popup.offsetHeight + 12 - inset : 0;
        const overlap = needsSpace ? gap + 56 : 0;
        const offset = Math.max(gap, Math.min(stops[0], Math.max(stops[level], overlap)));
        moveSheet(offset);
        $('#locate').hidden = (!desktop.matches && level === 2) || overlap > offset;
    }
    if (window.ResizeObserver) new ResizeObserver(fitSheet).observe(popup);
    function showPopup(show) {
        nav.classList.toggle('suggest', show);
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
        recent.replaceChildren();
        recent.hidden = !!term || !terms.length;
        if (!recent.hidden) {
            recent.append(element('span', '최근 검색'));
            for (const text of terms) {
                const chip = element('button', text);
                chip.onclick = () => {
                    field.value = text;
                    searchPlaces(true);
                };
                recent.append(chip);
            }
        }
        list.replaceChildren();
        if (term === keyword) {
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
        showPopup(!recent.hidden || !!list.childElementCount);
    }
    popup.onmousedown = (e) => e.preventDefault();
    nav.onfocusout = (e) => {
        if (!nav.contains(e.relatedTarget)) showPopup(false);
    };
    field.onfocus = renderSuggestions;
    function toggleSearch(open) {
        nav.classList.toggle('open', open);
        $('.u027-nav').inert = open;
        field.inert = $('#cancel').inert = !open;
        $('#find').setAttribute('aria-expanded', String(open));
        if (open) field.focus({ preventScroll: true });
        else showPopup(false);
    }
    function closeSearch() {
        clearTimeout(searchTimer);
        field.value = '';
        toggleSearch(false);
        reload();
    }
    let searchTimer;
    function searchPlaces(submit) {
        clearTimeout(searchTimer);
        const term = field.value.trim();
        if (!term) {
            if (keyword) reload();
            if (submit) field.focus();
            return;
        }
        moved = true;
        if (submit) {
            remember(term);
            field.blur();
            showPopup(false);
        }
        if (term !== keyword || failed || (!pending && !rows.childElementCount && !ended)) {
            useMapCenter();
            reload(term);
        }
        snap(1);
    }
    function scheduleSearch() {
        if (!isSearchOpen()) return;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => searchPlaces(false), 380);
    }
    field.oninput = (event) => {
        clearTimeout(searchTimer);

        renderSuggestions();
        if (!event.isComposing) scheduleSearch();
    };
    field.oncompositionend = scheduleSearch;
    $('#search').onsubmit = (e) => {
        e.preventDefault();
        if (!isSearchOpen()) return toggleSearch(true);
        searchPlaces(true);
    };
    $('#cancel').onclick = () => {
        if (!field.value) return closeSearch();
        field.value = '';
        clearTimeout(searchTimer);
        if (keyword) reload();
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
    function useMapCenter() {
        if (!map || $('#map').hidden) return;
        const pos = map.getCenter();
        if (!pos) return;
        center = { lat: pos.lat(), lng: pos.lng() };
    }
    $('#edit').onclick = () => location.assign('/update');
    function element(tag, content, name) {
        const node = document.createElement(tag);
        node.textContent = content;
        if (name) node.className = name;
        return node;
    }
    function distance(p) {
        const r = Math.PI / 180;
        const a =
            Math.sin(((p.lat - center.lat) * r) / 2) ** 2 +
            Math.cos(center.lat * r) * Math.cos(p.lat * r) * Math.sin(((p.lng - center.lng) * r) / 2) ** 2;
        const m = 12742000 * Math.asin(Math.min(1, Math.sqrt(a)));
        return m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km';
    }
    const savedRows = new Map();
    function addRow(item) {
        const data = keyword ? item.toiletDTO : item;
        const place = keyword
            ? {
                  title: item.place_name,
                  roadAddress: item.road_address_name || item.address_name,
                  latitude: item.y,
                  longitude: item.x,
                  placeId: item.id,
              }
            : item.placeInfoDTO;
        const pos = { lat: +place.latitude, lng: +place.longitude };
        const row = element('article', '', 'row');
        const pick = element('button', '', 'pick');
        const heading = element('span', '', 'place-heading');
        heading.append(element('strong', place.title));
        pick.append(
            heading,
            element('b', distance(pos)),
            element('small', place.roadAddress || '주소 정보 없음')
        );
        const detail = element('div', '', 'detail');
        let pin;
        function renderSaved() {
            pick.querySelector('small').textContent = place.roadAddress || '주소 정보 없음';
            pick.querySelector('.codes')?.remove();
            const codes = element('span', '', 'codes');
            for (const [key, label] of [
                ['man', '남'],
                ['woman', '여'],
            ]) {
                codes.append(
                    element(
                        'span',
                        label + ' · ' + (data[key + 'NeedKey'] ? '열쇠 필요' : data[key + 'PW'] || '없음')
                    )
                );
            }
            if (data.floor != null)
                pick.querySelector('small').append(
                    element(
                        'span',
                        ' · ' + (data.floor < 0 ? '지하 ' : '') + Math.abs(data.floor) + '층',
                        'floor'
                    )
                );
            heading.querySelector('.rating')?.remove();
            if (data.score > 0) {
                const rating = element('span', '★ ' + Number(data.score).toFixed(1), 'rating');
                rating.setAttribute('aria-label', '5점 만점에 ' + data.score + '점');
                heading.append(rating);
            }
            pick.append(codes);
            detail.textContent = data.memo || '';
            detail.hidden = activeRow !== row || !detail.textContent;
            if (pin) {
                pin.label = markerLabel();
                pin.address = pick.querySelector('small').textContent;
                if (pin.group?.items.length === 1) pin.group.marker.setTitle?.(pin.label);
            }
        }
        function markerLabel() {
            return place.title + (data?.score ? ' · ★ ' + Number(data.score).toFixed(1) : '');
        }
        if (data) {
            renderSaved();
            if (data.editable)
                savedRows.set(String(data.id), (saved) => {
                    Object.assign(data, saved);
                    renderSaved();
                    if (activeRow === row) {
                        pendingReveal = row;
                        requestAnimationFrame(revealSelection);
                    }
                });
        } else {
            const action = element('button', '＋ 화장실 추가', 'action');
            action.onclick = () => edit(place);
            detail.append(action);
        }
        const content = element('div', '', 'row-content');
        content.append(pick, detail);
        row.append(content);
        if (data?.editable) attachActions(row, content, place, data);
        rows.append(row);
        const icon = (active) => ({
            content:
                '<div class="pin-target"><div class="place-pin ' +
                (active ? 'active' : data ? 'saved' : 'search') +
                '" aria-hidden="true">' +
                (data
                    ? '<svg viewBox="0 0 24 24" stroke-width="2"><circle cx="6" cy="5" r="1.3" fill="currentColor"/><circle cx="18" cy="5" r="1.3" fill="currentColor"/><path d="M3 14V9h6v5M5 10v10m2-10v10M12 3v18m6-13-4 8h8l-4-8Zm0 8v4"/></svg>'
                    : '<svg viewBox="0 0 24 24"><path d="M5 12h14M12 5v14"/></svg>') +
                '</div></div>',
            size: new maps.Size(44, 46),
            anchor: new maps.Point(22, 46),
        });
        function highlight(active) {
            row.classList.toggle('selected', active);
            pick.setAttribute('aria-pressed', String(active));
            detail.hidden = !active || !detail.textContent;
            const group = pin?.group;
            if (group) {
                const marker = group.marker;
                if (group.items.length > 1) marker.setPosition(active ? pin.position : group.position);
                const rendered =
                    !active && group.items.length > 1 ? clusterIcon(group.items.length) : icon(active);
                marker.setIcon(rendered);
                marker.setZIndex(active ? 1000 : 1);
            }
        }
        pick.onclick = () => {
            closeActions();
            remember(keyword);
            showPopup(false);
            field.blur();
            moved = true;
            clearSelection();
            activeRow = pendingReveal = row;
            selected = highlight;
            highlight(true);
            const halfHeight = sheet.clientHeight - stops[1] - 92;
            const padding = parseFloat(getComputedStyle(feed).paddingBottom) || 0;
            snap(row.offsetHeight + padding > halfHeight ? 2 : level || 1);
            pan(pos, true);
            requestAnimationFrame(revealSelection);
        };
        if (map && !$('#map').hidden && Number.isFinite(pos.lat) && Number.isFinite(pos.lng)) {
            pin = {
                pos,
                position: point(pos),
                icon,
                highlight,
                row,
                pick: pick.onclick,
                label: markerLabel(),
                address: pick.querySelector('small').textContent,
            };
            pins.push(pin);
        }
        highlight(false);
    }

    // Lucian UX/UI Prompt 384 · MIT © 2026 Seokwoooo
    let keyword = '',
        page = 0,
        pending,
        ended = false,
        failed = false;
    function reload(query = '') {
        pending?.abort();
        clearSelection();
        closeActions();
        pending = null;
        clearPins();
        savedRows.clear();
        rows.replaceChildren();
        feed.scrollTop = 0;
        keyword = query;
        page = 0;
        ended = failed = false;
        $('#heading').textContent = query ? '검색 결과' : '저장한 화장실';
        return load();
    }
    function checkMore() {
        if (moving || drag || (isSearchOpen() && field.value.trim() !== keyword)) return;
        if (level && !failed && feed.scrollTop + feed.clientHeight >= feed.scrollHeight - 90) load();
    }
    async function load() {
        if (pending || ended) return;
        const controller = (pending = new AbortController());
        const count = 12;
        $('#more').hidden = true;
        feed.setAttribute('aria-busy', 'true');
        $('#skeleton').hidden = false;
        $('#status').textContent = '불러오는 중…';
        try {
            const result = await post(
                '/rest/place/' + (keyword ? 'search' : 'nearby'),
                keyword
                    ? {
                          keyword,
                          latitude: String(center.lat),
                          longitude: String(center.lng),
                          start: page,
                          count,
                      }
                    : { ...center, page, count },
                controller.signal
            );
            if (controller.signal.aborted) return;
            result.forEach(addRow);
            refreshPins();
            page++;
            ended =
                result.length < count || !!(keyword && (result[0]?._end || result[0]?.is_end || page >= 45));
            failed = false;
            $('#status').textContent = rows.childElementCount
                ? ''
                : keyword
                ? '검색 결과가 없습니다.'
                : '저장한 화장실이 없습니다. 상단 돋보기로 장소를 검색해 보세요.';
        } catch (error) {
            if (controller.signal.aborted) return;
            failed = true;
            $('#status').textContent = error.message;
        } finally {
            if (pending === controller) {
                pending = null;
                renderSuggestions();
                feed.setAttribute('aria-busy', 'false');
                $('#skeleton').hidden = true;
                $('#more').hidden = ended;
                $('#more').textContent = failed ? '다시 시도' : '더 보기';
                requestAnimationFrame(checkMore);
            }
        }
    }
    $('#more').onclick = load;
    feed.addEventListener('scroll', checkMore, { passive: true });

    const form = $('#add'),
        editor = $('#editor');
    let current, editing, opened;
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
    function attachActions(row, content, place, data) {
        const actions = element('div', '', 'row-actions');
        const modify = element('button', '수정'),
            remove = element('button', '삭제');
        const pick = content.querySelector('.pick');
        pick.setAttribute('aria-keyshortcuts', 'ArrowLeft');
        for (const [button, path] of [
            [modify, 'M14 5l5 5M4 15 15.5 3.5a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3L9 20l-6 1Z'],
            [remove, 'M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7'],
        ]) {
            button.insertAdjacentHTML(
                'afterbegin',
                `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`
            );
        }
        actions.append(modify, remove);
        row.append(actions);
        row.classList.add('editable');
        function toggle(show) {
            row.classList.toggle('revealed', show);
            pick.setAttribute('aria-expanded', String(show));
            actions.inert = !show;
            content.style.removeProperty('--slide');
            if (show) opened = toggle;
            else if (opened === toggle) opened = null;
        }
        toggle(false);
        row.onkeydown = (e) => {
            if (e.key === 'ArrowLeft' && e.target === pick) {
                e.preventDefault();
                closeActions();
                toggle(true);
                modify.focus({ preventScroll: true });
            } else if (opened === toggle && (e.key === 'Escape' || e.key === 'ArrowRight')) {
                e.preventDefault();
                toggle(false);
                pick.focus({ preventScroll: true });
            }
        };
        modify.onclick = () => {
            closeActions();
            edit(place, data);
        };
        remove.onclick = async () => {
            if (!confirm(place.title + ' 화장실 정보를 삭제하시겠습니까?')) return;
            remove.disabled = modify.disabled = true;
            try {
                await post('/rest/place/delete', { id: data.id });
                await reload(keyword);
                notify('화장실 정보를 삭제했습니다.');
            } catch (error) {
                notify(error.message);
            } finally {
                remove.disabled = modify.disabled = false;
            }
        };
        let start,
            blockClick = false;
        content.onpointerdown = (e) => {
            if (e.button !== 0) return;
            blockClick = false;
            start = { x: e.clientX, y: e.clientY, id: e.pointerId, offset: opened === toggle ? -152 : 0 };
        };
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
            }
            start.value = Math.max(-152, Math.min(0, start.offset + dx));
            content.style.setProperty('--slide', start.value + 'px');
        };
        content.onpointerup = content.onpointercancel = (e) => {
            if (!start || e.pointerId !== start.id) return;
            content.classList.remove('sliding');
            if (blockClick) toggle(e.type === 'pointercancel' ? start.offset < 0 : start.value < -60);
            start = null;
        };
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
    function paintRating() {
        const value = Number(form.elements.score.value);
        const label = value ? value.toFixed(1) + '점' : '미평가';
        $('.star-slider').style.setProperty('--fill', value * 20 + '%');
        $('#rating-value').textContent = label;
        form.elements.score.setAttribute('aria-valuetext', label);
    }
    form.elements.score.oninput = paintRating;
    function sync() {
        $('#woman').hidden = $('#woman').disabled = form.elements.same.checked;
        for (const key of ['man', 'woman']) {
            const input = form.elements[key + 'PW'];
            input.hidden = input.disabled = form.elements[key + 'NeedKey'].checked;
        }
    }
    function edit(place, entry = null) {
        current = place;
        form.reset();
        editing = entry?.id;
        $('#title').textContent = editing ? '화장실 수정' : '화장실 추가';
        $('#add .primary').textContent = editing ? '수정하기' : '저장하기';
        if (entry) {
            for (const key of ['manPW', 'womanPW', 'memo', 'floor'])
                form.elements[key].value = entry[key] ?? '';
            for (const key of ['manNeedKey', 'womanNeedKey']) form.elements[key].checked = !!entry[key];
            form.elements.score.value = entry.score || 0;
            form.elements.same.checked =
                entry.manNeedKey === entry.womanNeedKey && entry.manPW === entry.womanPW;
        }
        paintRating();
        sync();
        $('#place').textContent = place.title;
        $('#address').textContent = place.roadAddress;
        $('#add [role=alert]').textContent = '';
        editor.showModal();
        editor.scrollTop = 0;
    }
    form.onchange = sync;
    $('#close').onclick = () => editor.close();
    editor.oncancel = (e) => {
        if ($('#add .primary').disabled) e.preventDefault();
    };
    form.onsubmit = async (e) => {
        e.preventDefault();
        const button = $('#add .primary');
        if (button.disabled) return;
        const { placeId, title, roadAddress, latitude, longitude } = current;
        const data = {
            place_id: placeId,
            title,
            roadAddress,
            latitude,
            longitude,
            floor: form.elements.floor.value || null,
            score: Number(form.elements.score.value) || null,
            memo: form.elements.memo.value,
        };
        for (const key of ['man', 'woman']) {
            const source = form.elements.same.checked ? 'man' : key;
            const locked = form.elements[source + 'NeedKey'].checked;
            data[key + 'NeedKey'] = locked;
            data[key + 'PW'] = locked ? '' : form.elements[source + 'PW'].value;
        }
        button.disabled = $('#close').disabled = true;
        try {
            if (editing) {
                const id = String(editing);
                const saved = await post('/rest/place/update', { ...data, id });
                if (String(saved?.id) !== id)
                    throw Error('수정 결과를 확인하지 못했습니다. 목록을 다시 확인해 주세요.');
                const render = savedRows.get(id);
                if (render) render(saved);
                else await reload(keyword);
                editor.close();
                if (
                    (saved.memo || '') !== data.memo ||
                    Number(saved.score) !== Number(data.score) ||
                    saved.floor !== (data.floor === null ? null : Number(data.floor)) ||
                    ['man', 'woman'].some(
                        (key) =>
                            saved[key + 'NeedKey'] !== data[key + 'NeedKey'] ||
                            (saved[key + 'PW'] || '') !== data[key + 'PW']
                    )
                ) {
                    notify('저장된 값이 입력과 다릅니다. 수정 내용을 확인해 주세요.');
                } else notify('화장실 정보를 수정했습니다.');
                return;
            }
            await post('/rest/place/add', data);
            editor.close();
            center = { lat: +latitude, lng: +longitude };
            closeSearch();
            snap(1);
            pan(center, true);
            notify('화장실을 저장했습니다.');
        } catch (error) {
            $('#add [role=alert]').textContent = error.message;
        } finally {
            button.disabled = $('#close').disabled = false;
        }
    };
    window.addEventListener('resize', resize);
    resize();
    enablePullRefresh(nav, reloadPage, true);
    enablePullRefresh(feed, () => {
        useMapCenter();
        return reload(keyword);
    });
    reload();
    locate(true);
})();
