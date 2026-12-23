import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { ArrowLeft, RotateCcw, ShieldCheck } from 'lucide-react';
import { useCarpoolDemo, DemoStep } from './demo/useCarpoolDemo';
import DemoSignIn from './demo/DemoSignIn';
import DemoProfile from './demo/DemoProfile';
import DemoDashboard from './demo/DemoDashboard';
import DemoAdmin from './demo/DemoAdmin';

/**
 * What /carpool/* shows now that the IBM 2026 intern carpool is closed: a
 * notice, then a self-contained toy of the old app on made-up sample data.
 * No Firebase, no auth, no network calls except OpenStreetMap map tiles.
 */

const STEPS: { id: DemoStep; label: string }[] = [
  { id: 'signin', label: '1. Sign in' },
  { id: 'profile', label: '2. Profile' },
  { id: 'find', label: '3. Find a carpool' },
  { id: 'request', label: '4. Request a ride' },
  { id: 'formed', label: '5. Carpool formed' },
];

const CarpoolClosed: React.FC = () => {
  const demo = useCarpoolDemo();
  const { state, actions } = demo;
  const [resetKey, setResetKey] = useState(0);

  const guide: Record<DemoStep, string> = {
    signin: 'Sign in or create a profile. Type anything you like: nothing is checked or sent.',
    profile: 'Your profile is pre-filled. Tap the upload box to fake an offer letter, then submit. New profiles waited for an admin to approve them.',
    find: 'Filter the roster by drivers or riders, switch the arrival time, and click a row (or a map dot) to focus the map.',
    request: state.profile.has_car
      ? 'Open the ⋮ menu on a rider and choose Pickup. They will accept after a moment.'
      : 'Open the ⋮ menu on a driver and choose Ride. They will accept after a moment.',
    formed: 'Carpool formed: its members are filled in on the map and the route to IBM SVL is drawn. (The real app asked a routing service; this toy sketches a line locally.)',
    admin: 'The admin side: approve or reject sign-ups (newly approved interns appear on the map), check ride Traffic and the Audit Log.',
  };

  // Keep the active step tab visible when the strip scrolls sideways on phones.
  const stepsRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = stepsRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!nav || !active) return;
    const left = active.offsetLeft - nav.offsetLeft;
    if (left < nav.scrollLeft || left + active.offsetWidth > nav.scrollLeft + nav.clientWidth) {
      nav.scrollLeft = left - 16;
    }
  }, [state.step]);

  const reset = () => { actions.reset(); setResetKey(k => k + 1); };
  const isDashboard = state.step === 'find' || state.step === 'request' || state.step === 'formed';

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-black text-white font-sans px-4 sm:px-6 py-12 sm:py-16">
        <div className="max-w-6xl mx-auto space-y-12">
          {/* Closed notice */}
          <section aria-labelledby="carpool-closed-title" className="max-w-2xl mx-auto text-center space-y-6 border border-white/10 p-8 sm:p-12 bg-white/5 rounded-sm shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-pink/50 to-transparent" />
            <p className="text-white font-mono text-[10px] uppercase tracking-[0.4em] font-bold">IBM 2026 · Intern / New Grad Carpool</p>
            <h1 id="carpool-closed-title" className="text-4xl md:text-5xl font-bold tracking-tighter text-white uppercase">
              Carpool is <span className="text-pink neon-text">closed</span>
            </h1>
            <p className="text-white/60 font-mono text-[12px] leading-relaxed max-w-md mx-auto">
              The summer is over, so the carpool tool has been switched off. It no longer accepts sign-ins or ride requests. Thanks to everyone who shared a ride!
            </p>
            <Link
              to="/"
              className="inline-flex items-center justify-center gap-2 py-3 px-6 bg-white text-black font-bold rounded-sm text-[10px] uppercase tracking-widest hover:bg-pink hover:text-white transition-all font-mono"
            >
              <ArrowLeft className="w-4 h-4" /> Back to the main site
            </Link>
          </section>

          {/* Toy demo */}
          <section aria-labelledby="carpool-demo-title" className="space-y-5">
            <div className="text-center space-y-2">
              <h2 id="carpool-demo-title" className="text-2xl md:text-3xl font-bold tracking-tighter uppercase">Here's what it looked like</h2>
              <p className="text-white/40 font-mono text-[11px] max-w-xl mx-auto leading-relaxed">
                A toy version you can click through: how an intern would have signed up, found a carpool and requested a ride, and how the admin approved people.
              </p>
            </div>

            <div className="flex flex-col md:flex-row md:items-center gap-3">
              <nav ref={stepsRef} aria-label="Demo steps" className="flex gap-1 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 flex-1">
                {STEPS.map(s => (
                  <button
                    key={s.id}
                    onClick={() => actions.goTo(s.id)}
                    aria-current={state.step === s.id ? 'step' : undefined}
                    className={`shrink-0 text-[10px] font-mono uppercase tracking-widest px-3 py-2 rounded border transition-all ${state.step === s.id ? 'bg-pink/15 border-pink/40 text-pink' : 'border-white/10 text-white/40 hover:text-white'}`}
                  >
                    {s.label}
                  </button>
                ))}
                <button
                  onClick={() => actions.goTo('admin')}
                  aria-current={state.step === 'admin' ? 'step' : undefined}
                  className={`shrink-0 flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest px-3 py-2 rounded border transition-all md:ml-3 ${state.step === 'admin' ? 'bg-blue-500/15 border-blue-500/40 text-blue-400' : 'border-white/10 text-white/40 hover:text-white'}`}
                >
                  <ShieldCheck className="w-3 h-3" /> Admin view
                </button>
              </nav>
              <button
                onClick={reset}
                className="shrink-0 self-start md:self-auto flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest px-3 py-2 rounded border border-white/10 text-white/60 hover:text-white hover:border-white/30 transition-all"
              >
                <RotateCcw className="w-3 h-3" /> Reset demo
              </button>
            </div>

            <p aria-live="polite" className="text-[11px] font-mono text-white/60 leading-relaxed border-l-2 border-pink pl-3">{guide[state.step]}</p>

            <div className="border border-white/10 rounded-sm overflow-hidden">
              <div className="flex items-center justify-center gap-2 px-4 py-2 bg-yellow-400/10 border-b border-yellow-400/30 text-yellow-300 font-mono text-[10px] uppercase tracking-widest font-bold text-center">
                Demo, sample data. Nothing is saved or sent.
              </div>
              <div key={`${resetKey}-${isDashboard ? 'dashboard' : state.step}`}>
                {state.step === 'signin' && <DemoSignIn demo={demo} />}
                {state.step === 'profile' && <DemoProfile demo={demo} />}
                {isDashboard && <DemoDashboard demo={demo} />}
                {state.step === 'admin' && <DemoAdmin demo={demo} />}
              </div>
            </div>
          </section>
        </div>
      </div>
    </MotionConfig>
  );
};

export default CarpoolClosed;
