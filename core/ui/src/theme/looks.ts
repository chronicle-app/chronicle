import { useSyncExternalStore } from 'react';

/** The themes in looks.css, by name, and which one is on. */
export const LOOKS = [
  { id: 'paper', label: 'Paper' },
  { id: 'almanac', label: 'Almanac' },
  { id: 'console', label: 'Console' },
  { id: 'poster', label: 'Poster' },
  { id: 'bloom', label: 'Bloom' },
  { id: 'modernist', label: 'Modernist' },
] as const;
export type Look = (typeof LOOKS)[number]['id'];

const KEPT = 'chronicle-look';
const root = document.documentElement;
const isLook = (id: string | null | undefined): id is Look => LOOKS.some(look => look.id === id);

const current = (): Look => (isLook(root.dataset.look) ? root.dataset.look : 'paper');

export function setLook(look: Look) {
  root.dataset.look = look;
  localStorage.setItem(KEPT, look);
  // What core/design says when its own themes change, so a canvas listens for one thing.
  document.dispatchEvent(new CustomEvent('chronicle-theme'));
}

const kept = localStorage.getItem(KEPT);
root.dataset.look = isLook(kept) ? kept : 'paper';

const listen = (changed: () => void) => {
  document.addEventListener('chronicle-theme', changed);
  return () => document.removeEventListener('chronicle-theme', changed);
};
export const useLook = () => useSyncExternalStore(listen, current);
