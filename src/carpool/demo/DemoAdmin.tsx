import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle, XCircle, Trash2, Search, Plus, X, Users, Activity, History, Clock } from 'lucide-react';
import type { CarpoolDemo } from './useCarpoolDemo';
import { DemoStatus, ME_ID, REJECTION_OPTIONS } from './data';

/** Mirrors pages/CarpoolAdmin.tsx (users / approve / reject / traffic / audit log), on local sample data. */
const DemoAdmin: React.FC<{ demo: CarpoolDemo }> = ({ demo }) => {
  const { state, me, actions } = demo;
  const [searchTerm, setSearchTerm] = useState('');
  const [filter, setFilter] = useState<DemoStatus | 'all'>('all');
  const [view, setView] = useState<'users' | 'traffic' | 'history'>('users');
  const [showAddManual, setShowAddManual] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [rejectingIds, setRejectingIds] = useState<string[]>([]);
  const [rejectionReasons, setRejectionReasons] = useState<string[]>([]);
  const [newUser, setNewUser] = useState({ full_name: '', email: '' });
  const [notice, setNotice] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);

  // Your own profile shows up here once you've submitted it in step 2.
  const users = [...(state.myStatus !== 'none' ? [me] : []), ...state.users].sort((a, b) => b.created_order - a.created_order);
  const nameOf = (id: string) => users.find(u => u.id === id)?.full_name ?? '(deleted)';

  const approve = (ids: string[]) => {
    actions.setStatus(ids, 'approved');
    const names = ids.map(nameOf).join(', ');
    setNotice({ kind: 'ok', text: `Approved ${names}. (Demo: no email was sent.)` });
  };

  const handleRejectConfirm = () => {
    actions.setStatus(rejectingIds, 'rejected', rejectionReasons);
    setNotice({ kind: 'ok', text: `Rejected ${rejectingIds.map(nameOf).join(', ')}. (Demo: no email was sent.)` });
    setRejectingIds([]); setSelectedIds([]); setRejectionReasons([]);
  };

  const filteredUsers = users.filter(u => {
    const matchesSearch = u.full_name.toLowerCase().includes(searchTerm.toLowerCase()) || u.email.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesSearch && (filter === 'all' || u.access_status === filter);
  });

  return (
    <div className="pt-12 pb-12 px-4 sm:px-6 bg-black text-white font-sans overflow-x-hidden min-h-[640px]">
      <div className="container mx-auto max-w-6xl">
        <header className="mb-12 flex flex-col md:flex-row justify-between items-start md:items-end gap-6">
          <div><h1 className="text-4xl font-bold tracking-tighter mb-2 uppercase">Carpool <span className="text-pink neon-text">Control</span></h1><p className="text-white font-mono text-[10px] uppercase tracking-widest font-bold">Access & Audit Management</p></div>
          <div className="flex gap-3 flex-wrap">
            <button onClick={() => setView('users')} className={`px-5 py-2 rounded-sm font-bold text-[10px] uppercase transition-all font-mono ${view === 'users' ? 'bg-white text-black' : 'text-white/40 hover:bg-white/5 border border-white/10'}`}><Users className="w-3 h-3" /> Users</button>
            <button onClick={() => setView('traffic')} className={`px-5 py-2 rounded-sm font-bold text-[10px] uppercase transition-all font-mono ${view === 'traffic' ? 'bg-blue-500 text-white' : 'text-white/40 hover:bg-white/5 border border-white/10'}`}><Activity className="w-3 h-3" /> Traffic</button>
            <button onClick={() => setView('history')} className={`px-5 py-2 rounded-sm font-bold text-[10px] uppercase transition-all font-mono ${view === 'history' ? 'bg-pink text-white shadow-glow-pink' : 'text-white/40 hover:bg-white/5 border border-white/10'}`}><History className="w-3 h-3" /> Audit Log</button>
            <button onClick={() => setNotice({ kind: 'ok', text: 'Demo: the test email was not sent anywhere.' })} className="bg-white/5 border border-white/10 text-white/40 px-5 py-2 rounded-sm font-bold text-[10px] uppercase hover:bg-white/10 transition-all font-mono">[ Test Email ]</button>
          </div>
        </header>

        {notice && (
          <div role={notice.kind === 'error' ? 'alert' : 'status'} className={`mb-6 flex items-center justify-between gap-4 px-4 py-3 border rounded-sm font-mono text-[11px] ${notice.kind === 'error' ? 'border-red-500/30 bg-red-500/10 text-red-300' : 'border-green-500/30 bg-green-500/10 text-green-300'}`}>
            <span>{notice.text}</span>
            <button onClick={() => setNotice(null)} aria-label="Dismiss"><X className="w-3.5 h-3.5" /></button>
          </div>
        )}

        {rejectingIds.length > 0 && (
          <div className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center px-6" onClick={() => setRejectingIds([])}>
            <div role="dialog" aria-modal="true" className="max-w-md w-full bg-[#0c0c0c] border border-red-500/30 p-8 rounded-sm space-y-5 font-mono" onClick={e => e.stopPropagation()}>
              <h3 className="text-sm font-bold uppercase text-red-400">Reject {rejectingIds.length === 1 ? nameOf(rejectingIds[0]) : `${rejectingIds.length} users`}</h3>
              <div className="space-y-2">
                {REJECTION_OPTIONS.map(o => (
                  <label key={o.id} className="flex items-center gap-2 text-[11px] text-white/80">
                    <input type="checkbox" className="accent-pink" checked={rejectionReasons.includes(o.id)} onChange={e => setRejectionReasons(prev => e.target.checked ? [...prev, o.id] : prev.filter(r => r !== o.id))} />
                    {o.label}
                  </label>
                ))}
              </div>
              <div className="flex gap-2">
                <button onClick={() => setRejectingIds([])} className="flex-1 py-2 border border-white/10 text-white/60 text-[10px] uppercase font-bold">Cancel</button>
                <button onClick={handleRejectConfirm} className="flex-1 py-2 bg-red-500 text-white text-[10px] uppercase font-bold">Reject</button>
              </div>
            </div>
          </div>
        )}

        {view === 'history' && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
            <div className="bg-white/5 border border-white/10 rounded-sm overflow-x-auto">
              <table className="w-full text-left font-mono text-[11px] min-w-[640px]">
                <thead className="bg-white/5 text-[9px] text-white/40 uppercase"><tr><th className="p-4">Timestamp</th><th className="p-4">User</th><th className="p-4">Action</th><th className="p-4">Details</th></tr></thead>
                <tbody className="divide-y divide-white/5">
                  {state.logs.map(log => (
                    <tr key={log.id} className="hover:bg-white/[0.02]">
                      <td className="p-4 text-white/40"><span className="flex items-center gap-2"><Clock className="w-3 h-3" /> {log.created_at.toLocaleString()}</span></td>
                      <td className="p-4 text-white font-bold">{log.user_name}</td>
                      <td className="p-4"><span className={`px-2 py-0.5 rounded-full text-[8px] font-bold uppercase ${log.type === 'success' ? 'text-green-400 bg-green-400/10' : log.type === 'warning' ? 'text-yellow-400 bg-yellow-400/10' : log.type === 'error' ? 'text-red-400 bg-red-400/10' : 'text-blue-400 bg-blue-400/10'}`}>{log.action}</span></td>
                      <td className="p-4 text-white/70 italic truncate max-w-xs">{log.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </motion.div>
        )}

        {view === 'traffic' && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="bg-white/5 border border-white/10 rounded-sm overflow-x-auto">
            <table className="w-full text-left font-mono text-[11px] min-w-[520px]">
              <thead className="bg-white/5 text-[9px] text-white/40 uppercase"><tr><th className="p-4">Sender</th><th className="p-4">Recipient</th><th className="p-4">Type</th><th className="p-4">Status</th><th className="p-4 text-right">Revoke</th></tr></thead>
              <tbody className="divide-y divide-white/5">
                {state.requests.length === 0 && <tr><td colSpan={5} className="p-4 text-white/30 italic">No ride requests.</td></tr>}
                {state.requests.map(r => (
                  <tr key={r.id} className="hover:bg-white/[0.02]">
                    <td className="p-4 text-white">{nameOf(r.sender_id)}</td>
                    <td className="p-4 text-white">{nameOf(r.receiver_id)}</td>
                    <td className="p-4 uppercase text-[9px] text-white/40">{r.type.replace('_', ' ')}</td>
                    <td className="p-4 text-yellow-500 font-bold">{r.status}</td>
                    <td className="p-4 text-right"><button aria-label="Revoke request" onClick={() => actions.removeRequest(r.id, 'admin')} className="text-red-500"><Trash2 className="w-4 h-4" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </motion.div>
        )}

        {view === 'users' && (
          <>
            <div className="flex flex-wrap gap-3 mb-8">
              <button onClick={() => setShowAddManual(!showAddManual)} className="border border-white/10 px-5 py-2 rounded-sm font-bold text-[10px] uppercase hover:bg-white/5 transition-all text-white"><Plus className="w-3 h-3" /> Add Dummy</button>
              <button onClick={() => setNotice({ kind: 'ok', text: 'Demo: CSV import is switched off here.' })} className="border border-white/10 px-5 py-2 rounded-sm font-bold text-[10px] uppercase hover:bg-white/5 transition-all text-white">Import CSV</button>
              {selectedIds.length > 0 && (
                <>
                  <button onClick={() => { approve(selectedIds); setSelectedIds([]); }} className="border border-green-500/40 text-green-400 px-5 py-2 rounded-sm font-bold text-[10px] uppercase hover:bg-green-500/10 transition-all">Approve {selectedIds.length}</button>
                  <button onClick={() => setRejectingIds(selectedIds)} className="border border-red-500/40 text-red-400 px-5 py-2 rounded-sm font-bold text-[10px] uppercase hover:bg-red-500/10 transition-all">Reject {selectedIds.length}</button>
                </>
              )}
            </div>

            <AnimatePresence>
              {showAddManual && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-12 bg-white/5 border border-white/10 p-6 sm:p-8 rounded-sm overflow-hidden">
                  <div className="flex justify-between items-center mb-6"><h3 className="text-xs font-mono font-bold uppercase text-pink">Manual Entry</h3><button aria-label="Close" onClick={() => setShowAddManual(false)} className="text-white/20"><X className="w-4 h-4" /></button></div>
                  <form
                    onSubmit={e => { e.preventDefault(); actions.addUser(newUser.full_name, newUser.email); setNewUser({ full_name: '', email: '' }); setShowAddManual(false); }}
                    className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono"
                    autoComplete="off"
                  >
                    <input required aria-label="Name" className="bg-black/50 border border-white/10 p-2 text-xs text-white" placeholder="Name (made up)" value={newUser.full_name} onChange={e => setNewUser({ ...newUser, full_name: e.target.value })} />
                    <input required aria-label="Email" className="bg-black/50 border border-white/10 p-2 text-xs text-white" placeholder="Email (made up)" value={newUser.email} onChange={e => setNewUser({ ...newUser, email: e.target.value })} />
                    <button type="submit" className="bg-white text-black py-2 font-bold text-[10px] uppercase md:col-span-2">Create Intern</button>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="flex flex-col md:flex-row gap-4 mb-8">
              <div className="relative flex-1"><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" /><input type="text" aria-label="Search interns" placeholder="Search interns..." className="w-full bg-white/5 border border-white/10 p-3 pl-10 text-white font-mono text-xs" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} /></div>
              <div className="flex gap-2">{(['all', 'pending', 'approved', 'rejected'] as const).map(f => <button key={f} onClick={() => setFilter(f)} className={`flex-1 md:flex-none px-3 sm:px-4 py-2 text-[10px] font-bold uppercase border transition-all ${filter === f ? 'bg-pink border-pink text-white' : 'border-white/10 text-white/40 hover:bg-white/5'}`}>{f}</button>)}</div>
            </div>

            <div className="bg-white/5 border border-white/10 overflow-x-auto rounded-sm">
              <table className="w-full text-left font-mono min-w-[560px]">
                <thead className="border-b border-white/10 bg-white/5 text-[9px] uppercase text-white/40">
                  <tr><th className="p-4 w-12"><input type="checkbox" className="accent-pink" aria-label="Select all" checked={filteredUsers.length > 0 && filteredUsers.every(u => selectedIds.includes(u.id))} onChange={e => setSelectedIds(e.target.checked ? filteredUsers.map(u => u.id) : [])} /></th><th className="p-4">Identity</th><th className="p-4">Contact</th><th className="p-4">Status</th><th className="p-4 text-right">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredUsers.map(u => (
                    <tr key={u.id} className={`hover:bg-white/[0.02] ${u.id === ME_ID ? 'bg-yellow-400/[0.04]' : ''}`}>
                      <td className="p-4"><input type="checkbox" className="accent-pink" aria-label={`Select ${u.full_name}`} checked={selectedIds.includes(u.id)} onChange={e => setSelectedIds(prev => e.target.checked ? [...prev, u.id] : prev.filter(id => id !== u.id))} /></td>
                      <td className="p-4"><div className="font-bold text-white text-[11px] truncate">{u.full_name}{u.id === ME_ID && <span className="text-yellow-400"> (you)</span>}</div><div className="text-[8px] text-white/30 uppercase">{u.has_car ? 'Driver' : 'Rider'}</div></td>
                      <td className="p-4"><div className="text-[11px] text-white/60">{u.email}</div></td>
                      <td className="p-4"><span className={`text-[9px] font-bold px-2 py-0.5 uppercase border rounded-sm ${u.access_status === 'approved' ? 'border-green-500/40 text-green-500' : u.access_status === 'rejected' ? 'border-red-500/40 text-red-500' : 'border-yellow-500/40 text-yellow-500'}`}>{u.access_status}</span></td>
                      <td className="p-4 text-right"><div className="flex items-center justify-end gap-2">
                        {u.access_status !== 'approved' && <button aria-label={`Approve ${u.full_name}`} onClick={() => approve([u.id])} className="text-green-500"><CheckCircle className="w-4 h-4" /></button>}
                        {u.access_status !== 'rejected' && <button aria-label={`Reject ${u.full_name}`} onClick={() => setRejectingIds([u.id])} className="text-red-500"><XCircle className="w-4 h-4" /></button>}
                        {u.id !== ME_ID && <button aria-label={`Delete ${u.full_name}`} onClick={() => actions.deleteUser(u.id)} className="text-white/20"><Trash2 className="w-4 h-4" /></button>}
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default DemoAdmin;
