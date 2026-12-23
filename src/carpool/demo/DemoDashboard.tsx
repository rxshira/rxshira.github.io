import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Clock, Activity, MoreVertical, Send, Bell, X, Undo2, CheckCircle } from 'lucide-react';
import MapView from '../components/MapView';
import type { CarpoolDemo } from './useCarpoolDemo';
import { ME_ID, getInitials } from './data';

/** Mirrors pages/Dashboard.tsx (map, roster, filters, requests, activity bell), driven by local toy state. */
const DemoDashboard: React.FC<{ demo: CarpoolDemo }> = ({ demo }) => {
  const { state, me, actions } = demo;
  const [filter, setFilter] = useState<'all' | 'drivers' | 'riders' | 'matched'>('all');
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);
  const [focusedUserId, setFocusedUserId] = useState<string | null>(null);
  const [viewArrivalTime, setViewArrivalTime] = useState<string>('09:00');

  const allUsers = useMemo(
    () => [...(me.access_status === 'approved' ? [me] : []), ...state.users.filter(u => u.access_status === 'approved')],
    [me, state.users],
  );
  const carpools = state.carpool ? [state.carpool] : [];
  const sentRequests = state.requests.filter(r => r.sender_id === ME_ID && r.status === 'pending');
  const confirmed = state.carpool;
  const activityCount = sentRequests.length + (confirmed ? 1 : 0);

  const mapCenter = useMemo(() => {
    if (focusedUserId) {
      const target = allUsers.find(u => u.id === focusedUserId);
      if (target) return { lat: target.latitude, lng: target.longitude };
    }
    return null;
  }, [focusedUserId, allUsers]);

  const filteredUsers = allUsers.filter(u => {
    if (u.preferred_arrival_time !== viewArrivalTime) return false;
    return filter === 'all' || (filter === 'drivers' && u.has_car) || (filter === 'riders' && !u.has_car) || (filter === 'matched' && carpools.some(p => p.member_ids.includes(u.id)));
  });

  const nameOf = (id: string) => allUsers.find(u => u.id === id)?.full_name ?? state.users.find(u => u.id === id)?.full_name;
  const routePolyline = state.previewRoute ?? confirmed?.route_polyline;

  return (
    <div className="flex flex-col h-[860px] md:h-[640px] bg-black text-white font-sans overflow-hidden">
      <nav className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-white/10 shrink-0 z-50">
        <div className="flex items-center gap-3 min-w-0"><div className="w-8 h-8 aspect-square shrink-0 bg-[#1f6abf] rounded-md flex items-center justify-center font-mono font-bold text-[10px] text-white tracking-widest shadow-2xl">IBM</div><span className="text-sm font-medium text-white tracking-tighter uppercase font-mono truncate">Intern / New Grad Portal</span></div>
        <div className="flex items-center gap-5 shrink-0">
          <button type="button" aria-label={`Activity (${activityCount})`} className="relative cursor-pointer" onClick={() => setShowNotifications(!showNotifications)}>
            <Bell className={`w-4 h-4 ${activityCount > 0 ? 'text-pink motion-safe:animate-bounce' : 'text-white/20'}`} />
            {activityCount > 0 && <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-pink rounded-full border border-black" />}
          </button>
          <button onClick={actions.signOut} className="text-[11px] text-white border border-white/10 px-3 py-1 rounded transition-colors uppercase font-bold tracking-widest font-mono text-shadow-glow">Sign out</button>
        </div>
      </nav>

      <div className="flex flex-wrap sm:flex-nowrap border-b border-white/10 bg-[#050505] shrink-0">
        {[{ label: 'Total', val: filteredUsers.length, color: 'text-pink' }, { label: 'Drivers', val: filteredUsers.filter(u => u.has_car).length, color: '' }, { label: 'Riders', val: filteredUsers.filter(u => !u.has_car).length, color: '' }, { label: 'Matched', val: filteredUsers.filter(u => carpools.some(p => p.member_ids.includes(u.id))).length, color: 'text-pink' }].map((s, i) => (
          <div key={i} className="flex-1 min-w-0 p-3 px-3 sm:px-5 border-r border-white/10"><div className={`text-xl font-semibold tracking-tighter ${s.color}`}>{s.val}</div><div className="text-[9px] text-white/40 font-mono uppercase mt-0.5 truncate">{s.label}</div></div>
        ))}
        <div className="w-full sm:w-auto sm:flex-1 min-w-0 p-2 sm:p-3 px-3 sm:px-5 border-t sm:border-t-0 border-white/10 flex items-center justify-between text-white">
          <select aria-label="Arrival time" value={viewArrivalTime} onChange={(e) => setViewArrivalTime(e.target.value)} className="bg-transparent text-base sm:text-xl font-semibold text-white outline-none cursor-pointer w-full"><option value="08:00" className="bg-black text-white">08:00 AM</option><option value="08:30" className="bg-black text-white">08:30 AM</option><option value="09:00" className="bg-black text-white">09:00 AM</option><option value="09:30" className="bg-black text-white">09:30 AM</option></select>
        </div>
      </div>

      <div className="flex flex-col md:flex-row flex-1 overflow-hidden z-10">
        <aside className="w-full md:w-[280px] h-[280px] md:h-auto border-b md:border-b-0 md:border-r border-white/10 flex flex-col bg-[#0c0c0c] shrink-0">
          <div className="p-3 border-b border-white/10"><div className="flex gap-1 mb-3">{(['all', 'drivers', 'riders', 'matched'] as const).map(f => <button key={f} onClick={() => setFilter(f)} className={`text-[9px] font-mono flex-1 py-1 rounded border transition-all ${filter === f ? 'bg-pink/15 border-pink/40 text-pink' : 'border-white/10 text-white/40'}`}>{f}</button>)}</div><div className="text-[10px] font-mono text-pink uppercase tracking-widest px-1">Roster</div></div>
          <div className="flex-1 overflow-y-auto no-scrollbar divide-y divide-white/[0.03]">
            {filteredUsers.length === 0 && <p className="p-4 text-[10px] text-white/30 font-mono italic">Nobody matches this filter at {viewArrivalTime}.</p>}
            {filteredUsers.map(u => {
              const isFocused = focusedUserId === u.id;
              const sent = sentRequests.find(r => r.receiver_id === u.id);
              const inPool = carpools.some(p => p.member_ids.includes(u.id));
              return (
                <div key={u.id} id={`demo-roster-item-${u.id}`} onClick={() => setFocusedUserId(u.id)} className={`p-4 flex gap-3 transition-all border-l-2 cursor-pointer ${isFocused ? 'bg-white/5 border-white shadow-2xl ring-1 ring-white/10' : activeMenuId === u.id ? 'bg-pink/10 border-pink' : 'hover:bg-white/[0.02] border-transparent'}`}>
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-bold border shrink-0 ${u.id === ME_ID ? 'border-yellow-400 text-yellow-400' : u.has_car ? 'border-blue-500 text-blue-400' : 'border-pink text-pink'}`}>{getInitials(u.full_name)}</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between text-white">
                      <div className="text-[12px] font-medium truncate">{u.full_name}{u.id === ME_ID && <span className="text-white/30"> (you)</span>}</div>
                      {u.id !== ME_ID && (
                        <div className="relative">
                          <button aria-label={`Actions for ${u.full_name}`} onClick={(e) => { e.stopPropagation(); setActiveMenuId(activeMenuId === u.id ? null : u.id); }} className="p-1 rounded text-white/20 hover:text-white transition-colors"><MoreVertical className="w-3.5 h-3.5" /></button>
                          {activeMenuId === u.id && (
                            <div className="absolute right-0 top-full mt-1 w-36 bg-[#181818] border border-white/10 rounded-sm shadow-2xl z-50 overflow-hidden font-mono" onClick={e => e.stopPropagation()}>
                              <button onClick={() => { actions.showRoute(u.id); setFocusedUserId(u.id); setActiveMenuId(null); }} className="w-full text-left px-3 py-2 text-[9px] hover:bg-pink hover:text-white flex items-center gap-2 uppercase tracking-tighter"><Activity className="w-3 h-3" /> Route</button>
                              {sent ? (
                                <button onClick={() => { actions.removeRequest(sent.id, 'me'); setActiveMenuId(null); }} className="w-full text-left px-3 py-2 text-[9px] text-pink hover:bg-pink hover:text-white border-t border-white/5 flex items-center gap-2 uppercase tracking-tighter">
                                  <Undo2 className="w-3 h-3" /> Cancel Req
                                </button>
                              ) : (
                                <button onClick={() => { actions.sendRequest(u.id); setFocusedUserId(u.id); setActiveMenuId(null); setShowNotifications(true); }} className="w-full text-left px-3 py-2 text-[9px] hover:bg-blue-500 border-t border-white/5 flex items-center gap-2 uppercase tracking-tighter">
                                  <Send className="w-3 h-3" /> {u.has_car ? 'Ride' : 'Pickup'}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="text-[10px] text-white/40 font-mono mt-0.5">{u.zip_code} · {u.has_car ? 'Driver' : 'Rider'}</div>
                    {sent && <div className="mt-1 text-[8px] text-pink font-bold uppercase tracking-widest flex items-center gap-1"><Clock className="w-2 h-2" /> Pending</div>}
                    {inPool && u.id !== ME_ID && <div className="mt-1 text-[8px] text-green-400 font-bold uppercase tracking-widest flex items-center gap-1"><CheckCircle className="w-2 h-2" /> In your carpool</div>}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        <main className="flex-1 relative bg-[#050505] min-h-0">
          <MapView
            markers={allUsers.filter(u => u.preferred_arrival_time === viewArrivalTime).map(m => ({ lat: m.latitude, lng: m.longitude, id: m.id, name: m.full_name, type: m.has_car ? 'driver' : 'rider', isMe: m.id === ME_ID, isMatched: carpools.some(p => p.member_ids.includes(m.id)), isSelected: focusedUserId === m.id }))}
            center={mapCenter}
            routePolyline={routePolyline}
            onMarkerClick={id => { setFocusedUserId(id); document.getElementById(`demo-roster-item-${id}`)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' }); }}
          />
          <div className="absolute top-4 right-4 bg-black/85 border border-white/10 p-3 px-4 rounded-lg z-20 space-y-2 shadow-2xl text-white"><h4 className="text-[9px] font-mono text-pink uppercase tracking-widest font-bold">Map Legend</h4><div className="space-y-1.5"><div className="flex items-center gap-2 text-[10px] text-white/40"><div className="w-2 h-2 rounded-full bg-yellow-400" /> <span>You</span></div><div className="flex items-center gap-2 text-[10px] text-white/40"><div className="w-2 h-2 rounded-full bg-blue-500" /> <span>Driver</span></div><div className="flex items-center gap-2 text-[10px] text-white/40"><div className="w-2 h-2 rounded-full bg-pink" /> <span>Rider</span></div></div></div>

          {confirmed && (
            <div className="absolute bottom-6 left-4 right-4 md:right-auto md:w-72 bg-black/85 border border-pink/30 p-3 px-4 rounded-lg z-20 space-y-2 shadow-2xl text-white font-mono">
              <h4 className="text-[9px] text-pink uppercase tracking-widest font-bold flex items-center gap-2"><CheckCircle className="w-3 h-3" /> Carpool Formed</h4>
              <ol className="space-y-1 text-[10px] text-white/70">
                <li><span className="text-blue-400">Driver:</span> {nameOf(confirmed.driver_id)}</li>
                {confirmed.pickup_order.map((id, i) => <li key={id}><span className="text-pink">Pickup {i + 1}:</span> {nameOf(id)}</li>)}
                <li><span className="text-white/40">Drop-off:</span> IBM SVL (555 Bailey Ave)</li>
              </ol>
              <p className="text-[9px] text-white/40 uppercase">~{confirmed.estimated_distance} mi · ~{confirmed.estimated_duration} min est. drive</p>
            </div>
          )}

          <AnimatePresence>
            {showNotifications && activityCount > 0 && (
              <motion.div initial={{ x: 300, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 300, opacity: 0 }} className="absolute top-4 left-4 right-4 md:left-auto md:right-44 md:w-72 bg-black/90 border border-pink/20 backdrop-blur-xl z-[60] p-4 rounded-sm shadow-2xl">
                <div className="flex justify-between items-center mb-4 text-pink text-[10px] font-bold uppercase tracking-widest">
                  <Bell className="w-3.5 h-3.5" /> Activity
                  <button aria-label="Close activity" onClick={() => setShowNotifications(false)}><X className="w-3.5 h-3.5" /></button>
                </div>
                <div className="space-y-4 max-h-[60vh] overflow-y-auto no-scrollbar">
                  {sentRequests.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[8px] text-white/30 uppercase font-bold tracking-widest">Sent by you</p>
                      {sentRequests.map(req => (
                        <div key={req.id} className="bg-white/[0.02] p-3 rounded-sm border border-white/5 flex justify-between items-center">
                          <div>
                            <p className="text-[10px] text-white/60 font-mono">To: <span className="text-white">{nameOf(req.receiver_id)}</span></p>
                            <p className="text-[8px] text-white/30 uppercase font-mono">{req.type.replace('_', ' ')} · waiting for a reply…</p>
                          </div>
                          <button aria-label="Cancel request" onClick={() => actions.removeRequest(req.id, 'me')} className="p-1.5 hover:bg-pink/10 text-pink rounded transition-colors"><X className="w-3.5 h-3.5" /></button>
                        </div>
                      ))}
                    </div>
                  )}
                  {confirmed && (
                    <div className="space-y-2">
                      <p className="text-[8px] text-white/30 uppercase font-bold tracking-widest">Confirmed</p>
                      <div className="bg-white/5 p-3 rounded-sm border border-white/5">
                        <p className="text-[10px] text-white/80 font-mono"><span className="text-white font-bold">{nameOf(confirmed.member_ids.find(id => id !== ME_ID) ?? '')}</span> accepted. Ride confirmed!</p>
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
};

export default DemoDashboard;
