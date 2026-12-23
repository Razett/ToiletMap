const systemTheme = matchMedia('(prefers-color-scheme: dark)');
function applyTheme(mode) {
    const dark = mode ? mode === 'dark' : systemTheme.matches;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]').content = dark ? '#242424' : '#f4f6fa';
    document.querySelector('.theme')?.setAttribute('aria-checked', String(dark));
}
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
