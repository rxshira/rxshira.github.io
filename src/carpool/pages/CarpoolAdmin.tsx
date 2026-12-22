import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { collection, query, where, onSnapshot, doc, updateDoc, deleteDoc, writeBatch, setDoc, serverTimestamp, getDocs, limit, orderBy } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { ref, deleteObject } from 'firebase/storage';
import { db } from '../../lib/firebase';
import { storage } from '../../lib/firebaseStorage';
import { CarpoolUser, AccessStatus, Carpool, RideRequest, SystemLog } from '../types';
import { CheckCircle, XCircle, Trash2, Mail, Phone, Car, MapPin, Search, Play, RefreshCw, FileText, Plus, X, Users, AlertTriangle, Activity, History, Clock } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import CsvImport from '../components/CsvImport';
import { runMatchingAlgorithm } from '../lib/matching';
import { mockDistanceService } from '../lib/mockService';
import { GoogleDistanceService } from '../lib/googleService';
import { logSystemAction } from '../lib/logging';

const CarpoolAdmin = () => {
  const { user, carpoolUser } = useAuth();
  const [users, setUsers] = useState<CarpoolUser[]>([]);
  const [carpools, setCarpools] = useState<Carpool[]>([]);
  const [allRequests, setAllRequests] = useState<RideRequest[]>([]);
  const [logs, setLogs] = useState<SystemLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [matching, setMatching] = useState(false);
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

  useEffect(() => {
    const unsubUsers = onSnapshot(query(collection(db, 'carpool_users')), (snap) => {
      const usersData: CarpoolUser[] = [];
      snap.forEach(doc => usersData.push({ id: doc.id, ...doc.data() } as CarpoolUser));
      setUsers(usersData.sort((a, b) => (b.created_at?.seconds || 0) - (a.created_at?.seconds || 0)));
      setLoading(false);
    });
    
    const unsubPools = onSnapshot(query(collection(db, 'carpools')), (snap) => {
      const poolsData: Carpool[] = [];
      snap.forEach(doc => poolsData.push({ id: doc.id, ...doc.data() } as Carpool));
      setCarpools(poolsData);
    });

    const unsubReqs = onSnapshot(query(collection(db, 'ride_requests')), (snap) => {
      const reqs: RideRequest[] = [];
      snap.forEach(doc => reqs.push({ id: doc.id, ...doc.data() } as RideRequest));
      setAllRequests(reqs.sort((a, b) => (b.created_at?.seconds || 0) - (a.created_at?.seconds || 0)));
    });

    const unsubLogs = onSnapshot(query(collection(db, 'system_logs'), orderBy('created_at', 'desc'), limit(100)), (snap) => {
      const logsData: SystemLog[] = [];
      snap.forEach(doc => logsData.push({ id: doc.id, ...doc.data() } as SystemLog));
      setLogs(logsData);
    });

    return () => { unsubUsers(); unsubPools(); unsubReqs(); unsubLogs(); };
  }, []);

  const sendEmail = async (to: string, subject: string, html: string) => {
    const functions = getFunctions();
    const sendFn = httpsCallable(functions, 'sendEmailNotification');
    try { await sendFn({ to, subject, html }); } catch (e) { console.error("Email failed", e); }
  };

  const handleTestEmail = async () => {
    if (!user?.email) return;
    await sendEmail(user.email, "Admin Verification: Resend Live", `<h1>Control Center Online</h1><p>Resend integration verified.</p>`);
    await logSystemAction(user.uid, user.email, 'test_email', 'Triggered diagnostic email test.', 'info');
    alert("Email triggered.");
  };

  const handleApprove = async (userId: string, email: string, name: string, offerUrl?: string) => {
    try {
      await updateDoc(doc(db, 'carpool_users', userId), { access_status: 'approved', rejection_reasons: [], rejection_reason: '', offer_letter_url: '' });
      if (offerUrl) { try { await deleteObject(ref(storage, offerUrl)); } catch (e) {} }
      await sendEmail(email, "Access Approved!", `<h1>Welcome ${name}!</h1><p>Verified.</p>`);
      await logSystemAction(user?.uid || 'system', user?.email || 'admin', 'user_approved', `Approved intern: ${name} (${email})`, 'success');
    } catch (error) { console.error(error); }
  };

  const handleRejectConfirm = async () => {
    if (rejectingIds.length === 0) return;
    setLoading(true);
    try {
      for (const id of rejectingIds) {
        const u = users.find(u => u.id === id);
        if (!u) continue;
        await updateDoc(doc(db, 'carpool_users', id), { access_status: 'rejected', rejection_reasons: rejectionReasons, rejection_reason: otherReason, rejection_action: rejectionAction });
        await sendEmail(u.email, "Action Required", `<h1>Verification Update</h1><p>${otherReason}</p>`);
        await logSystemAction(user?.uid || 'system', user?.email || 'admin', 'user_rejected', `Rejected intern: ${u.full_name} (${u.email}). Reasons: ${rejectionReasons.join(', ')}`, 'warning');
      }
      setRejectingIds([]); setSelectedIds([]); setRejectionReasons([]); setOtherReason('');
    } catch (err) { console.error(err); } finally { setLoading(false); }
  };

  const handleBulkApprove = async () => {
    if (!window.confirm(`Approve ${selectedIds.length} users?`)) return;
    setLoading(true);
    for (const id of selectedIds) {
      const u = users.find(u => u.id === id);
      if (u) await handleApprove(id, u.email, u.full_name, u.offer_letter_url);
    }
    setSelectedIds([]); setLoading(false);
  };

  const handleRevokeRequest = async (id: string) => {
    if (!window.confirm("Revoke request?")) return;
    const r = allRequests.find(req => req.id === id);
    const s = users.find(u => u.id === r?.sender_id);
    await deleteDoc(doc(db, 'ride_requests', id));
    await logSystemAction(user?.uid || 'system', user?.email || 'admin', 'request_revoked', `Revoked ride request from ${s?.full_name}`, 'error');
  };

  const handleAddManualUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const tempId = `dummy_${Date.now()}`;
      await setDoc(doc(db, 'carpool_users', tempId), { ...newUser, id: tempId, latitude: 37.3382, longitude: -121.8863, access_status: 'approved', is_admin: false, created_at: serverTimestamp(), willing_to_detour: true, max_detour_minutes: 15, start_date: `2026-${newUser.start_month === 'may' ? '05' : '07'}-01` });
      await logSystemAction(user?.uid || 'system', user?.email || 'admin', 'dummy_created', `Manually created dummy intern: ${newUser.full_name}`, 'info');
      setShowAddAddManual(false);
      setNewUser({ full_name: '', email: '', address: '', zip_code: '', has_car: false, seats_available: 3, phone_number: '', role: 'intern', start_month: 'may' });
    } catch (err) { alert("Failed to add."); }
  };

  const handleDeleteUser = async (userId: string) => {
    if (!window.confirm("Deep wipe profile?")) return;
    const u = users.find(u => u.id === userId);
    setLoading(true);
    try {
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
      alert("Purged.");
    } catch (error) { console.error(error); } finally { setLoading(false); }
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
            </div>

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
                  <tr><th className="p-4 w-12"><input type="checkbox" className="accent-pink" /></th><th className="p-4">Identity</th><th className="p-4">Contact</th><th className="p-4">Status</th><th className="p-4 text-right">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredUsers.map(u => (
                    <tr key={u.id} className="hover:bg-white/[0.02]">
                      <td className="p-4"><input type="checkbox" className="accent-pink" /></td>
                      <td className="p-4"><div className="font-bold text-white text-[11px] truncate">{u.full_name}</div><div className="text-[8px] text-white/30 uppercase">{u.has_car ? 'Driver' : 'Rider'}</div></td>
                      <td className="p-4"><div className="text-[11px] text-white/60">{u.email}</div></td>
                      <td className="p-4"><span className={`text-[9px] font-bold px-2 py-0.5 uppercase border rounded-sm ${u.access_status === 'approved' ? 'border-green-500/40 text-green-500' : u.access_status === 'rejected' ? 'border-red-500/40 text-red-500' : 'border-yellow-500/40 text-yellow-500'}`}>{u.access_status}</span></td>
                      <td className="p-4 text-right"><div className="flex items-center justify-end gap-2">{u.access_status !== 'approved' && <button onClick={() => handleApprove(u.id, u.email, u.full_name)} className="text-green-500"><CheckCircle className="w-4 h-4" /></button>}{u.access_status !== 'rejected' && <button onClick={() => setRejectingIds([u.id])} className="text-red-500"><XCircle className="w-4 h-4" /></button>}<button onClick={() => handleDeleteUser(u.id)} className="text-white/20"><Trash2 className="w-4 h-4" /></button></div></td>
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
