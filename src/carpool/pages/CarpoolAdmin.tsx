import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { collection, query, where, onSnapshot, doc, updateDoc, deleteDoc, writeBatch, setDoc, serverTimestamp, getDocs, limit, orderBy, FirestoreError, Timestamp } from 'firebase/firestore';
import { ref, deleteObject } from 'firebase/storage';
import { sendEmailNotification } from '../lib/functions';
import { describeError, escapeHtml } from '../lib/errors';
import { db } from '../../lib/firebase';
import { storage } from '../../lib/firebaseStorage';
import { CarpoolUser, AccessStatus, RideRequest, SystemLog } from '../types';
import { CheckCircle, XCircle, Trash2, Search, Plus, X, Users, Activity, History, Clock } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import CsvImport from '../components/CsvImport';
import { logSystemAction } from '../lib/logging';

// created_at is a Timestamp once read back; a locally-held profile may still carry serverTimestamp().
const createdSeconds = (u: CarpoolUser) => (u.created_at instanceof Timestamp ? u.created_at.seconds : 0);

const CarpoolAdmin = () => {
  const { user } = useAuth();
  const [users, setUsers] = useState<CarpoolUser[]>([]);
  const [allRequests, setAllRequests] = useState<RideRequest[]>([]);
  const [logs, setLogs] = useState<SystemLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filter, setFilter] = useState<AccessStatus | 'all'>('all');
  const [view, setView] = useState<'users' | 'traffic' | 'history'>('users');
  const [showImport, setShowImport] = useState(false);
  const [showAddManual, setShowAddAddManual] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [rejectingIds, setRejectingIds] = useState<string[]>([]);
  const [rejectionReasons, setRejectionReasons] = useState<string[]>([]);
  const [otherReason, setOtherReason] = useState('');
  const [rejectionAction, setRejectionAction] = useState<'fix' | 'contact'>('fix');

  const [newUser, setNewUser] = useState({
    full_name: '', email: '', address: '', zip_code: '', has_car: false, seats_available: 3, phone_number: '', role: 'intern' as 'intern' | 'new_grad', start_month: 'may' as 'may' | 'july'
  });

  const REJECTION_OPTIONS = [
    { id: 'name', label: 'Missing Name' },
    { id: 'address', label: 'Missing Address' },
    { id: 'phone', label: 'Missing Phone #' },
    { id: 'offer', label: 'Missing Offer Letter' }
  ];

  // Errors and results are shown in a banner instead of only the console.
  const [notice, setNotice] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);
  const showError = (err: unknown, fallback: string) => {
    console.error(fallback, err);
    setNotice({ kind: 'error', text: describeError(err, fallback) });
  };
  const uid: string | undefined = user?.uid;

  useEffect(() => {
    // CarpoolGuard (requireAdmin) only renders this page after auth has loaded.
    if (!uid) return;
    const onListenError = (what: string) => (err: FirestoreError) => {
      setLoading(false);
      showError(err, err.code === 'permission-denied'
        ? `The server did not accept this account as admin (loading ${what}). Check firestore.rules isAdmin().`
        : `Could not load ${what}.`);
    };

    const unsubUsers = onSnapshot(query(collection(db, 'carpool_users')), (snap) => {
      const usersData: CarpoolUser[] = [];
      snap.forEach(d => usersData.push({ ...d.data(), id: d.id } as CarpoolUser));
      setUsers(usersData.sort((a, b) => createdSeconds(b) - createdSeconds(a)));
      setLoading(false);
    }, onListenError('users'));

    const unsubReqs = onSnapshot(query(collection(db, 'ride_requests')), (snap) => {
      const reqs: RideRequest[] = [];
      snap.forEach(d => reqs.push({ ...d.data(), id: d.id } as RideRequest));
      setAllRequests(reqs.sort((a, b) => (b.created_at?.seconds || 0) - (a.created_at?.seconds || 0)));
    }, onListenError('ride requests'));

    const unsubLogs = onSnapshot(query(collection(db, 'system_logs'), orderBy('created_at', 'desc'), limit(100)), (snap) => {
      const logsData: SystemLog[] = [];
      snap.forEach(d => logsData.push({ ...d.data(), id: d.id } as SystemLog));
      setLogs(logsData);
    }, onListenError('the audit log'));

    return () => { unsubUsers(); unsubReqs(); unsubLogs(); };
  }, [uid]);

  /** Returns true if sent. Never throws: a failed email must not undo a saved status change. */
  const sendEmail = async (to: string, subject: string, html: string): Promise<boolean> => {
    if (!to) return false;
    try {
      await sendEmailNotification(to, subject, html);
      return true;
    } catch (e) {
      showError(e, `Saved, but the email to ${to} could not be sent.`);
      return false;
    }
  };

  const handleTestEmail = async () => {
    if (!user?.email) return;
    const ok = await sendEmail(user.email, "Admin Verification: Resend Live", `<h1>Control Center Online</h1><p>Resend integration verified.</p>`);
    await logSystemAction(user.uid, user.email, 'test_email', `Triggered diagnostic email test (${ok ? 'sent' : 'failed'}).`, ok ? 'info' : 'error');
    if (ok) setNotice({ kind: 'ok', text: `Test email sent to ${user.email}.` });
  };

  /** Returns true if the status change was saved. */
  const handleApprove = async (userId: string, email: string, name: string, offerUrl?: string): Promise<boolean> => {
    try {
      await updateDoc(doc(db, 'carpool_users', userId), { access_status: 'approved', rejection_reasons: [], rejection_reason: '', offer_letter_url: '' });
    } catch (error) {
      showError(error, `Could not approve ${name || email}.`);
      return false;
    }
    if (offerUrl) {
      try { await deleteObject(ref(storage, offerUrl)); } catch (e) { console.warn('Offer letter cleanup failed', e); }
    }
    await sendEmail(email, "Access Approved!", `<h1>Welcome ${escapeHtml(name)}!</h1><p>Your carpool profile has been verified.</p>`);
    await logSystemAction(user?.uid || 'system', user?.email || 'admin', 'user_approved', `Approved intern: ${name} (${email})`, 'success');
    return true;
  };

  const handleRejectConfirm = async () => {
    if (rejectingIds.length === 0) return;
    setLoading(true);
    try {
      for (const id of rejectingIds) {
        const u = users.find(u => u.id === id);
        if (!u) continue;
        await updateDoc(doc(db, 'carpool_users', id), { access_status: 'rejected', rejection_reasons: rejectionReasons, rejection_reason: otherReason, rejection_action: rejectionAction });
        const reasons = rejectionReasons.map(r => `<li>${escapeHtml(r)}</li>`).join('');
        await sendEmail(u.email, "Action Required", `<h1>Verification Update</h1>${reasons ? `<ul>${reasons}</ul>` : ''}<p>${escapeHtml(otherReason)}</p>`);
        await logSystemAction(user?.uid || 'system', user?.email || 'admin', 'user_rejected', `Rejected intern: ${u.full_name} (${u.email}). Reasons: ${rejectionReasons.join(', ')}`, 'warning');
      }
      setRejectingIds([]); setSelectedIds([]); setRejectionReasons([]); setOtherReason('');
    } catch (err) { showError(err, 'Could not save the rejection.'); } finally { setLoading(false); }
  };

  const handleBulkApprove = async () => {
    if (!window.confirm(`Approve ${selectedIds.length} users?`)) return;
    setLoading(true);
    let failed = 0;
    try {
      for (const id of selectedIds) {
        const u = users.find(u => u.id === id);
        if (u && !(await handleApprove(id, u.email, u.full_name, u.offer_letter_url))) failed++;
      }
    } finally {
      setSelectedIds([]); setLoading(false);
    }
    if (failed) setNotice({ kind: 'error', text: `${failed} of ${selectedIds.length} approvals failed.` });
  };

  const handleRevokeRequest = async (id: string) => {
    if (!window.confirm("Revoke request?")) return;
    const r = allRequests.find(req => req.id === id);
    const s = users.find(u => u.id === r?.sender_id);
    try {
      await deleteDoc(doc(db, 'ride_requests', id));
      await logSystemAction(user?.uid || 'system', user?.email || 'admin', 'request_revoked', `Revoked ride request from ${s?.full_name}`, 'error');
    } catch (err) { showError(err, 'Could not revoke the request.'); }
  };

  const handleAddManualUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const tempId = `dummy_${Date.now()}`;
      await setDoc(doc(db, 'carpool_users', tempId), { ...newUser, id: tempId, latitude: 37.3382, longitude: -121.8863, access_status: 'approved', is_admin: false, created_at: serverTimestamp(), willing_to_detour: true, max_detour_minutes: 15, start_date: `2026-${newUser.start_month === 'may' ? '05' : '07'}-01` });
      await logSystemAction(user?.uid || 'system', user?.email || 'admin', 'dummy_created', `Manually created dummy intern: ${newUser.full_name}`, 'info');
      setShowAddAddManual(false);
      setNewUser({ full_name: '', email: '', address: '', zip_code: '', has_car: false, seats_available: 3, phone_number: '', role: 'intern', start_month: 'may' });
    } catch (err) { showError(err, 'Failed to add the user.'); }
  };

  const handleDeleteUser = async (userId: string) => {
    if (!window.confirm("Deep wipe profile?")) return;
    const u = users.find(u => u.id === userId);
    setLoading(true);
    try {
      if (u?.offer_letter_url) {
        try { await deleteObject(ref(storage, u.offer_letter_url)); } catch (e) { console.warn('Offer letter cleanup failed', e); }
      }
      await deleteDoc(doc(db, 'carpool_users', userId));
      const q1 = query(collection(db, 'ride_requests'), where('sender_id', '==', userId));
      const q2 = query(collection(db, 'ride_requests'), where('receiver_id', '==', userId));
      const [snap1, snap2] = await Promise.all([getDocs(q1), getDocs(q2)]);
      const batch = writeBatch(db);
      snap1.forEach(d => batch.delete(d.ref)); snap2.forEach(d => batch.delete(d.ref));
      const q3 = query(collection(db, 'carpools'), where('member_ids', 'array-contains', userId));
      const snap3 = await getDocs(q3); snap3.forEach(d => batch.delete(d.ref));
      await batch.commit();
      await logSystemAction(user?.uid || 'system', user?.email || 'admin', 'user_wiped', `PERMANENT WIPE of user: ${u?.full_name} (${u?.email})`, 'error');
      setNotice({ kind: 'ok', text: `Deleted ${u?.full_name || 'user'} and their requests/carpools.` });
    } catch (error) { showError(error, 'Delete did not complete. Refresh and check what is left.'); } finally { setLoading(false); }
  };

  const filteredUsers = users.filter(u => {
    const matchesSearch = u.full_name?.toLowerCase().includes(searchTerm.toLowerCase()) || u.email?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesFilter = filter === 'all' || u.access_status === filter;
    return matchesSearch && matchesFilter;
  });

  return (
    <div className="min-h-screen pt-24 pb-12 px-6 bg-black text-white font-sans overflow-x-hidden">
      <div className="container mx-auto max-w-6xl">
        <header className="mb-12 flex flex-col md:flex-row justify-between items-start md:items-end gap-6">
          <div><h1 className="text-4xl font-bold tracking-tighter mb-2 uppercase">Carpool <span className="text-pink neon-text">Control</span></h1><p className="text-white font-mono text-[10px] uppercase tracking-widest font-bold">Access & Audit Management</p></div>
          <div className="flex gap-3 flex-wrap">
            <button onClick={() => setView('users')} className={`px-5 py-2 rounded-sm font-bold text-[10px] uppercase transition-all font-mono ${view === 'users' ? 'bg-white text-black' : 'text-white/40 hover:bg-white/5 border border-white/10'}`}><Users className="w-3 h-3" /> Users</button>
            <button onClick={() => setView('traffic')} className={`px-5 py-2 rounded-sm font-bold text-[10px] uppercase transition-all font-mono ${view === 'traffic' ? 'bg-blue-500 text-white' : 'text-white/40 hover:bg-white/5 border border-white/10'}`}><Activity className="w-3 h-3" /> Traffic</button>
            <button onClick={() => setView('history')} className={`px-5 py-2 rounded-sm font-bold text-[10px] uppercase transition-all font-mono ${view === 'history' ? 'bg-pink text-white shadow-glow-pink' : 'text-white/40 hover:bg-white/5 border border-white/10'}`}><History className="w-3 h-3" /> Audit Log</button>
            <button onClick={handleTestEmail} className="bg-white/5 border border-white/10 text-white/40 px-5 py-2 rounded-sm font-bold text-[10px] uppercase hover:bg-white/10 transition-all font-mono">[ Test Email ]</button>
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
            <div className="max-w-md w-full bg-[#0c0c0c] border border-red-500/30 p-8 rounded-sm space-y-5 font-mono" onClick={e => e.stopPropagation()}>
              <h3 className="text-sm font-bold uppercase text-red-400">Reject {rejectingIds.length === 1 ? (users.find(x => x.id === rejectingIds[0])?.full_name || '1 user') : `${rejectingIds.length} users`}</h3>
              <div className="space-y-2">
                {REJECTION_OPTIONS.map(o => (
                  <label key={o.id} className="flex items-center gap-2 text-[11px] text-white/80">
                    <input type="checkbox" className="accent-pink" checked={rejectionReasons.includes(o.id)} onChange={e => setRejectionReasons(prev => e.target.checked ? [...prev, o.id] : prev.filter(r => r !== o.id))} />
                    {o.label}
                  </label>
                ))}
              </div>
              <textarea maxLength={500} className="w-full bg-black/50 border border-white/10 p-2 text-xs text-white" rows={3} placeholder="Comment for the user (optional)" value={otherReason} onChange={e => setOtherReason(e.target.value)} />
              <div className="flex gap-2 text-[10px] uppercase">
                {(['fix', 'contact'] as const).map(a => (
                  <button key={a} type="button" onClick={() => setRejectionAction(a)} className={`flex-1 py-2 border ${rejectionAction === a ? 'border-pink bg-pink/15 text-pink' : 'border-white/10 text-white/40'}`}>{a === 'fix' ? 'Let them fix & resubmit' : 'Must contact admin'}</button>
                ))}
              </div>
              <div className="flex gap-2">
                <button onClick={() => setRejectingIds([])} className="flex-1 py-2 border border-white/10 text-white/60 text-[10px] uppercase font-bold">Cancel</button>
                <button onClick={handleRejectConfirm} disabled={loading} className="flex-1 py-2 bg-red-500 text-white text-[10px] uppercase font-bold disabled:opacity-50">Reject</button>
              </div>
            </div>
          </div>
        )}

        {view === 'history' && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
            <div className="bg-white/5 border border-white/10 rounded-sm overflow-hidden">
              <table className="w-full text-left font-mono text-[11px]">
                <thead className="bg-white/5 text-[9px] text-white/40 uppercase"><tr><th className="p-4">Timestamp</th><th className="p-4">User</th><th className="p-4">Action</th><th className="p-4">Details</th></tr></thead>
                <tbody className="divide-y divide-white/5">
                  {logs.map(log => (
                    <tr key={log.id} className="hover:bg-white/[0.02]">
                      <td className="p-4 text-white/40 flex items-center gap-2"><Clock className="w-3 h-3" /> {log.created_at?.toDate().toLocaleString()}</td>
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
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="bg-white/5 border border-white/10 rounded-sm overflow-hidden">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="bg-white/5 text-[9px] text-white/40 uppercase"><tr><th className="p-4">Sender</th><th className="p-4">Recipient</th><th className="p-4">Type</th><th className="p-4">Status</th><th className="p-4 text-right">Revoke</th></tr></thead>
              <tbody className="divide-y divide-white/5">
                {allRequests.map(r => {
                  const s = users.find(u => u.id === r.sender_id);
                  const rc = users.find(u => u.id === r.receiver_id);
                  return (
                    <tr key={r.id} className="hover:bg-white/[0.02]">
                      <td className="p-4 text-white">{s?.full_name}</td>
                      <td className="p-4 text-white">{rc?.full_name}</td>
                      <td className="p-4 uppercase text-[9px] text-white/40">{r.type.replace('_', ' ')}</td>
                      <td className="p-4 text-yellow-500 font-bold">{r.status}</td>
                      <td className="p-4 text-right"><button onClick={() => handleRevokeRequest(r.id)} className="text-red-500"><Trash2 className="w-4 h-4" /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </motion.div>
        )}

        {view === 'users' && (
          <>
            <div className="flex gap-3 mb-8">
              <button onClick={() => setShowAddAddManual(!showAddManual)} className="border border-white/10 px-5 py-2 rounded-sm font-bold text-[10px] uppercase hover:bg-white/5 transition-all text-white"><Plus className="w-3 h-3" /> Add Dummy</button>
              <button onClick={() => setShowImport(!showImport)} className="border border-white/10 px-5 py-2 rounded-sm font-bold text-[10px] uppercase hover:bg-white/5 transition-all text-white">Import CSV</button>
              {selectedIds.length > 0 && (
                <>
                  <button onClick={handleBulkApprove} disabled={loading} className="border border-green-500/40 text-green-400 px-5 py-2 rounded-sm font-bold text-[10px] uppercase hover:bg-green-500/10 transition-all disabled:opacity-50">Approve {selectedIds.length}</button>
                  <button onClick={() => setRejectingIds(selectedIds)} disabled={loading} className="border border-red-500/40 text-red-400 px-5 py-2 rounded-sm font-bold text-[10px] uppercase hover:bg-red-500/10 transition-all disabled:opacity-50">Reject {selectedIds.length}</button>
                </>
              )}
            </div>

            {showImport && <div className="mb-12"><CsvImport /></div>}

            <AnimatePresence>
              {showAddManual && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-12 bg-white/5 border border-white/10 p-8 rounded-sm overflow-hidden">
                  <div className="flex justify-between items-center mb-6"><h3 className="text-xs font-mono font-bold uppercase text-pink">Manual Entry</h3><button onClick={() => setShowAddAddManual(false)} className="text-white/20"><X className="w-4 h-4" /></button></div>
                  <form onSubmit={handleAddManualUser} className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono">
                    <input required className="bg-black/50 border border-white/10 p-2 text-xs text-white" placeholder="Name" value={newUser.full_name} onChange={e => setNewUser({...newUser, full_name: e.target.value})} />
                    <input required className="bg-black/50 border border-white/10 p-2 text-xs text-white" placeholder="Email" value={newUser.email} onChange={e => setNewUser({...newUser, email: e.target.value})} />
                    <button type="submit" className="bg-white text-black py-2 font-bold text-[10px] uppercase col-span-2">Create Intern</button>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="flex flex-col md:flex-row gap-4 mb-8">
              <div className="relative flex-1"><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" /><input type="text" placeholder="Search interns..." className="w-full bg-white/5 border border-white/10 p-3 pl-10 text-white font-mono text-xs" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} /></div>
              <div className="flex gap-2">{(['all', 'pending', 'approved', 'rejected'] as const).map(f => <button key={f} onClick={() => setFilter(f)} className={`px-4 py-2 text-[10px] font-bold uppercase border transition-all ${filter === f ? 'bg-pink border-pink text-white' : 'border-white/10 text-white/40 hover:bg-white/5'}`}>{f}</button>)}</div>
            </div>

            <div className="bg-white/5 border border-white/10 overflow-x-auto rounded-sm">
              <table className="w-full text-left font-mono">
                <thead className="border-b border-white/10 bg-white/5 text-[9px] uppercase text-white/40">
                  <tr><th className="p-4 w-12"><input type="checkbox" className="accent-pink" aria-label="Select all" checked={filteredUsers.length > 0 && filteredUsers.every(u => selectedIds.includes(u.id))} onChange={e => setSelectedIds(e.target.checked ? filteredUsers.map(u => u.id) : [])} /></th><th className="p-4">Identity</th><th className="p-4">Contact</th><th className="p-4">Status</th><th className="p-4 text-right">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredUsers.map(u => (
                    <tr key={u.id} className="hover:bg-white/[0.02]">
                      <td className="p-4"><input type="checkbox" className="accent-pink" aria-label={`Select ${u.full_name}`} checked={selectedIds.includes(u.id)} onChange={e => setSelectedIds(prev => e.target.checked ? [...prev, u.id] : prev.filter(id => id !== u.id))} /></td>
                      <td className="p-4"><div className="font-bold text-white text-[11px] truncate">{u.full_name}</div><div className="text-[8px] text-white/30 uppercase">{u.has_car ? 'Driver' : 'Rider'}</div></td>
                      <td className="p-4"><div className="text-[11px] text-white/60">{u.email}</div></td>
                      <td className="p-4"><span className={`text-[9px] font-bold px-2 py-0.5 uppercase border rounded-sm ${u.access_status === 'approved' ? 'border-green-500/40 text-green-500' : u.access_status === 'rejected' ? 'border-red-500/40 text-red-500' : 'border-yellow-500/40 text-yellow-500'}`}>{u.access_status}</span></td>
                      <td className="p-4 text-right"><div className="flex items-center justify-end gap-2">{u.access_status !== 'approved' && <button onClick={() => handleApprove(u.id, u.email, u.full_name, u.offer_letter_url)} className="text-green-500"><CheckCircle className="w-4 h-4" /></button>}{u.access_status !== 'rejected' && <button onClick={() => setRejectingIds([u.id])} className="text-red-500"><XCircle className="w-4 h-4" /></button>}<button onClick={() => handleDeleteUser(u.id)} className="text-white/20"><Trash2 className="w-4 h-4" /></button></div></td>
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

export default CarpoolAdmin;
