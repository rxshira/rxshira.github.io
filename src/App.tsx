import { useEffect, lazy, Suspense } from 'react';
import { HashRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import MeteorCursor from './components/MeteorCursor';
import ErrorBoundary from './components/ErrorBoundary';
import ResumePage from './site/ResumePage';
import SkyHome from './site/SkyHome';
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
  typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const ScrollToTop = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
};

const AppContent = () => {
  const location = useLocation();
  const isCarpool = location.pathname.startsWith('/carpool');
  const isAdmin = location.pathname.startsWith('/admin');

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
    <div className="min-h-screen bg-night text-ink font-grotesk antialiased relative isolate overflow-x-hidden">
      {!isAdmin && location.pathname !== '/' && <Galaxy />}
      {showCursorTrail && <MeteorCursor />}

      {/* Keyed by path so navigating away from a broken page clears the error. */}
      <ErrorBoundary key={location.pathname}>
      <Suspense fallback={<div className="min-h-screen" />}>
      <Routes>
        <Route path="/" element={<SkyHome />} />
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
  );
};

function App() {
  return (
    <Router>
      <ScrollToTop />
      <AppContent />
    </Router>
  );
}

export default App;
