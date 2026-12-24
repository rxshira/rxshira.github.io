import { Plus, X } from 'lucide-react';
import type { EntryDisplay, Fact } from '../../lib/entries';
import { Field, ReorderControls, Section } from './ui';
import { SkyPicker, PreviewCard } from './Sky';
import { input, hint, labelText, btnLink, btnIcon, danger } from './styles';
import { MAX_FACTS, emptyFact, type EntryPreview } from './utils';

export type LinkMode =
  /** The entry has a URL: link text applies. */
  | 'url'
  /** The entry can have a URL but has none yet. */
  | 'no-url'
  /** This kind of entry never shows a link. */
  | 'never';

const FactsEditor = ({ facts, isDefault, onChange, onReset }: {
  facts: Fact[]; isDefault: boolean; onChange: (f: Fact[]) => void; onReset: (() => void) | null;
}) => {
  const setAt = (i: number, patch: Partial<Fact>) => onChange(facts.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const move = (from: number, to: number) => {
    const next = [...facts];
    const [m] = next.splice(from, 1);
    next.splice(to, 0, m);
    onChange(next);
  };
  return (
    <div className="space-y-2">
      <div>
        <span className={labelText}>Facts</span>
        <p className={hint}>Label and value pairs in the detail panel, like "Max altitude / 1400 ft". Up to {MAX_FACTS}.{isDefault && facts.length > 0 ? ' Filled in from your original content; edit them freely.' : ''}</p>
      </div>
      {facts.length === 0 && <p className="text-[15px] text-muted">No facts: the detail panel shows none.</p>}
      {facts.map((f, i) => (
        <div key={i} className="flex items-start gap-1.5">
          <ReorderControls index={i} total={facts.length} onMove={move} what="fact" />
          <div className="grid flex-1 grid-cols-1 min-[480px]:grid-cols-2 gap-1.5">
            <input className={input} value={f.k} placeholder="Label, e.g. Max altitude" aria-label={`Fact ${i + 1} label`}
              onChange={(e) => setAt(i, { k: e.target.value })} />
            <input className={input} value={f.v} placeholder="Value, e.g. 1400 ft" aria-label={`Fact ${i + 1} value`}
              onChange={(e) => setAt(i, { v: e.target.value })} />
          </div>
          <button type="button" className={`${btnIcon} ${danger}`} aria-label={`Remove fact ${i + 1}`}
            onClick={() => onChange(facts.filter((_, j) => j !== i))}><X className="w-4 h-4" /></button>
        </div>
      ))}
      <div className="flex flex-wrap gap-x-5">
        {facts.length < MAX_FACTS && (
          <button type="button" className={btnLink} onClick={() => onChange([...facts, emptyFact()])}>
            <Plus className="w-4 h-4" /> Add a fact
          </button>
        )}
        {onReset && <button type="button" className={btnLink} onClick={onReset}>Reset to the original facts</button>}
      </div>
    </div>
  );
};

/**
 * "How it shows on the site": the redesign-only fields of an entry, stored under `display`.
 * Blank fields fall back to the values shown as placeholders.
 */
export const DisplayEditor = ({ display, onChange, preview, linkMode }: {
  display: EntryDisplay | undefined;
  onChange: (d: EntryDisplay) => void;
  preview: EntryPreview | null;
  linkMode: LinkMode;
}) => {
  const d = display || {};
  const set = (patch: Partial<EntryDisplay>) => onChange({ ...d, ...patch });
  const fb = preview?.fallback;
  return (
    <Section title="How it shows on the site"
      note="These fields are exactly what the site shows. Edit any of them; the preview updates as you type.">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
        <div className="space-y-5 min-w-0">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="Short title" note="The name in the topic lists.">
              <input className={input} value={d.short ?? fb?.title ?? ''} placeholder={fb?.title || 'Required: falls back to the full name'} onChange={(e) => set({ short: e.target.value })} />
            </Field>
            <Field name="Hover headline" note="One line, shown on hover.">
              <input className={input} value={d.meta ?? fb?.meta ?? ''} placeholder={fb?.meta || ''} onChange={(e) => set({ meta: e.target.value })} />
            </Field>
          </div>
          <div className="space-y-1.5">
            <span className={labelText}>Constellation</span>
            <SkyPicker value={d.sky} auto={fb?.sky || 'orchestrator'} onChange={(sky) => set({ sky })} />
            <p className={hint}>Drawn on hover and when the entry is open. Automatic keeps the one shown under it.</p>
          </div>
          <FactsEditor facts={d.facts ?? fb?.facts ?? []} isDefault={!Array.isArray(d.facts)}
            onChange={(facts) => set({ facts })}
            onReset={Array.isArray(d.facts) && (fb?.facts?.length ?? 0) > 0 ? () => { const next = { ...d }; delete next.facts; onChange(next); } : null} />
          {linkMode !== 'never' && (
            <Field name="Link text"
              note={linkMode === 'url' ? 'The underlined link at the end of the detail panel.' : 'Add a link above and it shows with this text.'}>
              <input className={input} value={d.linkLabel ?? fb?.link ?? ''} placeholder={fb?.link || 'Open link'}
                onChange={(e) => set({ linkLabel: e.target.value })} />
            </Field>
          )}
        </div>
        <div className="lg:sticky lg:top-6">
          {preview ? <PreviewCard entry={preview.live} /> : <p className={hint}>Give the entry a title to see a preview.</p>}
        </div>
      </div>
    </Section>
  );
};
