import { $ } from './common.js';
import { getApproximateLocation } from './api/service.js';

export function createLocationTracker({
    map, maps, point, camera, notify, onInitialLocation,
    getCenter, setCenter, canReload, closeSearch, reload, snap,
}) {
    const { pan } = camera;
    let gps, initialTimer;
    let watchId, locationRequest = 0;
    // 위치 추적 종료 · 화면을 떠나거나 사용자가 지도를 직접 조작하면 위치 감시를 해제한다.
    function stopFollowing() {
        locationRequest++;
        if (initialTimer != null) {
            clearTimeout(initialTimer);
            initialTimer = undefined;
            onInitialLocation();
        }
        if (watchId != null) navigator.geolocation.clearWatch(watchId);
        watchId = undefined;
        $('#locate').setAttribute('aria-pressed', 'false');
    }
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && watchId != null) stopFollowing();
    });
    window.addEventListener('pagehide', stopFollowing);
    // 현 위치 조회 · 첫 화면의 자동 조회와 현 위치 버튼을 눌렀을 때의 추적을 구분한다.
    function locate(auto = false) {
        stopFollowing();
        const request = locationRequest;
        let lastPosition, lastReload = 0;
        const stale = () => request !== locationRequest;
        function finishInitial(pos) {
            if (stale()) return;
            locationRequest++;
            clearTimeout(initialTimer);
            initialTimer = undefined;
            onInitialLocation(pos);
        }
        const useApproximateLocation = async () => {
            if (stale()) return;
            try {
                const pos = await getApproximateLocation();
                if (stale()) return;
                setCenter(pos);
                closeSearch();
                snap(1);
                pan(pos, true);
                notify('IP 기준의 대략적인 위치입니다.');
            } catch {
                if (stale()) return;
                notify('현재 위치를 확인할 수 없습니다. 위치 권한을 확인해 주세요.');
            }
        };
        if (auto) {
            if (!navigator.geolocation) return finishInitial();
            initialTimer = setTimeout(finishInitial, 5000);
            try {
                navigator.geolocation.getCurrentPosition(onPosition, () => finishInitial(), {
                    timeout: 5000, maximumAge: 0, enableHighAccuracy: false,
                });
            } catch {
                finishInitial();
            }
            return;
        }
        if (!navigator.geolocation) return useApproximateLocation();
        // GPS 좌표가 들어오면 현 위치 마커를 갱신하고 추적 상태에 따라 지도를 이동한다.
        function onPosition({ coords }) {
            if (stale()) return;
            const pos = { lat: coords.latitude, lng: coords.longitude };
            if (map && !$('#map').hidden) {
                if (gps) gps.setPosition(point(pos));
                else gps = new maps.Marker({
                    map,
                    position: point(pos),
                    icon: {
                        content: '<div class="gps" aria-label="현재 위치"></div>',
                        anchor: new maps.Point(10, 10),
                    },
                });
            }
            if (auto) return finishInitial(pos);
            const metersFrom = (origin) => 111320 * Math.hypot(
                pos.lat - origin.lat,
                (pos.lng - origin.lng) * Math.cos(pos.lat * Math.PI / 180)
            );
            const firstFix = !lastPosition;
            if (firstFix) {
                setCenter(pos);
                closeSearch();
                snap(1);
                lastReload = Date.now();
            } else {
                // 현 위치 마커는 이미 갱신했으므로 첫 이동 애니메이션이 끝날 때까지 기다린다.
                if (camera.moving) return;
                // 목록을 읽는 동안 다음 페이지를 조회할 기준 좌표가 바뀌지 않도록 한다.
                if (canReload() && metersFrom(getCenter()) >= 50 && Date.now() - lastReload >= 5000) {
                    setCenter(pos);
                    reload();
                    lastReload = Date.now();
                }
                if (metersFrom(lastPosition) < 5) return;
            }
            lastPosition = pos;
            pan(pos, true, firstFix);
        }
        const options = { timeout: 9000, maximumAge: 0, enableHighAccuracy: true };
        if (!navigator.geolocation.watchPosition) {
            navigator.geolocation.getCurrentPosition(onPosition, useApproximateLocation, options);
            return;
        }
        watchId = navigator.geolocation.watchPosition(onPosition, (error) => {
            if (stale()) return;
            if (lastPosition && error.code !== 1) return;
            navigator.geolocation.clearWatch(watchId);
            watchId = undefined;
            $('#locate').setAttribute('aria-pressed', 'false');
            if (lastPosition) notify('위치 권한을 확인해 주세요.');
            else useApproximateLocation();
        }, options);
        $('#locate').setAttribute('aria-pressed', 'true');
    }
    return { locate, stopFollowing };
}
