// A small floating theme picker, and Shift+T to cycle through the themes.
// It brings its own styles, so it works on any site that loads themes.css.

import { THEMES, currentTheme, setTheme } from './themes.js';

const STYLE = `
.ch-switcher{position:fixed;left:16px;bottom:16px;z-index:2147483000;display:flex;align-items:center;gap:4px;padding:5px;border-radius:999px;background:rgb(255 255 255 / .92);box-shadow:0 0 0 1px rgb(0 0 0 / .1),0 10px 30px -10px rgb(0 0 0 / .35);backdrop-filter:blur(10px);font:500 12px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#2a211f}
.ch-switcher button{display:flex;align-items:center;gap:6px;padding:6px 9px 6px 6px;border:0;border-radius:999px;background:none;color:inherit;font:inherit;cursor:pointer}
.ch-switcher button:hover{background:rgb(0 0 0 / .06)}
.ch-switcher button[aria-pressed='true']{background:#2a211f;color:#fff}
.ch-switcher i{width:14px;height:14px;border-radius:50%;background:linear-gradient(135deg,var(--ch-ground) 55%,var(--ch-accent) 55%);box-shadow:inset 0 0 0 1px rgb(255 255 255 / .2)}
.ch-switcher kbd{margin:0 4px 0 6px;font:inherit;opacity:.5}
@media (max-width:600px){.ch-switcher span{display:none}}
`;

/**
 * Show the picker. Returns a function that removes it again. Each swatch
 * carries its theme's attribute, so it shows that theme's colours from
 * themes.css without repeating them here.
 */
export function mountThemeSwitcher() {
  const style = document.createElement('style');
  style.textContent = STYLE;
  const root = document.createElement('div');
  root.className = 'ch-switcher';
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', 'Theme');

  const buttons = THEMES.map(theme => {
    const button = document.createElement('button');
    button.type = 'button';
    button.title = `${theme.label} theme`;
    button.innerHTML = `<i data-chronicle-theme="${theme.id}"></i><span>${theme.label}</span>`;
    button.addEventListener('click', () => setTheme(theme.id));
    root.append(button);
    return button;
  });
  const hint = document.createElement('kbd');
  hint.textContent = '⇧T';
  hint.title = 'Shift+T cycles themes';
  root.append(hint);

  const sync = () => {
    const id = currentTheme();
    buttons.forEach((button, i) =>
      button.setAttribute('aria-pressed', String(THEMES[i].id === id))
    );
  };
  const onKey = event => {
    const target = event.target;
    const typing =
      target instanceof HTMLElement &&
      (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
    if (
      typing ||
      !event.shiftKey ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.key !== 'T'
    )
      return;
    const i = THEMES.findIndex(theme => theme.id === currentTheme());
    setTheme(THEMES[(i + 1) % THEMES.length].id);
  };

  document.head.append(style);
  document.body.append(root);
  document.addEventListener('chronicle-theme', sync);
  document.addEventListener('keydown', onKey);
  sync();

  return () => {
    root.remove();
    style.remove();
    document.removeEventListener('chronicle-theme', sync);
    document.removeEventListener('keydown', onKey);
  };
}

/**
 * Whether to show the picker: always in development, and in production when
 * the URL has ?themes, which is then remembered until ?themes=off.
 */
export function wantsThemeSwitcher(isDevelopment = false) {
  try {
    const param = new URLSearchParams(location.search).get('themes');
    if (param === 'off') localStorage.removeItem('chronicle-themes');
    else if (param !== null) localStorage.setItem('chronicle-themes', '1');
    return isDevelopment || localStorage.getItem('chronicle-themes') === '1';
  } catch {
    return isDevelopment;
  }
}
