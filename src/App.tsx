import { useState, useEffect, lazy, Suspense } from 'react';
import { HashRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import Hero from './components/Hero';
import ItemSection from './components/ItemSection';
import Footer from './components/Footer';
import TwinklingStars from './components/TwinklingStars';
import MeteorShower from './components/MeteorShower';
import MeteorCursor from './components/MeteorCursor';
import Expandable from './components/Expandable';
import { useData, type Teaching, type Volunteering, type Award } from './context/DataContext';
import ErrorBoundary from './components/ErrorBoundary';
import { safeHref } from './lib/safeUrl';
import GlowWrapper from './components/GlowWrapper';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

// Secondary routes load on demand so the homepage doesn't download the admin
// panel, the carpool app (Leaflet / OpenStreetMap) and friends up front.
const About = lazy(() => import('./components/About'));
const AllProjects = lazy(() => import('./components/AllProjects'));
const Login = lazy(() => import('./pages/Login'));
const Admin = lazy(() => import('./pages/Admin'));
const CarpoolApp = lazy(() => import('./carpool/CarpoolApp'));
const AuthLayout = lazy(() => import('./components/AuthLayout'));

// The cursor trail only makes sense with a mouse; skip it on touch devices.
const hasFinePointer =
  typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

// Normalise course codes so they all line up: a bare 5-digit code (e.g. "15451")
// displays as "15-451", matching the hyphenated ones.
const formatCourseCode = (code: string) =>
  /^\d{5}$/.test(code) ? `${code.slice(0, 2)}-${code.slice(2)}` : code;

const ScrollToTop = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
};

const TeachingCard = ({ item }: { item: Teaching }) => {
  const [isOpen, setIsOpen] = useState(false);
  if (!item) return null;
  return (
    <GlowWrapper className="bg-white/5 border border-white/10 rounded-none overflow-hidden">
      <div 
        className="p-6 cursor-pointer"
        onClick={() => setIsOpen(!isOpen)}
      >
        <div className="flex justify-between items-start mb-2">
          <h4 className="text-xl font-bold text-white leading-tight">{item.title}</h4>
          {isOpen ? <ChevronUp className="text-pink flex-shrink-0 ml-2" /> : <ChevronDown className="text-text-gray flex-shrink-0 ml-2" />}
        </div>
        <p className="text-pink font-semibold">{item.role} • {item.organization}</p>
        <p className="text-xs text-text-gray mt-1 italic">{item.timeline}</p>
        
        <AnimatePresence>
          {isOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <p className="pt-4 mt-4 border-t border-white/10 text-text-gray leading-relaxed">
                {item.description}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </GlowWrapper>
  );
};

const VolunteeringCard = ({ item }: { item: Volunteering }) => {
  const link = safeHref(item?.link);
  const [isOpen, setIsOpen] = useState(false);
  if (!item) return null;
  return (
    <GlowWrapper className="bg-white/5 border border-white/10 rounded-none overflow-hidden">
      <div
        className="p-6 cursor-pointer"
        onClick={() => setIsOpen(!isOpen)}
      >
        <div className="flex justify-between items-start mb-2">
          <h4 className="text-xl font-bold text-white leading-tight">{item.title}</h4>
          {isOpen ? <ChevronUp className="text-pink flex-shrink-0 ml-2" /> : <ChevronDown className="text-text-gray flex-shrink-0 ml-2" />}
        </div>
        <p className="text-pink font-semibold">{item.organization}</p>
        <p className="text-xs text-text-gray mt-1 italic">{item.timeline}</p>

        <AnimatePresence>
          {isOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="pt-4 mt-4 border-t border-white/10 space-y-4">
                <p className="text-text-gray leading-relaxed">{item.description}</p>
                {item.achievements && item.achievements.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-white text-xs font-bold uppercase tracking-wider">Key Impact:</p>
                    <ul className="list-disc list-inside space-y-1 text-sm text-text-gray/80">
                      {item.achievements.map((a: string, i: number) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {link && (
                  <a
                    href={link}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="text-pink hover:opacity-80 transition-opacity text-sm font-semibold inline-block"
                  >
                    Visit →
                  </a>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </GlowWrapper>
  );
};

const AwardCard = ({ item }: { item: Award }) => {
  const [isOpen, setIsOpen] = useState(false);
  if (!item) return null;
  return (
    <GlowWrapper className="bg-white/5 border border-white/10 rounded-none overflow-hidden">
      <div
        className="p-6 cursor-pointer"
        onClick={() => setIsOpen(!isOpen)}
      >
        <div className="flex justify-between items-start mb-2">
          <h4 className="text-xl font-bold text-white leading-tight">{item.title}</h4>
          {isOpen ? <ChevronUp className="text-pink flex-shrink-0 ml-2" /> : <ChevronDown className="text-text-gray flex-shrink-0 ml-2" />}
        </div>
        <p className="text-pink font-semibold">{item.date}</p>

        <AnimatePresence>
          {isOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <p className="pt-4 mt-4 border-t border-white/10 text-text-gray leading-relaxed">
                {item.description}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </GlowWrapper>
  );
};

// Distribute items round-robin into `n` columns so an expanding card pushes the
// cards below it in its own column instead of stretching its row neighbour.
const splitColumns = <T,>(arr: T[], n: number) => {
  const cols: T[][] = Array.from({ length: n }, () => []);
  arr.forEach((item, i) => cols[i % n].push(item));
  return cols;
};

const CardColumns = <T,>({ items, render }: { items: T[]; render: (item: T) => JSX.Element }) => (
  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
    {splitColumns(items, 2).map((col, ci) => (
      <div key={ci} className="flex flex-col gap-4">
        {col.map(render)}
      </div>
    ))}
  </div>
);

const Home = () => {
  const data = useData();
  
  if (!data) {
    console.error("Home: Data context is null!");
    return <div className="p-20 text-white text-center">Loading data...</div>;
  }

  const { projects, work, research, courses, awards, volunteering, teaching } = data;

  return (
    <div className="space-y-2">
      <Hero />

      <main className="container mx-auto px-6 space-y-12 pb-12">
        <ItemSection id="work" title="Experience" items={work} seeAllLink="/work" maxVisible={3} />
        <ItemSection id="research" title="Research" items={research} seeAllLink="/research" maxVisible={3} />
        <ItemSection id="projects" title="Projects" items={projects} seeAllLink="/projects" maxVisible={3} />

        <section id="experience" className="space-y-6">
          <h2 className="text-3xl md:text-4xl font-bold text-pink tracking-tight">Involvement &amp; Honors</h2>
          
          <div className="grid grid-cols-1 gap-4">
            <Expandable title="Academic Experience">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-8 py-4">
                <div>
                  <h4 className="text-pink text-xl font-bold mb-6">Teaching</h4>
                  <div className="flex flex-col gap-4">
                    {(teaching || []).map((item) => (
                      <TeachingCard key={item.id} item={item} />
                    ))}
                  </div>
                </div>
                <div>
                  <h4 className="text-pink text-xl font-bold mb-6">Selected Coursework</h4>
                  <div className="divide-y divide-white/10 border-t border-white/10">
                    {courses && courses.map((course) => (
                      <div
                        key={course.code}
                        className="grid grid-cols-[auto_1fr_auto] items-baseline gap-3 py-1.5"
                      >
                        <span className="text-text-gray/60 text-xs tabular-nums">{formatCourseCode(course.code)}</span>
                        <span className="text-white text-sm font-medium leading-tight">
                          {course.name}
                          {course.graduate && (
                            <span className="text-text-gray/60"> [GRADUATE]</span>
                          )}
                        </span>
                        {course.department && (
                          <span className="text-text-gray/50 text-[10px] uppercase tracking-wider text-right whitespace-nowrap">
                            {course.department}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </Expandable>

            <Expandable title="Service & Leadership">
              <div className="py-4">
                <CardColumns items={volunteering || []} render={(vol) => <VolunteeringCard key={vol.id} item={vol} />} />
              </div>
            </Expandable>

            <Expandable title="Honors & Awards">
              <div className="py-4">
                <CardColumns items={awards || []} render={(award) => <AwardCard key={award.id || award.title} item={award} />} />
              </div>
            </Expandable>
          </div>
        </section>
      </main>
    </div>
  );
};

const AppContent = () => {
  const location = useLocation();
  const isCarpool = location.pathname.startsWith('/carpool');

  // Hard isolation for carpool routes to prevent DOM conflicts with main site effects
  if (isCarpool) {
    return (
      <div className="carpool-isolated-root bg-black min-h-screen text-white antialiased">
        <ErrorBoundary>
        <Suspense fallback={null}>
          <Routes>
            <Route element={<AuthLayout />}>
              <Route path="/carpool/*" element={<CarpoolApp />} />
            </Route>
          </Routes>
        </Suspense>
        </ErrorBoundary>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg text-white font-body antialiased relative overflow-x-hidden">
      <TwinklingStars />
      <MeteorShower />
      {hasFinePointer && <MeteorCursor />}

      {/* Keyed by path so navigating away from a broken page clears the error. */}
      <ErrorBoundary key={location.pathname}>
      <Suspense fallback={<div className="min-h-screen" />}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<About />} />
        <Route path="/projects" element={<AllProjects />} />
        <Route path="/research" element={<AllProjects category="research" />} />
        <Route path="/work" element={<AllProjects category="work" />} />
        <Route element={<AuthLayout />}>
          <Route path="/admin/login" element={<Login />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/carpool/*" element={<CarpoolApp />} />
        </Route>
      </Routes>
      </Suspense>
      </ErrorBoundary>

      <Footer />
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
