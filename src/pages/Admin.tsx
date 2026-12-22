import { useState, useEffect, useMemo, type ChangeEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2, Save, X, LogOut, LayoutGrid, BookOpen, Award, Heart, ChevronUp, ChevronDown, Image as ImageIcon, Settings as SettingsIcon, Palette, Star } from 'lucide-react';
import { Project, Award as AwardType, Volunteering, Teaching } from '../context/DataContext';

const Admin = () => {
  const { user, logout, isAdmin, loading: authLoading } = useAuth();
  const {
    projects, work, research,
    addItem, updateItem, deleteItem, moveItem,
    courses, addCourse, updateCourse, updateCourseCode, deleteCourse,
    awards, addAward, updateAward, deleteAward,
    volunteering, addVolunteering, updateVolunteering, deleteVolunteering,
    teaching, addTeaching, updateTeaching, deleteTeaching,
    settings, updateSettings,
    reorderItem,
    reorderFeatured
  } = useData();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'projects' | 'work' | 'research' | 'featured' | 'academic' | 'awards' | 'service' | 'settings'>('projects');

  // Which of the three project-like lists the current tab manages.
  const listLabels = { projects: 'Projects', work: 'Experience', research: 'Research' } as const;
  const currentListKey: 'projects' | 'work' | 'research' =
    activeTab === 'work' ? 'work' : activeTab === 'research' ? 'research' : 'projects';
  const currentItems = activeTab === 'work' ? work : activeTab === 'research' ? research : projects;
  const isListTab = activeTab === 'projects' || activeTab === 'work' || activeTab === 'research';
  
  const [editingItem, setEditingItem] = useState<any | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [localSettings, setLocalSettings] = useState(settings);

  useEffect(() => {
    // Wait for Firebase to restore the session before deciding to bounce to login.
    if (authLoading) return;
    if (!user || !isAdmin) navigate('/admin/login');
  }, [authLoading, user, isAdmin, navigate]);

  useEffect(() => {
    setLocalSettings(settings);
  }, [settings]);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  // Resize a chosen image client-side and hand back a compact JPEG data URL, so
  // it fits comfortably in the single Firestore content doc (no Storage rules needed).
  const resizeImage = (file: File, maxSize: number, quality: number, cb: (dataUrl: string) => void) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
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
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, width, height);
        cb(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = ev.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleHeroUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    resizeImage(file, 500, 0.85, (dataUrl) => setLocalSettings({ ...localSettings, heroImage: dataUrl }));
  };

  const handleAboutUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    resizeImage(file, 500, 0.85, (dataUrl) => setLocalSettings({ ...localSettings, aboutImage: dataUrl }));
  };

  const handleItemImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    resizeImage(file, 600, 0.8, (dataUrl) => setEditingItem((prev: any) => ({ ...prev, imagePath: dataUrl })));
  };

  const handleSave = () => {
    if (!editingItem) return;
    
    if (isListTab || activeTab === 'featured') {
      const listKey = activeTab === 'featured' ? 'projects' : currentListKey;
      const p = {
        ...editingItem,
        id: editingItem.id || Math.random().toString(36).substr(2, 9),
        featured: !!editingItem.featured
      } as Project;
      isNew ? addItem(listKey, p) : updateItem(listKey, p);
    } else if (activeTab === 'academic' && editingItem.role) {
      const t = { ...editingItem, id: editingItem.id || Math.random().toString(36).substr(2, 9) } as Teaching;
      isNew ? addTeaching(t) : updateTeaching(t);
    } else if (activeTab === 'awards') {
      const a = editingItem as AwardType;
      isNew ? addAward(a) : updateAward(a);
    } else if (activeTab === 'service') {
      const v = { ...editingItem, id: editingItem.id || Math.random().toString(36).substr(2, 9) } as Volunteering;
      isNew ? addVolunteering(v) : updateVolunteering(v);
    }

    setEditingItem(null);
  };

  const ReorderControls = ({ type, index, total }: { type: any, index: number, total: number }) => (
    <div className="flex flex-col gap-1 mr-4">
      <button disabled={index === 0} onClick={(e) => { e.stopPropagation(); type === 'featured' ? reorderFeatured(index, index - 1) : reorderItem(type, index, index - 1); }} className="p-1 hover:bg-white/10 rounded disabled:opacity-20"><ChevronUp className="w-4 h-4" /></button>
      <button disabled={index === total - 1} onClick={(e) => { e.stopPropagation(); type === 'featured' ? reorderFeatured(index, index + 1) : reorderItem(type, index, index + 1); }} className="p-1 hover:bg-white/10 rounded disabled:opacity-20"><ChevronDown className="w-4 h-4" /></button>
    </div>
  );

  if (!user || !isAdmin) return null;

  return (
    <div className="min-h-screen bg-bg text-white flex">
      <div className="w-64 border-r border-white/10 p-6 flex flex-col fixed h-full bg-bg z-20">
        <div className="mb-10">
          <h1 className="text-xl font-bold mb-1 text-white">Admin Panel</h1>
          <p className="text-xs text-text-gray truncate">{user.email}</p>
        </div>
        <nav className="space-y-2 flex-1">
          <button onClick={() => setActiveTab('featured')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'featured' ? 'bg-pink text-white font-bold shadow-[0_0_15px_rgba(var(--pink-rgb)/0.3)]' : 'text-text-gray hover:bg-white/5'}`}><Star className={`w-5 h-5 ${activeTab === 'featured' ? 'fill-white' : ''}`} /> Featured</button>
          <button onClick={() => { setActiveTab('work'); setEditingItem(null); }} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'work' ? 'bg-pink text-white font-bold shadow-[0_0_15px_rgba(var(--pink-rgb)/0.3)]' : 'text-text-gray hover:bg-white/5'}`}><LayoutGrid className="w-5 h-5" /> Experience</button>
          <button onClick={() => { setActiveTab('research'); setEditingItem(null); }} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'research' ? 'bg-pink text-white font-bold shadow-[0_0_15px_rgba(var(--pink-rgb)/0.3)]' : 'text-text-gray hover:bg-white/5'}`}><LayoutGrid className="w-5 h-5" /> Research</button>
          <button onClick={() => { setActiveTab('projects'); setEditingItem(null); }} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'projects' ? 'bg-pink text-white font-bold shadow-[0_0_15px_rgba(var(--pink-rgb)/0.3)]' : 'text-text-gray hover:bg-white/5'}`}><LayoutGrid className="w-5 h-5" /> Projects</button>
          <button onClick={() => setActiveTab('academic')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'academic' ? 'bg-pink text-white font-bold shadow-[0_0_15px_rgba(var(--pink-rgb)/0.3)]' : 'text-text-gray hover:bg-white/5'}`}><BookOpen className="w-5 h-5" /> Academic</button>
          <button onClick={() => setActiveTab('service')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'service' ? 'bg-pink text-white font-bold shadow-[0_0_15px_rgba(var(--pink-rgb)/0.3)]' : 'text-text-gray hover:bg-white/5'}`}><Heart className="w-5 h-5" /> Service</button>
          <button onClick={() => setActiveTab('awards')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'awards' ? 'bg-pink text-white font-bold shadow-[0_0_15px_rgba(var(--pink-rgb)/0.3)]' : 'text-text-gray hover:bg-white/5'}`}><Award className="w-5 h-5" /> Awards</button>
          <button onClick={() => setActiveTab('settings')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'settings' ? 'bg-pink text-white font-bold shadow-[0_0_15px_rgba(var(--pink-rgb)/0.3)]' : 'text-text-gray hover:bg-white/5'}`}><SettingsIcon className="w-5 h-5" /> Settings</button>
        </nav>
        <button onClick={handleLogout} className="flex items-center gap-2 px-4 py-3 text-text-gray hover:text-white transition-colors mt-auto"><LogOut className="w-5 h-5" /> Logout</button>
      </div>

      <div className="flex-1 p-10 ml-64 overflow-y-auto min-h-screen">
        {activeTab === 'featured' && (
          <div className="max-w-4xl mx-auto">
            <h2 className="text-3xl font-bold mb-2">Featured Work</h2>
            <p className="text-text-gray mb-8">Manage what appears on the homepage and their order.</p>
            
            <div className="space-y-4">
              {projects.map((p, i) => {
                const isFeatured = !!p.featured;
                const featuredIndex = projects.filter(proj => proj.featured).findIndex(proj => proj.id === p.id);
                const featuredCount = projects.filter(proj => proj.featured).length;

                return (
                  <div key={p.id} className={`bg-white/5 border p-4 rounded-xl flex items-center transition-all ${isFeatured ? 'border-pink/50 bg-pink/5' : 'border-white/10 opacity-60'}`}>
                    {isFeatured && (
                      <ReorderControls type="featured" index={featuredIndex} total={featuredCount} />
                    )}
                    <div className="flex-1">
                      <h3 className={`font-bold ${isFeatured ? 'text-white' : 'text-text-gray'}`}>{p.title}</h3>
                      <p className="text-xs text-text-gray">{p.subtitle}</p>
                    </div>
                    <button 
                      onClick={() => updateItem('projects', {...p, featured: !isFeatured})}
                      className={`px-4 py-2 rounded-lg font-bold text-xs transition-all ${isFeatured ? 'bg-pink text-white shadow-[0_0_10px_rgba(255,0,110,0.3)]' : 'bg-white/10 text-text-gray hover:bg-white/20'}`}
                    >
                      {isFeatured ? 'Featured' : 'Mark Featured'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="max-w-4xl mx-auto space-y-8">
            <h2 className="text-3xl font-bold">Site Settings</h2>
            <div className="bg-white/5 border border-white/10 p-8 rounded-xl space-y-6 text-sm">
              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-text-gray font-bold uppercase text-[10px]">Name (Super Header)</label>
                  <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={localSettings.name || ''} onChange={e => setLocalSettings({...localSettings, name: e.target.value})} />
                </div>
                <div className="space-y-2">
                  <label className="text-text-gray font-bold uppercase text-[10px] flex items-center gap-2">
                    <Palette className="w-3 h-3" /> Theme Accent Color
                  </label>
                  <div className="flex flex-col gap-3">
                    <div className="flex gap-3">
                      <input 
                        type="color" 
                        className="h-11 w-20 bg-black/50 border border-white/10 rounded p-1 cursor-pointer" 
                        value={localSettings.primaryColor || '#ff006e'} 
                        onChange={e => setLocalSettings({...localSettings, primaryColor: e.target.value})} 
                      />
                      <input 
                        type="text"
                        className="flex-1 bg-black/50 border border-white/10 rounded p-3 font-mono uppercase" 
                        value={localSettings.primaryColor || '#ff006e'} 
                        onChange={e => setLocalSettings({...localSettings, primaryColor: e.target.value})} 
                      />
                    </div>
                    {localSettings.colorHistory && localSettings.colorHistory.length > 0 && (
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-[10px] text-text-gray uppercase font-bold mr-1">History:</span>
                        {localSettings.colorHistory.slice(0, 5).map((color, idx) => (
                          <button
                            key={`${color}-${idx}`}
                            onClick={() => setLocalSettings({...localSettings, primaryColor: color})}
                            className="w-6 h-6 rounded-full border border-white/20 transition-transform hover:scale-110"
                            style={{ backgroundColor: color }}
                            title={color}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-text-gray font-bold uppercase text-[10px] flex items-center gap-2">
                    <ImageIcon className="w-3 h-3" /> Main Page Photo
                  </label>
                  <div className="flex items-center gap-4">
                    <div
                      className="w-20 h-20 rounded-lg border border-white/10 bg-black/50 bg-cover bg-center flex-shrink-0 flex items-center justify-center"
                      style={localSettings.heroImage ? { backgroundImage: `url(${localSettings.heroImage})` } : {}}
                    >
                      {!localSettings.heroImage && <ImageIcon className="w-6 h-6 text-text-gray" />}
                    </div>
                    <div className="flex-1 space-y-2">
                      <label className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 cursor-pointer px-4 py-2 rounded-lg transition-colors text-xs font-bold">
                        <ImageIcon className="w-4 h-4" /> Upload
                        <input type="file" accept="image/*" className="hidden" onChange={handleHeroUpload} />
                      </label>
                      {localSettings.heroImage && (
                        <button type="button" onClick={() => setLocalSettings({ ...localSettings, heroImage: '' })} className="block text-[10px] text-text-gray hover:text-pink transition-colors">Remove</button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-text-gray font-bold uppercase text-[10px] flex items-center gap-2">
                    <ImageIcon className="w-3 h-3" /> About Me Photo
                  </label>
                  <div className="flex items-center gap-4">
                    <div
                      className="w-20 h-20 rounded-lg border border-white/10 bg-black/50 bg-cover bg-center flex-shrink-0 flex items-center justify-center"
                      style={localSettings.aboutImage ? { backgroundImage: `url(${localSettings.aboutImage})` } : {}}
                    >
                      {!localSettings.aboutImage && <ImageIcon className="w-6 h-6 text-text-gray" />}
                    </div>
                    <div className="flex-1 space-y-2">
                      <label className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 cursor-pointer px-4 py-2 rounded-lg transition-colors text-xs font-bold">
                        <ImageIcon className="w-4 h-4" /> Upload
                        <input type="file" accept="image/*" className="hidden" onChange={handleAboutUpload} />
                      </label>
                      {localSettings.aboutImage && (
                        <button type="button" onClick={() => setLocalSettings({ ...localSettings, aboutImage: '' })} className="block text-[10px] text-text-gray hover:text-pink transition-colors">Remove (use main photo)</button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              <p className="text-[10px] text-text-gray/70 -mt-2">Photos auto-resized to 500px. If no About photo is set, the main photo is used. Remember to Save below.</p>

              <div className="space-y-2">
                <label className="text-text-gray font-bold uppercase text-[10px]">Headline 1</label>
                <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={localSettings.headline1} onChange={e => setLocalSettings({...localSettings, headline1: e.target.value})} />
              </div>
              <div className="space-y-2">
                <label className="text-text-gray font-bold uppercase text-[10px]">Headline 2</label>
                <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={localSettings.headline2} onChange={e => setLocalSettings({...localSettings, headline2: e.target.value})} />
              </div>
              <div className="grid grid-cols-2 gap-4">                <div className="space-y-2">
                  <label className="text-text-gray font-bold uppercase text-[10px]">LinkedIn URL</label>
                  <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={localSettings.linkedin} onChange={e => setLocalSettings({...localSettings, linkedin: e.target.value})} />
                </div>
                <div className="space-y-2">
                  <label className="text-text-gray font-bold uppercase text-[10px]">X (Twitter) URL</label>
                  <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={localSettings.xcom} onChange={e => setLocalSettings({...localSettings, xcom: e.target.value})} />
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-text-gray font-bold uppercase text-[10px]">Spotify Playlist Link (Embed URL)</label>
                <input className="w-full bg-black/50 border border-white/10 rounded p-3 focus:border-pink outline-none" value={localSettings.spotifyLink} onChange={e => setLocalSettings({...localSettings, spotifyLink: e.target.value})} />
              </div>
              <div className="space-y-2">
                <label className="text-text-gray font-bold uppercase text-[10px]">Playlist Caption (About page)</label>
                <input className="w-full bg-black/50 border border-white/10 rounded p-3 focus:border-pink outline-none" value={localSettings.musicCaption || ''} placeholder="I really like music... here is my current playlist." onChange={e => setLocalSettings({...localSettings, musicCaption: e.target.value})} />
              </div>
              <div className="space-y-2">
                <label className="text-text-gray font-bold uppercase text-[10px]">Emails (comma separated)</label>
                <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={localSettings.emails.join(', ')} onChange={e => setLocalSettings({...localSettings, emails: e.target.value.split(',').map(s=>s.trim()).filter(Boolean)})} />
              </div>
              <div className="space-y-2">
                <label className="text-text-gray font-bold uppercase text-[10px]">About Me page (Markdown)</label>
                <textarea
                  className="w-full bg-black/50 border border-white/10 rounded p-3 h-56 font-mono text-xs leading-relaxed"
                  value={localSettings.aboutMarkdown || ''}
                  onChange={e => setLocalSettings({...localSettings, aboutMarkdown: e.target.value})}
                  placeholder={"## Hi, I'm ...\n\nWrite your bio here. Supports **bold**, *italic*, [links](https://…), ## headings, and - bullet lists."}
                />
                <p className="text-[10px] text-text-gray/70">Shown on the <span className="text-pink">/about</span> page. Supports **bold**, *italic*, [links](url), ## headings, and - bullets.</p>
              </div>

              <div className="space-y-2">
                <label className="text-text-gray font-bold uppercase text-[10px]">About Me — Link Boxes</label>
                <div className="space-y-2">
                  {(localSettings.aboutLinks || []).map((lnk, i) => (
                    <div key={i} className="flex gap-2 items-center">
                      <input
                        className="w-40 bg-black/50 border border-white/10 rounded p-2"
                        value={lnk.label}
                        placeholder="Label (e.g. Resume)"
                        onChange={e => { const arr = [...(localSettings.aboutLinks || [])]; arr[i] = { ...arr[i], label: e.target.value }; setLocalSettings({ ...localSettings, aboutLinks: arr }); }}
                      />
                      <input
                        className="flex-1 bg-black/50 border border-white/10 rounded p-2"
                        value={lnk.url}
                        placeholder="https://…"
                        onChange={e => { const arr = [...(localSettings.aboutLinks || [])]; arr[i] = { ...arr[i], url: e.target.value }; setLocalSettings({ ...localSettings, aboutLinks: arr }); }}
                      />
                      <button type="button" onClick={() => setLocalSettings({ ...localSettings, aboutLinks: (localSettings.aboutLinks || []).filter((_, idx) => idx !== i) })} className="p-2 hover:bg-red-500/20 rounded text-red-400"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  ))}
                  <button type="button" onClick={() => setLocalSettings({ ...localSettings, aboutLinks: [...(localSettings.aboutLinks || []), { label: '', url: '' }] })} className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded text-xs font-bold transition-colors"><Plus className="w-4 h-4" /> Add link</button>
                </div>
                <p className="text-[10px] text-text-gray/70">Little hover-glow boxes on the /about page. Remember to Save below.</p>
              </div>
              <div className="space-y-2">
                <label className="text-text-gray font-bold uppercase text-[10px]">Last Updated Text</label>
                <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={localSettings.lastUpdated} onChange={e => setLocalSettings({...localSettings, lastUpdated: e.target.value})} />
              </div>
              <div className="pt-6 flex justify-end">
                <button 
                  onClick={() => { 
                    const newHistory = [localSettings.primaryColor, ...(localSettings.colorHistory || []).filter(c => c !== localSettings.primaryColor)].slice(0, 5);
                    const updatedSettings = { ...localSettings, colorHistory: newHistory };
                    updateSettings(updatedSettings); 
                    setLocalSettings(updatedSettings);
                    alert('Settings saved!'); 
                  }} 
                  className="bg-pink text-white px-8 py-3 rounded-lg font-bold flex items-center gap-2 hover:opacity-90 transition-colors"
                >
                  <Save className="w-5 h-5" /> Save Global Settings
                </button>
              </div>
            </div>
          </div>
        )}

        {isListTab && (
          <div className="max-w-4xl mx-auto">
            <div className="flex justify-between items-center mb-8">
              <h2 className="text-3xl font-bold">{listLabels[currentListKey]}</h2>
              {!editingItem && <button onClick={() => { setIsNew(true); setEditingItem({ techStack: [], links: {}, featured: false }); }} className="bg-white text-black px-4 py-2 rounded-lg font-bold flex items-center gap-2"><Plus className="w-4 h-4" /> Add Item</button>}
            </div>
            {!editingItem ? (
              currentItems.length === 0 ? (
                <div className="text-center text-text-gray py-16 border border-dashed border-white/10 rounded-xl">
                  Nothing here yet. Click <span className="text-pink font-bold">Add Item</span>, or open an item in another section and use <span className="text-pink font-bold">Move to section</span>.
                </div>
              ) : (
              <div className="grid gap-4">
                {currentItems.map((p, i) => (
                  <div key={p.id} className="bg-white/5 border border-white/10 p-4 rounded-xl flex items-center group hover:border-pink/50 transition-colors">
                    <ReorderControls type={currentListKey} index={i} total={currentItems.length} />
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-lg">{p.title}</h3>
                        {p.featured && (
                          <span title="Featured">
                            <Star className="w-4 h-4 text-yellow fill-yellow" />
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-text-gray">{p.subtitle}</p>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => { setIsNew(false); setEditingItem(p); }} className="p-2 hover:bg-white/10 rounded-lg">Edit</button>
                      <button onClick={() => { if(confirm('Delete?')) deleteItem(currentListKey, p.id); }} className="p-2 hover:bg-red-500/20 rounded-lg text-red-400"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </div>
                ))}
              </div>
              )
            ) : (
              <div className="bg-dark-gray border border-white/10 rounded-2xl p-8 space-y-6 text-sm">
                <div className="flex justify-between items-center border-b border-white/10 pb-4">
                  <h3 className="text-xl font-bold">{isNew ? `New ${listLabels[currentListKey]} Item` : `Edit ${listLabels[currentListKey]} Item`}</h3>
                  <div className="flex items-center gap-4">
                    {!isNew && (
                      <label className="flex items-center gap-2">
                        <span className="font-bold uppercase text-[10px] text-text-gray">Move to</span>
                        <select
                          value={currentListKey}
                          onChange={e => {
                            const target = e.target.value as 'projects' | 'work' | 'research';
                            if (target !== currentListKey && editingItem.id) {
                              moveItem(currentListKey, target, editingItem.id);
                              setEditingItem(null);
                            }
                          }}
                          className="bg-black/50 border border-white/10 rounded p-2 text-xs"
                        >
                          <option value="projects">Projects</option>
                          <option value="work">Work Experience</option>
                          <option value="research">Research</option>
                        </select>
                      </label>
                    )}
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingItem.featured || false}
                        onChange={e => setEditingItem({...editingItem, featured: e.target.checked})}
                        className="accent-pink"
                      />
                      <span className="font-bold uppercase text-[10px] text-text-gray">⭐ Star (show on homepage)</span>
                    </label>
                    <button onClick={() => setEditingItem(null)}><X className="w-6 h-6" /></button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-4">
                    <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={editingItem.title || ''} onChange={e => setEditingItem({...editingItem, title: e.target.value})} placeholder="Title" />
                    <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={editingItem.subtitle || ''} onChange={e => setEditingItem({...editingItem, subtitle: e.target.value})} placeholder="Subtitle" />
                    <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={editingItem.timeline || ''} onChange={e => setEditingItem({...editingItem, timeline: e.target.value})} placeholder="Timeline" />
                  </div>
                  <div className="bg-black/30 border border-white/5 rounded p-4 flex flex-col items-center justify-center gap-2">
                    {editingItem.imagePath ? <img src={editingItem.imagePath.startsWith('http') || editingItem.imagePath.startsWith('data:') ? editingItem.imagePath : `/images/${editingItem.imagePath}`} className="max-h-24 rounded" alt="Preview" /> : <ImageIcon className="w-8 h-8 text-text-gray" />}
                    <label className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 cursor-pointer px-3 py-1.5 rounded text-[11px] font-bold transition-colors">
                      <ImageIcon className="w-3.5 h-3.5" /> Upload Photo
                      <input type="file" accept="image/*" className="hidden" onChange={handleItemImageUpload} />
                    </label>
                    <input className="w-full bg-black/50 border border-white/10 rounded p-2 text-[10px]" value={editingItem.imagePath?.startsWith('data:') ? '(uploaded image)' : (editingItem.imagePath || '')} readOnly={editingItem.imagePath?.startsWith('data:')} onChange={e => setEditingItem({...editingItem, imagePath: e.target.value})} placeholder="…or image filename/URL" />
                    {editingItem.imagePath && (
                      <button type="button" onClick={() => setEditingItem({...editingItem, imagePath: ''})} className="text-[10px] text-text-gray hover:text-pink transition-colors">Remove image</button>
                    )}
                  </div>
                </div>
                <textarea className="w-full bg-black/50 border border-white/10 rounded p-3 h-32" value={editingItem.description || ''} onChange={e => setEditingItem({...editingItem, description: e.target.value})} placeholder="Description" />
                <div className="grid grid-cols-2 gap-4">
                  <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={editingItem.achievement || ''} onChange={e => setEditingItem({...editingItem, achievement: e.target.value})} placeholder="Achievement" />
                  <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={editingItem.role || ''} onChange={e => setEditingItem({...editingItem, role: e.target.value})} placeholder="My Role" />
                </div>
                <div className="grid grid-cols-1 gap-4">
                  <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={editingItem.collaborator || ''} onChange={e => setEditingItem({...editingItem, collaborator: e.target.value})} placeholder="Collaborator" />
                </div>
                <div className="space-y-2">
                  <label className="text-text-gray font-bold uppercase text-[10px]">Links</label>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={editingItem.links?.github || ''} onChange={e => setEditingItem({...editingItem, links: {...(editingItem.links || {}), github: e.target.value}})} placeholder="GitHub URL" />
                    <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={editingItem.links?.website || ''} onChange={e => setEditingItem({...editingItem, links: {...(editingItem.links || {}), website: e.target.value}})} placeholder="Website URL" />
                    <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={editingItem.links?.video || ''} onChange={e => setEditingItem({...editingItem, links: {...(editingItem.links || {}), video: e.target.value}})} placeholder="Video URL" />
                  </div>
                </div>
                <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={editingItem.techStack?.join(', ') || ''} onChange={e => setEditingItem({...editingItem, techStack: e.target.value.split(',').map(s=>s.trim()).filter(Boolean)})} placeholder="Tags (comma separated)" />
                <div className="flex justify-end gap-3 pt-4"><button onClick={() => setEditingItem(null)} className="px-6 py-2">Cancel</button><button onClick={handleSave} className="bg-pink px-6 py-2 rounded-lg font-bold">Save Item</button></div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'academic' && (
          <div className="max-w-4xl mx-auto space-y-12">
            <div>
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-2xl font-bold">Teaching Experience</h2>
                {!editingItem && <button onClick={() => { setIsNew(true); setEditingItem({ role: 'Teaching Assistant' }); }} className="bg-white text-black px-3 py-1 rounded font-bold text-sm flex items-center gap-1"><Plus className="w-4 h-4" /> Add Exp</button>}
              </div>
              {!editingItem ? (
                <div className="grid gap-4">
                  {teaching.map((t, i) => (
                    <div key={t.id} className="bg-white/5 border border-white/10 p-4 rounded-xl flex items-center group">
                      <ReorderControls type="teaching" index={i} total={teaching.length} />
                      <div className="flex-1"><h3 className="font-bold">{t.title}</h3><p className="text-xs text-pink">{t.role} • {t.organization}</p></div>
                      <div className="flex gap-2"><button onClick={() => { setIsNew(false); setEditingItem(t); }} className="p-2 hover:bg-white/10 rounded text-xs">Edit</button><button onClick={() => deleteTeaching(t.id)} className="p-2 text-red-400"><Trash2 className="w-4 h-4" /></button></div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-white/5 border border-white/10 p-6 rounded-xl space-y-4 text-sm">
                  <input className="w-full bg-black/50 border border-white/10 rounded p-2" value={editingItem.title || ''} onChange={e => setEditingItem({...editingItem, title: e.target.value})} placeholder="Course Name" />
                  <input className="w-full bg-black/50 border border-white/10 rounded p-2" value={editingItem.role || ''} onChange={e => setEditingItem({...editingItem, role: e.target.value})} placeholder="Role" />
                  <input className="w-full bg-black/50 border border-white/10 rounded p-2" value={editingItem.organization || ''} onChange={e => setEditingItem({...editingItem, organization: e.target.value})} placeholder="Org" />
                  <input className="w-full bg-black/50 border border-white/10 rounded p-2" value={editingItem.timeline || ''} onChange={e => setEditingItem({...editingItem, timeline: e.target.value})} placeholder="Timeline" />
                  <textarea className="w-full bg-black/50 border border-white/10 rounded p-2 h-32" value={editingItem.description || ''} onChange={e => setEditingItem({...editingItem, description: e.target.value})} placeholder="Description" />
                  <div className="flex justify-end gap-2"><button onClick={() => setEditingItem(null)} className="text-sm px-4">Cancel</button><button onClick={handleSave} className="bg-pink px-4 py-1 rounded font-bold">Save</button></div>
                </div>
              )}
            </div>
            <div>
              <h2 className="text-2xl font-bold mb-6">Coursework</h2>
              <div className="bg-white/5 border border-white/10 p-6 rounded-xl text-sm">
                <div className="flex gap-2 mb-6 items-center">
                  <input id="new-c-code" className="flex-1 bg-black/50 border border-white/10 rounded p-2" placeholder="Code" />
                  <input id="new-c-name" className="flex-[2] bg-black/50 border border-white/10 rounded p-2" placeholder="Name" />
                  <input id="new-c-cat" className="flex-1 bg-black/50 border border-white/10 rounded p-2" placeholder="Category (optional)" />
                  <label className="flex items-center gap-1.5 text-xs text-text-gray whitespace-nowrap select-none cursor-pointer">
                    <input id="new-c-grad" type="checkbox" className="accent-pink" /> Grad
                  </label>
                  <button onClick={() => {
                    const c = (document.getElementById('new-c-code') as HTMLInputElement).value;
                    const n = (document.getElementById('new-c-name') as HTMLInputElement).value;
                    const cat = (document.getElementById('new-c-cat') as HTMLInputElement).value;
                    const grad = (document.getElementById('new-c-grad') as HTMLInputElement).checked;
                    if(c && n) { addCourse({code:c, name:n, department:cat.trim(), graduate:grad}); (document.getElementById('new-c-code') as HTMLInputElement).value=''; (document.getElementById('new-c-name') as HTMLInputElement).value=''; (document.getElementById('new-c-cat') as HTMLInputElement).value=''; (document.getElementById('new-c-grad') as HTMLInputElement).checked=false; }
                  }} className="bg-white text-black px-4 py-2 rounded font-bold">Add</button>
                </div>
                <div className="space-y-2">
                  {courses.map((c, i) => (
                    <div key={c.code} className="flex items-center gap-2 p-2 hover:bg-white/5 rounded">
                      <ReorderControls type="courses" index={i} total={courses.length} />
                      <input
                        className="font-bold text-pink w-20 shrink-0 bg-black/50 border border-white/10 rounded p-1.5"
                        defaultValue={c.code}
                        placeholder="Code"
                        onBlur={e => { const v = e.target.value.trim(); if (v && v !== c.code) updateCourseCode(c.code, { ...c, code: v }); }}
                      />
                      <input
                        className="flex-[2] bg-black/50 border border-white/10 rounded p-1.5"
                        defaultValue={c.name}
                        onBlur={e => { if (e.target.value !== c.name) updateCourse({ ...c, name: e.target.value }); }}
                      />
                      <input
                        className="flex-1 bg-black/50 border border-white/10 rounded p-1.5"
                        defaultValue={c.department || ''}
                        placeholder="Category"
                        onBlur={e => { if (e.target.value !== (c.department || '')) updateCourse({ ...c, department: e.target.value }); }}
                      />
                      <label className="flex items-center gap-1.5 text-xs text-text-gray whitespace-nowrap select-none cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          className="accent-pink"
                          checked={!!c.graduate}
                          onChange={e => updateCourse({ ...c, graduate: e.target.checked })}
                        /> Grad
                      </label>
                      <button onClick={() => deleteCourse(c.code)} className="text-red-400 p-1 shrink-0"><Trash2 className="w-4 h-4" /></button>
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
              {!editingItem && <button onClick={() => { setIsNew(true); setEditingItem({ achievements: [] }); }} className="bg-white text-black px-4 py-2 rounded-lg font-bold flex items-center gap-2"><Plus className="w-4 h-4" /> Add Entry</button>}
            </div>
            {!editingItem ? (
              <div className="grid gap-4">
                {volunteering.map((v, i) => (
                  <div key={v.id} className="bg-white/5 border border-white/10 p-4 rounded-xl flex items-center group">
                    <ReorderControls type="volunteering" index={i} total={volunteering.length} />
                    <div className="flex-1"><h3 className="font-bold">{v.title}</h3><p className="text-sm text-text-gray">{v.organization}</p></div>
                    <button onClick={() => { setIsNew(false); setEditingItem(v); }} className="p-2 hover:bg-white/10 rounded-lg mr-2 text-xs px-4">Edit</button>
                    <button onClick={() => deleteVolunteering(v.id)} className="p-2 text-red-400"><Trash2 className="w-4 h-4" /></button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-white/5 border border-white/10 p-8 rounded-xl space-y-4 text-sm">
                <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={editingItem.title || ''} onChange={e => setEditingItem({...editingItem, title: e.target.value})} placeholder="Title" />
                <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={editingItem.organization || ''} onChange={e => setEditingItem({...editingItem, organization: e.target.value})} placeholder="Role/Org" />
                <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={editingItem.timeline || ''} onChange={e => setEditingItem({...editingItem, timeline: e.target.value})} placeholder="Timeline" />
                <textarea className="w-full bg-black/50 border border-white/10 rounded p-3 h-32" value={editingItem.description || ''} onChange={e => setEditingItem({...editingItem, description: e.target.value})} placeholder="Description" />
                <div className="flex justify-end gap-3 pt-4"><button onClick={() => setEditingItem(null)} className="px-4">Cancel</button><button onClick={handleSave} className="bg-pink px-6 py-2 rounded-lg font-bold">Save</button></div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'awards' && (
          <div className="max-w-4xl mx-auto">
            <div className="flex justify-between items-center mb-8">
              <h2 className="text-3xl font-bold">Awards</h2>
              {!editingItem && <button onClick={() => { setIsNew(true); setEditingItem({}); }} className="bg-white text-black px-4 py-2 rounded-lg font-bold flex items-center gap-2"><Plus className="w-4 h-4" /> Add Award</button>}
            </div>
            {!editingItem ? (
              <div className="grid gap-4">
                {awards.map((a, i) => (
                  <div key={a.title} className="bg-white/5 border border-white/10 p-4 rounded-xl flex items-center group">
                    <ReorderControls type="awards" index={i} total={awards.length} />
                    <div className="flex-1"><h3 className="font-bold">{a.title}</h3><p className="text-sm text-pink">{a.date}</p></div>
                    <button onClick={() => { setIsNew(false); setEditingItem(a); }} className="p-2 hover:bg-white/10 rounded-lg mr-2 text-xs px-4">Edit</button>
                    <button onClick={() => deleteAward(a.title)} className="p-2 text-red-400"><Trash2 className="w-4 h-4" /></button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-white/5 border border-white/10 p-8 rounded-xl space-y-4 text-sm">
                <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={editingItem.title || ''} onChange={e => setEditingItem({...editingItem, title: e.target.value})} placeholder="Award Title" />
                <input className="w-full bg-black/50 border border-white/10 rounded p-3" value={editingItem.date || ''} onChange={e => setEditingItem({...editingItem, date: e.target.value})} placeholder="Date" />
                <textarea className="w-full bg-black/50 border border-white/10 rounded p-3 h-32" value={editingItem.description || ''} onChange={e => setEditingItem({...editingItem, description: e.target.value})} placeholder="Description" />
                <div className="flex justify-end gap-3 pt-4"><button onClick={() => setEditingItem(null)} className="px-4">Cancel</button><button onClick={handleSave} className="bg-pink px-6 py-2 rounded-lg font-bold">Save</button></div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default Admin;
