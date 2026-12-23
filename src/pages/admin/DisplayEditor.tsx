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

const FactsEditor = ({ facts, fallback, onChange }: { facts: Fact[]; fallback: Fact[]; onChange: (f: Fact[]) => void }) => {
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
        <p className={hint}>Big label and value pairs in the detail panel, like "Max altitude / 1400 ft". Up to {MAX_FACTS}.</p>
      </div>
      {facts.length === 0 && fallback.length > 0 && (
        <div className="rounded-lg border border-dashed border-edge px-3.5 py-3 space-y-2">
          <p className={hint}>Showing automatically:</p>
          <dl className="flex flex-wrap gap-x-6 gap-y-1">
            {fallback.map((f, i) => (
              <div key={i}><dt className="text-[13px] text-muted">{f.k}</dt><dd className="text-[16px] text-soft">{f.v}</dd></div>
            ))}
          </dl>
          <button type="button" className={btnLink} onClick={() => onChange(fallback.map((f) => ({ ...f })))}>Edit these</button>
        </div>
      )}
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
      {facts.length < MAX_FACTS && (
        <button type="button" className={btnLink} onClick={() => onChange([...facts, emptyFact()])}>
          <Plus className="w-4 h-4" /> Add a fact
        </button>
      )}
      {facts.length > 0 && fallback.length > 0 && (
        <p className={hint}>Remove all rows to go back to the automatic facts.</p>
      )}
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
      note="Leave a field blank to use what's shown in grey (that's what the site shows now).">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
        <div className="space-y-5 min-w-0">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="Short title" note="The name in the topic lists.">
              <input className={input} value={d.short || ''} placeholder={fb?.title || ''} onChange={(e) => set({ short: e.target.value })} />
            </Field>
            <Field name="Hover headline" note="One line, shown on hover.">
              <input className={input} value={d.meta || ''} placeholder={fb?.meta || ''} onChange={(e) => set({ meta: e.target.value })} />
            </Field>
          </div>
          <div className="space-y-1.5">
            <span className={labelText}>Constellation</span>
            <SkyPicker value={d.sky} auto={fb?.sky || 'orchestrator'} onChange={(sky) => set({ sky })} />
            <p className={hint}>Drawn on hover and when the entry is open. Automatic keeps the one shown under it.</p>
          </div>
          <FactsEditor facts={d.facts || []} fallback={fb?.facts || []} onChange={(facts) => set({ facts })} />
          {linkMode !== 'never' && (
            <Field name="Link text"
              note={linkMode === 'url' ? 'The underlined link at the end of the detail panel.' : 'Add a link above and it shows with this text.'}>
              <input className={input} value={d.linkLabel || ''} placeholder={fb?.link || 'Open link'}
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
