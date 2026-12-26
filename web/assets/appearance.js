(() => {
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: light)');
  const key = 'portfolio-theme';

  function applyTheme(value) {
    root.dataset.theme = value === 'dark' || value === 'light'
      ? value : system.matches ? 'light' : 'dark';
    const color = document.querySelector('meta[name="theme-color"]');
    if (color) color.content = root.dataset.theme === 'light' ? '#f7f9fc' : '#0b0d19';
    const toggle = document.getElementById('theme-switch');
    if (toggle) toggle.setAttribute('aria-checked', String(root.dataset.theme === 'light'));
  }

  function restoreTheme() {
    let value;
    try { value = localStorage.getItem(key); } catch {}
    applyTheme(value);
  }

  restoreTheme();
  system.addEventListener('change', restoreTheme);
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) applyTheme(event.newValue);
  });
  window.addEventListener('pageshow', event => { if (event.persisted) restoreTheme(); });
  document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.getElementById('theme-switch');
    toggle.hidden = false;
    applyTheme(root.dataset.theme);
    toggle.addEventListener('click', () => {
      const next = root.dataset.theme === 'light' ? 'dark' : 'light';
      applyTheme(next);
      try { localStorage.setItem(key, next); } catch {}
    });
  });
})();
