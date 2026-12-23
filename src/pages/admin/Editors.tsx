import type { ReactNode } from 'react';
import { X, Image as ImageIcon } from 'lucide-react';
import type { Project, Award, Volunteering, Teaching } from '../../context/DataContext';
import type { EntryDisplay } from '../../lib/entries';
import { safeImageSrc } from '../../lib/safeUrl';
import { EditorBanner, Field, Section, StarIcon } from './ui';
import { DisplayEditor } from './DisplayEditor';
import { input, textarea, hint, btnPrimary, btnSecondary, btnIcon, btnLink, labelText } from './styles';
import { byteSize, type EntryPreview } from './utils';

interface Live { changed: boolean; deleted: boolean }

interface FrameProps {
  title: string;
  onClose: () => void;
  onSave: () => void;
  saving: boolean;
  live: Live;
  headerExtra?: ReactNode;
  children: ReactNode;
}

/** Shared editor chrome: heading, close, conflict banner, sticky save bar. */
const Frame = ({ title, onClose, onSave, saving, live, headerExtra, children }: FrameProps) => (
  <div className="space-y-6">
    <div className="flex items-start justify-between gap-4">
      <h2 className="text-[26px] font-medium leading-tight tracking-[-0.03em] text-ink min-w-0">{title}</h2>
      <button type="button" aria-label="Close editor" onClick={onClose} className={`${btnIcon} -mr-2 -mt-1`}>
        <X className="w-6 h-6" />
      </button>
    </div>
    {headerExtra && <div className="flex flex-wrap items-center gap-x-6 gap-y-3">{headerExtra}</div>}
    <EditorBanner {...live} />
    {children}
    <div className="sticky bottom-0 z-10 -mx-4 sm:mx-0 border-t border-line bg-night/95 backdrop-blur px-4 sm:px-0 py-3 flex justify-end gap-3">
      <button type="button" onClick={onClose} className={btnSecondary}>Cancel</button>
      <button type="button" onClick={onSave} disabled={saving} className={btnPrimary}>Save</button>
    </div>
  </div>
);

const FeaturedToggle = ({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) => (
  <button type="button" aria-pressed={on} onClick={() => onChange(!on)}
    className={`inline-flex items-center gap-2 min-h-[44px] text-[16px] ${on ? 'text-ink' : 'text-muted hover:text-soft'}`}>
    <StarIcon className={on ? 'w-6 h-6 text-ink' : 'w-5 h-5 text-dim'} />
    {on ? 'Starred: shows first in its topic' : 'Star it (shows first in its topic)'}
  </button>
);

type Setter<T> = (patch: Partial<T>) => void;

interface EditorProps<T> {
  item: T;
  isNew: boolean;
  set: Setter<T>;
  onSave: () => void;
  onClose: () => void;
  saving: boolean;
  live: Live;
  preview: EntryPreview | null;
}

const displaySetter = <T extends { display?: EntryDisplay }>(set: Setter<T>) =>
  (display: EntryDisplay) => set({ display } as Partial<T>);

// ---------------------------------------------------------------- Experience / Research / Projects

export const ProjectEditor = ({ item: it, isNew, set, onSave, onClose, saving, live, preview, topic, moveControl, onImage }:
  EditorProps<Project> & { topic: string; moveControl?: ReactNode; onImage: (file: File | undefined) => void }) => {
  const setLink = (k: 'github' | 'website' | 'video', v: string) => set({ links: { ...(it.links || {}), [k]: v } });
  const img = safeImageSrc(it.imagePath);
  return (
    <Frame title={isNew ? `New ${topic} entry` : `Edit ${topic} entry`} onClose={onClose} onSave={onSave} saving={saving} live={live}
      headerExtra={<><FeaturedToggle on={!!it.featured} onChange={(featured) => set({ featured })} />{moveControl}</>}>
      <Section title="Content">
        <Field name="Full name" note="Heading of the detail panel.">
          <input className={input} value={it.title || ''} onChange={(e) => set({ title: e.target.value })} />
        </Field>
        <Field name="Org line" note="Under the heading: role, organization, place.">
          <input className={input} value={it.subtitle || ''} onChange={(e) => set({ subtitle: e.target.value })} />
        </Field>
        <Field name="Body">
          <textarea className={`${textarea} min-h-[8rem]`} value={it.description || ''} onChange={(e) => set({ description: e.target.value })} />
        </Field>
        <Field name="Tags" note="Comma separated.">
          <input className={input} value={(it.techStack || []).join(', ')}
            onChange={(e) => set({ techStack: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} />
        </Field>
        <div className="space-y-1.5">
          <span className={labelText}>Links</span>
          <div className="grid gap-2 md:grid-cols-3">
            <input className={input} value={it.links?.website || ''} onChange={(e) => setLink('website', e.target.value)} placeholder="Website URL" aria-label="Website URL" />
            <input className={input} value={it.links?.github || ''} onChange={(e) => setLink('github', e.target.value)} placeholder="GitHub URL" aria-label="GitHub URL" />
            <input className={input} value={it.links?.video || ''} onChange={(e) => setLink('video', e.target.value)} placeholder="Video URL" aria-label="Video URL" />
          </div>
          <p className={hint}>The site shows one link: the website if set, else GitHub, else the video.</p>
        </div>
      </Section>

      <DisplayEditor display={it.display} onChange={displaySetter(set)} preview={preview}
        linkMode={it.links?.website || it.links?.github || it.links?.video ? 'url' : 'no-url'} />

      <Section title="Other details" note="Kept with the entry, but not shown on the redesigned site.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="Timeline"><input className={input} value={it.timeline || ''} onChange={(e) => set({ timeline: e.target.value })} /></Field>
          <Field name="My role"><input className={input} value={it.role || ''} onChange={(e) => set({ role: e.target.value })} /></Field>
          <Field name="Achievement"><input className={input} value={it.achievement || ''} onChange={(e) => set({ achievement: e.target.value })} /></Field>
          <Field name="Collaborator"><input className={input} value={it.collaborator || ''} onChange={(e) => set({ collaborator: e.target.value })} /></Field>
        </div>
        <div className="flex flex-col sm:flex-row gap-4 sm:items-center">
          <div className="w-28 h-20 shrink-0 rounded-lg border border-line bg-panel flex items-center justify-center overflow-hidden">
            {img ? <img src={img} className="w-full h-full object-cover" alt="Entry image" /> : <ImageIcon className="w-6 h-6 text-dim" aria-hidden="true" />}
          </div>
          <div className="flex-1 space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-x-5">
              <label className={`${btnLink} cursor-pointer`}>
                Upload image
                <input type="file" accept="image/*" className="sr-only" onChange={(e) => { onImage(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
              {it.imagePath && <button type="button" onClick={() => set({ imagePath: '' })} className={btnLink}>Remove image</button>}
            </div>
            <input className={input} aria-label="Image file name or URL"
              value={it.imagePath?.startsWith('data:') ? `(uploaded image, ${byteSize(it.imagePath)} KB)` : (it.imagePath || '')}
              readOnly={it.imagePath?.startsWith('data:')} onChange={(e) => set({ imagePath: e.target.value })} placeholder="…or image file name / URL" />
          </div>
        </div>
      </Section>
    </Frame>
  );
};

// ---------------------------------------------------------------- Teaching

export const TeachingEditor = ({ item: it, isNew, set, onSave, onClose, saving, live, preview }: EditorProps<Teaching>) => (
  <Frame title={isNew ? 'New Teaching entry' : 'Edit Teaching entry'} onClose={onClose} onSave={onSave} saving={saving} live={live}>
    <Section title="Content" note='The org line is "Role, Organization"; the body starts with the timeline.'>
      <Field name="Full name (course)"><input className={input} value={it.title || ''} onChange={(e) => set({ title: e.target.value })} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="Role"><input className={input} value={it.role || ''} onChange={(e) => set({ role: e.target.value })} /></Field>
        <Field name="Organization"><input className={input} value={it.organization || ''} onChange={(e) => set({ organization: e.target.value })} /></Field>
      </div>
      <Field name="Timeline"><input className={input} value={it.timeline || ''} onChange={(e) => set({ timeline: e.target.value })} /></Field>
      <Field name="Description"><textarea className={`${textarea} min-h-[8rem]`} value={it.description || ''} onChange={(e) => set({ description: e.target.value })} /></Field>
    </Section>
    <DisplayEditor display={it.display} onChange={displaySetter(set)} preview={preview} linkMode="never" />
  </Frame>
);

// ---------------------------------------------------------------- Leadership (volunteering)

export const VolunteeringEditor = ({ item: it, isNew, set, onSave, onClose, saving, live, preview }: EditorProps<Volunteering>) => (
  <Frame title={isNew ? 'New Leadership entry' : 'Edit Leadership entry'} onClose={onClose} onSave={onSave} saving={saving} live={live}>
    <Section title="Content" note="The body joins the timeline, description and key impact lines.">
      <Field name="Full name"><input className={input} value={it.title || ''} onChange={(e) => set({ title: e.target.value })} /></Field>
      <Field name="Org line (role / organization)"><input className={input} value={it.organization || ''} onChange={(e) => set({ organization: e.target.value })} /></Field>
      <Field name="Timeline"><input className={input} value={it.timeline || ''} onChange={(e) => set({ timeline: e.target.value })} /></Field>
      <Field name="Description"><textarea className={`${textarea} min-h-[8rem]`} value={it.description || ''} onChange={(e) => set({ description: e.target.value })} /></Field>
      <Field name="Key impact" note="One per line.">
        <textarea className={`${textarea} min-h-[6rem]`} value={(it.achievements || []).join('\n')} onChange={(e) => set({ achievements: e.target.value.split('\n') })} />
      </Field>
      <Field name="Link (optional)"><input className={input} value={it.link || ''} placeholder="https://…" onChange={(e) => set({ link: e.target.value })} /></Field>
    </Section>
    <DisplayEditor display={it.display} onChange={displaySetter(set)} preview={preview} linkMode={it.link ? 'url' : 'no-url'} />
  </Frame>
);

// ---------------------------------------------------------------- Honors (awards)

export const AwardEditor = ({ item: it, isNew, set, onSave, onClose, saving, live, preview }: EditorProps<Award>) => (
  <Frame title={isNew ? 'New Honor' : 'Edit Honor'} onClose={onClose} onSave={onSave} saving={saving} live={live}>
    <Section title="Content" note="The date is the org line.">
      <Field name="Full name (award)"><input className={input} value={it.title || ''} onChange={(e) => set({ title: e.target.value })} /></Field>
      <Field name="Date"><input className={input} value={it.date || ''} onChange={(e) => set({ date: e.target.value })} /></Field>
      <Field name="Description"><textarea className={`${textarea} min-h-[8rem]`} value={it.description || ''} onChange={(e) => set({ description: e.target.value })} /></Field>
    </Section>
    <DisplayEditor display={it.display} onChange={displaySetter(set)} preview={preview} linkMode="never" />
  </Frame>
);
