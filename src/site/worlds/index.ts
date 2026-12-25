import type { CreateWorld } from './world';

/** The versions of the sky being tried out. Keep one, then delete the others and the switcher in SkyHome. */
export const WORLDS: Record<string, { name: string; load: () => Promise<{ default: CreateWorld }> }> = {
  hillside: { name: 'Hillside', load: () => import('./hillside') },
  spiral: { name: 'Spiral galaxy', load: () => import('./spiral') },
  deepfield: { name: 'Deep field', load: () => import('./deepfield') },
};
