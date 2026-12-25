import { useSyncExternalStore } from 'react';

/**
 * Whether the site holds still: because the device asks for reduced motion, or because the
 * visitor pressed "Remove animations" (remembered in this browser). While it does, <html>
 * has the class "calm", which site.css uses to stop every transition.
 */
const KEY = 'calm';
const device = matchMedia('(prefers-reduced-motion: reduce)');
const listeners = new Set<() => void>();
let chosen = false;
try { chosen = localStorage.getItem(KEY) === '1'; } catch { /* storage blocked: just not remembered */ }

export const reducedMotion = () => chosen || device.matches;

const tell = () => {
  document.documentElement.classList.toggle('calm', reducedMotion());
  listeners.forEach((f) => f());
};
tell();
device.addEventListener('change', tell);

export const setCalm = (on: boolean) => {
  chosen = on;
  try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* as above */ }
  tell();
};

const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const useCalm = () => useSyncExternalStore(subscribe, reducedMotion);
/** The device's own setting, which the button can't override. */
export const useDeviceCalm = () => useSyncExternalStore(subscribe, () => device.matches);
