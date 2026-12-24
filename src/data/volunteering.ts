import type { EntryDisplay } from '../lib/entries';
export interface Volunteering {
  /** Redesign display fields (short title, headline, constellation, facts, link label). */
  display?: EntryDisplay;
  id: string;
  title: string;
  organization: string;
  timeline: string;
  description: string;
  role?: string;
  link?: string;
  achievements?: string[];
}
