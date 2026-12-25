import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react';
import { Trash2 } from 'lucide-react';
import type { Course } from '../../context/DataContext';
import type { SiteSettings } from '../../data/settings';
import { groupCourses, termName, termRank } from '../../lib/entries';
import { PageHead, ReorderControls, Banner, Empty } from './ui';
import { input, btnPrimary, btnIcon, danger } from './styles';

const blank: Course = { code: '', name: '', department: '', graduate: false, humanities: false, term: '' };

/** Semesters to pick from: next year back through six years. */
const TERMS = Array.from({ length: 7 }, (_, i) => new Date().getFullYear() + 1 - i).flatMap((y) => [`Fall ${y}`, `Summer ${y}`, `Spring ${y}`]);
const badTerm = (t: string) => t.trim() !== '' && termRank(t) === null;

/**
 * A box that saves when you leave it. It follows the stored value, except while something
 * typed in it is still unsaved, so a save landing elsewhere never wipes what is being typed.
 */
const Cell = ({ value, onSave, check, onProblem, tidy, ...rest }: {
  value: string;
  /** Resolves true when saved. */
  onSave: (v: string) => Promise<boolean>;
  /** What's wrong with this value, if anything. */
  check?: (v: string) => string | false;
  onProblem?: (text: string) => void;
  tidy?: (v: string) => string;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'defaultValue' | 'onInput' | 'onBlur'>) => {
  const box = useRef<HTMLInputElement>(null), typed = useRef(false);
  useEffect(() => { if (!typed.current && box.current) box.current.value = value; }, [value]);
  const leave = async () => {
    const el = box.current;
    if (!el || !typed.current) return;
    typed.current = false;
    const text = el.value.trim(), v = tidy ? tidy(text) : text, wrong = v !== value && check?.(v);
    if (wrong) onProblem?.(wrong);
    if (wrong || v === value) { el.value = value; return; }
    el.value = v;
    // Not saved: still unsaved typing, so leaving the box again tries again.
    if (!await onSave(v) && el.value === v) typed.current = true;
  };
  return <input ref={box} defaultValue={value} onInput={() => { typed.current = true; }} onBlur={() => { void leave(); }} {...rest} />;
};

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

export const CoursesPanel = ({ courses, settings, onSettings, onAdd, onUpdate, onProblem, onDelete, onMove }: {
  courses: Course[];
  settings: SiteSettings;
  /** The saves resolve true when saved. */
  onSettings: (changes: Partial<SiteSettings>) => Promise<boolean>;
  onAdd: (c: Course) => Promise<boolean>;
  onUpdate: (oldCode: string, changes: Partial<Course>) => Promise<boolean>;
  onProblem: (text: string) => void;
  onDelete: (c: Course) => void;
  /** One place up or down within the semester. */
  onMove: (code: string, by: 1 | -1) => Promise<boolean>;
}) => {
  const [draft, setDraft] = useState<Course>(blank);
  // One save at a time, in order, so an edit made right after a new code finds the course.
  const last = useRef<Promise<unknown>>(Promise.resolve());
  const recoded = useRef(new WeakMap<Course, string>());
  const save = (c: Course, changes: Partial<Course>) => {
    const mine = last.current.then(async () => {
      const ok = await onUpdate(recoded.current.get(c) ?? c.code, changes);
      if (ok && changes.code) recoded.current.set(c, changes.code);
      return ok;
    });
    last.current = mine;
    return mine;
  };
  const move = (c: Course, by: 1 | -1) => { last.current = last.current.then(() => onMove(recoded.current.get(c) ?? c.code, by)); };
  // A row keeps its key when its code changes, so typing in its other boxes survives that too.
  const [rowOf, setRowOf] = useState<Record<string, string>>({});
  const recode = (c: Course, code: string) => {
    setRowOf((r) => ({ ...r, [code]: r[c.code] ?? c.code }));
    return save(c, { code });
  };
  const seen = new Set<string>();
  const keys = courses.map((c, i) => {
    const k = rowOf[c.code] ?? c.code, key = seen.has(k) ? `${k}#${i}` : k;
    seen.add(key);
    return key;
  });
  const add = async () => {
    if (await onAdd({ code: draft.code.trim(), name: draft.name.trim(), department: draft.department.trim(), graduate: !!draft.graduate, humanities: !!draft.humanities, term: termName(draft.term ?? '') })) {
      setDraft({ ...blank, term: draft.term }); // the next one is likely from the same semester
    }
  };
  return (
    <div className="space-y-6">
      <PageHead title="Education">Your degree and coursework. Each edit saves when you leave the field.</PageHead>
      <Banner tone="info">Shown on the Resume page and in the sky's Education arm, by semester, newest first. Within a semester, in the order below: use the arrows to change it. Summers count too: write "Summer 2025". On the star chart, STEM classes are giants, grad courses supergiants and humanities smaller stars.</Banner>

      <div className="grid gap-2 sm:grid-cols-2">
        {([['degree', 'Degree', 'B.S. in …'], ['school', 'School', 'University']] as const).map(([k, label, hint]) => (
          <label key={k} className="grid gap-1.5 text-[15px] text-soft">{label}
            <Cell className={input} value={settings[k] ?? ''} placeholder={hint} maxLength={200} onSave={(v) => onSettings({ [k]: v })} />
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
        <div className="space-y-6">
          {groupCourses(courses).map((g) => (
            <section key={g.name}>
              <h2 className="pb-2 text-[18px] font-medium text-ink">{g.name}</h2>
              <ul className="border-t border-line">
          {g.courses.map((c, i) => (
            <li key={keys[courses.indexOf(c)]} className="flex items-start sm:items-center gap-1 border-b border-line py-2">
              <ReorderControls index={i} total={g.courses.length} onMove={(from, to) => move(c, to > from ? 1 : -1)} what="course" />
              <div className="flex-1 min-w-0 grid gap-1.5 sm:grid-cols-[6.5rem_minmax(0,2fr)_minmax(0,1fr)_auto] items-center">
                <Cell className={`${input} font-medium`} value={c.code} placeholder="Code" aria-label="Course code" onProblem={onProblem} onSave={(code) => recode(c, code)}
                  check={(v) => !v ? 'A course needs a code, so the old one was kept.' : courses.some((x) => x !== c && x.code === v) && `Not changed: another course already uses "${v}".`} />
                <Cell className={input} value={c.name} aria-label="Course name" onProblem={onProblem} onSave={(name) => save(c, { name })}
                  check={(v) => !v && 'A course needs a name, so the old one was kept.'} />
                <Cell className={input} list="terms" value={c.term ?? ''} placeholder="Semester" aria-label="Course semester" tidy={termName}
                  onProblem={onProblem} onSave={(term) => save(c, { term })}
                  check={(v) => badTerm(v) && `"${v}" wasn't saved as a semester. Write it like "Fall 2026".`} />
                <div className="flex gap-3"><Field of={c.code} humanities={!!c.humanities} onChange={(humanities) => { void save(c, { humanities }); }} />
                  <Tick label="Grad" checked={!!c.graduate} onChange={(graduate) => { void save(c, { graduate }); }} /></div>
              </div>
              <button type="button" aria-label={`Delete ${c.code}`} onClick={() => onDelete(c)} className={`${btnIcon} ${danger}`}>
                <Trash2 className="w-4 h-4" />
              </button>
            </li>
          ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
