import { Trash2 } from 'lucide-react';
import { ReorderControls, StarToggle, Empty } from './ui';
import { SkyThumb } from './Sky';
import { btnIcon, btnLink, danger } from './styles';

export interface ListRow {
  key: string;
  title: string;
  sub?: string;
  /** Constellation shown beside the entry. */
  sky?: string;
  /** undefined = this list has no stars. */
  starred?: boolean;
  onStar?: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

/** Stored entries in order, with reorder, star, edit, delete. */
export const EntryList = ({ rows, onMove, emptyText, busy }: {
  rows: ListRow[]; onMove: (from: number, to: number) => void; emptyText: string; busy?: boolean;
}) => {
  if (rows.length === 0) return <Empty>{emptyText}</Empty>;
  return (
    <ul className="border-t border-line">
      {rows.map((r, i) => (
        <li key={r.key} className="flex items-center gap-1 sm:gap-2 border-b border-line py-2 min-h-[72px]">
          <ReorderControls index={i} total={rows.length} onMove={onMove} />
          {r.sky && <SkyThumb name={r.sky} className="hidden min-[420px]:block w-14 shrink-0" scale={0.9} />}
          <button type="button" onClick={r.onEdit} className="flex-1 min-w-0 text-left py-1 group">
            <span className="block truncate text-[18px] sm:text-[19px] font-medium leading-tight tracking-[-0.02em] text-soft group-hover:text-white">{r.title}</span>
            {r.sub && <span className="block truncate text-[14.5px] leading-snug text-muted">{r.sub}</span>}
          </button>
          {r.starred !== undefined && r.onStar && (
            <StarToggle on={r.starred} onClick={r.onStar} disabled={busy}
              label={r.starred ? `Unstar "${r.title}"` : `Star "${r.title}" (shows first in its topic)`} />
          )}
          <button type="button" onClick={r.onEdit} className={`${btnLink} px-1 hidden sm:inline-flex`}>Edit</button>
          <button type="button" aria-label={`Delete "${r.title}"`} onClick={r.onDelete} className={`${btnIcon} ${danger}`}>
            <Trash2 className="w-4 h-4" />
          </button>
        </li>
      ))}
    </ul>
  );
};
