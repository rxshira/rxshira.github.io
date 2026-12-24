import { useState, type Dispatch, type SetStateAction } from 'react';
import { Plus, Trash2, Image as ImageIcon } from 'lucide-react';
import type { SiteSettings } from '../../context/DataContext';
import { CONSTELLATIONS, DEFAULT_TAGLINE, DEFAULT_GITHUB, aboutTextOf } from '../../lib/entries';
import { cssImage } from '../../lib/safeUrl';
import { Banner, Field, ListInput, PageHead, ReorderControls, Section } from './ui';
import { SkyPicker, SkyThumb, PreviewCard } from './Sky';
import { input, textarea, hint, labelText, btnPrimary, btnSecondary, btnLink, btnIcon, danger } from './styles';
import { byteSize, previewAboutLink } from './utils';

type Link = NonNullable<SiteSettings['aboutLinks']>[number];

const PhotoField = ({ title, value, note, removeText, onPick, onRemove, round }: {
  title: string; value?: string; note: string; removeText: string; round?: boolean;
  onPick: (file: File | undefined) => void; onRemove: () => void;
}) => (
  <div className="space-y-2">
    <span className={labelText}>{title}</span>
    <div className="flex items-center gap-4">
      <div className={`w-24 h-24 shrink-0 border border-line bg-panel bg-cover bg-center flex items-center justify-center ${round ? 'rounded-full' : 'rounded-md'}`}
        style={value ? { backgroundImage: cssImage(value) } : {}}>
        {!value && <ImageIcon className="w-6 h-6 text-dim" aria-hidden="true" />}
      </div>
      <div className="min-w-0">
        <label className={`${btnLink} cursor-pointer`}>
          Upload photo
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => { onPick(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {value && (
          <div className="flex flex-wrap items-center gap-x-4">
            <span className={hint}>{byteSize(value)} KB</span>
            <button type="button" onClick={onRemove} className={btnLink}>{removeText}</button>
          </div>
        )}
      </div>
    </div>
    <p className={hint}>{note}</p>
  </div>
);

const AboutLinkEditor = ({ link, index, total, settings, onChange, onMove, onRemove }: {
  link: Link; index: number; total: number; settings: SiteSettings;
  onChange: (l: Link) => void; onMove: (from: number, to: number) => void; onRemove: () => void;
}) => {
  const [open, setOpen] = useState(!link.label && !link.url);
  const preview = previewAboutLink(settings, index, link);
  const fb = preview?.fallback;
  const set = (patch: Partial<Link>) => onChange({ ...link, ...patch });
  const sky = preview?.live.sky;
  return (
    <li className="border-b border-line py-3 space-y-4">
      <div className="flex items-center gap-1 sm:gap-2">
        <ReorderControls index={index} total={total} onMove={onMove} what="link" />
        {sky && <SkyThumb name={sky} className="hidden min-[420px]:block w-14 shrink-0" scale={0.9} />}
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex-1 min-w-0 text-left py-1 group">
          <span className="block truncate text-[18px] font-medium tracking-[-0.02em] text-soft group-hover:text-white">{link.label || 'New link'}</span>
          <span className="block truncate text-[14.5px] text-muted">{link.meta || link.url || 'No URL yet'}</span>
        </button>
        <button type="button" onClick={() => setOpen(!open)} className={`${btnLink} px-1`}>{open ? 'Done' : 'Edit'}</button>
        <button type="button" aria-label={`Remove link "${link.label || 'new link'}"`} onClick={onRemove} className={`${btnIcon} ${danger}`}>
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
      {open && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start sm:pl-12">
          <div className="space-y-4 min-w-0">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field name="Label" note="Its name in the Links list.">
                <input className={input} value={link.label} placeholder="e.g. Letterboxd" onChange={(e) => set({ label: e.target.value })} />
              </Field>
              <Field name="URL"><input className={input} value={link.url} placeholder="https://…" onChange={(e) => set({ url: e.target.value })} /></Field>
            </div>
            <Field name="Headline (optional)" note="Shown on hover and under the name when open, e.g. @yourhandle.">
              <input className={input} value={link.meta || ''} onChange={(e) => set({ meta: e.target.value })} />
            </Field>
            <Field name="Body (optional)">
              <textarea className={`${textarea} min-h-[5rem]`} value={link.body || ''} onChange={(e) => set({ body: e.target.value })} />
            </Field>
            <Field name="Link text (optional)">
              <input className={input} value={link.linkLabel ?? fb?.link ?? ''} placeholder={fb?.link || (link.label ? `Open ${link.label}` : 'Open link')}
                onChange={(e) => set({ linkLabel: e.target.value })} />
            </Field>
            <div className="space-y-1.5">
              <span className={labelText}>Constellation</span>
              <SkyPicker value={link.sky} auto={fb?.sky || 'orchestrator'} onChange={(s) => set({ sky: s })} />
            </div>
          </div>
          {preview && <div className="lg:sticky lg:top-6"><PreviewCard entry={preview.live} /></div>}
        </div>
      )}
    </li>
  );
};

export interface SettingsPanelProps {
  local: SiteSettings;
  setLocal: Dispatch<SetStateAction<SiteSettings>>;
  dirty: boolean;
  changedElsewhere: boolean;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onImage: (file: File | undefined, apply: (url: string) => void) => void;
}

export const SettingsPanel = ({ local, setLocal, dirty, changedElsewhere, saving, onSave, onDiscard, onImage }: SettingsPanelProps) => {
  const set = (patch: Partial<SiteSettings>) => setLocal((prev) => ({ ...prev, ...patch }));
  const links = local.aboutLinks || [];
  const setLinks = (next: Link[]) => set({ aboutLinks: next });
  const color = /^#[0-9a-f]{6}$/i.test(local.primaryColor || '') ? local.primaryColor : '#ff006e';
  return (
    <div className="space-y-8">
      <PageHead title="Settings">Header, contact links and the About page. Nothing is saved until you press Save at the bottom.</PageHead>
      {changedElsewhere && (
        <Banner>Settings were changed in another tab or device while you were editing. Saving writes only the fields you changed; if one of them was also changed elsewhere you'll be asked before overwriting.</Banner>
      )}

      <Section title="Header">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="Name"><input className={input} value={local.name || ''} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field name="Tagline" note="One line under your name, on the Resume page.">
            <input className={input} value={local.tagline ?? DEFAULT_TAGLINE} placeholder="Empty: no tagline" onChange={(e) => set({ tagline: e.target.value })} />
          </Field>
        </div>
        <PhotoField title="Portrait" value={local.heroImage} round removeText="Remove"
          note="The round photo beside your name. Resized to 500px and stored in the content document."
          onPick={(f) => onImage(f, (url) => set({ heroImage: url }))} onRemove={() => set({ heroImage: '' })} />
      </Section>

      <Section title="Contact links" note="Shown in the header on every page.">
        <Field name="Emails" note="Comma separated. The first one is the header's Email link.">
          <ListInput className={input} value={local.emails || []} onChange={(emails) => set({ emails })} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field name="LinkedIn URL"><input className={input} value={local.linkedin || ''} onChange={(e) => set({ linkedin: e.target.value })} /></Field>
          <Field name="GitHub URL"><input className={input} value={local.github ?? DEFAULT_GITHUB} placeholder="Empty: no GitHub link" onChange={(e) => set({ github: e.target.value })} /></Field>
          <Field name="X URL"><input className={input} value={local.xcom || ''} onChange={(e) => set({ xcom: e.target.value })} /></Field>
        </div>
      </Section>

      <Section title="About page">
        <Field name="About text" note="Plain text. Leave a blank line between paragraphs; formatting marks are shown as typed.">
          <textarea className={`${textarea} min-h-[12rem]`} value={aboutTextOf(local)}
            /* Writing here also clears the old `aboutMe` field it was showing, so the two can't disagree. */
            onChange={(e) => set({ aboutMarkdown: e.target.value, ...('aboutMe' in local ? { aboutMe: '' } : {}) } as Partial<SiteSettings>)}
            placeholder="A few lines is plenty: what you're into, what you're learning…" />
        </Field>
        <PhotoField title="About photo" value={local.aboutImage} removeText="Remove (use the default photo)"
          note="The photo under the About text. If none is set, the built-in photo (with the parrots) is used."
          onPick={(f) => onImage(f, (url) => set({ aboutImage: url }))} onRemove={() => set({ aboutImage: '' })} />

        <div className="space-y-2">
          <div>
            <span className={labelText}>Links</span>
            <p className={hint}>The Links list on the About page. Each opens like an entry, with its own constellation.</p>
          </div>
          {links.length > 0 && (
            <ul className="border-t border-line">
              {links.map((l, i) => (
                <AboutLinkEditor key={i} link={l} index={i} total={links.length} settings={local}
                  onChange={(next) => setLinks(links.map((x, j) => (j === i ? next : x)))}
                  onMove={(a, b) => { const arr = [...links]; const [m] = arr.splice(a, 1); arr.splice(b, 0, m); setLinks(arr); }}
                  onRemove={() => { if (window.confirm(`Remove the link "${l.label || l.url || 'new link'}"? (It's gone once you save.)`)) setLinks(links.filter((_, j) => j !== i)); }} />
              ))}
            </ul>
          )}
          <button type="button" className={btnLink} onClick={() => setLinks([...links, { label: '', url: '' }])}>
            <Plus className="w-4 h-4" /> Add a link
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="Spotify playlist link" note="Any open.spotify.com playlist link. It shows last in Links, as the player.">
            <input className={input} value={local.spotifyLink || ''} placeholder="https://open.spotify.com/playlist/…" onChange={(e) => set({ spotifyLink: e.target.value })} />
          </Field>
          <Field name="Playlist caption" note="Its headline in the Links list. Cleared, it reads My playlist.">
            <input className={input} value={local.musicCaption || 'My playlist'} placeholder="My playlist" onChange={(e) => set({ musicCaption: e.target.value })} />
          </Field>
        </div>
        {local.spotifyLink && <p className={hint}>Constellation: {CONSTELLATIONS.music?.name || 'Music'} (fixed for the player).</p>}
      </Section>

      <Section title="Cursor trail colour" note="The meteor that follows the mouse pointer.">
        <div className="flex items-center gap-3 max-w-xs">
          <input type="color" aria-label="Cursor trail colour picker" value={color}
            className="h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-edge bg-panel p-1"
            onChange={(e) => set({ primaryColor: e.target.value })} />
          <input type="text" aria-label="Cursor trail colour, hex" className={`${input} font-mono uppercase`}
            value={local.primaryColor || ''} onChange={(e) => set({ primaryColor: e.target.value })} />
        </div>
      </Section>

      <div className="sticky bottom-0 z-10 -mx-4 sm:mx-0 border-t border-line bg-night/95 backdrop-blur px-4 sm:px-0 py-3 flex flex-wrap justify-end gap-3">
        {dirty && <button type="button" onClick={onDiscard} className={btnSecondary}>Discard changes</button>}
        <button type="button" onClick={onSave} disabled={!dirty || saving} className={btnPrimary}>
          {dirty ? 'Save settings' : 'No unsaved changes'}
        </button>
      </div>
    </div>
  );
};
