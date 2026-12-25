import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { Course } from '../../context/DataContext';
import { PageHead, ReorderControls, Banner, Empty } from './ui';
import { input, btnPrimary, btnIcon, danger } from './styles';

const blank: Course = { code: '', name: '', department: '', graduate: false };

const GradBox = ({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="inline-flex items-center gap-2 min-h-[44px] text-[15px] text-soft whitespace-nowrap select-none cursor-pointer shrink-0">
    <input type="checkbox" className="w-4 h-4 accent-[#F1F1EE]" checked={checked} onChange={(e) => onChange(e.target.checked)} /> Grad
  </label>
);

export const CoursesPanel = ({ courses, onAdd, onUpdate, onDelete, onMove }: {
  courses: Course[];
  /** Resolves true when saved. */
  onAdd: (c: Course) => Promise<boolean>;
  onUpdate: (oldCode: string, c: Course) => void;
  onDelete: (c: Course) => void;
  onMove: (from: number, to: number) => void;
}) => {
  const [draft, setDraft] = useState<Course>(blank);
  const add = async () => {
    if (await onAdd({ code: draft.code.trim(), name: draft.name.trim(), department: draft.department.trim(), graduate: !!draft.graduate })) {
      setDraft(blank);
    }
  };
  return (
    <div className="space-y-6">
      <PageHead title="Courses">Coursework you've taken. Each edit saves when you leave the field.</PageHead>
      <Banner tone="info">Shown on the Resume page and in the sky's Courses arm, grouped by category, in this order.</Banner>

      <form className="grid gap-2 sm:grid-cols-[7rem_minmax(0,2fr)_minmax(0,1fr)_auto_auto] items-center"
        onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <input className={input} placeholder="Code" aria-label="New course code" value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} />
        <input className={input} placeholder="Name" aria-label="New course name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <input className={input} placeholder="Category (optional)" aria-label="New course category" value={draft.department} onChange={(e) => setDraft({ ...draft, department: e.target.value })} />
        <GradBox checked={!!draft.graduate} onChange={(graduate) => setDraft({ ...draft, graduate })} />
        <button type="submit" className={btnPrimary}>Add course</button>
      </form>

      {courses.length === 0 ? <Empty>No courses yet.</Empty> : (
        <ul className="border-t border-line">
          {courses.map((c, i) => (
            // Keyed by content so the uncontrolled inputs reset when the stored course changes.
            <li key={`${c.code}|${c.name}|${c.department}|${c.graduate}`} className="flex items-start sm:items-center gap-1 border-b border-line py-2">
              <ReorderControls index={i} total={courses.length} onMove={onMove} what="course" />
              <div className="flex-1 min-w-0 grid gap-1.5 sm:grid-cols-[6.5rem_minmax(0,2fr)_minmax(0,1fr)_auto] items-center">
                <input className={`${input} font-medium`} defaultValue={c.code} placeholder="Code" aria-label="Course code"
                  onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== c.code) onUpdate(c.code, { ...c, code: v }); }} />
                <input className={input} defaultValue={c.name} aria-label="Course name"
                  onBlur={(e) => { if (e.target.value !== c.name) onUpdate(c.code, { ...c, name: e.target.value }); }} />
                <input className={input} defaultValue={c.department || ''} placeholder="Category" aria-label="Course category"
                  onBlur={(e) => { if (e.target.value !== (c.department || '')) onUpdate(c.code, { ...c, department: e.target.value }); }} />
                <GradBox checked={!!c.graduate} onChange={(graduate) => onUpdate(c.code, { ...c, graduate })} />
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
