import { $, element, enablePullRefresh, reloadPage } from './common.js';
import { createLocationTracker } from './location.js';
import { createSheet, createFilter } from './sheet.js';
import { createSearch } from './search.js';

export function createCamera({ map, maps, point, reduced, container, getOffset }) {
    const PLACE_ZOOM = 18;
    let zoomingToPlace = false;
    let panFrame = null;
    function cancelPan() {
        if (zoomingToPlace) {
            zoomingToPlace = false;
            map.stop();
        }
        if (panFrame !== null) cancelAnimationFrame(panFrame);
        panFrame = null;
    }
    function jumpToPlace(destination, zoomIn) {
        if (zoomIn) {
            zoomingToPlace = true;
            map.setZoom(PLACE_ZOOM, false);
        }
        map.setCenter(destination);
    }
    // Lucian UX/UI Prompt 262 · MIT © 2026 Seokwoooo
    // 장소 이동 · 거리에 따라 부드럽게 이동하고 더 높은 배율은 유지한다.
    function panToPlace(destination, zoomIn, projection) {
        const start = map.getCenter();
        const dy = destination.lat() - start.lat();
        const dx = destination.lng() - start.lng();
        const meters = 111320 * Math.hypot(dy, dx * Math.cos(start.lat() * Math.PI / 180));
        const duration = Math.min(850, 320 + 100 * Math.log2(1 + meters / 250));
        // 먼저 축소하지 않고 지도 SDK가 확대 애니메이션을 처리할 수 있는 배율로 진입한다.
        let span = 0;
        if (zoomIn && projection) {
            const a = projection.fromCoordToOffset(start);
            const b = projection.fromCoordToOffset(destination);
            const size = map.getSize();
            span = Math.max(Math.abs(b.x - a.x) / size.width, Math.abs(b.y - a.y) / size.height);
        }
        function finishZoom() {
            panFrame = null;
            zoomingToPlace = true;
            map.morph(destination, PLACE_ZOOM);
        }
        if (zoomIn && span <= 0.3) return finishZoom();
        const began = performance.now();
        function tick(now) {
            const t = Math.max(0, Math.min(1, (now - began) / duration));
            if (t === 1) {
                if (zoomIn) return finishZoom();
                panFrame = null;
                map.setCenter(destination);
                return;
            }
            const k = t * t * (3 - 2 * t);
            if (zoomIn && span * (1 - k) <= 0.3) return finishZoom();
            panFrame = requestAnimationFrame(tick);
            map.setCenter(new maps.LatLng(start.lat() + dy * k, start.lng() + dx * k));
        }
        panFrame = requestAnimationFrame(tick);
    }
    function pan(p, focused = false, focusOnArrival = false, instant = false) {
        if (!map || container.hidden || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return;
        cancelPan();
        const target = point(p);
        const delta = focusOnArrival ? Math.max(0, PLACE_ZOOM - map.getZoom()) : 0;
        const scale = 2 ** delta;
        const offset = getOffset();
        const projection = map.getProjection();
        let destination = target;
        if (projection && focused) {
            const pixel = projection.fromCoordToOffset(target);
            destination = projection.fromOffsetToCoord(
                new maps.Point(pixel.x + offset[0] / scale, pixel.y + offset[1] / scale)
            );
        }
        if (instant || reduced.matches) jumpToPlace(destination, delta > 0);
        else if (focusOnArrival) panToPlace(destination, delta > 0, projection);
        else map.panTo(destination, { duration: 360 });
    }

    return {
        pan, cancelPan,
        get moving() { return panFrame !== null || zoomingToPlace; },
        get zooming() { return zoomingToPlace; },
        onIdle() {
            if (zoomingToPlace && map.getZoom() === PLACE_ZOOM) zoomingToPlace = false;
        },
    };
}

export function groupPins(pins, projection, zoom, splitZoom, Point) {
    if (!pins.length) return [];
    if (!projection || zoom >= splitZoom) {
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
    // 격자 경계 양쪽의 마커도 묶을 수 있도록 합칠 때마다 새 중심을 기준으로 이웃을 확인한다.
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
                : projection.fromOffsetToCoord(new Point(group.x, group.y));
        result.push(group);
    }
    return result;
}

// 마커 생성 · 수정한 내용이 바로 보이도록 현재 장소 데이터로 도메인에 아이콘과 문구를 요청한다.
export function createPlacePin(maps, domain, place, data) {
    const pos = { lat: +place.latitude, lng: +place.longitude };
    if (!Number.isFinite(pos.lat) || !Number.isFinite(pos.lng)) return null;
    return {
        pos,
        position: new maps.LatLng(pos.lat, pos.lng),
        get title() { return place.title; },
        get label() { return domain.markerLabel(place, data); },
        get address() { return domain.markerAddress?.(place, data) ?? (place.roadAddress || '주소 정보 없음'); },
        icon: active => domain.markerIcon(maps, data, active),
    };
}

function validRoutePoint(lat, lng) {
    return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) < 85.051129 && Math.abs(lng) <= 180;
}

// 길찾기 · 지도 중심이나 IP 추정 위치를 기기의 실제 출발지로 사용하지 않는다.
export function directionLinks({ title, latitude, longitude }, origin, coords) {
    const lat = Number(latitude), lng = Number(longitude);
    if (!String(latitude ?? '').trim() || !String(longitude ?? '').trim() || !validRoutePoint(lat, lng)) return null;
    const name = encodeURIComponent(title?.trim() || '목적지');
    const here = encodeURIComponent('현위치');
    const startLat = coords?.latitude, startLng = coords?.longitude;
    const hasStart = validRoutePoint(startLat, startLng);
    // 네이버 웹 지도는 앱과 달리 웹 메르카토르 좌표를 사용한다.
    function webPoint(y, x, label) {
        const mx = 6378137 * x * Math.PI / 180;
        const my = 6378137 * Math.asinh(Math.tan(y * Math.PI / 180));
        return `${mx.toFixed(2)},${my.toFixed(2)},${label},,`;
    }
    const appStart = hasStart ? `slat=${startLat}&slng=${startLng}&sname=${here}&` : '';
    const webStart = hasStart ? webPoint(startLat, startLng, here) : '-';
    const kakaoStart = hasStart ? `from/${here},${startLat},${startLng}/` : '';
    const kakaoQuery = `${hasStart ? `sp=${startLat},${startLng}&` : ''}ep=${lat},${lng}&by=foot`;
    const googleStart = hasStart ? `origin=${startLat},${startLng}&` : '';
    return {
        app: `nmap://route/walk?${appStart}dlat=${lat}&dlng=${lng}&dname=${name}&appname=${encodeURIComponent(origin)}`,
        web: `https://map.naver.com/p/directions/${webStart}/${webPoint(lat, lng, name)}/-/walk`,
        kakaoApp: `kakaomap://route?${kakaoQuery}`,
        kakaoMobile: `https://m.map.kakao.com/scheme/route?${kakaoQuery}`,
        kakao: `https://map.kakao.com/link/${kakaoStart}to/${name},${lat},${lng}`,
        google: `https://www.google.com/maps/dir/?api=1&${googleStart}destination=${lat},${lng}&travelmode=walking`,
    };
}

// 오른쪽 드래그는 시작점, 휠은 현재 포인터의 지도 좌표를 고정한다.
export function bindMouseZoom(surface, map, maps, reduced, beforeZoom) {
    let drag, nextStep = 0, wheel = 0, lastWheel = 0;
    function origin(event) {
        const rect = surface.getBoundingClientRect();
        return map.getProjection().fromOffsetToCoord(
            new maps.Point(event.clientX - rect.left, event.clientY - rect.top)
        );
    }
    function step(direction, anchor) {
        const now = performance.now();
        if (now < nextStep) return;
        nextStep = now + 250;
        beforeZoom();
        map.zoomBy(direction, anchor, !reduced.matches);
    }
    surface.addEventListener('wheel', event => {
        if (!event.deltaY || event.ctrlKey || event.metaKey) return;
        event.preventDefault();
        const now = performance.now();
        if (now - lastWheel > 150 || wheel * event.deltaY < 0) wheel = 0;
        lastWheel = now;
        wheel += event.deltaY * (event.deltaMode ? 40 : 1);
        if (Math.abs(wheel) < 32) return;
        step(-Math.sign(wheel), origin(event));
        wheel = 0;
    }, { passive: false });
    surface.addEventListener('pointerdown', event => {
        if (event.pointerType !== 'mouse' || event.button !== 2) return;
        event.preventDefault();
        surface.setPointerCapture(event.pointerId);
        drag = { id: event.pointerId, y: event.clientY, anchor: origin(event) };
    }, true);
    surface.addEventListener('pointermove', event => {
        if (drag?.id !== event.pointerId) return;
        const distance = drag.y - event.clientY;
        if (Math.abs(distance) < 48) return;
        step(Math.sign(distance), drag.anchor);
        drag.y = event.clientY;
    });
    surface.addEventListener('lostpointercapture', event => {
        if (drag?.id === event.pointerId) drag = null;
    });
    surface.addEventListener('contextmenu', event => {
        if (event.pointerType !== 'touch') event.preventDefault();
    });
}

// 지도 초기화 · 이동과 선택, 페이지 조회는 여기서 관리하고 장소별 표시와 편집은 도메인에 맡긴다.
export function startPlaceMap(createDomain) {
    const desktop = matchMedia('(min-width:760px)');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const credits = new Set();
    let controlOffset = 0, controlFold = '0';
    function positionCredits(offset, fold = controlFold) {
        controlOffset = offset;
        controlFold = fold;
        for (const node of credits) {
            node.style.setProperty('--sheet-offset', offset + 'px');
            node.style.setProperty('--sheet-collapse', fold);
        }
    }
    const panel = createSheet({
        positionCredits,
        desktop, reduced, checkMore, revealSelection, hasPendingReveal: () => !!pendingReveal,
    });
    const { feed, rows, snap, closeActions, attachSwipe } = panel;
    let toastTimer;
    function notify(message) {
        clearTimeout(toastTimer);
        $('#toast').textContent = message;
        toastTimer = setTimeout(() => ($('#toast').textContent = ''), 3200);
    }

    const DEFAULT_ZOOM = 17;
    const maps = window.naver?.maps;
    let center = { lat: 37.5665, lng: 126.978 };
    const point = (p) => new maps.LatLng(+p.lat, +p.lng);
    let map;
    if (!$('#map').hidden && maps?.LatLng && maps.Map) {
        try {
            map = new maps.Map('map', {
                center: point(center), zoom: DEFAULT_ZOOM, scrollWheel: false,
                background: 'var(--map-backdrop, #f7f8f8)',
                logoControlOptions: { position: maps.Position.BOTTOM_LEFT },
                mapDataControl: false,
                scaleControl: false,
            });
        } catch (error) {
            console.warn('지도 초기화 실패', error);
        }
    }
    if (map) {
        // 지도 타일과 마커는 그대로 두고 SDK가 생성한 하단 컨트롤만 이동한다.
        function bindCredits() {
            credits.clear();
            map.controls?.[maps.Position.BOTTOM_LEFT]?.forEach(control => {
                const node = control.getElement?.() ?? control;
                if (!node?.classList) return;
                node.classList.add('map-credit');
                credits.add(node);
            });
            positionCredits(controlOffset);
        }
        maps.Event.addListener(map, 'init', bindCredits);
        maps.Event.addListener(map, 'idle', bindCredits);
        bindCredits();
        // iOS에서 화면 배치가 바뀌어도 지도 타일이 이전 크기로 남을 수 있어 지도 크기를 다시 맞춘다.
        const container = $('#map').parentElement;
        function syncMapSize() {
            const { clientWidth: width, clientHeight: height } = container;
            if (!width || !height) return;
            const size = map.getSize();
            if (size.width !== width || size.height !== height) {
                map.setSize(new maps.Size(width, height));
            }
        }
        window.addEventListener('pageshow', syncMapSize);
        if (window.ResizeObserver) new ResizeObserver(syncMapSize).observe(container);
        else window.addEventListener('resize', syncMapSize);
        syncMapSize();

        // 여러 타일이 동시에 실패해도 한 번에 처리하고, 계속 실패할 때 무한 새로고침을 막는다.
        let retryTimer, nextRetry = 0;
        const failedTiles = new Set();
        $('#map').addEventListener('error', ({ target }) => {
            if (!(target instanceof HTMLImageElement) || Date.now() < nextRetry) return;
            const src = target.currentSrc || target.src;
            if (!/map\.naver\.net\/styles\/|map\.pstatic\.net\//.test(src)) return;
            failedTiles.add(target);
            retryTimer ??= setTimeout(() => {
                retryTimer = null;
                const broken = [...failedTiles].some(img => img.isConnected && img.complete && !img.naturalWidth);
                failedTiles.clear();
                if (!broken || document.hidden || !navigator.onLine) return;
                nextRetry = Date.now() + 15000;
                map.refresh(true);
            }, 800);
        }, true);
    }
    let selected;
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
        stopFollowing();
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
            const button = element('button', pin.title);
            domain.appendClusterInfo(button, pin.row);
            button.append(element('small', pin.address));
            button.onclick = () => {
                chooser.close();
                pin.pick();
            };
            options.append(button);
        }
        chooser.showModal();
        options.scrollTop = 0;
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
        const next = groupPins(pins, projection, zoom, DEFAULT_ZOOM, maps.Point);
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
            // 마커 선택 · 한 장소는 바로 선택하고 여러 장소가 묶여 있으면 선택 목록을 연다.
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

    const camera = createCamera({
        map, maps, point, reduced, container: $('#map'),
        getOffset: panel.getOffset,
    });
    const { pan, cancelPan } = camera;
    let activeRow, pendingReveal;
    function clearSelection() {
        cancelPan();
        selected?.(false);
        activeRow = pendingReveal = selected = null;
    }
    function revealSelection() {
        if (!pendingReveal || panel.animating || pendingReveal !== activeRow) return;
        // 펼침이 끝난 실제 높이로 길찾기 버튼까지 화면 안에 맞춘다.
        if (pendingReveal.querySelector('.row-extra').getAnimations().length) return;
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
    if (map) bindMouseZoom($('#map'), map, maps, reduced, () => {
        clearSelection();
        stopFollowing();
    });
    const state = { keyword: '', pending: null, ended: false, failed: false };
    let page = 0;
    let waitingForLocation = true;
    function onInitialLocation(pos) {
        if (!waitingForLocation) return;
        waitingForLocation = false;
        if (pos) {
            center = pos;
            pan(pos, true, false, true);
        }
        reload();
        showRefreshHint();
    }
    const { locate, stopFollowing } = createLocationTracker({
        map, maps, point, camera, notify, onInitialLocation, closeSearch: () => search.closeSearch(), reload, snap,
        getCenter: () => center,
        setCenter: pos => { center = pos; },
        canReload: () => !state.pending && !feed.scrollTop,
    });
    // 현 위치 버튼 · 위치를 다시 요청하고 받은 좌표로 지도를 이동한다.
    $('#locate').onclick = () => {
        clearSelection();
        locate();
    };
    if (map && !$('#map').hidden) {
        maps.Event.addListener(map, 'zoom_changed', () => {
            if (!camera.zooming) clearSelection();
        });
        maps.Event.addListener(map, 'idle', () => {
            camera.onIdle();
            if (paintedZoom !== map.getZoom?.() || !groups.length) refreshPins();
        });
        // 사용자가 직접 지도를 끌면 위치 추적을 중단한다.
        maps.Event.addListener(map, 'dragstart', () => {
            clearSelection();
            stopFollowing();
        });
        maps.Event.addListener(map, 'click', () => {
            clearSelection();
            stopFollowing();
            if (panel.level === 2) snap(1);
        });
    } else if (!$('#map').hidden) notify('지도를 불러오지 못했습니다. 목록은 계속 사용할 수 있습니다.');

    const search = createSearch({
        panel, state, stopFollowing, useMapCenter, reload,
    });
    function useMapCenter() {
        if (!map || $('#map').hidden) return;
        const pos = map.getCenter();
        if (!pos) return;
        center = { lat: pos.lat(), lng: pos.lng() };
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
    const domain = createDomain({
        element, notify, closeActions, attachSwipe,
        reloadCurrent: () => reload(state.keyword),
        async updateSaved(id, saved) {
            const render = savedRows.get(id);
            if (render && (state.keyword || filter.value === domain.defaultFilter)) render(saved);
            else await reload(state.keyword);
        },
        showCreated(pos) {
            center = pos;
            search.closeSearch();
            snap(1);
            pan(center, true);
        },
    });

    const directions = $('#directions');
    // Safari에서는 앱이 없을 때 주소 오류가 뜰 수 있어 Android에서만 앱 전용 주소를 호출한다.
    const android = /Android/i.test(navigator.userAgent);
    const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    async function dismissDirections() {
        if (!directions.open || directions.classList.contains('closing')) return;
        directions.classList.add('closing');
        directions.classList.remove('shown');
        // 닫는 도중 위치 응답으로 버튼이나 안내 문구가 바뀌지 않게 한다.
        routeRequest++;
        const transitions = directions.getAnimations({ subtree: true }).filter(a =>
            ['transform', 'opacity'].includes(a.transitionProperty)
        );
        await Promise.allSettled(transitions.map(a => a.finished));
        directions.close();
        directions.classList.remove('closing');
    }
    for (const type of ['submit', 'cancel']) {
        directions.addEventListener(type, event => {
            event.preventDefault();
            dismissDirections();
        });
    }
    // 길찾기 · closedby를 지원하지 않는 브라우저에서도 창 바깥을 누르면 닫는다.
    directions.addEventListener('click', event => {
        if (directions.classList.contains('closing')) {
            event.preventDefault();
            return;
        }
        if (event.target.closest('a[href]')) {
            dismissDirections();
            return;
        }
        if (event.target !== directions) return;
        const { left, right, top, bottom } = directions.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom)
            dismissDirections();
    });

    // 길찾기 · iOS와 PC에서는 대기 없이 HTTPS 링크로 연결한다.
    function setRouteLink(link, app, web) {
        link.href = android ? app : web;
        link.target = android ? '_self' : '_blank';
        link.onclick = android ? () => fallbackToWeb(web) : null;
    }

    // 앱으로 전환되거나 사용자가 다른 작업을 시작하면 웹 이동을 취소한다.
    function fallbackToWeb(url) {
        const cancel = () => {
            clearTimeout(timer);
            document.removeEventListener('visibilitychange', cancel);
            window.removeEventListener('pagehide', cancel);
            window.removeEventListener('pointerdown', cancel, true);
            window.removeEventListener('keydown', cancel, true);
        };
        const timer = setTimeout(() => {
            cancel();
            if (!document.hidden && document.hasFocus()) location.assign(url);
        }, 2000);
        document.addEventListener('visibilitychange', cancel);
        window.addEventListener('pagehide', cancel);
        window.addEventListener('pointerdown', cancel, true);
        window.addEventListener('keydown', cancel, true);
    }
    // 현 위치 조회 · 지도 앱 전환은 사용자가 링크를 누르는 순간에 실행되도록 미리 출발지를 구한다.
    let routeRequest = 0;
    function openDirections(place) {
        const destination = directionLinks(place, location.origin);
        if (!destination) return notify('목적지 좌표를 확인할 수 없습니다.');
        const request = ++routeRequest;
        const status = $('#route-status');
        for (const link of directions.querySelectorAll('a')) {
            link.onclick = null;
            link.removeAttribute('href');
        }
        status.textContent = '현재 위치를 확인하고 있어요.';
        directions.showModal();
        // 첫 스타일을 확정한 뒤 같은 프레임에 배경, 그림자, 내용을 함께 전환한다.
        directions.getBoundingClientRect();
        directions.classList.add('shown');

        // 권한 응답이 늦거나 창을 다시 열어도 이전 조회가 현재 목적지를 덮어쓰지 않게 한다.
        function finish(position) {
            if (request !== routeRequest || !directions.open) return;
            routeRequest++;
            clearTimeout(timer);
            const coords = position?.coords;
            const hasStart = validRoutePoint(coords?.latitude, coords?.longitude);
            const links = hasStart ? directionLinks(place, location.origin, coords) : destination;
            setRouteLink($('#route-naver'), links.app, links.web);
            setRouteLink($('#route-kakao'), links.kakaoApp, ios ? links.kakaoMobile : links.kakao);
            $('#route-google').href = links.google;
            status.textContent = hasStart ? '현재 위치에서 출발합니다.' : '지도 앱에서 출발지를 선택하세요.';
        }
        const timer = setTimeout(finish, 3000);
        if (!navigator.geolocation) return finish();
        navigator.geolocation.getCurrentPosition(finish, () => finish(), {
            enableHighAccuracy: true, maximumAge: 5000, timeout: 3000,
        });
    }

    function addRow({ place, data }) {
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
        const pin = map && !$('#map').hidden ? createPlacePin(maps, domain, place, data) : null;
        let updateActions;
        function renderSaved() {
            domain.renderCard({ pick, heading, detail, place, data, element });
            detail.hidden = !detail.textContent;
            if (pin?.group?.items.length === 1) pin.group.marker.setTitle?.(pin.label);
        }
        if (data) {
            renderSaved();
            if (data.editable)
                savedRows.set(String(data.id), (saved) => {
                    Object.assign(data, saved);
                    updateActions?.(saved);
                    renderSaved();
                    if (activeRow === row) {
                        pendingReveal = row;
                        requestAnimationFrame(revealSelection);
                    }
                });
        }
        const content = element('div', '', 'row-content');
        const extra = element('div', '', 'row-extra');
        const clip = element('div', '', 'row-clip');
        clip.append(detail);
        extra.append(clip);
        content.append(pick, extra);
        extra.addEventListener('transitionend', event => {
            if (event.target === extra && pendingReveal === row) revealSelection();
        });
        row.append(content);
        // 목록 스와이프 · 저장된 장소에 도메인의 작업 버튼과 시트의 스와이프 동작을 연결한다.
        if (data) updateActions = domain.attachActions(row, content, place, data);
        rows.append(row);
        let rowAction;
        function highlight(active) {
            // 선택한 카드 하단에는 등록 여부에 따라 한 가지 작업만 표시한다.
            if (active && !rowAction) {
                if (data) {
                    rowAction = $('#directions-button').content.firstElementChild.cloneNode(true);
                    rowAction.onclick = () => openDirections(place);
                } else {
                    rowAction = element('button', domain.labels.add, 'action');
                    rowAction.type = 'button';
                    rowAction.setAttribute('aria-haspopup', 'dialog');
                    rowAction.onclick = () => domain.edit(place);
                }
                clip.append(rowAction);
            }
            extra.inert = !active;
            row.classList.toggle('selected', active);
            pick.setAttribute('aria-pressed', String(active));
            detail.hidden = !detail.textContent;
            const group = pin?.group;
            if (group) {
                const marker = group.marker;
                if (group.items.length > 1) marker.setPosition(active ? pin.position : group.position);
                const rendered =
                    !active && group.items.length > 1 ? clusterIcon(group.items.length) : pin.icon(active);
                marker.setIcon(rendered);
                marker.setZIndex(active ? 1000 : 1);
            }
        }
        // 목록 선택 · 선택한 장소를 지도와 목록에 함께 표시한다.
        pick.onclick = (event) => {
            closeActions();
            // 목록에서 다시 누르면 접고, 지도 마커로 선택하면 기존 이동 동작을 유지한다.
            if (event && activeRow === row) {
                clearSelection();
                return;
            }
            search.selectResult();
            stopFollowing();
            clearSelection();
            activeRow = pendingReveal = row;
            selected = highlight;
            highlight(true);
            panel.fitRow(row.offsetHeight - extra.offsetHeight + clip.scrollHeight, Boolean(event));
            pan(pos, true, Boolean(event));
            requestAnimationFrame(revealSelection);
        };
        if (pin) {
            pin.row = row;
            pin.pick = pick.onclick;
            pin.highlight = highlight;
            pins.push(pin);
        }
        highlight(false);
    }

    // 필터 변경 및 해제 · 현재 보고 있는 지도 중심을 기준으로 목록과 마커를 다시 불러온다.
    const { filter, filterLabel, closeFilter } = createFilter({
        domain, panel,
        onChange() {
            stopFollowing();
            useMapCenter();
            reload();
        },
    });
    // 목록 초기화 · 이전 조회를 취소하고 선택 상태와 마커를 지운 뒤 첫 페이지부터 다시 조회한다.
    function reload(query = '') {
        if (waitingForLocation) {
            waitingForLocation = false;
            stopFollowing();
        }
        closeFilter();
        state.pending?.abort();
        clearSelection();
        closeActions();
        state.pending = null;
        clearPins();
        savedRows.clear();
        rows.replaceChildren();
        feed.scrollTop = 0;
        state.keyword = query;
        filterLabel.hidden = !!query;
        page = 0;
        state.ended = state.failed = false;
        $('#heading').textContent = query ? '검색 결과' : domain.labels.heading;
        const surface = $('#map');
        if (surface.hasAttribute('data-pending')) {
            const reveal = () => surface.removeAttribute('data-pending');
            if (map) {
                maps.Event.once(map, 'tilesloaded', reveal);
                setTimeout(reveal, 800);
            } else reveal();
        }
        return load();
    }
    function checkMore() {
        if (panel.busy || search.isEditing()) return;
        if (panel.level && !state.failed && feed.scrollTop + feed.clientHeight >= feed.scrollHeight - 90) load();
    }
    // 목록 추가 조회 · 다음 페이지의 장소를 목록에 붙이고 지도 마커를 갱신한다.
    async function load() {
        if (waitingForLocation || state.pending || state.ended) return;
        const controller = (state.pending = new AbortController());
        const count = 12;
        $('#more').hidden = true;
        feed.setAttribute('aria-busy', 'true');
        $('#skeleton').hidden = false;
        $('#status').textContent = '불러오는 중…';
        try {
            const result = await domain.loadPlaces({
                keyword: state.keyword, center, page, count, filter: filter.value, signal: controller.signal,
            });
            if (controller.signal.aborted) return;
            result.items.forEach(addRow);
            refreshPins();
            page++;
            state.ended = result.ended;
            state.failed = false;
            $('#status').textContent = rows.childElementCount
                ? ''
                : state.keyword
                ? '검색 결과가 없습니다.'
                : filter.value !== domain.defaultFilter
                ? domain.labels.filteredEmpty
                : domain.labels.empty;
        } catch (error) {
            if (controller.signal.aborted) return;
            state.failed = true;
            $('#status').textContent = error.message;
        } finally {
            if (state.pending === controller) {
                state.pending = null;
                search.finishSearch();
                feed.setAttribute('aria-busy', 'false');
                $('#skeleton').hidden = true;
                $('#more').hidden = state.ended;
                $('#more').textContent = state.failed ? '다시 시도' : '더 보기';
                requestAnimationFrame(checkMore);
            }
        }
    }
    $('#more').onclick = load;
    feed.addEventListener('scroll', checkMore, { passive: true });

    function refreshList() {
        stopFollowing();
        useMapCenter();
        return reload(state.keyword);
    }
    // 당겨서 새로고침 · 헤더에서는 페이지 전체를, 목록에서는 현재 검색 조건의 장소만 갱신한다.
    const headerPullEnabled = enablePullRefresh(search.nav, reloadPage, true);
    enablePullRefresh(feed, refreshList);

    panel.mount();

    function showRefreshHint() {
        if (!headerPullEnabled || !navigator.maxTouchPoints) return;
        const key = 'tm.headerPull.seen';
        try {
            if (localStorage.getItem(key)) return;
        } catch {
            return;
        }
        if (document.hidden) {
            document.addEventListener('visibilitychange', showRefreshHint, { once: true });
            return;
        }
        if (search.isSearchOpen() || $('dialog[open]') || $('.page-layer.displaced')) return;
        const hint = $('#refresh-hint');
        hint.hidden = false;
        try { localStorage.setItem(key, '1'); } catch {}
        const timer = setTimeout(dismiss, 5000);
        function dismiss() {
            clearTimeout(timer);
            hint.hidden = true;
            document.removeEventListener('pointerdown', dismiss, true);
            document.removeEventListener('keydown', dismiss, true);
        }
        document.addEventListener('pointerdown', dismiss, true);
        document.addEventListener('keydown', dismiss, true);
    }
    locate(true);
}
