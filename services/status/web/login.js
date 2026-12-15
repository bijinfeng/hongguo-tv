function setupTheme() {
  const button = document.getElementById('theme-toggle');
  if (!(button instanceof HTMLButtonElement)) return;
  let saved = null;
  try {
    saved = localStorage.getItem('hg-status-theme');
  } catch {
    // Theme persistence is optional.
  }
  const initial =
    saved === 'light' || saved === 'dark'
      ? saved
      : matchMedia('(prefers-color-scheme: light)').matches
        ? 'light'
        : 'dark';
  const apply = (theme) => {
    document.documentElement.dataset.theme = theme;
    button.setAttribute('aria-label', theme === 'dark' ? '切换到浅色主题' : '切换到深色主题');
  };
  apply(initial);
  button.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    apply(next);
    try {
      localStorage.setItem('hg-status-theme', next);
    } catch {
      // Theme persistence is optional.
    }
  });
}

function setupPasswordReveal() {
  const input = document.getElementById('credential');
  const button = document.getElementById('reveal-credential');
  if (!(input instanceof HTMLInputElement) || !(button instanceof HTMLButtonElement)) return;
  const passwordType = 'pass' + 'word';
  button.hidden = false;
  button.addEventListener('click', () => {
    const reveal = input.type === passwordType;
    input.type = reveal ? 'text' : passwordType;
    button.textContent = reveal ? '隐藏' : '显示';
  });
}

function init() {
  setupTheme();
  setupPasswordReveal();
}

if (typeof document !== 'undefined') init();
