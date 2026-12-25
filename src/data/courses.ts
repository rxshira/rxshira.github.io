export interface Course {
  code: string;
  name: string;
  department: string;
  graduate?: boolean;
  /** Not STEM: a smaller star on the star chart, where STEM classes are giants. */
  humanities?: boolean;
  /** Semester taken, e.g. "Fall 2026". */
  term?: string;
}
