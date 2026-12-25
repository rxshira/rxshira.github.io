import type { Project } from '../../context/DataContext';
import type { ListKey } from '../../context/DataContext';
import type { Topic } from '../../lib/entries';
import { PageHead, ReorderControls, StarToggle, Section, Empty } from './ui';
import { SkyThumb } from './Sky';
import { hint } from './styles';

const TOPIC_OF: Record<ListKey, string> = { work: 'Experience', research: 'Research', projects: 'Projects' };
const LISTS: ListKey[] = ['work', 'research', 'projects'];

export const FeaturedPanel = ({ lists, topics, busy, onStar, onMoveStarred }: {
  lists: Record<ListKey, Project[]>;
  topics: Topic[];
  busy: boolean;
  onStar: (list: ListKey, p: Project) => void;
  onMoveStarred: (list: ListKey, from: number, to: number) => void;
}) => (
  <div className="space-y-10">
    <PageHead title="Featured">
      A topic with 4 or fewer entries shows all of them. With 5 or more, it shows 3 and "See more":
      starred entries go first in those 3, in the order below. Stars work in Experience, Research and Projects.
    </PageHead>
    {LISTS.map((listKey) => {
      const items = lists[listKey];
      const topic = topics.find((t) => t.name === TOPIC_OF[listKey]);
      const front = new Set((topic?.shown || []).map((e) => 'id' in e.source ? e.source.id : ''));
      const byId = new Map((topic?.entries || []).map((e) => ['id' in e.source ? e.source.id : '', e]));
      const starred = items.filter((p) => p.featured);
      const ordered = [...starred, ...items.filter((p) => !p.featured)];
      return (
        <Section key={listKey} title={TOPIC_OF[listKey]}
          note={items.length >= 5
            ? `${items.length} entries: the Resume page shows 3, starred first.`
            : `${items.length} ${items.length === 1 ? 'entry' : 'entries'}: all show on the Resume page, so stars don't change anything yet.`}>
          {items.length === 0 ? <Empty>No entries yet.</Empty> : (
            <ul className="border-t border-line">
              {ordered.map((p) => {
                const isStarred = !!p.featured;
                const starIndex = starred.findIndex((s) => s.id === p.id);
                const entry = byId.get(p.id);
                return (
                  <li key={p.id} className="flex items-center gap-1 sm:gap-2 border-b border-line py-2 min-h-[72px]">
                    {isStarred
                      ? <ReorderControls index={starIndex} total={starred.length} onMove={(a, b) => onMoveStarred(listKey, a, b)} what="starred entry" />
                      : <span className="w-11 shrink-0" aria-hidden="true" />}
                    {entry && <SkyThumb name={entry.sky} className="hidden min-[420px]:block w-14 shrink-0" scale={0.9} />}
                    <div className="flex-1 min-w-0 py-1">
                      <p className={`truncate text-[18px] font-medium leading-tight tracking-[-0.02em] ${isStarred ? 'text-white' : 'text-soft'}`}>{entry?.title || p.title}</p>
                      <p className="truncate text-[14.5px] text-muted">{entry?.meta || p.subtitle}</p>
                      {items.length >= 5 && (
                        <p className={`text-[13px] ${front.has(p.id) ? 'text-soft' : 'text-dim'}`}>
                          {front.has(p.id) ? 'On the Resume page' : 'Under "See more"'}
                        </p>
                      )}
                    </div>
                    <StarToggle on={isStarred} disabled={busy} onClick={() => onStar(listKey, p)}
                      label={isStarred ? `Unstar "${p.title}"` : `Star "${p.title}"`} />
                  </li>
                );
              })}
            </ul>
          )}
          {starred.length > 3 && <p className={hint}>Only the first 3 starred entries fit on the Resume page.</p>}
        </Section>
      );
    })}
    <p className={hint}>Teaching, Honors and Leadership show in list order; reorder them in their own tabs.</p>
  </div>
);
