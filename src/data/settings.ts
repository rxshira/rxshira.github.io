export interface SiteSettings {
  name: string;
  headline1: string;
  headline2: string;
  linkedin: string;
  xcom: string;
  emails: string[];
  lastUpdated: string;
  spotifyLink: string;
  primaryColor: string;
  colorHistory?: string[];
  heroImage?: string;
  aboutImage?: string;
  aboutMarkdown?: string;
  /** About page links. meta/body/sky/linkLabel are redesign extras (see src/lib/entries.ts AboutLink). */
  aboutLinks?: { label: string; url: string; meta?: string; body?: string; sky?: string; linkLabel?: string }[];
  /** One-line tagline under the name in the redesign header. */
  tagline?: string;
  /** GitHub profile URL for the header nav. */
  github?: string;
  musicCaption?: string;
}

// Built-in fallback, shown only until (or if) the database content loads. Any field
// missing from the stored settings is also filled in from here for display.
export const settings: SiteSettings = {
  name: 'Shira Rubin',
  headline1: 'Computer Science @ Carnegie Mellon University',
  headline2: 'Programming Languages · Space · People',
  linkedin: 'https://linkedin.com/in/rxshira',
  xcom: 'https://x.com/rxshira',
  emails: ['shirar@andrew.cmu.edu', 'rxshira@gmail.com'],
  lastUpdated: 'February 2026',
  spotifyLink: 'https://open.spotify.com/embed/playlist/1QrBzW0CNaNv4LSm3EGhPP?utm_source=generator',
  primaryColor: '#ff006e',
  colorHistory: ['#ff006e', '#7000ff', '#0066ff', '#00ffcc', '#ffcc00'],
  aboutMarkdown: '',
  aboutLinks: [],
  musicCaption: ''
};
