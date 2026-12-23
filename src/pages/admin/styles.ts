// Class strings for the admin, in the redesign's language (see tailwind tokens).
// Inputs follow the design's search field (.find): panel fill, edge border, ink focus ring.
// text-base (16px) on inputs stops iOS from zooming in on focus.

export const input =
  'block w-full min-h-[44px] rounded-lg border border-edge bg-panel px-3.5 py-2 text-base text-ink ' +
  'placeholder:text-muted placeholder:opacity-100 outline-none transition-colors ' +
  'focus:border-ink focus:ring-1 focus:ring-ink disabled:opacity-50';

export const textarea = `${input} leading-relaxed resize-y`;

export const labelText = 'text-[15px] text-soft';
export const hint = 'text-[14px] leading-snug text-muted';

const btn =
  'inline-flex items-center justify-center gap-2 min-h-[44px] rounded-lg px-4 text-[16px] font-medium ' +
  'transition-colors disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 ' +
  'focus-visible:outline-offset-2 focus-visible:outline-ink';

/** Filled ink button: the main action on a screen. */
export const btnPrimary = `${btn} bg-ink text-night hover:bg-white`;
/** Outlined button. */
export const btnSecondary = `${btn} border border-edge text-ink hover:border-ink`;
/** Text button with the design's link underline. */
export const btnLink =
  'inline-flex items-center gap-1.5 min-h-[44px] text-ink underline decoration-edge underline-offset-[0.2em] ' +
  'hover:decoration-ink transition-colors disabled:opacity-40';
/** Square icon button. */
export const btnIcon =
  'inline-flex items-center justify-center w-11 h-11 rounded-lg text-soft hover:text-ink hover:bg-white/5 ' +
  'transition-colors disabled:opacity-25 disabled:hover:bg-transparent';
export const danger = 'text-[#E58C8C] hover:text-[#F3B0B0]';

/** A list row (one entry). */
export const row = 'flex items-center gap-2 border-b border-line py-2 min-h-[64px]';
