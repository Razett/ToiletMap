export const $ = (selector) => document.querySelector(selector);

export function element(tag, content, name) {
    const node = document.createElement(tag);
    node.textContent = content;
    if (name) node.className = name;
    return node;
}

// 지도 SDK가 인증 오류를 알릴 수 있도록 SDK 실행 전에 콜백을 등록한다.
if (typeof document !== 'undefined') {
    restoreTheme();
    const standaloneMode = matchMedia('(display-mode: standalone)');
    // 지도 SDK가 컨테이너 크기를 측정하기 전에 홈 화면 실행 모드의 높이를 적용한다.
    if (navigator.standalone || standaloneMode.matches) document.documentElement.classList.add('standalone');

    // 모달이 열릴 때 이전 입력창의 키보드 포커스 표시가 옮겨 붙는 것을 막는다.
    document.addEventListener('pointerdown', (event) => {
        const touch = event.pointerType === 'touch' || event.pointerType === 'pen';
        document.documentElement.classList.toggle('touch-input', touch);
        document.documentElement.classList.toggle('pointer-focus', touch || standaloneMode.matches || !!navigator.standalone);
    }, true);
    // 마우스와 터치를 함께 지원하는 기기에서는 터치 후에도 마우스 호버 조건이 유지될 수 있다.
    document.addEventListener('pointerover', (event) => {
        if (event.pointerType === 'mouse') document.documentElement.classList.remove('touch-input');
    }, true);
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Tab') document.documentElement.classList.remove('touch-input');
        if (event.key === 'Tab' || event.key.startsWith('Arrow') || event.key === 'Enter' || event.key === ' ')
            document.documentElement.classList.remove('pointer-focus');
    }, true);
    if ($('#map'))
        window.navermap_authFailure = () => {
            $('#map').hidden = true;
            $('#map-error').hidden = false;
        };
    // Lucian UX/UI Prompt 219 · MIT © 2026 Seokwoooo
    let themeTransition, glassTimer;
    const root = document.documentElement;
    function revealGlass() {
        root.classList.remove('glass-paused');
        clearTimeout(glassTimer);
        glassTimer = setTimeout(() => root.classList.remove('glass-enter'), 360);
    }
    $('.theme')?.addEventListener('click', (event) => {
        const button = event.currentTarget;
        const change = () => {
            const mode = button.dataset.next;
            clearTimeout(glassTimer);
            root.classList.remove('glass-enter', 'glass-paused');
            root.classList.add('theme-changing');
            if (mode.endsWith('-glass') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
                root.classList.add('glass-enter', 'glass-paused');
            }
            try {
                applyTheme(mode);
                // 새 테마의 스타일을 확정한 후 개별 컨트롤의 전환을 복원한다.
                void root.offsetWidth;
            } finally {
                root.classList.remove('theme-changing');
            }
            try {
                localStorage.setItem('theme', mode);
            } catch {}
        };
        if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
            change();
            revealGlass();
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
        const current = themeTransition;
        const finish = () => {
            if (themeTransition === current) revealGlass();
        };
        current.finished.then(finish, finish);
    });
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/serviceworker.js').catch(console.warn);
    window.addEventListener('pageshow', (event) => {
        if (event.persisted) location.reload();
    });
}

export function enablePullRefresh(scroller, refresh, fullPage = false) {
    const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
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
                // 당김 기준점에서 진행 표시 원의 중심을 안전 영역 아래로 드러난 공간의 가운데에 맞춘다.
                // 원의 위쪽이 안전 영역을 벗어난 뒤부터 그린다.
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

export async function reloadPage() {
    await new Promise((resolve) => setTimeout(resolve, 180));
    location.reload();
}
