import React, { useEffect, useRef, useState } from 'react';
import { Mail, Lock, UserPlus, LogIn } from 'lucide-react';
import type { CarpoolDemo } from './useCarpoolDemo';

/** Mirrors pages/CarpoolAuthGate.tsx. Any input works; nothing leaves the page. */
const DemoSignIn: React.FC<{ demo: CarpoolDemo }> = ({ demo }) => {
  const [mode, setMode] = useState<'landing' | 'login' | 'signup'>('landing');
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formData, setFormData] = useState({ email: 'you@example.com', password: 'demo-only', confirmPassword: 'demo-only' });
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const handleAuthAction = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (mode === 'signup' && formData.password !== formData.confirmPassword) {
      setFormError('Passwords do not match.');
      return;
    }
    setLoading(true);
    // Pretend to authenticate, then move on. The credentials are discarded.
    timer.current = window.setTimeout(() => {
      setLoading(false);
      demo.actions.signIn(mode === 'signup' ? 'signup' : 'login');
    }, 700);
  };

  return (
    <div className="min-h-[560px] flex flex-col items-center justify-center bg-black px-6 py-16">
      <div className="w-full max-w-md text-center space-y-10">
        <header>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tighter mb-2 text-white uppercase">
            IBM <span className="text-pink neon-text">2026</span>
          </h1>
          <p className="text-white font-mono text-[10px] uppercase tracking-[0.4em] font-bold">
            Intern / New Grad Carpool Portal
          </p>
        </header>

        {mode === 'landing' ? (
          <div className="flex flex-col gap-4">
            <button
              onClick={() => setMode('login')}
              className="w-full py-4 bg-white text-black font-bold rounded-sm text-xs uppercase tracking-widest hover:bg-pink hover:text-white transition-all flex items-center justify-center gap-3 font-mono shadow-[0_0_20px_rgba(255,255,255,0.05)]"
            >
              <LogIn className="w-4 h-4" /> Sign In
            </button>
            <button
              onClick={() => setMode('signup')}
              className="w-full py-4 border border-white/10 text-white font-bold rounded-sm text-xs uppercase tracking-widest hover:border-pink hover:text-pink transition-all flex items-center justify-center gap-3 font-mono"
            >
              <UserPlus className="w-4 h-4" /> Create New Profile
            </button>
          </div>
        ) : (
          <form onSubmit={handleAuthAction} className="space-y-4 text-left" autoComplete="off">
            <div className="space-y-1">
              <label htmlFor="demo-email" className="text-[10px] text-white/40 uppercase font-mono px-1">Email / Username</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
                <input
                  id="demo-email"
                  required
                  type="text"
                  className="w-full bg-white/5 border border-white/10 p-3 pl-10 rounded-sm text-sm focus:border-pink outline-none transition-all text-white font-mono"
                  placeholder="name@gmail.com or admin"
                  value={formData.email}
                  onChange={e => setFormData({ ...formData, email: e.target.value })}
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="demo-password" className="text-[10px] text-white/40 uppercase font-mono px-1">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
                <input
                  id="demo-password"
                  required
                  type="password"
                  autoComplete="off"
                  className="w-full bg-white/5 border border-white/10 p-3 pl-10 rounded-sm text-sm focus:border-pink outline-none transition-all text-white font-mono"
                  placeholder="••••••••"
                  value={formData.password}
                  onChange={e => setFormData({ ...formData, password: e.target.value })}
                />
              </div>
            </div>

            {mode === 'signup' && (
              <div className="space-y-1">
                <label htmlFor="demo-confirm" className="text-[10px] text-pink font-bold uppercase font-mono px-1">Confirm Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-pink/40" />
                  <input
                    id="demo-confirm"
                    required
                    type="password"
                    autoComplete="off"
                    className="w-full bg-white/5 border border-pink/20 p-3 pl-10 rounded-sm text-sm focus:border-pink outline-none transition-all text-white font-mono"
                    placeholder="••••••••"
                    value={formData.confirmPassword}
                    onChange={e => setFormData({ ...formData, confirmPassword: e.target.value })}
                  />
                </div>
              </div>
            )}

            {formError && <p role="alert" className="text-[10px] text-red-500 font-mono italic px-1">{formError}</p>}

            <p className="text-[10px] text-white/30 font-mono italic px-1">Demo: type anything. Nothing is checked or sent.</p>

            <div className="pt-4 space-y-4">
              <button
                disabled={loading}
                type="submit"
                className="w-full py-4 bg-pink text-white font-bold rounded-sm text-xs uppercase tracking-widest hover:shadow-[0_0_25px_rgba(255,45,120,0.4)] transition-all font-mono"
              >
                {loading ? 'Authenticating...' : mode === 'login' ? 'Enter Portal' : 'Create Credentials'}
              </button>
              <button
                type="button"
                onClick={() => { setMode('landing'); setFormError(null); }}
                className="w-full text-[10px] text-white/20 uppercase tracking-widest hover:text-white transition-all font-mono"
              >
                Go Back
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default DemoSignIn;
