const $ = (selector) => document.querySelector(selector);
restoreTheme();
if ($('#map'))
    window.navermap_authFailure = () => {
        $('#map').hidden = true;
        $('#map-error').hidden = false;
    };
// Lucian UX/UI Prompt 219 · MIT © 2026 Seokwoooo
let themeTransition;
$('.theme')?.addEventListener('click', (event) => {
    const mode = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    const change = () => {
        applyTheme(mode);
        try {
            localStorage.setItem('theme', mode);
        } catch {}
    };
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        change();
        return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.detail ? event.clientX : rect.left + rect.width / 2;
    const y = event.detail ? event.clientY : rect.top + rect.height / 2;
    const radius = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)));
    const style = document.documentElement.style;
    style.setProperty('--origin', x + 'px ' + y + 'px');
    style.setProperty('--radius', radius + 'px');
    themeTransition?.skipTransition();
    themeTransition = document.startViewTransition(change);
    themeTransition.ready.catch(() => {});
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/serviceworker.js').catch(console.warn);
window.addEventListener('pageshow', (event) => {
    if (event.persisted) location.reload();
});

async function post(path, data, signal) {
    const login = path === '/rest/auth/login';
    let response;
    try {
        response = await fetch(path, {
            method: 'POST',
            signal,
            cache: 'no-store',
            headers: {
                Accept: 'application/json',
                'X-XSRF-TOKEN': $('meta[name=csrf]').content,
                'Content-Type': login ? 'application/x-www-form-urlencoded' : 'application/json',
            },
            body: login ? data : JSON.stringify(data),
        });
    } catch (error) {
        if (signal?.aborted) throw error;
        throw Error('네트워크 연결을 확인해 주세요.');
    }
    const type = response.headers.get('content-type') || '';
    if (!response.ok || response.redirected || (response.status !== 204 && !type.includes('json'))) {
        console.warn('API', path, data?.page, response.status, new URL(response.url).pathname, type);
    }
    if (response.redirected) throw Error('인증 상태가 변경됐습니다. 화면을 새로고침해 주세요.');
    if (response.status === 401) {
        if (login) throw Error('아이디 또는 비밀번호를 확인해 주세요.');
        location.replace('/login');
        throw Error('다시 로그인해 주세요.');
    }
    if (response.status === 403) throw Error('인증 정보가 변경됐습니다. 화면을 새로고침해 주세요.');
    if (response.status === 502 && path === '/rest/place/search') {
        throw Error('장소 검색 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
    if (!response.ok) throw Error('요청을 처리하지 못했습니다. 다시 시도해 주세요.');
    if (response.status === 204) return null;
    if (!type.includes('json')) throw Error('서버 응답 형식이 올바르지 않습니다.');
    return response.json();
}

function enablePullRefresh(scroller, refresh, fullPage = false) {
    if (!navigator.standalone && !matchMedia('(display-mode: standalone)').matches) return;
    document.documentElement.classList.add('standalone');
    const indicator = document.createElement('div');
    indicator.className = 'pull-refresh';
    indicator.setAttribute('role', 'status');
    const label = document.createElement('span');
    indicator.append(document.createElement('span'), label);
    const layer = fullPage ? $('.page-layer') : null;
    if (layer) {
        indicator.classList.add('underlay');
        layer.before(indicator);
    } else scroller.parentElement.append(indicator);
    let start,
        dragging = false,
        ready = false,
        busy = false;
    function reset() {
        start = null;
        dragging = ready = false;
        indicator.classList.remove('tracking');
        layer?.classList.remove('pulling', 'displaced');
        layer?.style.removeProperty('--pull-distance');
    }
    scroller.addEventListener(
        'touchstart',
        (e) => {
            reset();
            if (
                busy ||
                scroller.classList.contains('keyboard') ||
                e.touches.length !== 1 ||
                scroller.scrollTop > 0 ||
                e.target.closest('.u027-pop,input,textarea,select,a,button:not(.pick),[contenteditable]')
            )
                return;
            start = e.touches[0];
        },
        { passive: true }
    );
    scroller.addEventListener(
        'touchmove',
        (e) => {
            if (!start) return;
            if (e.touches.length !== 1 || !e.cancelable || scroller.scrollTop > 0) return reset();
            const dy = e.touches[0].clientY - start.clientY;
            const dx = e.touches[0].clientX - start.clientX;
            if (!dragging && Math.max(Math.abs(dx), Math.abs(dy)) < 5) return;
            if (dy <= 0 || (!dragging && Math.abs(dx) >= dy)) return reset();
            e.preventDefault();
            const progress = Math.min(1, dy / 92);
            if (!dragging || ready !== (progress === 1)) {
                ready = progress === 1;
                label.textContent = ready ? '놓으면 새로고침' : '아래로 당겨 새로고침';
            }
            dragging = true;
            if (layer) {
                layer.classList.add('pulling', 'displaced');
                layer.style.setProperty('--rounding', (progress * progress * (3 - 2 * progress)).toFixed(3));
                layer.style.setProperty(
                    '--pull-distance',
                    'calc(' +
                        Math.min(124, dy * 0.82) +
                        'px + ' +
                        progress +
                        ' * env(safe-area-inset-top,0px))'
                );
            }
            indicator.style.setProperty('--pull-progress', progress);
            indicator.style.setProperty('--pull-y', progress * 32 - 12 + 'px');
            indicator.style.setProperty('--pull-turn', progress * 300 + 'deg');
            indicator.classList.add('tracking');
        },
        { passive: false }
    );
    scroller.addEventListener(
        'touchend',
        async (e) => {
            const run = ready && !busy && !e.touches.length;
            if (dragging && e.cancelable) e.preventDefault();
            reset();
            if (!run) return;
            busy = true;
            indicator.classList.add('refreshing');
            label.textContent = '새로고침 중';
            layer?.style.setProperty('--rounding', '1');
            layer?.classList.add('displaced');
            layer?.style.setProperty('--pull-distance', 'calc(76px + env(safe-area-inset-top,0px))');
            try {
                await refresh();
            } finally {
                layer?.classList.remove('displaced');
                layer?.style.removeProperty('--pull-distance');
                indicator.classList.remove('refreshing');
                busy = false;
            }
        },
        { passive: false }
    );
    scroller.addEventListener('touchcancel', reset);
    document.addEventListener('visibilitychange', reset);
    window.addEventListener('pageshow', reset);
}

async function reloadPage() {
    await new Promise((resolve) => setTimeout(resolve, 180));
    location.reload();
}

if ($('#login')) {
    // iOS pans the visual viewport independently when the keyboard appears.
    const viewport = window.visualViewport;
    if (viewport) {
        const screen = $('#login-screen');
        let raf, previousScroll;
        function alignKeyboard() {
            if (raf) return;
            raf = requestAnimationFrame(() => {
                raf = 0;
                const active = document.activeElement;
                const keyboard = viewport.scale === 1 && viewport.height < window.innerHeight - 80;
                screen.classList.toggle('keyboard', keyboard);
                if (!keyboard) {
                    screen.style.removeProperty('height');
                    screen.style.removeProperty('top');
                    if (previousScroll != null) {
                        screen.scrollTop = previousScroll;
                        previousScroll = null;
                    }
                    return;
                }
                previousScroll ??= screen.scrollTop;
                screen.style.height = viewport.height + 'px';
                screen.style.top = viewport.offsetTop + 'px';
                if (active?.matches('#login input')) {
                    const rect = active.getBoundingClientRect(),
                        box = screen.getBoundingClientRect();
                    if (rect.bottom > box.bottom - 24) screen.scrollTop += rect.bottom - box.bottom + 24;
                    else if (rect.top < box.top + 24) screen.scrollTop += rect.top - box.top - 24;
                }
            });
        }
        viewport.addEventListener('resize', alignKeyboard);
        viewport.addEventListener('scroll', alignKeyboard);
        screen.addEventListener('focusin', alignKeyboard);
        screen.addEventListener('focusout', alignKeyboard);
        alignKeyboard();
    }
    const form = $('#login');
    enablePullRefresh($('#login-screen'), reloadPage, true);
    $('#reveal').onclick = (event) => {
        const show = form.elements.password.type === 'password';
        form.elements.password.type = show ? 'text' : 'password';
        event.currentTarget.setAttribute('aria-pressed', String(show));
    };
    form.onsubmit = async (event) => {
        event.preventDefault();
        const btn = form.querySelector('.primary');
        if (btn.disabled) return;
        btn.disabled = true;
        btn.textContent = '로그인 중…';
        $('[role=alert]').textContent = '';
        try {
            await post('/rest/auth/login', new URLSearchParams(new FormData(form)));
            btn.textContent = '✓ 로그인 완료';
            setTimeout(() => location.replace('/'), 300);
        } catch (error) {
            btn.disabled = false;
            btn.textContent = '로그인';
            $('[role=alert]').textContent = error.message;
            if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
                $('.card').animate(
                    [0, -6, 5, -3, 0].map((x) => ({ transform: 'translateX(' + x + 'px)' })),
                    250
                );
        }
    };
}
