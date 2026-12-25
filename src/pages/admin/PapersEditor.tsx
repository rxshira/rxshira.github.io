import { useRef, useState } from 'react';
import { FileUp, Link2, X } from 'lucide-react';
import type { Paper } from '../../lib/entries';
import { safeHref } from '../../lib/safeUrl';
import { Banner, ReorderControls, Section } from './ui';
import { input, hint, btnLink, btnIcon, danger } from './styles';

/**
 * Papers, posters, slides: a PDF uploaded here, or a link to one elsewhere. As with photos,
 * an upload goes straight to Storage, the list is saved with the entry, and files removed
 * from it are deleted once the entry is saved.
 */
export const PapersEditor = ({ papers, entryKey, canUpload, onChange }: {
  papers: Paper[];
  entryKey: string;
  canUpload: boolean;
  onChange: (papers: Paper[]) => void;
}) => {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  // The list may change while an upload runs; append to the latest one.
  const latest = useRef(papers);
  latest.current = papers;

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const { uploadSitePaper } = await import('../../lib/sitePhotos');
      const added = await uploadSitePaper(file, entryKey);
      onChange([...latest.current, added]);
    } catch (e) {
      setError((e as { code?: string })?.code === 'storage/unauthorized'
        ? `"${file.name}" was refused. Sign in again as the site admin; if that doesn't help, the storage rules need deploying (finish-setup.sh).`
        : (e as Error)?.message || `"${file.name}" couldn't be uploaded.`);
    } finally {
      setUploading(false);
    }
  };
  const setAt = (i: number, patch: Partial<Paper>) => onChange(papers.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const move = (from: number, to: number) => {
    const next = [...papers];
    const [m] = next.splice(from, 1);
    next.splice(to, 0, m);
    onChange(next);
  };

  return (
    <Section title="Papers & files" note="Shown at the end of the detail panel, next to the link. Upload a PDF (up to 20 MB) or link to one. Anyone can open these once you save.">
      {papers.length > 0 && (
        <ul className="border-t border-line">
          {papers.map((p, i) => (
            <li key={p.path || i} className="flex items-center gap-2 sm:gap-3 border-b border-line py-2">
              <ReorderControls index={i} total={papers.length} onMove={move} what="paper" />
              <div className="flex-1 min-w-0 grid gap-1.5 sm:grid-cols-2 items-center">
                <input className={input} value={p.label} aria-label={`Paper ${i + 1} link text`} placeholder="Read the paper" onChange={(e) => setAt(i, { label: e.target.value })} />
                {p.path
                  ? <a href={safeHref(p.url)} target="_blank" rel="noopener noreferrer" className={`${btnLink} min-w-0`}><span className="truncate">{p.path.split('/').pop()?.replace(/^\d+-/, '')}</span></a>
                  : <input className={input} value={p.url} aria-label={`Paper ${i + 1} URL`} placeholder="https://…" onChange={(e) => setAt(i, { url: e.target.value })} />}
              </div>
              <button type="button" className={`${btnIcon} ${danger}`} aria-label={`Remove paper ${i + 1}`}
                onClick={() => onChange(papers.filter((_, j) => j !== i))}><X className="w-4 h-4" /></button>
            </li>
          ))}
        </ul>
      )}
      {error && <Banner>{error}</Banner>}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        {canUpload && (
          <label className={`${btnLink} cursor-pointer ${uploading ? 'pointer-events-none opacity-60' : ''}`}>
            <FileUp className="w-4 h-4" /> {uploading ? 'Uploading…' : 'Upload a PDF'}
            <input type="file" accept="application/pdf,.pdf" className="sr-only" disabled={uploading}
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void upload(f); }} />
          </label>
        )}
        <button type="button" className={btnLink} onClick={() => onChange([...papers, { label: '', url: '' }])}><Link2 className="w-4 h-4" /> Add a link</button>
      </div>
      {!canUpload && <p className={hint}>PDFs can be uploaded once the live database connection is up.</p>}
      {papers.some((p) => p.path) && <p className={hint}>Removed files are deleted when you save the entry.</p>}
    </Section>
  );
};
