export interface Course {
  code: string;
  name: string;
  department: string;
  graduate?: boolean;
  /** Shown among the giants on the star chart. */
  humanities?: boolean;
  /** Semester taken, e.g. "Fall 2026". */
  term?: string;
}
