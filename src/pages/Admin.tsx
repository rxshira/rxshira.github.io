import { useState, useEffect, useCallback, useRef, type ChangeEvent, type ReactNode } from 'react';
import { useAuth } from '../context/AuthContext';
import { useData, type ListKey, type ReorderableKey } from '../context/DataContext';
import { useNavigate } from 'react-router-dom';
import {
  Plus, Trash2, Save, X, LogOut, LayoutGrid, BookOpen, Award as AwardIcon, Heart, ChevronUp, ChevronDown,
  Image as ImageIcon, Settings as SettingsIcon, Palette, Star, AlertTriangle, CheckCircle2, Loader2, RotateCw,
} from 'lucide-react';
import type { Project, Award, Volunteering, Teaching, Course, SiteSettings } from '../context/DataContext';
import {
  SaveError, toSaveError, keyOf, newId, sameContent, fixProject, fixVolunteering, DOC_LIMIT_BYTES,
} from '../lib/siteContent';
import { safeHref, safeImageSrc, safeSpotifyEmbed, safeMailto, cssImage } from '../lib/safeUrl';

type Tab = 'featured' | 'work' | 'research' | 'projects' | 'academic' | 'service' | 'awards' | 'settings';
const LIST_LABELS: Record<ListKey, string> = { work: 'Experience', research: 'Research', projects: 'Projects' };
const LIST_TABS: ListKey[] = ['work', 'research', 'projects'];

interface Draft<T> { item: T; original: T | null }
interface Notice { kind: 'saving' | 'saved' | 'error'; text: string; retry?: () => void; error?: SaveError }

const input = 'w-full bg-black/50 border border-white/10 rounded p-3 focus:border-pink outline-none';
const label = 'text-text-gray font-bold uppercase text-[10px]';

// ---- small presentational pieces (defined outside Admin so they don't remount) ----

const ReorderControls = ({ index, total, onMove }: { index: number; total: number; onMove: (from: number, to: number) => void }) => (
  <div className="flex flex-col gap-1 mr-4">
    <button aria-label="Move up" disabled={index === 0} onClick={(e) => { e.stopPropagation(); onMove(index, index - 1); }} className="p-1 hover:bg-white/10 rounded disabled:opacity-20"><ChevronUp className="w-4 h-4" /></button>
    <button aria-label="Move down" disabled={index === total - 1} onClick={(e) => { e.stopPropagation(); onMove(index, index + 1); }} className="p-1 hover:bg-white/10 rounded disabled:opacity-20"><ChevronDown className="w-4 h-4" /></button>
  </div>
);

const Field = ({ name, children }: { name: string; children: ReactNode }) => (
  <label className="block space-y-1">
    <span className={label}>{name}</span>
    {children}
  </label>
);

const NavButton = ({ active, onClick, icon, children }: { active: boolean; onClick: () => void; icon: ReactNode; children: ReactNode }) => (
  <button onClick={onClick} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${active ? 'bg-pink text-white font-bold shadow-[0_0_15px_rgba(var(--pink-rgb)/0.3)]' : 'text-text-gray hover:bg-white/5'}`}>
    {icon} {children}
  </button>
);

const EditorBanner = ({ changed, deleted }: { changed: boolean; deleted: boolean }) => {
  if (!changed && !deleted) return null;
  return (
    <div className="flex items-start gap-2 p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/30 text-yellow-400 text-xs">
      <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
      <p>
        {deleted
          ? 'This entry was deleted in another tab or device while you were editing it. Saving will fail; copy anything you need, or cancel.'
          : "This entry was changed in another tab or device since you opened it. If you save, you'll be asked whether to overwrite that change."}
      </p>
    </div>
  );
};

const byteSize = (s?: string) => (s ? Math.round((s.length * 3) / 4 / 1024) : 0);

// Check every user-entered URL before saving, so a typo doesn't become a dead link.
const badUrls = (pairs: [string, string | undefined][]) =>
  pairs.filter(([, v]) => v && v.trim() && !safeHref(v)).map(([k]) => k);

// Resize a chosen image client-side and hand back a compact JPEG data URL, so it fits
// in the single Firestore content doc (shared 1 MiB limit for ALL content).
const resizeImage = (file: File, maxSize: number, quality: number): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => reject(new Error("That file isn't an image the browser can open."));
      img.onload = () => {
        let { width, height } = img;
        if (width > height && width > maxSize) {
          height = Math.round((height * maxSize) / width);
          width = maxSize;
        } else if (height > maxSize) {
          width = Math.round((width * maxSize) / height);
          height = maxSize;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Image resizing is not supported in this browser.'));
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = ev.target?.result as string;
    };
    reader.readAsDataURL(file);
  });

const Admin = () => {
  const { user, logout, isSiteAdmin, loading: authLoading, loginWithGoogle } = useAuth();
  const data = useData();
  const {
    projects, work, research, courses, awards, volunteering, teaching, settings, status, docBytes,
    addItem, updateItem, deleteItem, moveItem, setStar,
    addCourse, updateCourse, deleteCourse,
    addAward, updateAward, deleteAward,
    addVolunteering, updateVolunteering, deleteVolunteering,
    addTeaching, updateTeaching, deleteTeaching,
    updateSettings, reorderItem, reorderFeatured,
  } = data;
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<Tab>('work');
  const lists: Record<ListKey, Project[]> = { projects, work, research };

  // ---- drafts (one editor open at a time) ----
  const [itemDraft, setItemDraft] = useState<(Draft<Project> & { list: ListKey }) | null>(null);
  const [teachingDraft, setTeachingDraft] = useState<Draft<Teaching> | null>(null);
  const [volDraft, setVolDraft] = useState<Draft<Volunteering> | null>(null);
  const [awardDraft, setAwardDraft] = useState<Draft<Award> | null>(null);
  const [newCourse, setNewCourse] = useState<Course>({ code: '', name: '', department: '', graduate: false });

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

  const hasUnsaved = !!(itemDraft || teachingDraft || volDraft || awardDraft) || settingsDirty;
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

  const confirmDiscard = () => !hasUnsaved || window.confirm('Discard your unsaved changes?');
  const closeEditors = () => { setItemDraft(null); setTeachingDraft(null); setVolDraft(null); setAwardDraft(null); };
  const switchTab = (tab: Tab) => {
    if (tab === activeTab) return;
    const editorOpen = !!(itemDraft || teachingDraft || volDraft || awardDraft);
    if (editorOpen && !window.confirm('Discard the entry you are editing?')) return;
    closeEditors();
    setActiveTab(tab);
  };

  const handleLogout = async () => {
    if (!confirmDiscard()) return;
    await logout();
    navigate('/');
  };

  const handleImage = async (file: File | undefined, maxSize: number, quality: number, apply: (url: string) => void) => {
    if (!file) return;
    try {
      apply(await resizeImage(file, maxSize, quality));
    } catch (e) {
      showNotice({ kind: 'error', text: (e as Error).message });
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
  const saveItem = async () => {
    if (!itemDraft) return;
    const { list, original } = itemDraft;
    const item: Project = {
      ...itemDraft.item,
      id: itemDraft.item.id || newId(),
      title: (itemDraft.item.title || '').trim(),
      featured: !!itemDraft.item.featured,
      techStack: itemDraft.item.techStack || [],
    };
    if (!item.title) return showNotice({ kind: 'error', text: 'Give the entry a title before saving.' });
    const bad = badUrls([['GitHub', item.links?.github], ['Website', item.links?.website], ['Video', item.links?.video]]);
    if (bad.length) return showNotice({ kind: 'error', text: `These links aren't valid http(s) URLs: ${bad.join(', ')}.` });
    if (item.imagePath && !safeImageSrc(item.imagePath)) {
      return showNotice({ kind: 'error', text: 'The image must be an uploaded photo, an http(s) URL, or a file name in /images.' });
    }
    await run(`"${item.title}"`,
      () => original ? updateItem(list, item, original) : addItem(list, item),
      { overwrite: original ? () => updateItem(list, item, original, true) : undefined, onSuccess: () => setItemDraft(null) });
  };

  const saveTeaching = async () => {
    if (!teachingDraft) return;
    const { original } = teachingDraft;
    const t: Teaching = { ...teachingDraft.item, id: teachingDraft.item.id || newId() };
    if (!t.title?.trim()) return showNotice({ kind: 'error', text: 'Give the entry a title before saving.' });
    await run(`"${t.title}"`,
      () => original ? updateTeaching(t, original) : addTeaching(t),
      { overwrite: original ? () => updateTeaching(t, original, true) : undefined, onSuccess: () => setTeachingDraft(null) });
  };

  const saveVolunteering = async () => {
    if (!volDraft) return;
    const { original } = volDraft;
    const v: Volunteering = {
      ...volDraft.item,
      id: volDraft.item.id || newId(),
      achievements: (volDraft.item.achievements || []).map(a => a.trim()).filter(Boolean),
    };
    if (!v.title?.trim()) return showNotice({ kind: 'error', text: 'Give the entry a title before saving.' });
    if (badUrls([['Link', v.link]]).length) return showNotice({ kind: 'error', text: "The link isn't a valid http(s) URL." });
    await run(`"${v.title}"`,
      () => original ? updateVolunteering(v, original) : addVolunteering(v),
      { overwrite: original ? () => updateVolunteering(v, original, true) : undefined, onSuccess: () => setVolDraft(null) });
  };

  const saveAward = async () => {
    if (!awardDraft) return;
    const { original } = awardDraft;
    // Older awards have no id and are identified by title; new ones get an id so the
    // title can be edited freely.
    const a: Award = original ? { ...awardDraft.item } : { ...awardDraft.item, id: newId() };
    if (!a.title?.trim()) return showNotice({ kind: 'error', text: 'Give the award a title before saving.' });
    await run(`"${a.title}"`,
      () => original ? updateAward(a, original) : addAward(a),
      { overwrite: original ? () => updateAward(a, original, true) : undefined, onSuccess: () => setAwardDraft(null) });
  };

  const saveSettings = async () => {
    const s = localSettings;
    const problems = [
      ...badUrls([['LinkedIn', s.linkedin], ['X', s.xcom]]),
      ...(s.aboutLinks || []).filter(l => l.url && !safeHref(l.url)).map(l => `About link "${l.label || l.url}"`),
      ...(s.spotifyLink && !safeSpotifyEmbed(s.spotifyLink) ? ['Spotify (must be an https://open.spotify.com/ link)'] : []),
      ...(s.emails || []).filter(e => !safeMailto(e)).map(e => `email "${e}"`),
      ...(/^#[0-9a-f]{6}$/i.test(s.primaryColor || '') ? [] : ['Theme color (use #RRGGBB)']),
    ];
    if (problems.length) return showNotice({ kind: 'error', text: `Fix these before saving: ${problems.join(', ')}.` });

    const next: SiteSettings = {
      ...s,
      aboutLinks: (s.aboutLinks || []).filter(l => l.label.trim() || l.url.trim()),
      colorHistory: s.primaryColor !== baseSettings.primaryColor
        ? [s.primaryColor, ...(s.colorHistory || []).filter(c => c !== s.primaryColor)].slice(0, 5)
        : s.colorHistory,
    };
    // Only the fields actually edited here are written.
    const changes = (Object.keys(next) as (keyof SiteSettings)[])
      .filter(k => !sameContent(next[k], baseSettings[k]))
      .reduce<Partial<SiteSettings>>((acc, k) => ({ ...acc, [k]: next[k] }), {});
    if (Object.keys(changes).length === 0) return showNotice({ kind: 'saved', text: 'No changes to save.' });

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

  // ---- render ----
  if (authLoading) {
    return <div className="min-h-screen bg-bg text-text-gray flex items-center justify-center gap-2"><Loader2 className="w-5 h-5 animate-spin" /> Checking sign-in…</div>;
  }
  if (!signedInAsAdmin && !hasUnsaved) return null;

  const usagePct = docBytes != null ? Math.min(100, Math.round((docBytes / DOC_LIMIT_BYTES) * 100)) : null;
  const itemLive = itemDraft ? liveState(lists[itemDraft.list], itemDraft, fixProject) : { changed: false, deleted: false };

  return (
    <div className="min-h-screen bg-bg text-white flex">
      <div className="w-64 border-r border-white/10 p-6 flex flex-col fixed h-full bg-bg z-20">
        <div className="mb-6">
          <h1 className="text-xl font-bold mb-1 text-white">Admin Panel</h1>
          <p className="text-xs text-text-gray truncate">{user?.email || 'Signed out'}</p>
        </div>
        <div className="mb-6 text-[10px] space-y-2">
          <p className={`font-bold uppercase ${status === 'live' ? 'text-green-400' : 'text-yellow-400'}`}>
            {status === 'live' ? '● Live: connected to database' : status === 'loading' ? '● Connecting to database…' : status === 'local' ? '● No database configured' : '● Offline: showing built-in content'}
          </p>
          {usagePct != null && (
            <div title="Firestore allows 1 MiB for all site content (uploaded photos count)">
              <div className="flex justify-between text-text-gray"><span>Storage used</span><span>{usagePct}%</span></div>
              <div className="h-1 bg-white/10 rounded"><div className={`h-1 rounded ${usagePct > 85 ? 'bg-red-500' : usagePct > 65 ? 'bg-yellow-500' : 'bg-pink'}`} style={{ width: `${usagePct}%` }} /></div>
            </div>
          )}
        </div>
        <nav className="space-y-2 flex-1">
          <NavButton active={activeTab === 'featured'} onClick={() => switchTab('featured')} icon={<Star className={`w-5 h-5 ${activeTab === 'featured' ? 'fill-white' : ''}`} />}>Featured</NavButton>
          {LIST_TABS.map(k => (
            <NavButton key={k} active={activeTab === k} onClick={() => switchTab(k)} icon={<LayoutGrid className="w-5 h-5" />}>{LIST_LABELS[k]}</NavButton>
          ))}
          <NavButton active={activeTab === 'academic'} onClick={() => switchTab('academic')} icon={<BookOpen className="w-5 h-5" />}>Academic</NavButton>
          <NavButton active={activeTab === 'service'} onClick={() => switchTab('service')} icon={<Heart className="w-5 h-5" />}>Service</NavButton>
          <NavButton active={activeTab === 'awards'} onClick={() => switchTab('awards')} icon={<AwardIcon className="w-5 h-5" />}>Awards</NavButton>
          <NavButton active={activeTab === 'settings'} onClick={() => switchTab('settings')} icon={<SettingsIcon className="w-5 h-5" />}>Settings{settingsDirty ? ' •' : ''}</NavButton>
        </nav>
        <button onClick={handleLogout} className="flex items-center gap-2 px-4 py-3 text-text-gray hover:text-white transition-colors mt-auto"><LogOut className="w-5 h-5" /> Logout</button>
      </div>

      <div className="flex-1 p-10 ml-64 overflow-y-auto min-h-screen">
        {!signedInAsAdmin && (
          <div className="max-w-4xl mx-auto mb-6 p-4 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 text-sm flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 flex-shrink-0" />
            <p className="flex-1">You're signed out (or not signed in with the admin account). Your unsaved edits are still here: sign in again, then save.</p>
            <button onClick={() => loginWithGoogle()} className="bg-white text-black px-3 py-1.5 rounded font-bold text-xs">Sign in with Google</button>
            <a href="#/admin/login" target="_blank" rel="noopener noreferrer" className="underline text-xs">Email sign-in (new tab)</a>
          </div>
        )}
        {status !== 'live' && status !== 'loading' && (
          <div className="max-w-4xl mx-auto mb-6 p-4 rounded-lg bg-yellow-500/10 border border-yellow-500/30 text-yellow-300 text-sm flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 flex-shrink-0" />
            <p>Live content hasn't loaded from the database, so what you see may be the built-in copy. Saving is disabled until the connection comes back (it retries automatically).</p>
          </div>
        )}

        {activeTab === 'featured' && (
          <div className="max-w-4xl mx-auto space-y-10">
            <div>
              <h2 className="text-3xl font-bold mb-2">Featured (starred)</h2>
              <p className="text-text-gray">Starred entries are the ones shown on the homepage (up to 3 per section, in this order). If nothing in a section is starred, its first 3 entries are shown.</p>
            </div>
            {LIST_TABS.map(listKey => {
              const items = lists[listKey];
              const starred = items.filter(p => p.featured);
              return (
                <div key={listKey} className="space-y-3">
                  <h3 className="text-xl font-bold text-pink">{LIST_LABELS[listKey]}</h3>
                  {items.length === 0 && <p className="text-text-gray text-sm">No entries yet.</p>}
                  {items.map(p => {
                    const isFeatured = !!p.featured;
                    const featuredIndex = starred.findIndex(s => s.id === p.id);
                    return (
                      <div key={p.id} className={`bg-white/5 border p-4 rounded-xl flex items-center transition-all ${isFeatured ? 'border-pink/50 bg-pink/5' : 'border-white/10 opacity-60'}`}>
                        {isFeatured && (
                          <ReorderControls index={featuredIndex} total={starred.length} onMove={(a, b) => { void run('new order', () => reorderFeatured(listKey, a, b)); }} />
                        )}
                        <div className="flex-1">
                          <h4 className={`font-bold ${isFeatured ? 'text-white' : 'text-text-gray'}`}>{p.title}</h4>
                          <p className="text-xs text-text-gray">{p.subtitle}</p>
                          {isFeatured && featuredIndex >= 3 && <p className="text-[10px] text-yellow-400 mt-1">Starred, but only the first 3 show on the homepage.</p>}
                        </div>
                        <button
                          onClick={() => { void run(`star for "${p.title}"`, () => setStar(listKey, p.id, !isFeatured)); }}
                          className={`px-4 py-2 rounded-lg font-bold text-xs transition-all ${isFeatured ? 'bg-pink text-white shadow-[0_0_10px_rgba(255,0,110,0.3)]' : 'bg-white/10 text-text-gray hover:bg-white/20'}`}
                        >
                          {isFeatured ? 'Starred' : 'Star'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="max-w-4xl mx-auto space-y-8">
            <h2 className="text-3xl font-bold">Site Settings</h2>
            {settingsChangedElsewhere && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/30 text-yellow-400 text-xs">
                <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <p>Settings were changed in another tab or device while you were editing. Saving writes only the fields you changed; if one of them was also changed elsewhere you'll be asked before overwriting.</p>
              </div>
            )}
            <div className="bg-white/5 border border-white/10 p-8 rounded-xl space-y-6 text-sm">
              <div className="grid grid-cols-2 gap-6">
                <Field name="Name (Super Header)">
                  <input className={input} value={localSettings.name || ''} onChange={e => setLocalSettings({ ...localSettings, name: e.target.value })} />
                </Field>
                <div className="space-y-2">
                  <span className={`${label} flex items-center gap-2`}><Palette className="w-3 h-3" /> Theme Accent Color</span>
                  <div className="flex flex-col gap-3">
                    <div className="flex gap-3">
                      <input type="color" aria-label="Theme color picker" className="h-11 w-20 bg-black/50 border border-white/10 rounded p-1 cursor-pointer"
                        value={/^#[0-9a-f]{6}$/i.test(localSettings.primaryColor || '') ? localSettings.primaryColor : '#ff006e'}
                        onChange={e => setLocalSettings({ ...localSettings, primaryColor: e.target.value })} />
                      <input type="text" aria-label="Theme color hex" className={`${input} flex-1 font-mono uppercase`}
                        value={localSettings.primaryColor || ''}
                        onChange={e => setLocalSettings({ ...localSettings, primaryColor: e.target.value })} />
                    </div>
                    {localSettings.colorHistory && localSettings.colorHistory.length > 0 && (
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-[10px] text-text-gray uppercase font-bold mr-1">History:</span>
                        {localSettings.colorHistory.slice(0, 5).map((color, idx) => (
                          <button key={`${color}-${idx}`} onClick={() => setLocalSettings({ ...localSettings, primaryColor: color })}
                            className="w-6 h-6 rounded-full border border-white/20 transition-transform hover:scale-110"
                            style={{ backgroundColor: /^#[0-9a-f]{3,8}$/i.test(color) ? color : undefined }} title={color} />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {([['heroImage', 'Main Page Photo', 'Remove'], ['aboutImage', 'About Me Photo', 'Remove (use main photo)']] as const).map(([key, title, removeText]) => (
                  <div key={key} className="space-y-2">
                    <span className={`${label} flex items-center gap-2`}><ImageIcon className="w-3 h-3" /> {title}</span>
                    <div className="flex items-center gap-4">
                      <div className="w-20 h-20 rounded-lg border border-white/10 bg-black/50 bg-cover bg-center flex-shrink-0 flex items-center justify-center"
                        style={localSettings[key] ? { backgroundImage: cssImage(localSettings[key]) } : {}}>
                        {!localSettings[key] && <ImageIcon className="w-6 h-6 text-text-gray" />}
                      </div>
                      <div className="flex-1 space-y-2">
                        <label className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 cursor-pointer px-4 py-2 rounded-lg transition-colors text-xs font-bold">
                          <ImageIcon className="w-4 h-4" /> Upload
                          <input type="file" accept="image/*" className="hidden"
                            onChange={(e: ChangeEvent<HTMLInputElement>) => { void handleImage(e.target.files?.[0], 500, 0.85, url => setLocalSettings(prev => ({ ...prev, [key]: url }))); e.target.value = ''; }} />
                        </label>
                        {localSettings[key] && (
                          <>
                            <p className="text-[10px] text-text-gray">{byteSize(localSettings[key])} KB</p>
                            <button type="button" onClick={() => setLocalSettings({ ...localSettings, [key]: '' })} className="block text-[10px] text-text-gray hover:text-pink transition-colors">{removeText}</button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-text-gray/70 -mt-2">Photos are resized to 500px and stored in the content document. If no About photo is set, the main photo is used. Remember to Save below.</p>

              <Field name="Headline 1"><input className={input} value={localSettings.headline1 || ''} onChange={e => setLocalSettings({ ...localSettings, headline1: e.target.value })} /></Field>
              <Field name="Headline 2"><input className={input} value={localSettings.headline2 || ''} onChange={e => setLocalSettings({ ...localSettings, headline2: e.target.value })} /></Field>
              <div className="grid grid-cols-2 gap-4">
                <Field name="LinkedIn URL"><input className={input} value={localSettings.linkedin || ''} onChange={e => setLocalSettings({ ...localSettings, linkedin: e.target.value })} /></Field>
                <Field name="X (Twitter) URL"><input className={input} value={localSettings.xcom || ''} onChange={e => setLocalSettings({ ...localSettings, xcom: e.target.value })} /></Field>
              </div>
              <Field name="Spotify Playlist Link (Embed URL)"><input className={input} value={localSettings.spotifyLink || ''} placeholder="https://open.spotify.com/embed/playlist/…" onChange={e => setLocalSettings({ ...localSettings, spotifyLink: e.target.value })} /></Field>
              <Field name="Playlist Caption (About page)"><input className={input} value={localSettings.musicCaption || ''} placeholder="I really like music... here is my current playlist." onChange={e => setLocalSettings({ ...localSettings, musicCaption: e.target.value })} /></Field>
              <Field name="Emails (comma separated)">
                <input className={input} value={(localSettings.emails || []).join(', ')} onChange={e => setLocalSettings({ ...localSettings, emails: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} />
              </Field>
              <div className="space-y-2">
                <Field name="About Me page (Markdown)">
                  <textarea className={`${input} h-56 font-mono text-xs leading-relaxed`} value={localSettings.aboutMarkdown || ''}
                    onChange={e => setLocalSettings({ ...localSettings, aboutMarkdown: e.target.value })}
                    placeholder={"## Hi, I'm ...\n\nWrite your bio here. Supports **bold**, *italic*, [links](https://…), ## headings, and - bullet lists."} />
                </Field>
                <p className="text-[10px] text-text-gray/70">Shown on the <span className="text-pink">/about</span> page. Supports **bold**, *italic*, [links](url), ## headings, and - bullets. Links must start with http(s):// or mailto:.</p>
              </div>

              <div className="space-y-2">
                <span className={label}>About Me: Link Boxes</span>
                <div className="space-y-2">
                  {(localSettings.aboutLinks || []).map((lnk, i) => (
                    <div key={i} className="flex gap-2 items-center">
                      <input className="w-40 bg-black/50 border border-white/10 rounded p-2" value={lnk.label} placeholder="Label (e.g. Resume)"
                        onChange={e => { const arr = [...(localSettings.aboutLinks || [])]; arr[i] = { ...arr[i], label: e.target.value }; setLocalSettings({ ...localSettings, aboutLinks: arr }); }} />
                      <input className="flex-1 bg-black/50 border border-white/10 rounded p-2" value={lnk.url} placeholder="https://…"
                        onChange={e => { const arr = [...(localSettings.aboutLinks || [])]; arr[i] = { ...arr[i], url: e.target.value }; setLocalSettings({ ...localSettings, aboutLinks: arr }); }} />
                      <ReorderControls index={i} total={(localSettings.aboutLinks || []).length} onMove={(a, b) => {
                        const arr = [...(localSettings.aboutLinks || [])]; const [m] = arr.splice(a, 1); arr.splice(b, 0, m); setLocalSettings({ ...localSettings, aboutLinks: arr });
                      }} />
                      <button type="button" aria-label="Remove link" onClick={() => setLocalSettings({ ...localSettings, aboutLinks: (localSettings.aboutLinks || []).filter((_, idx) => idx !== i) })} className="p-2 hover:bg-red-500/20 rounded text-red-400"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  ))}
                  <button type="button" onClick={() => setLocalSettings({ ...localSettings, aboutLinks: [...(localSettings.aboutLinks || []), { label: '', url: '' }] })} className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded text-xs font-bold transition-colors"><Plus className="w-4 h-4" /> Add link</button>
                </div>
                <p className="text-[10px] text-text-gray/70">Little hover-glow boxes on the /about page. Remember to Save below.</p>
              </div>
              <Field name="Last Updated Text"><input className={input} value={localSettings.lastUpdated || ''} onChange={e => setLocalSettings({ ...localSettings, lastUpdated: e.target.value })} /></Field>
              <div className="pt-6 flex justify-end gap-3">
                {settingsDirty && <button onClick={discardSettings} className="px-6 py-3 text-text-gray hover:text-white">Discard changes</button>}
                <button onClick={() => { void saveSettings(); }} disabled={!settingsDirty || notice?.kind === 'saving'}
                  className="bg-pink text-white px-8 py-3 rounded-lg font-bold flex items-center gap-2 hover:opacity-90 transition-colors disabled:opacity-40">
                  <Save className="w-5 h-5" /> {settingsDirty ? 'Save Settings' : 'No unsaved changes'}
                </button>
              </div>
            </div>
          </div>
        )}

        {(activeTab === 'work' || activeTab === 'research' || activeTab === 'projects') && (() => {
          const listKey = activeTab;
          const items = lists[listKey];
          return (
            <div className="max-w-4xl mx-auto">
              <div className="flex justify-between items-center mb-8">
                <h2 className="text-3xl font-bold">{LIST_LABELS[listKey]}</h2>
                {!itemDraft && <button onClick={() => setItemDraft({ list: listKey, original: null, item: { id: '', title: '', subtitle: '', timeline: '', description: '', techStack: [], links: {}, featured: false } })} className="bg-white text-black px-4 py-2 rounded-lg font-bold flex items-center gap-2"><Plus className="w-4 h-4" /> Add Item</button>}
              </div>
              {!itemDraft ? (
                items.length === 0 ? (
                  <div className="text-center text-text-gray py-16 border border-dashed border-white/10 rounded-xl">
                    Nothing here yet. Click <span className="text-pink font-bold">Add Item</span>, or open an item in another section and use <span className="text-pink font-bold">Move to</span>.
                  </div>
                ) : (
                  <div className="grid gap-4">
                    {items.map((p, i) => (
                      <div key={p.id} className="bg-white/5 border border-white/10 p-4 rounded-xl flex items-center group hover:border-pink/50 transition-colors">
                        <ReorderControls index={i} total={items.length} onMove={reorder(listKey)} />
                        <div className="flex-1">
                          <h3 className="font-bold text-lg">{p.title}</h3>
                          <p className="text-sm text-text-gray">{p.subtitle}</p>
                        </div>
                        <div className="flex gap-2 items-center">
                          <button title={p.featured ? 'Unstar' : 'Star (show on homepage)'} aria-label="Toggle star"
                            onClick={() => { void run(`star for "${p.title}"`, () => setStar(listKey, p.id, !p.featured)); }}
                            className="p-2 hover:bg-white/10 rounded-lg">
                            <Star className={`w-4 h-4 ${p.featured ? 'text-yellow fill-yellow' : 'text-text-gray'}`} />
                          </button>
                          <button onClick={() => setItemDraft({ list: listKey, original: p, item: { ...p, links: { ...(p.links || {}) } } })} className="p-2 hover:bg-white/10 rounded-lg">Edit</button>
                          <button aria-label="Delete" onClick={() => { if (window.confirm(`Delete "${p.title}"? This can't be undone.`)) void run(`deletion of "${p.title}"`, () => deleteItem(listKey, p.id)); }} className="p-2 hover:bg-red-500/20 rounded-lg text-red-400"><Trash2 className="w-4 h-4" /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : (() => {
                const d = itemDraft;
                const it = d.item;
                const set = (patch: Partial<Project>) => setItemDraft(prev => prev && { ...prev, item: { ...prev.item, ...patch } });
                const setLink = (k: 'github' | 'website' | 'video', v: string) => set({ links: { ...(it.links || {}), [k]: v } });
                const preview = safeImageSrc(it.imagePath);
                return (
                  <div className="bg-dark-gray border border-white/10 rounded-2xl p-8 space-y-6 text-sm">
                    <div className="flex justify-between items-center border-b border-white/10 pb-4">
                      <h3 className="text-xl font-bold">{d.original ? `Edit ${LIST_LABELS[d.list]} Item` : `New ${LIST_LABELS[d.list]} Item`}</h3>
                      <div className="flex items-center gap-4">
                        {d.original && (
                          <label className="flex items-center gap-2">
                            <span className={label}>Move to</span>
                            <select value={d.list} className="bg-black/50 border border-white/10 rounded p-2 text-xs"
                              onChange={e => {
                                const target = e.target.value as ListKey;
                                if (target === d.list || !it.id) return;
                                if (!sameContent(fixProject(it as unknown as Record<string, unknown>), fixProject(d.original as unknown as Record<string, unknown>))
                                  && !window.confirm('Moving uses the saved version; your unsaved edits to this entry will be discarded. Continue?')) return;
                                void run(`move of "${it.title}"`, () => moveItem(d.list, target, it.id), { onSuccess: () => setItemDraft(null) });
                              }}>
                              {LIST_TABS.map(k => <option key={k} value={k}>{LIST_LABELS[k]}</option>)}
                            </select>
                          </label>
                        )}
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input type="checkbox" checked={!!it.featured} onChange={e => set({ featured: e.target.checked })} className="accent-pink" />
                          <span className={label}>Star (show on homepage)</span>
                        </label>
                        <button aria-label="Close" onClick={() => setItemDraft(null)}><X className="w-6 h-6" /></button>
                      </div>
                    </div>
                    <EditorBanner {...itemLive} />
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-4">
                        <Field name="Title"><input className={input} value={it.title || ''} onChange={e => set({ title: e.target.value })} /></Field>
                        <Field name="Subtitle"><input className={input} value={it.subtitle || ''} onChange={e => set({ subtitle: e.target.value })} /></Field>
                        <Field name="Timeline"><input className={input} value={it.timeline || ''} onChange={e => set({ timeline: e.target.value })} /></Field>
                      </div>
                      <div className="bg-black/30 border border-white/5 rounded p-4 flex flex-col items-center justify-center gap-2">
                        {preview ? <img src={preview} className="max-h-24 rounded" alt="Preview" /> : <ImageIcon className="w-8 h-8 text-text-gray" />}
                        <label className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 cursor-pointer px-3 py-1.5 rounded text-[11px] font-bold transition-colors">
                          <ImageIcon className="w-3.5 h-3.5" /> Upload Photo
                          <input type="file" accept="image/*" className="hidden" onChange={e => { void handleImage(e.target.files?.[0], 600, 0.8, url => set({ imagePath: url })); e.target.value = ''; }} />
                        </label>
                        <input className="w-full bg-black/50 border border-white/10 rounded p-2 text-[10px]"
                          value={it.imagePath?.startsWith('data:') ? `(uploaded image, ${byteSize(it.imagePath)} KB)` : (it.imagePath || '')}
                          readOnly={it.imagePath?.startsWith('data:')} onChange={e => set({ imagePath: e.target.value })} placeholder="…or image filename/URL" />
                        {it.imagePath && <button type="button" onClick={() => set({ imagePath: '' })} className="text-[10px] text-text-gray hover:text-pink transition-colors">Remove image</button>}
                      </div>
                    </div>
                    <Field name="Description"><textarea className={`${input} h-32`} value={it.description || ''} onChange={e => set({ description: e.target.value })} /></Field>
                    <div className="grid grid-cols-2 gap-4">
                      <Field name="Achievement"><input className={input} value={it.achievement || ''} onChange={e => set({ achievement: e.target.value })} /></Field>
                      <Field name="My Role"><input className={input} value={it.role || ''} onChange={e => set({ role: e.target.value })} /></Field>
                    </div>
                    <Field name="Collaborator"><input className={input} value={it.collaborator || ''} onChange={e => set({ collaborator: e.target.value })} /></Field>
                    <div className="space-y-2">
                      <span className={label}>Links</span>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <input className={input} value={it.links?.github || ''} onChange={e => setLink('github', e.target.value)} placeholder="GitHub URL" />
                        <input className={input} value={it.links?.website || ''} onChange={e => setLink('website', e.target.value)} placeholder="Website URL" />
                        <input className={input} value={it.links?.video || ''} onChange={e => setLink('video', e.target.value)} placeholder="Video URL" />
                      </div>
                    </div>
                    <Field name="Tags (comma separated)">
                      <input className={input} value={(it.techStack || []).join(', ')} onChange={e => set({ techStack: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} />
                    </Field>
                    <div className="flex justify-end gap-3 pt-4">
                      <button onClick={() => setItemDraft(null)} className="px-6 py-2">Cancel</button>
                      <button onClick={() => { void saveItem(); }} disabled={notice?.kind === 'saving'} className="bg-pink px-6 py-2 rounded-lg font-bold disabled:opacity-40">Save Item</button>
                    </div>
                  </div>
                );
              })()}
            </div>
          );
        })()}

        {activeTab === 'academic' && (
          <div className="max-w-4xl mx-auto space-y-12">
            <div>
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-2xl font-bold">Teaching Experience</h2>
                {!teachingDraft && <button onClick={() => setTeachingDraft({ original: null, item: { id: '', title: '', role: 'Teaching Assistant', organization: '', timeline: '', description: '' } })} className="bg-white text-black px-3 py-1 rounded font-bold text-sm flex items-center gap-1"><Plus className="w-4 h-4" /> Add Exp</button>}
              </div>
              {!teachingDraft ? (
                <div className="grid gap-4">
                  {teaching.map((t, i) => (
                    <div key={t.id} className="bg-white/5 border border-white/10 p-4 rounded-xl flex items-center group">
                      <ReorderControls index={i} total={teaching.length} onMove={reorder('teaching')} />
                      <div className="flex-1"><h3 className="font-bold">{t.title}</h3><p className="text-xs text-pink">{t.role} • {t.organization}</p></div>
                      <div className="flex gap-2">
                        <button onClick={() => setTeachingDraft({ original: t, item: { ...t } })} className="p-2 hover:bg-white/10 rounded text-xs">Edit</button>
                        <button aria-label="Delete" onClick={() => { if (window.confirm(`Delete "${t.title}"?`)) void run(`deletion of "${t.title}"`, () => deleteTeaching(t.id)); }} className="p-2 text-red-400"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (() => {
                const it = teachingDraft.item;
                const set = (patch: Partial<Teaching>) => setTeachingDraft(prev => prev && { ...prev, item: { ...prev.item, ...patch } });
                return (
                  <div className="bg-white/5 border border-white/10 p-6 rounded-xl space-y-4 text-sm">
                    <EditorBanner {...liveState(teaching, teachingDraft)} />
                    <Field name="Course name"><input className={input} value={it.title || ''} onChange={e => set({ title: e.target.value })} /></Field>
                    <Field name="Role"><input className={input} value={it.role || ''} onChange={e => set({ role: e.target.value })} /></Field>
                    <Field name="Organization"><input className={input} value={it.organization || ''} onChange={e => set({ organization: e.target.value })} /></Field>
                    <Field name="Timeline"><input className={input} value={it.timeline || ''} onChange={e => set({ timeline: e.target.value })} /></Field>
                    <Field name="Description"><textarea className={`${input} h-32`} value={it.description || ''} onChange={e => set({ description: e.target.value })} /></Field>
                    <div className="flex justify-end gap-2">
                      <button onClick={() => setTeachingDraft(null)} className="text-sm px-4">Cancel</button>
                      <button onClick={() => { void saveTeaching(); }} disabled={notice?.kind === 'saving'} className="bg-pink px-4 py-1 rounded font-bold disabled:opacity-40">Save</button>
                    </div>
                  </div>
                );
              })()}
            </div>
            <div>
              <h2 className="text-2xl font-bold mb-6">Coursework</h2>
              <div className="bg-white/5 border border-white/10 p-6 rounded-xl text-sm">
                <div className="flex gap-2 mb-6 items-center">
                  <input className="flex-1 bg-black/50 border border-white/10 rounded p-2" placeholder="Code" value={newCourse.code} onChange={e => setNewCourse({ ...newCourse, code: e.target.value })} />
                  <input className="flex-[2] bg-black/50 border border-white/10 rounded p-2" placeholder="Name" value={newCourse.name} onChange={e => setNewCourse({ ...newCourse, name: e.target.value })} />
                  <input className="flex-1 bg-black/50 border border-white/10 rounded p-2" placeholder="Category (optional)" value={newCourse.department} onChange={e => setNewCourse({ ...newCourse, department: e.target.value })} />
                  <label className="flex items-center gap-1.5 text-xs text-text-gray whitespace-nowrap select-none cursor-pointer">
                    <input type="checkbox" className="accent-pink" checked={!!newCourse.graduate} onChange={e => setNewCourse({ ...newCourse, graduate: e.target.checked })} /> Grad
                  </label>
                  <button onClick={() => {
                    const c: Course = { code: newCourse.code.trim(), name: newCourse.name.trim(), department: newCourse.department.trim(), graduate: !!newCourse.graduate };
                    if (!c.code || !c.name) return showNotice({ kind: 'error', text: 'A course needs a code and a name.' });
                    void run(`course ${c.code}`, () => addCourse(c), { onSuccess: () => setNewCourse({ code: '', name: '', department: '', graduate: false }) });
                  }} className="bg-white text-black px-4 py-2 rounded font-bold">Add</button>
                </div>
                <div className="space-y-2">
                  {courses.map((c, i) => (
                    // Keyed by content so the uncontrolled inputs reset when the stored course changes.
                    <div key={`${c.code}|${c.name}|${c.department}|${c.graduate}`} className="flex items-center gap-2 p-2 hover:bg-white/5 rounded">
                      <ReorderControls index={i} total={courses.length} onMove={reorder('courses')} />
                      <input className="font-bold text-pink w-20 shrink-0 bg-black/50 border border-white/10 rounded p-1.5" defaultValue={c.code} placeholder="Code" aria-label="Course code"
                        onBlur={e => { const v = e.target.value.trim(); if (v && v !== c.code) void run(`course ${v}`, () => updateCourse(c.code, { ...c, code: v })); }} />
                      <input className="flex-[2] bg-black/50 border border-white/10 rounded p-1.5" defaultValue={c.name} aria-label="Course name"
                        onBlur={e => { if (e.target.value !== c.name) void run(`course ${c.code}`, () => updateCourse(c.code, { ...c, name: e.target.value })); }} />
                      <input className="flex-1 bg-black/50 border border-white/10 rounded p-1.5" defaultValue={c.department || ''} placeholder="Category" aria-label="Course category"
                        onBlur={e => { if (e.target.value !== (c.department || '')) void run(`course ${c.code}`, () => updateCourse(c.code, { ...c, department: e.target.value })); }} />
                      <label className="flex items-center gap-1.5 text-xs text-text-gray whitespace-nowrap select-none cursor-pointer shrink-0">
                        <input type="checkbox" className="accent-pink" checked={!!c.graduate} onChange={e => { void run(`course ${c.code}`, () => updateCourse(c.code, { ...c, graduate: e.target.checked })); }} /> Grad
                      </label>
                      <button aria-label="Delete course" onClick={() => { if (window.confirm(`Delete ${c.code} ${c.name}?`)) void run(`deletion of ${c.code}`, () => deleteCourse(c.code)); }} className="text-red-400 p-1 shrink-0"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'service' && (
          <div className="max-w-4xl mx-auto">
            <div className="flex justify-between items-center mb-8">
              <h2 className="text-3xl font-bold">Service & Leadership</h2>
              {!volDraft && <button onClick={() => setVolDraft({ original: null, item: { id: '', title: '', organization: '', timeline: '', description: '', achievements: [] } })} className="bg-white text-black px-4 py-2 rounded-lg font-bold flex items-center gap-2"><Plus className="w-4 h-4" /> Add Entry</button>}
            </div>
            {!volDraft ? (
              <div className="grid gap-4">
                {volunteering.map((v, i) => (
                  <div key={v.id} className="bg-white/5 border border-white/10 p-4 rounded-xl flex items-center group">
                    <ReorderControls index={i} total={volunteering.length} onMove={reorder('volunteering')} />
                    <div className="flex-1"><h3 className="font-bold">{v.title}</h3><p className="text-sm text-text-gray">{v.organization}</p></div>
                    <button onClick={() => setVolDraft({ original: v, item: { ...v, achievements: [...(v.achievements || [])] } })} className="p-2 hover:bg-white/10 rounded-lg mr-2 text-xs px-4">Edit</button>
                    <button aria-label="Delete" onClick={() => { if (window.confirm(`Delete "${v.title}"?`)) void run(`deletion of "${v.title}"`, () => deleteVolunteering(v.id)); }} className="p-2 text-red-400"><Trash2 className="w-4 h-4" /></button>
                  </div>
                ))}
              </div>
            ) : (() => {
              const it = volDraft.item;
              const set = (patch: Partial<Volunteering>) => setVolDraft(prev => prev && { ...prev, item: { ...prev.item, ...patch } });
              return (
                <div className="bg-white/5 border border-white/10 p-8 rounded-xl space-y-4 text-sm">
                  <EditorBanner {...liveState(volunteering, volDraft, fixVolunteering)} />
                  <Field name="Title"><input className={input} value={it.title || ''} onChange={e => set({ title: e.target.value })} /></Field>
                  <Field name="Role / Organization"><input className={input} value={it.organization || ''} onChange={e => set({ organization: e.target.value })} /></Field>
                  <Field name="Timeline"><input className={input} value={it.timeline || ''} onChange={e => set({ timeline: e.target.value })} /></Field>
                  <Field name="Description"><textarea className={`${input} h-32`} value={it.description || ''} onChange={e => set({ description: e.target.value })} /></Field>
                  <Field name="Key impact (one per line)">
                    <textarea className={`${input} h-28`} value={(it.achievements || []).join('\n')} onChange={e => set({ achievements: e.target.value.split('\n') })} />
                  </Field>
                  <Field name="Link (optional)"><input className={input} value={it.link || ''} placeholder="https://…" onChange={e => set({ link: e.target.value })} /></Field>
                  <div className="flex justify-end gap-3 pt-4">
                    <button onClick={() => setVolDraft(null)} className="px-4">Cancel</button>
                    <button onClick={() => { void saveVolunteering(); }} disabled={notice?.kind === 'saving'} className="bg-pink px-6 py-2 rounded-lg font-bold disabled:opacity-40">Save</button>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {activeTab === 'awards' && (
          <div className="max-w-4xl mx-auto">
            <div className="flex justify-between items-center mb-8">
              <h2 className="text-3xl font-bold">Awards</h2>
              {!awardDraft && <button onClick={() => setAwardDraft({ original: null, item: { title: '', date: '', description: '' } })} className="bg-white text-black px-4 py-2 rounded-lg font-bold flex items-center gap-2"><Plus className="w-4 h-4" /> Add Award</button>}
            </div>
            {!awardDraft ? (
              <div className="grid gap-4">
                {awards.map((a, i) => (
                  <div key={keyOf(a)} className="bg-white/5 border border-white/10 p-4 rounded-xl flex items-center group">
                    <ReorderControls index={i} total={awards.length} onMove={reorder('awards')} />
                    <div className="flex-1"><h3 className="font-bold">{a.title}</h3><p className="text-sm text-pink">{a.date}</p></div>
                    <button onClick={() => setAwardDraft({ original: a, item: { ...a } })} className="p-2 hover:bg-white/10 rounded-lg mr-2 text-xs px-4">Edit</button>
                    <button aria-label="Delete" onClick={() => { if (window.confirm(`Delete "${a.title}"?`)) void run(`deletion of "${a.title}"`, () => deleteAward(keyOf(a))); }} className="p-2 text-red-400"><Trash2 className="w-4 h-4" /></button>
                  </div>
                ))}
              </div>
            ) : (() => {
              const it = awardDraft.item;
              const set = (patch: Partial<Award>) => setAwardDraft(prev => prev && { ...prev, item: { ...prev.item, ...patch } });
              return (
                <div className="bg-white/5 border border-white/10 p-8 rounded-xl space-y-4 text-sm">
                  <EditorBanner {...liveState(awards, awardDraft)} />
                  <Field name="Award title"><input className={input} value={it.title || ''} onChange={e => set({ title: e.target.value })} /></Field>
                  <Field name="Date"><input className={input} value={it.date || ''} onChange={e => set({ date: e.target.value })} /></Field>
                  <Field name="Description"><textarea className={`${input} h-32`} value={it.description || ''} onChange={e => set({ description: e.target.value })} /></Field>
                  <div className="flex justify-end gap-3 pt-4">
                    <button onClick={() => setAwardDraft(null)} className="px-4">Cancel</button>
                    <button onClick={() => { void saveAward(); }} disabled={notice?.kind === 'saving'} className="bg-pink px-6 py-2 rounded-lg font-bold disabled:opacity-40">Save</button>
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </div>

      {notice && (
        <div role="status" aria-live="polite"
          className={`fixed bottom-6 right-6 z-50 max-w-md p-4 rounded-xl border shadow-2xl text-sm flex items-start gap-3 ${notice.kind === 'error' ? 'bg-red-950/95 border-red-500/40 text-red-200' : notice.kind === 'saved' ? 'bg-green-950/95 border-green-500/40 text-green-200' : 'bg-dark-gray/95 border-white/10 text-white'}`}>
          {notice.kind === 'saving' && <Loader2 className="w-5 h-5 animate-spin flex-shrink-0" />}
          {notice.kind === 'saved' && <CheckCircle2 className="w-5 h-5 flex-shrink-0" />}
          {notice.kind === 'error' && <AlertTriangle className="w-5 h-5 flex-shrink-0" />}
          <div className="flex-1 space-y-2">
            <p>{notice.text}</p>
            {notice.kind === 'error' && (
              <div className="flex flex-wrap gap-2">
                {notice.retry && <button onClick={notice.retry} className="inline-flex items-center gap-1 bg-white text-black px-3 py-1 rounded font-bold text-xs"><RotateCw className="w-3 h-3" /> Retry</button>}
                {notice.error?.kind === 'auth' && <button onClick={() => loginWithGoogle()} className="bg-white/10 px-3 py-1 rounded font-bold text-xs">Sign in again (Google)</button>}
                {notice.error?.kind === 'auth' && <a href="#/admin/login" target="_blank" rel="noopener noreferrer" className="bg-white/10 px-3 py-1 rounded font-bold text-xs">Email sign-in (new tab)</a>}
              </div>
            )}
          </div>
          {notice.kind !== 'saving' && <button aria-label="Dismiss" onClick={() => showNotice(null)}><X className="w-4 h-4" /></button>}
        </div>
      )}
    </div>
  );
};

export default Admin;
