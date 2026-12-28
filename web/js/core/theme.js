const systemTheme = matchMedia('(prefers-color-scheme: dark)');
const themeModes = ['light', 'dark', 'light-glass', 'dark-glass'];
const themeNames = ['라이트', '다크', '라이트 유리', '다크 유리'];

// 테마 전환 · 선택한 모드를 화면에 적용한다.
function applyTheme(mode) {
    if (!themeModes.includes(mode)) mode = systemTheme.matches ? 'dark' : 'light';
    const root = document.documentElement;
    const dark = mode.startsWith('dark');
    root.dataset.theme = dark ? 'dark' : 'light';
    root.toggleAttribute('data-glass', mode.endsWith('-glass'));
    document.querySelector('meta[name="theme-color"]').content = dark ? '#19191a' : '#f4f6fa';

    const button = document.querySelector('.theme');
    if (!button) return;
    const current = themeModes.indexOf(mode);
    const next = (current + 1) % themeModes.length;
    button.dataset.next = themeModes[next];
    button.title = themeNames[next] + ' 모드로 전환';
    button.setAttribute('aria-label', button.title + ' (현재 ' + themeNames[current] + ')');
    for (const icon of button.querySelectorAll('[data-icon]')) {
        icon.toggleAttribute('hidden', icon.dataset.icon !== mode);
    }
}
// 페이지를 열 때 저장한 테마를 복원한다.
function restoreTheme() {
    let mode;
    try {
        mode = localStorage.getItem('theme');
    } catch {}
    applyTheme(mode);
}
restoreTheme();
systemTheme.addEventListener('change', restoreTheme);
window.addEventListener('storage', restoreTheme);
