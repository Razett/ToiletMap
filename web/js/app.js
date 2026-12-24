const $ = (selector) => document.querySelector(selector);
restoreTheme();
const standaloneMode = matchMedia('(display-mode: standalone)');
// Apply the PWA viewport before the map SDK measures its container.
if (navigator.standalone || standaloneMode.matches) document.documentElement.classList.add('standalone');

// Dialog autofocus can inherit :focus-visible from the previously focused input.
document.addEventListener('pointerdown', (event) => {
    const touch = event.pointerType === 'touch' || event.pointerType === 'pen';
    document.documentElement.classList.toggle('touch-input', touch);
    document.documentElement.classList.toggle('pointer-focus', touch || standaloneMode.matches || !!navigator.standalone);
}, true);
// Hybrid devices can still match hover: hover after a touch.
document.addEventListener('pointerover', (event) => {
    if (event.pointerType === 'mouse') document.documentElement.classList.remove('touch-input');
}, true);
document.addEventListener('keydown', (event) => {
    if (event.key === 'Tab' || event.key.startsWith('Arrow') || event.key === 'Enter' || event.key === ' ')
        document.documentElement.classList.remove('pointer-focus');
}, true);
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
    const attempts = login && response.headers.get('X-Login-Failures');
    const countLabel = attempts && /^\d+\/\d+$/.test(attempts) ? ' (' + attempts + ')' : '';
    if (login && response.status === 429) {
        const remaining = Number(response.headers.get('Retry-After'));
        const duration = Number(response.headers.get('X-Login-Lock-Seconds'));
        const error = Error('로그인 시도가 많습니다. 잠시 후 다시 시도해 주세요.');
        if (remaining > 0 && duration >= remaining && Number.isFinite(duration))
            error.wait = { until: Date.now() + remaining * 1000, duration: duration * 1000, countLabel };
        throw error;
    }
    if (response.status === 401) {
        if (login) throw Error('아이디 또는 비밀번호를 확인해 주세요.' + countLabel);
        location.replace('/login');
        throw Error('다시 로그인해 주세요.');
    }
    if (response.status === 403) throw Error('인증 정보가 변경됐습니다. 화면을 새로고침해 주세요.');
    if (response.status === 409 && path === '/rest/reports/submit')
        throw Object.assign(Error('이미 신고한 화장실입니다. 처리 후 다시 신고할 수 있습니다.'), { status: 409 });
    if (response.status === 404 && path.startsWith('/rest/reports/'))
        throw Error('이미 처리된 신고이거나 삭제된 장소입니다.');
    if (response.status === 502 && path === '/rest/place/search') {
        throw Error('장소 검색 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
    if (!response.ok) throw Error('요청을 처리하지 못했습니다. 다시 시도해 주세요.');
    if (response.status === 204) return null;
    if (!type.includes('json')) throw Error('서버 응답 형식이 올바르지 않습니다.');
    return response.json();
}

function enablePullRefresh(scroller, refresh, fullPage = false) {
    const standalone = navigator.standalone || standaloneMode.matches;
    if (!standalone && !(scroller.matches('.u027, #feed') && navigator.maxTouchPoints > 0)) return false;
    const indicator = document.createElement('div');
    indicator.className = 'pull-refresh';
    indicator.setAttribute('role', 'status');
    const label = document.createElement('span');
    const threshold = 92;
    const pullScale = 0.82;
    const headerPull = scroller.matches('.u027');
    const progressRing = headerPull || scroller.matches('#feed');
    if (headerPull) indicator.classList.add('header-pull');
    if (progressRing) {
        indicator.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="10" cy="10" r="8"/>
            <circle class="pull-arc" cx="10" cy="10" r="8" pathLength="100"/>
        </svg>`;
    } else {
        indicator.append(document.createElement('span'));
    }
    indicator.append(label);
    const layer = fullPage ? $('.page-layer') : null;
    if (layer) {
        indicator.classList.add('underlay');
        layer.before(indicator);
    } else scroller.parentElement.append(indicator);
    let arcStart = 0;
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
            if (headerPull && standalone) {
                const style = getComputedStyle(scroller);
                const inset = parseFloat(style.top) - parseFloat(style.getPropertyValue('--top-gap'));
                // At the trigger distance the ring center is inset + half the revealed gap.
                // Start drawing only when the top edge has cleared the safe area.
                const radius = indicator.querySelector('svg').getBoundingClientRect().height / 2;
                arcStart = inset > 0 ? (inset + radius) / (inset + threshold * pullScale / 2) : 0;
            }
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
            const progress = Math.min(1, dy / threshold);
            if (!dragging || ready !== (progress === 1)) {
                ready = progress === 1;
                label.textContent = ready ? '놓으면 새로고침' : '아래로 당겨 새로고침';
            }
            dragging = true;
            if (layer) {
                const gap = Math.min(124, dy * pullScale);
                if (headerPull) indicator.style.setProperty('--pull-gap', gap + 'px');
                layer.classList.add('pulling', 'displaced');
                layer.style.setProperty('--rounding', (progress * progress * (3 - 2 * progress)).toFixed(3));
                layer.style.setProperty(
                    '--pull-distance',
                    'calc(' +
                        gap +
                        'px + ' +
                        progress +
                        ' * env(safe-area-inset-top,0px))'
                );
            }
            indicator.style.setProperty('--pull-progress', progress);
            if (headerPull && standalone) {
                const arc = Math.max(0, (progress - arcStart) / (1 - arcStart));
                indicator.style.setProperty('--arc-progress', arc);
            }
            if (!headerPull) {
                indicator.style.setProperty('--pull-y', progress * 32 - 12 + 'px');
                if (!progressRing) indicator.style.setProperty('--pull-turn', progress * 300 + 'deg');
            }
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
            if (headerPull) indicator.style.setProperty('--pull-gap', '76px');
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
    return true;
}

async function reloadPage() {
    await new Promise((resolve) => setTimeout(resolve, 180));
    location.reload();
}

function animateLoginPins(layer) {
    const pins = [...layer.children];
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const card = $('.login .card');
    const animations = new Map();
    const hidden = { opacity: 0, transform: 'scale(.86)' };
    const shown = { opacity: 0.55, transform: 'scale(1)' };
    let timer, previous, resizeTimer;

    function stop(pin) {
        const animation = animations.get(pin);
        if (!animation) return;
        animation.onfinish = null;
        animation.cancel();
        animations.delete(pin);
    }

    function fade(pin, frames, duration, delay, done) {
        const animation = pin.animate(frames, { duration, delay, easing: 'ease-in-out', fill: 'both' });
        animations.set(pin, animation);
        animation.onfinish = () => {
            stop(pin);
            done();
        };
    }

    function movePin(pin, pos, delay = 0, initial = false) {
        const interrupted = animations.has(pin);
        const current = interrupted ? getComputedStyle(pin) : null;
        const from = current ? { opacity: current.opacity, transform: current.transform } : shown;
        stop(pin);
        const animate = !initial && !reduced.matches && !document.hidden;
        function place() {
            pin.style.visibility = pos ? 'visible' : 'hidden';
            if (!pos) {
                pin.style.removeProperty('inset');
                schedule();
                return;
            }
            pin.style.inset = pos.inset;
            if (animate) fade(pin, [hidden, shown], 1100, 0, schedule);
        }
        if (animate && pin.style.inset) fade(pin, [from, hidden], 850, delay, place);
        else place();
    }

    function schedule() {
        clearTimeout(timer);
        if (document.hidden || reduced.matches || card.querySelector('input:focus')) return;
        if (!animations.size && !resizeTimer) timer = setTimeout(relocate, 5000 + Math.random() * 3000);
    }

    function fits(area, box, rect, occupied) {
        const { left, top, width, height } = rect;
        if (
            left < area.left + 7 ||
            top < area.top + 7 ||
            left + width > area.left + area.width - 7 ||
            top + height > area.top + area.height - 7
        )
            return false;
        if (
            left < box.right + 16 &&
            left + width > box.left - 16 &&
            top < box.bottom + 16 &&
            top + height > box.top - 16
        )
            return false;
        const gap = Math.min(76, area.width * 0.16);
        return occupied.every(
            (other) =>
                Math.hypot(other.left - left, other.top - top) >=
                Math.max(gap, Math.hypot(Math.max(width, other.width), Math.max(height, other.height)) + 4)
        );
    }

    function findPosition(area, box, size, occupied) {
        const { width, height } = size;
        if (area.width < width + 16 || area.height < height + 16) return;
        for (let attempt = 0; attempt < 180; attempt++) {
            const x = 8 + Math.random() * (area.width - width - 16);
            const y = 8 + Math.random() * (area.height - height - 16);
            const rect = { left: area.left + x, top: area.top + y, width, height };
            if (fits(area, box, rect, occupied)) {
                return { ...rect, inset: `${(100 * y) / area.height}% auto auto ${(100 * x) / area.width}%` };
            }
        }
    }

    function layoutPins() {
        resizeTimer = null;
        const initial = !layer.classList.contains('ready');
        const area = layer.getBoundingClientRect();
        const box = card.getBoundingClientRect();
        const occupied = [],
            unplaced = [];
        // Reserve existing positions first so a displaced pin cannot move its neighbors.
        for (const pin of pins) {
            const width = pin.offsetWidth,
                height = pin.offsetHeight;
            if (!width) {
                stop(pin);
                continue;
            }
            const rect = { left: area.left + pin.offsetLeft, top: area.top + pin.offsetTop, width, height };
            if (pin.style.inset && fits(area, box, rect, occupied)) {
                occupied.push(rect);
                if (animations.has(pin)) {
                    const style = getComputedStyle(pin);
                    const current = { opacity: style.opacity, transform: style.transform };
                    stop(pin);
                    if (!reduced.matches && !document.hidden) fade(pin, [current, shown], 500, 0, schedule);
                }
            } else unplaced.push({ pin, width, height });
        }
        unplaced.forEach((size, index) => {
            const pos = findPosition(area, box, size, occupied);
            if (pos) occupied.push(pos);
            movePin(size.pin, pos, index * 120, initial);
        });
        layer.classList.add('ready');
        schedule();
    }

    function relocate() {
        const area = layer.getBoundingClientRect();
        const box = card.getBoundingClientRect();
        const visible = pins
            .filter((pin) => pin.style.visibility !== 'hidden')
            .map((pin) => ({ pin, rect: pin.getBoundingClientRect() }))
            .filter(({ rect }) => rect.width > 0);
        const candidates = visible.filter(({ pin }) => pin !== previous || visible.length === 1);
        if (!candidates.length) return schedule();
        const { pin, rect } = candidates[Math.floor(Math.random() * candidates.length)];
        const pos = findPosition(
            area,
            box,
            rect,
            visible.map((item) => item.rect)
        );
        if (!pos) return schedule();
        previous = pin;
        movePin(pin, pos);
    }

    window.addEventListener('resize', () => {
        clearTimeout(timer);
        if (!resizeTimer) animations.forEach((animation) => animation.pause());
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(layoutPins, 250);
    });
    document.addEventListener('visibilitychange', schedule);
    card.addEventListener('focusin', schedule);
    card.addEventListener('focusout', schedule);
    reduced.addEventListener('change', () => {
        if (reduced.matches) animations.forEach((_, pin) => stop(pin));
        if (!resizeTimer) layoutPins();
    });
    layoutPins();
}

if ($('#login')) {
    animateLoginPins($('.login-pins'));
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
    // Lucian UX/UI Prompt #067 · MIT License (c) 2026 Seokwoooo
    const panels = $('.login-panels'), loginCard = $('#login-panel'), lock = $('#login-lock');
    let panelAnimations = [];
    function switchPanel(next, animate = true) {
        const previous = next === lock ? loginCard : lock;
        const startHeight = panels.offsetHeight;
        for (const animation of panelAnimations) animation.cancel();
        panelAnimations = [];
        previous.setAttribute('inert', '');
        next.removeAttribute('inert');
        next.hidden = false;
        if (!animate || previous.hidden || !panels.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
            previous.hidden = true;
            return;
        }
        const direction = next === lock ? 1 : -1;
        const easing = 'cubic-bezier(.22, 1, .36, 1)';
        const leave = previous.animate([
            { opacity: 1, transform: 'translateY(0)' },
            { opacity: 0, transform: 'translateY(' + (-10 * direction) + 'px)' },
        ], { duration: 130, easing: 'ease-out' });
        leave.onfinish = () => {
            if (previous.hasAttribute('inert')) previous.hidden = true;
        };
        const enter = next.animate([
            { opacity: 0, transform: 'translateY(' + (14 * direction) + 'px)' },
            { opacity: 1, transform: 'translateY(0)' },
        ], { delay: 80, duration: 240, easing, fill: 'backwards' });
        const resize = panels.animate([
            { height: startHeight + 'px' },
            { height: panels.offsetHeight + 'px' },
        ], { duration: 320, easing });
        panelAnimations = [leave, enter, resize];
    }
    const timer = $('.u067-time'), retry = $('#retry-login');
    const storageKey = 'tm.login.wait';
    let interval;
    for (const token of '00:00') {
        if (token === ':') {
            timer.append(':');
            continue;
        }
        const column = document.createElement('span');
        column.setAttribute('aria-hidden', 'true');
        for (let i = 0; i < 10; i++) {
            const digit = document.createElement('i');
            digit.textContent = i;
            column.append(digit);
        }
        timer.append(column);
    }
    function showWait({ until, duration, countLabel = '' }, animate = true) {
        clearInterval(interval);
        form.elements.password.value = '';
        form.elements.password.type = 'password';
        $('#reveal').setAttribute('aria-pressed', 'false');
        lock.classList.remove('is-open');
        retry.disabled = true;
        $('#lock-title').textContent = '로그인이 잠시 잠겼어요';
        $('#lock-message').textContent = '로그인에 실패했어요.' + countLabel + '\n잠금이 풀리면 다시 시도해 주세요.';
        switchPanel(lock, animate);
        $('#lock-title').focus({ preventScroll: true });
        $('#login-screen').scrollTop = 0;
        try { sessionStorage.setItem(storageKey, JSON.stringify({ until, duration, countLabel })); } catch {}
        let shown = -1;
        function tick() {
            const left = Math.max(0, until - Date.now());
            const seconds = Math.ceil(left / 1000);
            lock.style.setProperty('--remaining-offset', 100 - Math.min(100, left / duration * 100));
            if (seconds === shown) return;
            shown = seconds;
            const minutes = Math.floor(seconds / 60);
            const digits = String(minutes).padStart(2, '0') + String(seconds % 60).padStart(2, '0');
            Array.from(timer.children).forEach((column, i) => column.style.setProperty('--digit', digits[i]));
            timer.setAttribute('aria-label', '남은 시간 ' + minutes + '분 ' + seconds % 60 + '초');
            if (!seconds) {
                clearInterval(interval);
                lock.classList.add('is-open');
                retry.disabled = false;
                $('#lock-title').textContent = '다시 시도할 수 있어요';
                $('#lock-message').textContent = '아이디와 비밀번호를 확인하고\n다시 로그인해 주세요.';
                try { sessionStorage.removeItem(storageKey); } catch {}
            }
        }
        interval = setInterval(tick, 250);
        tick();
    }
    function returnToLogin(other) {
        clearInterval(interval);
        try { sessionStorage.removeItem(storageKey); } catch {}
        switchPanel(loginCard);
        if (other) form.elements.username.value = '';
        (form.elements.username.value ? form.elements.password : form.elements.username).focus();
    }
    retry.onclick = () => returnToLogin(false);
    $('#other-login').onclick = () => returnToLogin(true);
    try {
        const wait = JSON.parse(sessionStorage.getItem(storageKey));
        if (wait?.until > Date.now() && wait.duration > 0 && wait.until - Date.now() <= wait.duration)
            showWait(wait, false);
    } catch {}
    form.onsubmit = async (event) => {
        event.preventDefault();
        const btn = form.querySelector('.primary');
        if (btn.disabled || loginCard.hasAttribute('inert')) return;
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
            if (error.wait) return showWait(error.wait);
            $('[role=alert]').textContent = error.message;
            if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
                $('.card').animate(
                    [0, -6, 5, -3, 0].map((x) => ({ transform: 'translateX(' + x + 'px)' })),
                    250
                );
        }
    };
}
