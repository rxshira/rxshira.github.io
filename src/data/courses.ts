export interface Course {
  code: string;
  name: string;
  department: string;
  graduate?: boolean;
  /** Semester taken, e.g. "Fall 2026". */
  term?: string;
}
