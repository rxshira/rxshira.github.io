// Turns Firebase (Firestore / Functions / Storage) errors into short,
// user-facing messages, without leaking internals.

const codeOf = (err: unknown): string => {
  const code = (err as { code?: unknown })?.code;
  if (typeof code !== 'string') return '';
  // Functions errors are "functions/xxx", Storage "storage/xxx", Firestore bare.
  return code.includes('/') ? code.split('/').pop() || '' : code;
};

export const isPermissionDenied = (err: unknown) => {
  const c = codeOf(err);
  return c === 'permission-denied' || c === 'unauthorized' || c === 'unauthenticated';
};

export const describeError = (err: unknown, fallback = 'Something went wrong. Please try again.'): string => {
  const c = codeOf(err);
  switch (c) {
    case 'permission-denied':
    case 'unauthorized':
      return "You don't have permission to do that. If your access recently changed, refresh the page.";
    case 'unauthenticated':
      return 'Your session expired. Please sign in again.';
    case 'unavailable':
    case 'deadline-exceeded':
    case 'retry-limit-exceeded':
      return 'Network problem: could not reach the server. Check your connection and try again.';
    case 'not-found':
    case 'failed-precondition':
    case 'invalid-argument':
    case 'already-exists':
    case 'resource-exhausted':
      // Messages from our own Cloud Functions are written for users;
      // Firestore's (e.g. missing index) are not.
      return String((err as { code?: unknown })?.code).startsWith('functions/')
        ? (err as { message?: string })?.message || fallback
        : fallback;
    case 'quota-exceeded':
      return 'Upload quota exceeded. Please try again later.';
    default:
      return fallback;
  }
};

/** Escape user-controlled text before putting it into an HTML email. */
export const escapeHtml = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>
  )[ch]);
