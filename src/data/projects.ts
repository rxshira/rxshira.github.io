import type { EntryDisplay, Paper, Photo } from '../lib/entries';
export interface Project {
  /** Redesign display fields (short title, headline, constellation, facts, link label). */
  display?: EntryDisplay;
  id: string;
  title: string;
  subtitle: string;
  timeline: string;
  description: string;
  techStack: string[];
  links?: {
    github?: string;
    website?: string;
    video?: string;
  };
  bgColor?: string;
  textColor?: string;
  featured?: boolean;
  hasImage?: boolean;
  /** Older single image (file name in public/images or a data URL); superseded by `photos`. */
  imagePath?: string;
  /** Photos shown in the detail panel, in order. */
  photos?: Photo[];
  /** Papers, posters, slides: uploaded PDFs or links. */
  papers?: Paper[];
  stats?: {
    maxAltitude: { ft: number; m: number };
    maxVelocity: { mph: number; mps: number };
    maxG: number;
    motor: string;
  };
  certification?: string;
  features?: string[];
  collaborator?: string;
  impact?: string;
  role?: string;
  achievement?: string;
}
