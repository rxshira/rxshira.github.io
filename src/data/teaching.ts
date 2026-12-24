import type { EntryDisplay } from '../lib/entries';
export interface Teaching {
  /** Redesign display fields (short title, headline, constellation, facts, link label). */
  display?: EntryDisplay;
  id: string;
  title: string;
  role: string;
  organization: string;
  timeline: string;
  description: string;
}
