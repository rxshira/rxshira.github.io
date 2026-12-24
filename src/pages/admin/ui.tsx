import { useState, type ReactNode } from 'react';
import { ChevronUp, ChevronDown, AlertTriangle } from 'lucide-react';
import { btnIcon, hint, labelText } from './styles';

/** The design's four-point star. */
export const StarIcon = ({ className = 'w-5 h-5' }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 0L13.5 12L12 24L10.5 12ZM0 12L12 10.5L24 12L12 13.5Z" />
    <circle cx="12" cy="12" r="2.5" />
  </svg>
);

/** Star toggle for "featured". Bright and larger when on, dim when off. */
export const StarToggle = ({ on, onClick, label, disabled }: { on: boolean; onClick: () => void; label: string; disabled?: boolean }) => (
  <button type="button" onClick={onClick} disabled={disabled} aria-pressed={on} aria-label={label} title={label}
    className={`${btnIcon} ${on ? 'text-ink' : 'text-dim'}`}>
    <StarIcon className={`transition-transform ${on ? 'w-6 h-6' : 'w-5 h-5'}`} />
  </button>
);

export const Field = ({ name, note, children }: { name: string; note?: ReactNode; children: ReactNode }) => (
  <label className="block space-y-1.5">
    <span className={labelText}>{name}</span>
    {children}
    {note && <span className={`block ${hint}`}>{note}</span>}
  </label>
);

export const ReorderControls = ({ index, total, onMove, what = 'entry' }: {
  index: number; total: number; onMove: (from: number, to: number) => void; what?: string;
}) => (
  <div className="flex flex-col -my-1 shrink-0">
    <button type="button" aria-label={`Move ${what} up`} disabled={index === 0}
      onClick={(e) => { e.stopPropagation(); onMove(index, index - 1); }}
      className={`${btnIcon} h-8`}><ChevronUp className="w-4 h-4" /></button>
    <button type="button" aria-label={`Move ${what} down`} disabled={index === total - 1}
      onClick={(e) => { e.stopPropagation(); onMove(index, index + 1); }}
      className={`${btnIcon} h-8`}><ChevronDown className="w-4 h-4" /></button>
  </div>
);

const TONES = {
  warn: 'border-[#C9A452] text-[#E9D29A]',
  error: 'border-[#D07070] text-[#F0B4B4]',
  info: 'border-edge text-soft',
};

export const Banner = ({ tone = 'warn', children, actions }: { tone?: keyof typeof TONES; children: ReactNode; actions?: ReactNode }) => (
  <div role={tone === 'info' ? undefined : 'alert'}
    className={`flex flex-col sm:flex-row sm:items-center gap-3 rounded-lg border bg-panel px-4 py-3 text-[15px] leading-snug ${TONES[tone]}`}>
    <div className="flex items-start gap-3 flex-1">
      <AlertTriangle className="w-5 h-5 shrink-0 mt-px" aria-hidden="true" />
      <div className="flex-1">{children}</div>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-8 sm:pl-0">{actions}</div>}
  </div>
);

export const EditorBanner = ({ changed, deleted }: { changed: boolean; deleted: boolean }) => {
  if (!changed && !deleted) return null;
  return (
    <Banner>
      {deleted
        ? 'This entry was deleted in another tab or device while you were editing it. Saving will fail; copy anything you need, or cancel.'
        : "This entry was changed in another tab or device since you opened it. If you save, you'll be asked whether to overwrite that change."}
    </Banner>
  );
};

/** Page heading for a tab. */
export const PageHead = ({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) => (
  <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 mb-6">
    <div className="min-w-0 max-w-2xl">
      <h1 className="text-[30px] sm:text-[34px] font-medium leading-tight tracking-[-0.03em] text-ink">{title}</h1>
      {children && <div className="mt-2 text-[16px] leading-relaxed text-soft">{children}</div>}
    </div>
    {action}
  </header>
);

/** A titled group inside an editor, separated by a rule like the site's topic groups. */
export const Section = ({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) => (
  <section className="border-t border-line pt-5 space-y-5">
    <div>
      <h2 className="text-[22px] font-semibold leading-tight tracking-[-0.025em] text-white">{title}</h2>
      {note && <p className={`mt-1 ${hint}`}>{note}</p>}
    </div>
    {children}
  </section>
);

export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="border-t border-line py-10 text-center text-[16px] text-muted">{children}</p>
);

const splitList = (text: string) => text.split(',').map((s) => s.trim()).filter(Boolean);

/**
 * A comma-separated list in one text box. Keeps what is typed (so a trailing comma or
 * space isn't eaten mid-typing) and reports the parsed list.
 */
export const ListInput = ({ value, onChange, className, ...rest }: {
  value: string[]; onChange: (list: string[]) => void; className?: string; placeholder?: string; 'aria-label'?: string;
}) => {
  const [text, setText] = useState(() => value.join(', '));
  // Follow outside changes (discard, a different entry) without fighting the typing.
  const shown = splitList(text).join('\u0000') === value.join('\u0000') ? text : value.join(', ');
  return (
    <input {...rest} className={className} value={shown}
      onChange={(e) => { setText(e.target.value); onChange(splitList(e.target.value)); }} />
  );
};
