import type { EntryDisplay, Photo } from '../lib/entries';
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

export const projects: Project[] = [
  {
    id: 'avltrees',
    title: 'Mechanizing AVL Trees',
    subtitle: 'Mechanizing AVL Trees in Decalf',
    timeline: 'Current',
    description: `My research focuses on mechanized verification of AVL trees within the decalf (Directed Effectful Cost-Aware Logical Framework) system. I'm formalizing the "Join-based" algorithmic framework developed by Blelloch, Sun, and Ferizovic, which shifts verification from monolithic insertion routines to a modular join(L, k, R) primitive—the constructive building block for efficient parallel set operations.`,
    techStack: ['Decalf', 'Type Theory', 'Formal Verification', 'AVL Trees'],
    bgColor: 'magenta',
    textColor: 'white',
    hasImage: false,
    collaborator: 'with Prof. Robert Harper + Runming Li'
  },
  {
    id: 'carpool',
    title: 'IBM Intern Carpool Matcher',
    subtitle: 'Route-aware carpool matching for IBM interns',
    timeline: 'May 2026',
    description: `A full-stack carpool platform for IBM interns and new grads commuting to the San Jose campus. A route-aware algorithm pairs drivers with riders whose pickups add minimal detour—respecting each person's detour tolerance and seat count—using traffic-aware Google Directions routing plus a proximity pre-filter to cut API cost. Built around a real-time map dashboard with bidirectional map/roster sync, an offer-letter verification workflow with admin approvals and a 3-strike lockout, auto-forming carpools from ride requests, and secure email notifications via an authenticated Firebase Cloud Function.`,
    techStack: ['React', 'TypeScript', 'Firebase', 'Leaflet', 'OpenStreetMap', 'Firestore', 'Cloud Functions'],
    links: {
      website: 'https://rxshira.github.io/carpool'
    },
    bgColor: 'yellow',
    textColor: 'magenta',
    hasImage: false,
    role: 'Solo full-stack build'
  },
  {
    id: 'specml',
    title: 'SpecML',
    subtitle: 'Type-safe OCaml pipeline for NASA VIMS data',
    timeline: 'May 2025 - Present',
    description: `A provably-correct OCaml pipeline for mapping planetary surface chemical compositions from NASA Cassini's VIMS hyperspectral imagery. Uses type-theoretic abstractions and the Rocq (Coq) proof assistant for formal verification.`,
    techStack: ['OCaml', 'Seq', 'Rocq/Coq', 'Git'],
    links: {
      github: 'https://github.com/rxshira/SpecML'
    },
    bgColor: 'cream',
    textColor: 'orange',
    hasImage: false,
    collaborator: 'with Prof. Robert Harper'
  },
  {
    id: 'robograder',
    title: 'Robo-Grader',
    subtitle: 'Automated robot path grading system',
    timeline: 'October 2024 - December 2024',
    description: 'I made a robot auto-grader that takes a video of a robot moving and compares it to an inputted "correct" path. Built with CMU Graphics—automates evaluation with fast, reproducible feedback.',
    techStack: ['Python', 'CMU Graphics', 'MoviePy', 'Pillow'],
    links: {
      github: 'https://github.com/rxshira/Robo-Grader'
    },
    bgColor: 'magenta',
    textColor: 'white',
    hasImage: false,
    impact: 'Replaces manual grading with fast, reproducible feedback.'
  },
  {
    id: 'ligo',
    title: 'Laser Mode Matching Simulation',
    subtitle: 'LIGO @ Caltech',
    timeline: 'August 2023 - April 2024',
    description: 'Developed Python simulation tool for the Laser Interferometer Gravitational-Wave Observatory (Nobel Prize in Physics, 2017) to optimize mode matching—maximizing laser power transfer. Achievement: Improved optical efficiency from ~30% to ~90% in 40m prototype.',
    techStack: ['Python', 'NumPy', 'Matplotlib'],
    bgColor: 'cream',
    textColor: 'black',
    hasImage: true,
    imagePath: 'ligo.JPG',
    role: 'Research Intern',
    achievement: 'Improved optical efficiency from ~30% to ~90% in 40m prototype'
  },
  {
    id: 'asteria1',
    title: 'Asteria 1',
    subtitle: 'I built a Level 1 - High Power Rocket.',
    timeline: 'October 2023 to May 2024',
    description: 'A high-power rocket reaching 1400ft altitude with custom avionics and recovery systems.',
    techStack: ['Rocketry', 'Electronics', 'Engineering'],
    links: {
      video: 'https://www.youtube.com/watch?v=U4lhcouNYFA'
    },
    imagePath: 'rocketcollage.png',
    bgColor: 'yellow',
    textColor: 'magenta',
    featured: true,
    hasImage: true,
    stats: {
      maxAltitude: { ft: 1400, m: 426.72 },
      maxVelocity: { mph: 237, mps: 105.95 },
      maxG: 11.3,
      motor: 'Cesaroni H90 (38mm)'
    },
    certification: 'NAR Level 1 Certified - May 2024'
  }
];