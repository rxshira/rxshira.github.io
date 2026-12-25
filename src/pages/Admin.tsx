import { useState, useEffect, useCallback, useRef, useMemo, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, LogOut, Loader2, CheckCircle2, AlertTriangle, RotateCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData, type ListKey, type ReorderableKey } from '../context/DataContext';
import type { Project, Award, Volunteering, Teaching, Course, SiteSettings } from '../context/DataContext';
import { toSaveError, keyOf, newId, sameContent, fixProject, fixVolunteering, DOC_LIMIT_BYTES } from '../lib/siteContent';
import { safeHref, safeImageSrc, safeSpotifyEmbed, safeMailto } from '../lib/safeUrl';
import { buildTopics, type ContentLists, type Entry, type Photo } from '../lib/entries';
import { planBuiltIns, planEducation } from './admin/builtIns';
import { Banner, PageHead } from './admin/ui';
import { EntryList, type ListRow } from './admin/EntryList';
import { ProjectEditor, TeachingEditor, VolunteeringEditor, AwardEditor } from './admin/Editors';
import { SettingsPanel } from './admin/SettingsPanel';
import { FeaturedPanel } from './admin/FeaturedPanel';
import { CoursesPanel } from './admin/CoursesPanel';
import { btnPrimary, btnLink, input, labelText } from './admin/styles';
import {
  badUrls, previewEntry, withCleanDisplay, cleanAboutLink, type Draft, type Notice,
} from './admin/utils';

type Tab = 'featured' | ListKey | 'teaching' | 'awards' | 'volunteering' | 'courses' | 'settings';

const TABS: { id: Tab; label: string; note?: string }[] = [
  { id: 'featured', label: 'Featured' },
  { id: 'work', label: 'Experience' },
  { id: 'research', label: 'Research' },
  { id: 'projects', label: 'Projects' },
  { id: 'teaching', label: 'Teaching' },
  { id: 'awards', label: 'Honors' },
  { id: 'volunteering', label: 'Leadership' },
  { id: 'courses', label: 'Education', note: 'Resume page and sky' },
  { id: 'settings', label: 'Settings' },
];
const LIST_LABELS: Record<ListKey, string> = { work: 'Experience', research: 'Research', projects: 'Projects' };
const LIST_TABS: ListKey[] = ['work', 'research', 'projects'];
const isListTab = (t: Tab): t is ListKey => (LIST_TABS as string[]).includes(t);

const STATUS_TEXT = {
  live: 'Live: connected',
  loading: 'Connecting…',
  local: 'No database configured',
  offline: 'Offline: not updating live',
} as const;

const Admin = () => {
  const { user, logout, isSiteAdmin, loading: authLoading, loginWithGoogle } = useAuth();
  const {
    projects, work, research, courses, awards, volunteering, teaching, settings, status, docBytes,
    addItem, updateItem, deleteItem, moveItem, setStar,
    addCourse, updateCourse, moveCourse, deleteCourse,
    addAward, updateAward, deleteAward,
    addVolunteering, updateVolunteering, deleteVolunteering,
    addTeaching, updateTeaching, deleteTeaching,
    updateSettings, reorderItem, reorderFeatured,
  } = useData();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<Tab>('work');
  const lists: Record<ListKey, Project[]> = useMemo(() => ({ projects, work, research }), [projects, work, research]);
  const content: ContentLists = useMemo(
    () => ({ work, research, projects, teaching, awards, volunteering }),
    [work, research, projects, teaching, awards, volunteering]);
  const topics = useMemo(() => buildTopics(content), [content]);
  // Formerly built-in content still to be written to the database (once, see admin/builtIns).
  const builtIns = useMemo(
    () => (status === 'live' ? planBuiltIns(content, settings) : null),
    [status, content, settings]);
  const [builtInsProgress, setBuiltInsProgress] = useState<string | null>(null);
  const saveBuiltIns = async () => {
    if (!builtIns) return;
    const { updates, adds, count } = builtIns;
    const changes = { ...builtIns.settings };
    let done = 0;
    const step = async (label: string, fn: () => Promise<void>) => {
      setBuiltInsProgress(`Saving ${++done} of ${count}: ${label}…`);
      await fn();
    };
    try {
      for (const u of updates) {
        await step(u.label, () => {
          switch (u.list) {
            case 'teaching': return updateTeaching(u.item as Teaching, u.original as Teaching);
            case 'awards': return updateAward(u.item as Award, u.original as Award);
            case 'volunteering': return updateVolunteering(u.item as Volunteering, u.original as Volunteering);
            default: return updateItem(u.list, u.item as Project, u.original as Project);
          }
        });
      }
      for (const a of adds) await step(a.label, () => addItem(a.list as ListKey, a.item));
      const toFile = (dataUrl: string, name: string) => {
        // Decoded by hand: the site's security policy doesn't let fetch() read data: URLs.
        const [head, body] = dataUrl.split(/,(.*)/s);
        const raw = /;base64$/i.test(head) ? atob(body) : decodeURIComponent(body);
        return new File([Uint8Array.from(raw, (c) => c.charCodeAt(0))], name, { type: /^data:([^;,]+)/.exec(head)?.[1] ?? '' });
      };
      const { uploadSitePhoto } = await import('../lib/sitePhotos');
      for (const k of ['heroImage', 'aboutImage'] as const) {
        const v = settings[k];
        if (v?.startsWith('data:')) {
          await step(k === 'heroImage' ? 'portrait photo' : 'About photo', async () => {
            changes[k] = (await uploadSitePhoto(toFile(v, k), 'settings')).url;
          });
        }
      }
      if (Object.keys(changes).length) await step('settings', () => updateSettings(changes, settings));
      setBuiltInsProgress(null);
      showNotice({ kind: 'saved', text: 'Saved. Everything the site shows now comes from your database.' });
    } catch (e) {
      setBuiltInsProgress(null);
      const err = toSaveError(e);
      showNotice({ kind: 'error', text: `Stopped after ${done - 1} of ${count}: ${err.message} Press the button again to finish (it skips what's done).`, error: err });
    }
  };
  // Degree and semesters from the transcript, also written once.
  const education = useMemo(() => (status === 'live' ? planEducation(courses, settings) : null), [status, courses, settings]);
  const saveEducation = async () => {
    if (!education) return;
    const { updates, adds, count } = education;
    let done = 0;
    const step = async (label: string, fn: () => Promise<void>) => { setBuiltInsProgress(`Saving ${++done} of ${count}: ${label}…`); await fn(); };
    try {
      for (const u of updates) await step(u.code, () => updateCourse(u.code, u.changes));
      for (const c of [...adds].reverse()) await step(c.code, () => addCourse(c)); // each goes to the top
      await step('degree', () => updateSettings(education.settings, settings));
      showNotice({ kind: 'saved', text: 'Saved. Your degree and semesters are on the site.' });
    } catch (e) {
      const err = toSaveError(e);
      showNotice({ kind: 'error', text: `Stopped after ${done - 1} of ${count}: ${err.message} Press the button again to finish (it skips what's done).`, error: err });
    }
    setBuiltInsProgress(null);
  };
  // Saved entries as the site shows them, to label the lists.
  const shownBySource = useMemo(() => {
    const m = new Map<string, Entry>();
    topics.forEach((t) => t.entries.forEach((e) => { if ('id' in e.source) m.set(`${e.source.list}:${e.source.id}`, e); }));
    return m;
  }, [topics]);

  // ---- drafts (one editor open at a time) ----
  const [itemDraft, setItemDraft] = useState<(Draft<Project> & { list: ListKey }) | null>(null);
  const [teachingDraft, setTeachingDraft] = useState<Draft<Teaching> | null>(null);
  const [volDraft, setVolDraft] = useState<Draft<Volunteering> | null>(null);
  const [awardDraft, setAwardDraft] = useState<Draft<Award> | null>(null);

  // ---- settings: local edits on top of the settings as they were when editing began ----
  const [baseSettings, setBaseSettings] = useState<SiteSettings>(settings);
  const [localSettings, setLocalSettings] = useState<SiteSettings>(settings);
  const settingsDirty = !sameContent(localSettings, baseSettings);
  const settingsChangedElsewhere = settingsDirty && !sameContent(settings, baseSettings);
  useEffect(() => {
    // Follow the live settings only while nothing is being edited here.
    if (!settingsDirty) {
      setBaseSettings(settings);
      setLocalSettings(settings);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings]);

  const editorOpen = !!(itemDraft || teachingDraft || volDraft || awardDraft);
  const hasUnsaved = editorOpen || settingsDirty;
  const signedInAsAdmin = !!user && isSiteAdmin;

  // ---- auth gating (UX only: firestore.rules is what actually blocks writes) ----
  useEffect(() => {
    if (authLoading) return;
    // Don't throw away unsaved edits if the session ends mid-edit; show a banner instead.
    if (!signedInAsAdmin && !hasUnsaved) navigate('/admin/login');
  }, [authLoading, signedInAsAdmin, hasUnsaved, navigate]);

  // Warn before leaving the page with unsaved edits.
  useEffect(() => {
    if (!hasUnsaved) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [hasUnsaved]);

  // Keep the active tab visible in the phone tab bar (it scrolls sideways).
  useEffect(() => {
    const el = document.querySelector<HTMLElement>('[data-mobile-tab][aria-current="page"]');
    const bar = el?.parentElement;
    if (el && bar) bar.scrollLeft = el.offsetLeft - (bar.clientWidth - el.offsetWidth) / 2;
  }, [activeTab]);

  // ---- save status / retry ----
  const [notice, setNotice] = useState<Notice | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(noticeTimer.current), []);

  const showNotice = useCallback((n: Notice | null) => {
    clearTimeout(noticeTimer.current);
    setNotice(n);
    if (n?.kind === 'saved') noticeTimer.current = setTimeout(() => setNotice(null), 3000);
  }, []);

  /**
   * Run one save with visible status. On a concurrent-edit conflict, ask whether to
   * overwrite (by running `overwrite`). Resolves true when the change was saved.
   */
  const run = useCallback(async (
    what: string,
    fn: () => Promise<void>,
    opts: { overwrite?: () => Promise<void>; onSuccess?: () => void } = {},
  ): Promise<boolean> => {
    showNotice({ kind: 'saving', text: `Saving ${what}…` });
    try {
      await fn();
      showNotice({ kind: 'saved', text: `Saved ${what}.` });
      opts.onSuccess?.();
      return true;
    } catch (e) {
      const err = toSaveError(e);
      if (err.kind === 'conflict' && opts.overwrite) {
        showNotice(null);
        const ok = window.confirm(`${err.message}\n\nOK = overwrite it with your version.\nCancel = keep editing (your edits stay in the form).`);
        if (ok) return run(what, opts.overwrite, { onSuccess: opts.onSuccess });
        showNotice({ kind: 'error', text: 'Not saved: kept the other change. Your edits are still in the form.', error: err });
        return false;
      }
      const canRetry = err.kind === 'network' || err.kind === 'auth' || err.kind === 'not-ready' || err.kind === 'unknown';
      showNotice({
        kind: 'error',
        text: `Couldn't save ${what}. ${err.message}`,
        error: err,
        retry: canRetry ? () => { void run(what, fn, opts); } : undefined,
      });
      return false;
    }
  }, [showNotice]);

  const saving = notice?.kind === 'saving';
  const confirmDiscard = () => !hasUnsaved || window.confirm('Discard your unsaved changes?');
  const closeEditors = () => { setItemDraft(null); setTeachingDraft(null); setVolDraft(null); setAwardDraft(null); };
  const switchTab = (tab: Tab) => {
    if (tab === activeTab) return;
    if (editorOpen && !window.confirm('Discard the entry you are editing?')) return;
    closeEditors();
    setActiveTab(tab);
    window.scrollTo(0, 0);
  };

  const handleLogout = async () => {
    if (!confirmDiscard()) return;
    await logout();
    navigate('/');
  };

  /** Upload a settings photo (portrait, About photo) to Storage and use its URL. */
  const handleImage = async (file: File | undefined, apply: (url: string) => void) => {
    if (!file) return;
    try {
      showNotice({ kind: 'saving', text: 'Uploading photo…' });
      const { uploadSitePhoto } = await import('../lib/sitePhotos');
      apply((await uploadSitePhoto(file, 'settings')).url);
      showNotice({ kind: 'saved', text: 'Photo uploaded. Press Save to use it.' });
    } catch (e) {
      const code = (e as { code?: string })?.code;
      showNotice({ kind: 'error', text: code === 'storage/unauthorized' ? 'Not allowed: sign in again as the site admin, then retry.' : (e as Error).message });
    }
  };

  // ---- concurrent-edit detection for the open editor ----
  const liveState = <T,>(list: T[], draft: Draft<T> | null, fix: (x: Record<string, unknown>) => unknown = (x) => x) => {
    if (!draft?.original) return { changed: false, deleted: false };
    const live = list.find(x => keyOf(x) === keyOf(draft.original));
    if (!live) return { changed: false, deleted: true };
    return {
      changed: !sameContent(fix(live as Record<string, unknown>), fix(draft.original as Record<string, unknown>)),
      deleted: false,
    };
  };

  // ---- savers ----
  /** Delete the uploaded photos and papers that are no longer on an entry (after it saved). */
  type Stored = Pick<Photo, 'path'>;
  const dropFiles = (before: Stored[], after: Stored[]) => {
    const keep = new Set(after.map(p => p.path).filter(Boolean));
    const gone = before.map(p => p.path).filter((p): p is string => !!p && !keep.has(p));
    if (gone.length) void import('../lib/sitePhotos').then(m => m.deleteSitePhotos(gone));
  };

  const saveItem = async () => {
    if (!itemDraft) return;
    const { list, original } = itemDraft;
    const item: Project = withCleanDisplay({
      ...itemDraft.item,
      id: itemDraft.item.id || newId(),
      title: (itemDraft.item.title || '').trim(),
      featured: !!itemDraft.item.featured,
      techStack: itemDraft.item.techStack || [],
      ...(itemDraft.item.papers ? { papers: itemDraft.item.papers.map((p) => ({ ...p, label: p.label.trim(), url: p.url.trim() })).filter((p) => p.label || p.url) } : {}),
    });
    const nowhere = item.papers?.find((p) => !safeHref(p.url));
    if (!item.title) return showNotice({ kind: 'error', text: 'Give the entry a full name before saving.' });
    const bad = badUrls([['GitHub', item.links?.github], ['Website', item.links?.website], ['Video', item.links?.video]]);
    if (bad.length) return showNotice({ kind: 'error', text: `These links aren't valid http(s) URLs: ${bad.join(', ')}.` });
    if (nowhere) return showNotice({ kind: 'error', text: `The paper "${nowhere.label || nowhere.url}" needs a valid http(s) link.` });
    if (item.imagePath && !safeImageSrc(item.imagePath)) {
      return showNotice({ kind: 'error', text: 'The image must be an uploaded photo, an http(s) URL, or a file name in /images.' });
    }
    await run(`"${item.title}"`,
      () => original ? updateItem(list, item, original) : addItem(list, item),
      {
        overwrite: original ? () => updateItem(list, item, original, true) : undefined,
        onSuccess: () => { setItemDraft(null); if (original) dropFiles([...original.photos ?? [], ...original.papers ?? []], [...item.photos ?? [], ...item.papers ?? []]); },
      });
  };

  const saveTeaching = async () => {
    if (!teachingDraft) return;
    const { original } = teachingDraft;
    const t: Teaching = withCleanDisplay({ ...teachingDraft.item, id: teachingDraft.item.id || newId() });
    if (!t.title?.trim()) return showNotice({ kind: 'error', text: 'Give the entry a full name before saving.' });
    await run(`"${t.title}"`,
      () => original ? updateTeaching(t, original) : addTeaching(t),
      { overwrite: original ? () => updateTeaching(t, original, true) : undefined, onSuccess: () => setTeachingDraft(null) });
  };

  const saveVolunteering = async () => {
    if (!volDraft) return;
    const { original } = volDraft;
    const v: Volunteering = withCleanDisplay({
      ...volDraft.item,
      id: volDraft.item.id || newId(),
      achievements: (volDraft.item.achievements || []).map(a => a.trim()).filter(Boolean),
    });
    if (!v.title?.trim()) return showNotice({ kind: 'error', text: 'Give the entry a full name before saving.' });
    if (badUrls([['Link', v.link]]).length) return showNotice({ kind: 'error', text: "The link isn't a valid http(s) URL." });
    await run(`"${v.title}"`,
      () => original ? updateVolunteering(v, original) : addVolunteering(v),
      { overwrite: original ? () => updateVolunteering(v, original, true) : undefined, onSuccess: () => setVolDraft(null) });
  };

  const saveAward = async () => {
    if (!awardDraft) return;
    const { original } = awardDraft;
    // Older awards have no id and are identified by title (keep it that way so the saved
    // entry is still found); new ones get an id so the title can be edited freely.
    const a: Award = withCleanDisplay(original ? { ...awardDraft.item } : { ...awardDraft.item, id: awardDraft.item.id || newId() });
    if (!a.title?.trim()) return showNotice({ kind: 'error', text: 'Give the honor a name before saving.' });
    await run(`"${a.title}"`,
      () => original ? updateAward(a, original) : addAward(a),
      { overwrite: original ? () => updateAward(a, original, true) : undefined, onSuccess: () => setAwardDraft(null) });
  };

  const saveSettings = async () => {
    const s = localSettings;
    const colorChanged = s.primaryColor !== baseSettings.primaryColor;
    const problems = [
      ...badUrls([['LinkedIn', s.linkedin], ['X', s.xcom], ['GitHub', s.github]]),
      ...(s.aboutLinks || []).filter(l => l.url && !safeHref(l.url)).map(l => `About link "${l.label || l.url}"`),
      ...(s.spotifyLink && !safeSpotifyEmbed(s.spotifyLink) ? ['Spotify (must be an https://open.spotify.com/ link)'] : []),
      ...(s.emails || []).filter(e => !safeMailto(e)).map(e => `email "${e}"`),
      ...(colorChanged && !/^#[0-9a-f]{6}$/i.test(s.primaryColor || '') ? ['Cursor trail colour (use #RRGGBB)'] : []),
    ];
    if (problems.length) return showNotice({ kind: 'error', text: `Fix these before saving: ${problems.join(', ')}.` });

    const next: SiteSettings = {
      ...s,
      aboutLinks: (s.aboutLinks || []).filter(l => (l.label || '').trim() || (l.url || '').trim()).map(cleanAboutLink),
    };
    // Only the fields actually edited here are written.
    const changes = (Object.keys(next) as (keyof SiteSettings)[])
      .filter(k => !sameContent(next[k], baseSettings[k]))
      .reduce<Partial<SiteSettings>>((acc, k) => ({ ...acc, [k]: next[k] }), {});
    if (Object.keys(changes).length === 0) {
      setLocalSettings(baseSettings);
      return showNotice({ kind: 'saved', text: 'No changes to save.' });
    }

    await run('settings',
      () => updateSettings(changes, baseSettings),
      {
        overwrite: () => updateSettings(changes),
        onSuccess: () => { setLocalSettings(next); setBaseSettings(next); },
      });
  };

  const discardSettings = () => {
    if (!window.confirm('Discard your unsaved settings changes?')) return;
    setBaseSettings(settings);
    setLocalSettings(settings);
  };

  const reorder = (type: ReorderableKey) => (from: number, to: number) => {
    void run('new order', () => reorderItem(type, from, to));
  };
  const confirmDelete = (title: string, fn: () => Promise<void>) => {
    if (window.confirm(`Delete "${title}"? This can't be undone.`)) void run(`deletion of "${title}"`, fn);
  };
  const toggleStar = (list: ListKey, p: Project) => {
    void run(`star for "${p.title}"`, () => setStar(list, p.id, !p.featured));
  };

  // ---- render ----
  if (authLoading) {
    return (
      <div className="min-h-screen bg-night text-soft font-grotesk flex items-center justify-center gap-2">
        <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> Checking sign-in…
      </div>
    );
  }
  if (!signedInAsAdmin && !hasUnsaved) return null;

  const usagePct = docBytes != null ? Math.min(100, Math.round((docBytes / DOC_LIMIT_BYTES) * 100)) : null;
  const shown = (list: string, id: string) => shownBySource.get(`${list}:${id}`);

  const listHead = (title: string, intro: ReactNode, onAdd?: () => void, addText = 'Add entry') => (
    <PageHead title={title} action={onAdd && <button type="button" onClick={onAdd} className={btnPrimary}>{addText}</button>}>
      {intro}
    </PageHead>
  );

  const statusInfo = (
    <div className="space-y-2 text-[14px]">
      <p className={`flex items-center gap-2 ${status === 'live' ? 'text-soft' : 'text-[#E9D29A]'}`}>
        <span className={`inline-block w-2 h-2 rounded-full ${status === 'live' ? 'bg-[#8FC9A0]' : 'bg-[#C9A452]'}`} aria-hidden="true" />
        {STATUS_TEXT[status]}
      </p>
      {usagePct != null && (
        <div title="Firestore allows 1 MiB for all site content (uploaded photos count)">
          <div className="flex justify-between text-muted"><span>Storage used</span><span>{usagePct}%</span></div>
          <div className="mt-1 h-1 rounded bg-line" role="progressbar" aria-label="Storage used" aria-valuenow={usagePct} aria-valuemin={0} aria-valuemax={100}>
            <div className={`h-1 rounded ${usagePct > 85 ? 'bg-[#D07070]' : usagePct > 65 ? 'bg-[#C9A452]' : 'bg-ink'}`} style={{ width: `${usagePct}%` }} />
          </div>
        </div>
      )}
    </div>
  );

  const tabButton = (t: typeof TABS[number], mobile: boolean) => {
    const active = activeTab === t.id;
    const dot = t.id === 'settings' && settingsDirty ? ' •' : '';
    return (
      <button key={t.id} type="button" onClick={() => switchTab(t.id)} aria-current={active ? 'page' : undefined}
        data-mobile-tab={mobile || undefined}
        className={mobile
          ? `shrink-0 min-h-[44px] px-1 text-[16px] whitespace-nowrap border-b-2 ${active ? 'border-ink text-ink font-semibold' : 'border-transparent text-muted'}`
          : `w-full flex items-baseline justify-between gap-2 min-h-[40px] text-left text-[17px] ${active ? 'text-ink font-semibold' : 'text-muted hover:text-ink'}`}>
        <span>{t.label}{dot}</span>
        {!mobile && t.note && <span className="text-[12px] font-normal text-dim">{t.note}</span>}
      </button>
    );
  };

  return (
    <div className="min-h-screen bg-night text-ink font-grotesk antialiased">
      {/* Sidebar (desktop) */}
      <aside className="hidden md:flex fixed inset-y-0 left-0 z-20 w-60 flex-col gap-6 border-r border-line bg-night px-6 py-7 overflow-y-auto">
        <div>
          <p className="text-[24px] font-medium tracking-[-0.03em] leading-tight">Site admin</p>
          <p className="mt-1 truncate text-[14px] text-muted">{user?.email || 'Signed out'}</p>
        </div>
        {statusInfo}
        <nav aria-label="Admin sections" className="flex-1 border-t border-line pt-3">
          {TABS.map((t) => tabButton(t, false))}
        </nav>
        <div className="border-t border-line pt-3 flex flex-col items-start">
          <a href="#/" className={btnLink} target="_blank" rel="noopener noreferrer">View the site</a>
          <button type="button" onClick={handleLogout} className={btnLink}><LogOut className="w-4 h-4" aria-hidden="true" /> Log out</button>
        </div>
      </aside>

      {/* Top bar (phone / tablet) */}
      <header className="md:hidden sticky top-0 z-20 bg-night/95 backdrop-blur border-b border-line">
        <div className="flex items-center justify-between gap-3 px-4 pt-3">
          <div className="min-w-0">
            <p className="text-[20px] font-medium tracking-[-0.03em] leading-tight">Site admin</p>
            <p className="truncate text-[13px] text-muted">{user?.email || 'Signed out'} · {STATUS_TEXT[status]}{usagePct != null ? ` · ${usagePct}% storage` : ''}</p>
          </div>
          <button type="button" onClick={handleLogout} className={`${btnLink} shrink-0`}>Log out</button>
        </div>
        <nav aria-label="Admin sections" className="flex gap-5 overflow-x-auto px-4 [scrollbar-width:none]">
          {TABS.map((t) => tabButton(t, true))}
          <span className="shrink-0 w-1" aria-hidden="true" />
        </nav>
      </header>

      <main className="md:ml-60 px-4 sm:px-8 lg:px-12 pt-6 md:pt-10 pb-0">
        <div className="max-w-5xl mx-auto space-y-6">
          {!signedInAsAdmin && (
            <Banner tone="error" actions={<>
              <button type="button" onClick={() => loginWithGoogle()} className={btnLink}>Sign in with Google</button>
              <a href="#/admin/login" target="_blank" rel="noopener noreferrer" className={btnLink}>Email sign-in (new tab)</a>
            </>}>
              You're signed out (or not signed in with the admin account). Your unsaved edits are still here: sign in again, then save.
            </Banner>
          )}
          {builtIns && builtIns.count > 0 && (
            <Banner tone="info" actions={
              <button type="button" className={btnPrimary} disabled={!!builtInsProgress || saving} onClick={() => { void saveBuiltIns(); }}>
                {builtInsProgress ? 'Saving…' : 'Save to database'}
              </button>}>
              <b className="text-ink font-medium">One-time step: save the built-in content to your database.</b>{' '}
              The site now shows only what's stored. This writes the headlines, facts, constellations, photos and settings
              it used to fill in from code{builtIns.adds.length ? `, and adds ${builtIns.adds.map(a => a.label).join(', ')} to Projects` : ''}{' '}
              ({builtIns.count} saves). Nothing you've already set is overwritten.
              {builtInsProgress && <span className="block mt-1 text-soft">{builtInsProgress}</span>}
            </Banner>
          )}
          {education && education.count > 0 && (
            <Banner tone="info" actions={
              <button type="button" className={btnPrimary} disabled={!!builtInsProgress || saving} onClick={() => { void saveEducation(); }}>Save education</button>}>
              <b className="text-ink font-medium">One-time step: add your degree and semesters.</b>{' '}
              {education.settings.degree ? `Saves "${education.settings.degree}" and fills in` : 'Fills in'} the semester of {education.updates.length} courses
              {education.adds.length ? `, and adds ${education.adds.map((c) => c.code).join(', ')}` : ''}. You can change any of it under Education.
              {builtInsProgress && <span className="block mt-1 text-soft">{builtInsProgress}</span>}
            </Banner>
          )}
          {status !== 'live' && status !== 'loading' && (
            <Banner>
              Not connected to the database right now, so what you see may be out of date. Saving is disabled until the connection comes back (it retries automatically).
            </Banner>
          )}

          <div className="pb-24">
            {activeTab === 'featured' && (
              <FeaturedPanel lists={lists} topics={topics} busy={saving} onStar={toggleStar}
                onMoveStarred={(list, a, b) => { void run('new order', () => reorderFeatured(list, a, b)); }} />
            )}

            {activeTab === 'settings' && (
              <SettingsPanel local={localSettings} setLocal={setLocalSettings} dirty={settingsDirty}
                changedElsewhere={settingsChangedElsewhere} saving={saving}
                onSave={() => { void saveSettings(); }} onDiscard={discardSettings}
                onImage={(file, apply) => { void handleImage(file, apply); }} />
            )}

            {isListTab(activeTab) && (() => {
              const listKey = activeTab;
              const items = lists[listKey];
              if (itemDraft) {
                const d = itemDraft;
                const set = (patch: Partial<Project>) => setItemDraft(prev => prev && { ...prev, item: { ...prev.item, ...patch } });
                const moveControl = d.original && (
                  <label className="flex items-center gap-2">
                    <span className={`${labelText} whitespace-nowrap`}>Move to</span>
                    <select value={d.list} className={`${input} w-auto`}
                      onChange={e => {
                        const target = e.target.value as ListKey;
                        if (target === d.list || !d.item.id) return;
                        if (!sameContent(fixProject(d.item as unknown as Record<string, unknown>), fixProject(d.original as unknown as Record<string, unknown>))
                          && !window.confirm('Moving uses the saved version; your unsaved edits to this entry will be discarded. Continue?')) return;
                        void run(`move of "${d.item.title}"`, () => moveItem(d.list, target, d.item.id), { onSuccess: () => setItemDraft(null) });
                      }}>
                      {LIST_TABS.map(k => <option key={k} value={k}>{LIST_LABELS[k]}</option>)}
                    </select>
                  </label>
                );
                return (
                  <ProjectEditor item={d.item} isNew={!d.original} set={set} topic={LIST_LABELS[d.list]}
                    onSave={() => { void saveItem(); }} onClose={() => setItemDraft(null)} saving={saving}
                    live={liveState(lists[d.list], d, fixProject)}
                    preview={previewEntry(content, d.list, d.item, d.original)}
                    moveControl={moveControl} canUpload={status === 'live' && !!user} />
                );
              }
              const rows: ListRow[] = items.map((p) => {
                const e = shown(listKey, p.id);
                return {
                  key: p.id, title: e?.title || p.title, sub: e?.meta || p.subtitle, sky: e?.sky, starred: !!p.featured,
                  onStar: () => toggleStar(listKey, p),
                  onEdit: () => setItemDraft({ list: listKey, original: p, item: { ...p, links: { ...(p.links || {}) } } }),
                  onDelete: () => confirmDelete(p.title, () => deleteItem(listKey, p.id).then(() => dropFiles([...p.photos ?? [], ...p.papers ?? []], []))),
                };
              });
              return (
                <>
                  {listHead(LIST_LABELS[listKey], 'In the order the site lists them. A star puts an entry first when the topic has 5 or more.',
                    () => setItemDraft({ list: listKey, original: null, item: { id: newId(), title: '', subtitle: '', timeline: '', description: '', techStack: [], links: {}, featured: false } }))}
                  <EntryList rows={rows} onMove={reorder(listKey)} busy={saving}
                    emptyText="Nothing here yet. Add an entry, or open one in another topic and use Move to." />
                </>
              );
            })()}

            {activeTab === 'teaching' && (teachingDraft ? (
              <TeachingEditor item={teachingDraft.item} isNew={!teachingDraft.original}
                set={(patch) => setTeachingDraft(prev => prev && { ...prev, item: { ...prev.item, ...patch } })}
                onSave={() => { void saveTeaching(); }} onClose={() => setTeachingDraft(null)} saving={saving}
                live={liveState(teaching, teachingDraft)}
                preview={previewEntry(content, 'teaching', teachingDraft.item, teachingDraft.original)} />
            ) : (
              <>
                {listHead('Teaching', 'In the order the site lists them.',
                  () => setTeachingDraft({ original: null, item: { id: newId(), title: '', role: 'Teaching Assistant', organization: '', timeline: '', description: '' } }))}
                <EntryList onMove={reorder('teaching')} emptyText="No teaching entries yet."
                  rows={teaching.map((t) => {
                    const e = shown('teaching', t.id);
                    return {
                      key: t.id, title: e?.title || t.title, sub: e?.meta || [t.role, t.organization].filter(Boolean).join(', '), sky: e?.sky,
                      onEdit: () => setTeachingDraft({ original: t, item: { ...t } }),
                      onDelete: () => confirmDelete(t.title, () => deleteTeaching(t.id)),
                    };
                  })} />
              </>
            ))}

            {activeTab === 'volunteering' && (volDraft ? (
              <VolunteeringEditor item={volDraft.item} isNew={!volDraft.original}
                set={(patch) => setVolDraft(prev => prev && { ...prev, item: { ...prev.item, ...patch } })}
                onSave={() => { void saveVolunteering(); }} onClose={() => setVolDraft(null)} saving={saving}
                live={liveState(volunteering, volDraft, fixVolunteering)}
                preview={previewEntry(content, 'volunteering', volDraft.item, volDraft.original)} />
            ) : (
              <>
                {listHead('Leadership', 'Service and leadership, in the order the site lists them.',
                  () => setVolDraft({ original: null, item: { id: newId(), title: '', organization: '', timeline: '', description: '', achievements: [] } }))}
                <EntryList onMove={reorder('volunteering')} emptyText="No leadership entries yet."
                  rows={volunteering.map((v) => {
                    const e = shown('volunteering', v.id);
                    return {
                      key: v.id, title: e?.title || v.title, sub: e?.meta || v.organization, sky: e?.sky,
                      onEdit: () => setVolDraft({ original: v, item: { ...v, achievements: [...(v.achievements || [])] } }),
                      onDelete: () => confirmDelete(v.title, () => deleteVolunteering(v.id)),
                    };
                  })} />
              </>
            ))}

            {activeTab === 'awards' && (awardDraft ? (
              <AwardEditor item={awardDraft.item} isNew={!awardDraft.original}
                set={(patch) => setAwardDraft(prev => prev && { ...prev, item: { ...prev.item, ...patch } })}
                onSave={() => { void saveAward(); }} onClose={() => setAwardDraft(null)} saving={saving}
                live={liveState(awards, awardDraft)}
                preview={previewEntry(content, 'awards', awardDraft.item, awardDraft.original)} />
            ) : (
              <>
                {listHead('Honors', 'Awards, in the order the site lists them.',
                  () => setAwardDraft({ original: null, item: { id: newId(), title: '', date: '', description: '' } }), 'Add honor')}
                <EntryList onMove={reorder('awards')} emptyText="No honors yet."
                  rows={awards.map((a) => {
                    const e = shown('awards', a.id || a.title);
                    return {
                      key: keyOf(a), title: e?.title || a.title, sub: e?.meta || a.date, sky: e?.sky,
                      onEdit: () => setAwardDraft({ original: a, item: { ...a } }),
                      onDelete: () => confirmDelete(a.title, () => deleteAward(keyOf(a))),
                    };
                  })} />
              </>
            ))}

            {activeTab === 'courses' && (
              <CoursesPanel courses={courses} settings={settings} onMove={(code, by) => run('new order', () => moveCourse(code, by))}
                onSettings={(changes) => run('education', () => updateSettings(changes, settings))}
                onAdd={(c: Course) => {
                  if (!c.code || !c.name) { showNotice({ kind: 'error', text: 'A course needs a code and a name.' }); return Promise.resolve(false); }
                  return run(`course ${c.code}`, () => addCourse(c));
                }}
                onUpdate={(oldCode, changes) => run(`course ${changes.code ?? oldCode}`, () => updateCourse(oldCode, changes))}
                onProblem={(text) => showNotice({ kind: 'error', text })}
                onDelete={(c) => { if (window.confirm(`Delete ${c.code} ${c.name}?`)) void run(`deletion of ${c.code}`, () => deleteCourse(c.code)); }} />
            )}
          </div>
        </div>
      </main>

      {notice && (
        <div role="status" aria-live="polite"
          className={`fixed z-50 bottom-4 left-4 right-4 sm:left-auto sm:bottom-6 sm:right-6 sm:max-w-md rounded-lg border bg-panel p-4 text-[15px] leading-snug shadow-[0_12px_40px_rgba(0,0,0,0.6)] flex items-start gap-3
            ${notice.kind === 'error' ? 'border-[#D07070] text-[#F0B4B4]' : notice.kind === 'saved' ? 'border-[#6FA982] text-[#BFE3C9]' : 'border-edge text-ink'}`}>
          {notice.kind === 'saving' && <Loader2 className="w-5 h-5 animate-spin shrink-0" aria-hidden="true" />}
          {notice.kind === 'saved' && <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />}
          {notice.kind === 'error' && <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />}
          <div className="flex-1 space-y-2">
            <p>{notice.text}</p>
            {notice.kind === 'error' && (notice.retry || notice.error?.kind === 'auth') && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {notice.retry && (
                  <button type="button" onClick={notice.retry} className="inline-flex items-center gap-1.5 min-h-[36px] rounded-lg bg-ink px-3 text-[14px] font-medium text-night">
                    <RotateCw className="w-3.5 h-3.5" aria-hidden="true" /> Retry
                  </button>
                )}
                {notice.error?.kind === 'auth' && <button type="button" onClick={() => loginWithGoogle()} className={`${btnLink} text-[14px]`}>Sign in again (Google)</button>}
                {notice.error?.kind === 'auth' && <a href="#/admin/login" target="_blank" rel="noopener noreferrer" className={`${btnLink} text-[14px]`}>Email sign-in (new tab)</a>}
              </div>
            )}
          </div>
          {notice.kind !== 'saving' && (
            <button type="button" aria-label="Dismiss" onClick={() => showNotice(null)} className="-m-1 p-1 text-muted hover:text-ink"><X className="w-4 h-4" /></button>
          )}
        </div>
      )}
    </div>
  );
};

export default Admin;
