import { useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import type { Photo } from '../../lib/entries';
import { safeImageSrc } from '../../lib/safeUrl';
import { Banner, ReorderControls, Section } from './ui';
import { input, hint, btnLink, btnIcon, danger } from './styles';

/**
 * Photos of a project: shown in its detail panel under the facts and above the tags.
 * Each upload goes straight to Storage (it needs a URL to store); the list itself is
 * saved with the entry, and files removed from it are deleted once the entry is saved.
 */
export const PhotosEditor = ({ photos, entryKey, canUpload, onChange }: {
  photos: Photo[];
  entryKey: string;
  canUpload: boolean;
  onChange: (photos: Photo[]) => void;
}) => {
  const [uploading, setUploading] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  // `photos` may change while uploads run (e.g. a caption edit); append to the latest list.
  const photosRef = useRef(photos);
  photosRef.current = photos;

  const add = async (files: File[]) => {
    if (!files.length) return;
    setErrors([]);
    setUploading((n) => n + files.length);
    const { uploadSitePhoto } = await import('../../lib/sitePhotos');
    const added: Photo[] = [];
    const failed: string[] = [];
    // One at a time keeps the order the files were picked in.
    for (const f of files) {
      try {
        added.push(await uploadSitePhoto(f, entryKey));
      } catch (e) {
        const code = (e as { code?: string })?.code;
        failed.push(code === 'storage/unauthorized'
          ? `"${f.name}": not allowed. Sign in again as the site admin, then retry.`
          : (e as Error)?.message || `"${f.name}" couldn't be uploaded.`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (added.length) onChange([...photosRef.current, ...added]);
    if (failed.length) setErrors(failed);
  };
  const setAt = (i: number, patch: Partial<Photo>) => onChange(photos.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const move = (from: number, to: number) => {
    const next = [...photos];
    const [m] = next.splice(from, 1);
    next.splice(to, 0, m);
    onChange(next);
  };

  return (
    <Section title="Photos" note="Shown in the detail panel under the description and facts, above the tags. Large photos are resized to 2000px; GIFs stay animated. Up to 10 MB each.">
      {photos.length === 0 && <p className="text-[15px] text-muted">No photos yet.</p>}
      {photos.length > 0 && (
        <ul className="border-t border-line">
          {photos.map((p, i) => {
            const src = safeImageSrc(p.url);
            return (
              <li key={`${p.path || p.url}`} className="flex items-center gap-2 sm:gap-3 border-b border-line py-2">
                <ReorderControls index={i} total={photos.length} onMove={move} what="photo" />
                <div className="w-24 h-16 sm:w-32 sm:h-20 shrink-0 rounded-md overflow-hidden bg-panel border border-line">
                  {src ? <img src={src} alt="" className="w-full h-full object-cover" /> : null}
                </div>
                <input className={`${input} flex-1 min-w-0`} value={p.alt || ''} aria-label={`Photo ${i + 1} description`}
                  placeholder="Describe it (for screen readers)" onChange={(e) => setAt(i, { alt: e.target.value })} />
                <button type="button" className={`${btnIcon} ${danger}`} aria-label={`Remove photo ${i + 1}`}
                  onClick={() => onChange(photos.filter((_, j) => j !== i))}><X className="w-4 h-4" /></button>
              </li>
            );
          })}
        </ul>
      )}
      {errors.length > 0 && <Banner>{errors.map((e, i) => <p key={i}>{e}</p>)}</Banner>}
      {canUpload ? (
        <label className={`${btnLink} cursor-pointer ${uploading ? 'pointer-events-none opacity-60' : ''}`}>
          <ImagePlus className="w-4 h-4" /> {uploading ? `Uploading ${uploading} photo${uploading > 1 ? 's' : ''}…` : 'Add photos'}
          <input type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/avif" multiple className="sr-only"
            disabled={!!uploading} onChange={(e) => { const f = Array.from(e.target.files || []); e.target.value = ''; void add(f); }} />
        </label>
      ) : (
        <p className={hint}>Photos can be added once the live database connection is up.</p>
      )}
      {photos.length > 0 && <p className={hint}>Removed photos are deleted when you save the entry.</p>}
    </Section>
  );
};
