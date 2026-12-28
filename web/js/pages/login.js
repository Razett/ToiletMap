import { $, enablePullRefresh, reloadPage } from '../core/common.js';
import { login } from '../core/api/service.js';

// 로그인 배경 · 지도 핀이 서로 겹치지 않도록 배치하고 순차적으로 다시 표시한다.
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
        // 창 크기가 바뀌면 유지할 위치를 먼저 확보해 이동하는 핀이 주변 핀을 밀어내지 않도록 한다.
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
    // iOS에서 키보드가 화면을 밀어 올릴 때 실제로 보이는 영역에 로그인 폼을 맞춘다.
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
    // 비밀번호 보기 버튼으로 입력값을 표시하거나 숨긴다.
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
    // 로그인 제출 · 인증 결과에 따라 지도로 이동하거나 입력 오류를 안내한다.
    form.onsubmit = async (event) => {
        event.preventDefault();
        const btn = form.querySelector('.primary');
        if (btn.disabled || loginCard.hasAttribute('inert')) return;
        btn.disabled = true;
        btn.textContent = '로그인 중…';
        $('[role=alert]').textContent = '';
        try {
            await login({ username: form.elements.username.value, password: form.elements.password.value });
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
