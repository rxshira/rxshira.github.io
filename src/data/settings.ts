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
  /** Education: the degree, e.g. "B.S. in Computer Science", and where. */
  degree?: string;
  school?: string;
  /** Set once the admin has saved the degree and semesters from the transcript. */
  educationSaved?: boolean;
  /** Set once the admin has saved the formerly built-in content to the database. */
  builtInsSaved?: boolean;
}
