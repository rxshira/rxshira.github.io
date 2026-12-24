import type { EntryDisplay } from '../lib/entries';
export interface Award {
  /** Redesign display fields (short title, headline, constellation, facts, link label). */
  display?: EntryDisplay;
  /** Present on awards added after Dec 2026; older ones are identified by title. */
  id?: string;
  title: string;
  date: string;
  description: string;
}
