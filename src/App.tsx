import { useEffect, useRef, useState, lazy, Suspense } from 'react';
import { HashRouter as Router, type Location, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import MeteorCursor from './components/MeteorCursor';
import ErrorBoundary from './components/ErrorBoundary';
import ResumePage from './site/ResumePage';
import SkyHome from './site/SkyHome';
import Spin from './site/Spin';
import { reducedMotion, useCalm } from './lib/motion';
// About is a few KB and shares everything else with the homepage; bundling it saves a
// round trip before its photo (the LCP element) can even be discovered.
import AboutPage from './site/AboutPage';
import Galaxy from './site/Galaxy';

// Secondary routes load on demand so the homepage doesn't download the admin panel,
// the carpool demo and friends up front. Only AuthLayout routes load Firebase Auth.
const Login = lazy(() => import('./pages/Login'));
const Admin = lazy(() => import('./pages/Admin'));
const CarpoolClosed = lazy(() => import('./carpool/CarpoolClosed'));
const AuthLayout = lazy(() => import('./components/AuthLayout'));

// The cursor trail only makes sense with a mouse; skip it on touch devices, and for
// visitors who asked their system for reduced motion.
const showCursorTrail =
  typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

type Zone = 'sky' | 'resume' | 'about' | 'other';
const zoneOf = ({ pathname: p }: Location): Zone =>
  p === '/' ? 'sky' : p === '/about' ? 'about' : /^\/(resume|projects|research|work)$/.test(p) ? 'resume' : 'other';

/**
 * The page on screen trails the address a little, so the old one can fade out and the sky's
 * camera can make its move (see SkyHome) before the new one fades in.
 */
const useShown = (location: Location) => {
  const [shown, setShown] = useState(location);
  const from = zoneOf(shown), to = zoneOf(location);
  const cut = from === to || from === 'other' || to === 'other';
  useEffect(() => {
    if (shown === location) return;
    const arrive = () => { setShown(location); if (shown.pathname !== location.pathname) window.scrollTo(0, 0); };
    if (cut || reducedMotion()) { arrive(); return; }
    const id = window.setTimeout(arrive, from !== 'sky' ? 260 : to === 'about' ? 1250 : 620);
    return () => window.clearTimeout(id);
  }, [location, shown, cut, from, to]);
  return { shown: cut ? location : shown, leaving: !cut };
};

const AppContent = () => {
  const location = useLocation();
  const isCarpool = location.pathname.startsWith('/carpool');
  const calm = useCalm();
  const { shown, leaving } = useShown(location);
  const zone = zoneOf(location), page = zoneOf(shown);
  // The sky is built on the first visit to it, then kept while you are on its neighbours.
  const [sky, setSky] = useState(zone === 'sky');
  const before = useRef<Zone>(zone);
  const from = useRef<'resume' | 'about' | null>(null);
  if (zone === 'sky' && !sky) { from.current = before.current === 'resume' || before.current === 'about' ? before.current : null; setSky(true); }
  if (zone === 'other' && sky) setSky(false);
  useEffect(() => { before.current = zone; }, [zone]);
  // On a neighbour, fetch the galaxy ahead of time.
  useEffect(() => { if (zone === 'resume' || zone === 'about') void import('./site/worlds/spiral'); }, [zone]);

  // Hard isolation for carpool routes to prevent DOM conflicts with main site effects
  if (isCarpool) {
    return (
      <div className="carpool-isolated-root bg-black min-h-screen text-white antialiased">
        <ErrorBoundary>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/carpool/*" element={<CarpoolClosed />} />
          </Routes>
        </Suspense>
        </ErrorBoundary>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-night text-ink font-grotesk antialiased relative isolate overflow-x-clip">
      {showCursorTrail && !calm && <MeteorCursor />}

      {sky && zone !== 'other' && <SkyHome away={zone === 'sky' ? null : zone} from={from.current} />}

      <div key={page} className={`page is-${page}${leaving ? ' leaving' : ''}`}>
      {page !== 'sky' && !shown.pathname.startsWith('/admin') && <Galaxy />}
      {page === 'resume' && !calm && <Spin />}
      {/* Keyed by path so navigating away from a broken page clears the error. */}
      <ErrorBoundary key={shown.pathname}>
      <Suspense fallback={<div className="min-h-screen" />}>
      <Routes location={shown}>
        {/* The sky itself is above, so it can outlast this. */}
        <Route path="/" element={null} />
        <Route path="/resume" element={<ResumePage key="resume" />} />
        <Route path="/about" element={<AboutPage />} />
        {/* Old deep links: the Resume page with that topic's "See more" list open. */}
        <Route path="/projects" element={<ResumePage key="projects" initialPage="Projects" />} />
        <Route path="/research" element={<ResumePage key="research" initialPage="Research" />} />
        <Route path="/work" element={<ResumePage key="work" initialPage="Experience" />} />
        <Route path="/carpool/*" element={<CarpoolClosed />} />
        <Route element={<AuthLayout />}>
          <Route path="/admin/login" element={<Login />} />
          <Route path="/admin" element={<Admin />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
      </ErrorBoundary>
      </div>
    </div>
  );
};

function App() {
  return (
    <Router>
      <AppContent />
    </Router>
  );
}

export default App;
