import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { MapPin, Phone, Car, Info, Upload, FileText, CheckCircle, AlertCircle, Edit3, ShieldCheck, XCircle } from 'lucide-react';
import type { CarpoolDemo } from './useCarpoolDemo';
import { ME_ID, REJECTION_OPTIONS } from './data';

/**
 * Mirrors pages/ProfileForm.tsx plus the "Access Pending" and "Verification
 * Halted" screens from components/CarpoolGuard.tsx.
 */
const DemoProfile: React.FC<{ demo: CarpoolDemo }> = ({ demo }) => {
  const { state, actions } = demo;
  const [editing, setEditing] = useState(false);
  const [formData, setFormData] = useState(state.profile);
  const [formError, setFormError] = useState<string | null>(null);

  const flaggedFields = state.myStatus === 'rejected' ? state.myRejectionReasons : [];
  const isFixing = state.myStatus === 'rejected';

  if (state.myStatus === 'pending' && !editing) {
    return (
      <div className="min-h-[640px] flex flex-col items-center justify-center bg-black px-6 py-12">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="max-w-md w-full text-center space-y-6 border border-white/10 p-8 sm:p-12 bg-white/5 rounded-sm shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-pink/50 to-transparent" />
          <h2 className="text-4xl font-bold text-white uppercase tracking-tighter text-shadow-glow">Access Pending</h2>
          <div className="flex items-center justify-center gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-pink motion-safe:animate-pulse shadow-glow-pink" />
            <p className="text-text-gray font-mono text-[11px] leading-relaxed uppercase tracking-widest font-bold">Reviewing Credentials (1/3)</p>
          </div>
          <p className="text-white/30 text-[10px] font-mono leading-relaxed max-w-[280px] mx-auto">
            Our automated system and admin team are currently verifying your IBM credentials. This usually takes 2-4 hours.
          </p>
          <div className="space-y-3 border-t border-white/5 pt-6">
            <p className="text-[10px] text-pink font-mono uppercase tracking-widest">Demo shortcut</p>
            <button
              onClick={() => { actions.setStatus([ME_ID], 'approved'); actions.goTo('find'); }}
              className="w-full py-3 bg-pink text-white font-bold text-[10px] uppercase tracking-[0.3em] flex items-center justify-center gap-2 rounded-sm hover:shadow-[0_0_30px_rgba(255,0,110,0.4)] transition-all font-mono"
            >
              <CheckCircle className="w-4 h-4" /> Pretend the admin approved me
            </button>
            <button
              onClick={() => actions.goTo('admin')}
              className="w-full py-3 border border-white/10 text-white text-[10px] font-bold uppercase tracking-widest rounded-sm flex items-center justify-center gap-2 hover:bg-white/5 transition-all font-mono"
            >
              <ShieldCheck className="w-4 h-4" /> Approve yourself in the admin view
            </button>
            <button onClick={() => setEditing(true)} className="text-[10px] text-white/30 uppercase tracking-widest hover:text-white transition-all font-mono">
              Edit profile
            </button>
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }} className="max-w-md w-full mt-8 bg-pink/5 border border-pink/20 p-8 rounded-sm space-y-6">
          <h3 className="text-[11px] font-bold text-pink uppercase tracking-[0.3em] font-mono flex items-center gap-2">
            <ShieldCheck className="w-4 h-4" /> The Protocol
          </h3>
          <div className="space-y-5">
            <div className="space-y-1">
              <p className="text-[12px] font-bold text-white uppercase font-mono">Route-Aware Optimization</p>
              <p className="text-[10px] text-white/40 font-mono leading-relaxed italic">
                We calculate commute intersections. You'll only see interns whose path naturally overlaps with yours.
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-[12px] font-bold text-white uppercase font-mono tracking-tighter">Zero-Knowledge Privacy</p>
              <p className="text-[10px] text-white/40 font-mono leading-relaxed italic">
                Address components are masked. Your precise coordinates are never shared until a mutual carpool contract is accepted.
              </p>
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  if (state.myStatus === 'rejected' && !editing) {
    return (
      <div className="min-h-[640px] flex items-center justify-center bg-black px-6 py-12">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-lg w-full border p-8 sm:p-12 rounded-sm shadow-2xl relative overflow-hidden border-pink/30 bg-pink/[0.02]">
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-pink/50 to-transparent" />
          <div className="text-center space-y-8">
            <div className="space-y-2">
              <div className="flex justify-center mb-4"><XCircle className="w-14 h-14 text-pink shadow-glow-pink" /></div>
              <h2 className="text-4xl font-bold uppercase tracking-tighter text-pink text-shadow-glow">Verification Halted</h2>
              <p className="text-white/40 font-mono text-[10px] uppercase tracking-[0.4em] font-bold">Credential Status: Flagged</p>
            </div>
            <div className="space-y-4 text-left font-mono">
              <div className="bg-black/60 border border-white/10 p-6 rounded-sm space-y-4">
                <div className="flex justify-between items-end border-b border-white/5 pb-2">
                  <p className="text-[10px] text-white/40 uppercase font-bold tracking-widest">Diagnostic Report</p>
                  <p className="text-[10px] text-pink font-bold">ID: 001</p>
                </div>
                <ul className="space-y-3">
                  {state.myRejectionReasons.length === 0 && <li className="text-[11px] text-white/60 italic">No reasons ticked.</li>}
                  {state.myRejectionReasons.map(r => (
                    <li key={r} className="flex items-center gap-3 group">
                      <div className="w-1.5 h-1.5 rounded-full bg-pink group-hover:shadow-glow-pink transition-all" />
                      <span className="text-[11px] text-white/90 font-bold uppercase tracking-tight">Missing Information: {REJECTION_OPTIONS.find(o => o.id === r)?.label.replace('Missing ', '') ?? r}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                onClick={() => setEditing(true)}
                className="w-full py-3 bg-pink text-white font-bold text-[10px] uppercase tracking-[0.3em] flex items-center justify-center gap-2 rounded-sm hover:shadow-[0_0_30px_rgba(255,0,110,0.4)] transition-all"
              >
                <Edit3 className="w-4 h-4" /> Fix &amp; Resubmit
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!formData.full_name.trim()) return setFormError('Full Name is required.');
    if (formData.zip_code.trim().length < 5) return setFormError('Valid Zip Code is required.');
    if (!formData.offer_letter) return setFormError('Offer letter image is required for verification. (Demo: tap the upload box.)');
    actions.submitProfile(formData);
    setEditing(false);
  };

  const getGlow = (key: string) => flaggedFields.includes(key) ? 'ring-2 ring-pink shadow-[0_0_15px_rgba(255,0,110,0.4)] border-pink' : 'border-white/10';

  return (
    <div className="pt-12 pb-12 bg-black px-4 sm:px-6">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-2xl mx-auto">
        <div className="mb-10 text-center">
          <h1 className="text-4xl font-bold mb-2 uppercase tracking-tighter text-white">IBM <span className="text-pink neon-text">Profile</span></h1>
          <p className="text-white/40 text-[10px] uppercase tracking-[0.3em] font-mono font-bold">Secure Verification System</p>
        </div>

        {isFixing && (
          <div className="mb-8 bg-pink/10 border border-pink/30 p-6 rounded-sm flex items-start gap-4">
            <AlertCircle className="w-5 h-5 text-pink shrink-0 mt-0.5" />
            <div>
              <h4 className="text-pink font-bold uppercase text-[11px] tracking-widest mb-1">Action Required</h4>
              <p className="text-white/70 text-[10px] font-mono leading-relaxed italic">
                Your previous submission was flagged. Please review and correct the highlighted sections below.
              </p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-8 bg-white/5 border border-white/10 p-5 sm:p-8 md:p-12 rounded-sm shadow-2xl" autoComplete="off">
          {/* Offer Letter */}
          <div className={`space-y-4 p-1 rounded-sm transition-all ${getGlow('offer')}`}>
            <h3 className="text-white font-bold uppercase text-xs tracking-widest flex items-center gap-2 font-mono"><FileText className="w-4 h-4 text-pink" /> Verification</h3>
            <button
              type="button"
              onClick={() => setFormData({ ...formData, offer_letter: !formData.offer_letter })}
              className="relative w-full border-2 border-dashed border-white/10 p-8 text-center hover:border-pink/50 transition-colors group cursor-pointer bg-black/20"
            >
              <div className="flex flex-col items-center space-y-2">
                {formData.offer_letter
                  ? <div className="text-green-500 flex flex-col items-center"><CheckCircle className="w-8 h-8 mb-2" /><span className="text-[10px] font-bold uppercase font-mono">Image Secured</span><span className="text-[9px] text-white/30 font-mono normal-case mt-1">(pretend: no file is read or uploaded)</span></div>
                  : <><Upload className="text-text-gray w-8 h-8 group-hover:text-pink" /><span className="text-[10px] text-text-gray font-bold uppercase tracking-widest font-mono">Upload IBM Offer Letter</span><span className="text-[9px] text-white/30 font-mono">Demo: tap to fake an upload</span></>}
              </div>
            </button>
          </div>

          {/* Identity */}
          <div className={`space-y-4 pt-4 border-t border-white/5 transition-all ${getGlow('name')}`}>
            <h3 className="text-white font-bold uppercase text-xs tracking-widest flex items-center gap-2 font-mono"><Info className="w-4 h-4 text-pink" /> Identity</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label htmlFor="demo-name" className="text-[10px] text-pink font-bold uppercase font-mono px-1">Full Name (Mandatory)</label>
                <input id="demo-name" required className="w-full bg-black/50 border border-white/10 p-3 focus:border-pink outline-none text-sm font-mono text-white" value={formData.full_name} onChange={e => setFormData({ ...formData, full_name: e.target.value })} />
              </div>
              <div className={`space-y-1 transition-all ${getGlow('phone')}`}>
                <label htmlFor="demo-phone" className="text-[10px] text-white/40 uppercase font-mono px-1">Phone Number</label>
                <div className="relative"><Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" /><input id="demo-phone" required className="w-full bg-black/50 border border-white/10 p-3 pl-10 rounded-sm text-sm focus:border-pink outline-none text-white font-mono" placeholder="(000) 000-0000" value={formData.phone_number} onChange={e => setFormData({ ...formData, phone_number: e.target.value })} /></div>
              </div>
            </div>
          </div>

          {/* Location */}
          <div className={`space-y-4 pt-4 border-t border-white/5 transition-all ${getGlow('address')}`}>
            <h3 className="text-white font-bold uppercase text-xs tracking-widest flex items-center gap-2 font-mono"><MapPin className="w-4 h-4 text-pink" /> Location</h3>
            <div className="space-y-4">
              <div className="space-y-1">
                <label htmlFor="demo-address" className="text-[10px] text-white/40 uppercase font-mono px-1">Home Address (Optional)</label>
                <input id="demo-address" className="w-full bg-black/50 border border-white/10 p-3 focus:border-pink outline-none text-sm font-mono text-white" placeholder="Street, City, State" value={formData.address} onChange={e => setFormData({ ...formData, address: e.target.value })} />
              </div>
              <div className="w-full space-y-1">
                <label htmlFor="demo-zip" className="text-[10px] text-pink font-bold uppercase tracking-tighter font-mono px-1 flex justify-between">Zip Code <span className="text-[8px] italic text-pink/50">(Mandatory)</span></label>
                <input id="demo-zip" required className="w-full bg-black/50 border border-pink/30 p-3 focus:border-pink outline-none font-mono text-sm text-white" placeholder="00000" value={formData.zip_code} onChange={e => setFormData({ ...formData, zip_code: e.target.value })} />
              </div>
              <p className="text-[9px] text-white/30 font-mono italic px-1">Demo: the address is not looked up; your pin is always placed in downtown San Jose.</p>
            </div>
          </div>

          {/* Vehicle */}
          <div className="space-y-4 pt-4 border-t border-white/5">
            <h3 className="text-white font-bold uppercase text-xs tracking-widest flex items-center gap-2 font-mono"><Car className="w-4 h-4 text-pink" /> Commute</h3>
            <div className="flex flex-col gap-4 p-4 bg-white/5 border border-white/5">
              <label className="flex items-center gap-3 cursor-pointer group"><input type="checkbox" className="w-5 h-5 accent-pink cursor-pointer" checked={formData.has_car} onChange={e => setFormData({ ...formData, has_car: e.target.checked })} /><span className="text-xs font-bold text-white group-hover:text-pink font-mono uppercase">I have a vehicle</span></label>
              {formData.has_car && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6 border-t border-white/5 pt-4">
                  <div className="flex items-center gap-3 text-white"><span className="text-[10px] text-white/40 uppercase font-mono">Seats:</span><select aria-label="Seats" className="bg-black/50 border border-white/10 p-1 text-xs outline-none font-mono" value={formData.seats_available} onChange={e => setFormData({ ...formData, seats_available: parseInt(e.target.value) })}>{[1, 2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n}</option>)}</select></div>
                  <div className="flex-1 space-y-1">
                    <label htmlFor="demo-car" className="text-[9px] text-white/40 uppercase font-mono">Vehicle Details</label>
                    <input id="demo-car" className="w-full bg-black/50 border border-white/10 p-2 text-[10px] focus:border-pink outline-none font-mono text-white" placeholder="e.g. Silver Honda Civic" value={formData.car_description} onChange={e => setFormData({ ...formData, car_description: e.target.value })} />
                  </div>
                </div>
              )}
              <p className="text-[9px] text-white/30 font-mono italic">Tick this to try the driver side: you'll offer pickups to riders instead of requesting rides.</p>
            </div>
          </div>

          {formError && <p role="alert" className="text-[10px] text-red-500 font-mono italic px-1">{formError}</p>}

          <button type="submit" className="btn w-full bg-pink border-pink font-mono text-xs tracking-[0.2em] font-bold h-12 hover:shadow-[0_0_25px_rgba(255,45,120,0.4)] transition-all uppercase">Submit Profile</button>
        </form>
      </motion.div>
    </div>
  );
};

export default DemoProfile;
