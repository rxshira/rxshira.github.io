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

// Built-in fallback, shown only until (or if) the database content loads.
export const teaching: Teaching[] = [
  {
    id: 'fp-ta-2025',
    title: 'Principles of Functional Programming',
    role: 'Teaching Assistant',
    organization: 'CMU School of Computer Science (15-150)',
    timeline: 'May 2025 - August 2025, January 2026 - Present',
    description: 'Teaching assistant for 15-150 Principles of Functional Programming, helping students learn Standard ML and functional programming concepts. Lead recitations, grade assignments, and provide one-on-one support to students.'
  },
  {
    id: 'hype-types-2026',
    title: 'Hype for Types',
    role: 'Instructor',
    organization: 'CMU Student College (98-317)',
    timeline: 'January 2026 - Present',
    description: 'Instructing a student-taught course on type theory, covering dependent types, proof assistants, and formal verification. Designed curriculum and teach weekly lectures to undergraduate students interested in advanced type systems.'
  }
];
