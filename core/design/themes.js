// The themes in themes.css, and helpers to pick one. Colours live only in
// themes.css; this file knows the names.

export const THEMES = [
  { id: 'slate', label: 'Slate' },
  { id: 'charcoal', label: 'Charcoal' },
  { id: 'oxide', label: 'Oxide' },
  { id: 'olive', label: 'Olive' },
  { id: 'umber', label: 'Umber' },
  { id: 'walnut', label: 'Walnut' },
  { id: 'tobacco', label: 'Tobacco' },
  { id: 'moss', label: 'Moss' },
  { id: 'spruce', label: 'Spruce' },
  { id: 'petrol', label: 'Petrol' },
];

export const DEFAULT_THEME = 'slate';

const STORAGE_KEY = 'chronicle-theme';
const ATTRIBUTE = 'data-chronicle-theme';

const isTheme = id => THEMES.some(theme => theme.id === id);

/** The theme on the page now. */
export function currentTheme() {
  const id = document.documentElement.getAttribute(ATTRIBUTE);
  return isTheme(id) ? id : DEFAULT_THEME;
}

/** Switch to a theme and remember it. Unknown names are ignored. */
export function setTheme(id) {
  if (!isTheme(id)) return;
  document.documentElement.setAttribute(ATTRIBUTE, id);
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Storage can be unavailable, as in some private windows.
  }
  document.dispatchEvent(new CustomEvent('chronicle-theme', { detail: id }));
}

/**
 * A script to inline in <head>, before any CSS paints, so a remembered theme
 * or a ?theme= link applies without a flash of the default.
 */
export const themeScript = `(function(){try{var a='${ATTRIBUTE}',k='${STORAGE_KEY}',ok=${JSON.stringify(
  THEMES.map(theme => theme.id)
)},q=new URLSearchParams(location.search).get('theme'),t=ok.indexOf(q)>-1?q:localStorage.getItem(k);if(ok.indexOf(t)>-1){document.documentElement.setAttribute(a,t);localStorage.setItem(k,t);}}catch(e){}})();`;
