import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { Course } from '../../context/DataContext';
import type { SiteSettings } from '../../data/settings';
import { termRank } from '../../lib/entries';
import { PageHead, ReorderControls, Banner, Empty } from './ui';
import { input, btnPrimary, btnIcon, danger } from './styles';

const blank: Course = { code: '', name: '', department: '', graduate: false, humanities: false, term: '' };

/** Semesters to pick from: next year back through six years. */
const TERMS = Array.from({ length: 7 }, (_, i) => new Date().getFullYear() + 1 - i).flatMap((y) => [`Fall ${y}`, `Summer ${y}`, `Spring ${y}`]);
const badTerm = (t: string) => t.trim() !== '' && termRank(t) === null;

const Tick = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="inline-flex items-center gap-2 min-h-[44px] text-[15px] text-soft whitespace-nowrap select-none cursor-pointer shrink-0">
    <input type="checkbox" className="w-4 h-4 accent-[#F1F1EE]" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {label}
  </label>
);

/** Every course is one or the other. `of` tells its two buttons apart from the other courses'. */
const Field = ({ of, humanities, onChange }: { of: string; humanities: boolean; onChange: (humanities: boolean) => void }) => (
  <fieldset className="inline-flex shrink-0 rounded-lg border border-line p-0.5">
    <legend className="sr-only">STEM or humanities</legend>
    {([['STEM', false], ['Humanities', true]] as const).map(([label, value]) => (
      <label key={label} className={`inline-flex items-center min-h-[38px] px-3 rounded-md text-[15px] cursor-pointer select-none has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 ${humanities === value ? 'bg-[#F1F1EE] text-[#08090D] font-medium' : 'text-soft'}`}>
        <input type="radio" name={`field:${of}`} className="sr-only" checked={humanities === value} onChange={() => onChange(value)} />{label}
      </label>
    ))}
  </fieldset>
);

export const CoursesPanel = ({ courses, settings, onSettings, onAdd, onUpdate, onDelete, onMove }: {
  courses: Course[];
  settings: SiteSettings;
  onSettings: (changes: Partial<SiteSettings>) => void;
  /** Resolves true when saved. */
  onAdd: (c: Course) => Promise<boolean>;
  onUpdate: (oldCode: string, c: Course) => void;
  onDelete: (c: Course) => void;
  onMove: (from: number, to: number) => void;
}) => {
  const [draft, setDraft] = useState<Course>(blank);
  const add = async () => {
    if (await onAdd({ code: draft.code.trim(), name: draft.name.trim(), department: draft.department.trim(), graduate: !!draft.graduate, humanities: !!draft.humanities, term: draft.term?.trim() ?? '' })) {
      setDraft({ ...blank, term: draft.term }); // the next one is likely from the same semester
    }
  };
  return (
    <div className="space-y-6">
      <PageHead title="Education">Your degree and coursework. Each edit saves when you leave the field.</PageHead>
      <Banner tone="info">Shown on the Resume page and in the sky's Education arm, by semester, newest first. Within a semester, in this order. Summers count too: write "Summer 2025". On the star chart, humanities are giants and grad courses supergiants.</Banner>

      <div className="grid gap-2 sm:grid-cols-2">
        {([['degree', 'Degree', 'B.S. in …'], ['school', 'School', 'University']] as const).map(([k, label, hint]) => (
          <label key={`${k}:${settings[k] ?? ''}`} className="grid gap-1.5 text-[15px] text-soft">{label}
            <input className={input} defaultValue={settings[k] ?? ''} placeholder={hint}
              onBlur={(e) => { const v = e.target.value.trim(); if (v !== (settings[k] ?? '')) onSettings({ [k]: v }); }} />
          </label>
        ))}
      </div>
      <datalist id="terms">{TERMS.map((t) => <option key={t} value={t} />)}</datalist>

      <form className="grid gap-2 sm:grid-cols-[7rem_minmax(0,2fr)_minmax(0,1fr)_auto_auto] items-center"
        onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <input className={input} placeholder="Code" aria-label="New course code" value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} />
        <input className={input} placeholder="Name" aria-label="New course name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <input className={input} list="terms" placeholder="Semester, e.g. Fall 2026" aria-label="New course semester" value={draft.term ?? ''}
          onChange={(e) => { e.target.setCustomValidity(badTerm(e.target.value) ? 'Write it like "Fall 2026".' : ''); setDraft({ ...draft, term: e.target.value }); }} />
        <div className="flex gap-3"><Field of="new" humanities={!!draft.humanities} onChange={(humanities) => setDraft({ ...draft, humanities })} />
          <Tick label="Grad" checked={!!draft.graduate} onChange={(graduate) => setDraft({ ...draft, graduate })} /></div>
        <button type="submit" className={btnPrimary}>Add course</button>
      </form>

      {courses.length === 0 ? <Empty>No courses yet.</Empty> : (
        <ul className="border-t border-line">
          {courses.map((c, i) => (
            // Keyed by content so the uncontrolled inputs reset when the stored course changes.
            <li key={`${c.code}|${c.name}|${c.term}|${c.graduate}|${c.humanities}`} className="flex items-start sm:items-center gap-1 border-b border-line py-2">
              <ReorderControls index={i} total={courses.length} onMove={onMove} what="course" />
              <div className="flex-1 min-w-0 grid gap-1.5 sm:grid-cols-[6.5rem_minmax(0,2fr)_minmax(0,1fr)_auto] items-center">
                <input className={`${input} font-medium`} defaultValue={c.code} placeholder="Code" aria-label="Course code"
                  onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== c.code) onUpdate(c.code, { ...c, code: v }); }} />
                <input className={input} defaultValue={c.name} aria-label="Course name"
                  onBlur={(e) => { if (e.target.value !== c.name) onUpdate(c.code, { ...c, name: e.target.value }); }} />
                <input className={input} list="terms" defaultValue={c.term || ''} placeholder="Semester" aria-label="Course semester"
                  onBlur={(e) => {
                    const v = e.target.value.trim(), bad = badTerm(v);
                    e.target.setCustomValidity(bad ? 'Write it like "Fall 2026".' : '');
                    if (bad) e.target.reportValidity(); else if (v !== (c.term || '')) onUpdate(c.code, { ...c, term: v });
                  }} />
                <div className="flex gap-3"><Field of={c.code} humanities={!!c.humanities} onChange={(humanities) => onUpdate(c.code, { ...c, humanities })} />
                  <Tick label="Grad" checked={!!c.graduate} onChange={(graduate) => onUpdate(c.code, { ...c, graduate })} /></div>
              </div>
              <button type="button" aria-label={`Delete ${c.code}`} onClick={() => onDelete(c)} className={`${btnIcon} ${danger}`}>
                <Trash2 className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
