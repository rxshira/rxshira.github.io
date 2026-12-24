import { useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../context/DataContext';
import { buildAboutLinks } from '../lib/entries';
import { safeImageSrc } from '../lib/safeUrl';
import { CloseX, EntryButton, EntryDetail, SiteHeader } from './common';
import { S, entrySel, isPlaceholder, useAim, usePointerMoved, useSky } from './util';
import '../styles/site.css';

/** The About text: plain paragraphs split on blank lines (no markup is interpreted). */
const paragraphs = (text: string | undefined) =>
  (text || '').split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);

/** The About page: text and photo, a Links list, and the sky (Taurus until a link is picked). */
const AboutPage = () => {
  const { settings, courses } = useData();
  const links = useMemo(() => buildAboutLinks(settings).filter((e) => !isPlaceholder(e)), [settings]);
  // Falls back to the legacy `aboutMe` field until About text is written in Settings.
  const aboutText = settings.aboutMarkdown?.trim() ? settings.aboutMarkdown : (settings as { aboutMe?: string }).aboutMe;
  const text = useMemo(() => paragraphs(aboutText), [aboutText]);
  const custom = safeImageSrc(settings.aboutImage);
  const photo = custom || '/images/birds.webp';
  const photoAlt = custom ? `Photo of ${settings.name?.trim() || 'Shira Rubin'}` : 'Shira with three parrots';

  const [ui, setUi] = useState<{ sel: string | null; open: boolean }>({ sel: null, open: false });
  const cur = links.find((e) => e.key === ui.sel);
  const open = ui.open && !!cur;

  const shell = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const aim = useAim(shell);
  const moved = usePointerMoved();
  useSky(stage, cv, { sky: cur?.sky ?? 'taurus', focus: open }, {
    corner: () => Math.max(104, Math.min(164, window.innerHeight * 0.2)) - 22,
    flyOn: false,
  });

  const show = (sel: string | null, o: boolean) => { if (sel !== ui.sel || o !== open) setUi({ sel, open: o }); };
  const close = () => { show(ui.sel, false); if (ui.sel) aim(entrySel(ui.sel)); };
  // On the document (see ResumePage): Esc closes the panel wherever the focus is.
  const keysRef = useRef<() => void>(() => {});
  keysRef.current = () => { if (open) close(); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') keysRef.current(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="site pg-about">
      <div ref={shell} className="shell" style={S.shell}>
        <SiteHeader current="about" />
        <main className="body-row three about">
          <div className="bio">
            <h2 style={{ margin: 0, fontSize: 'var(--th)', fontWeight: 600, lineHeight: 1.1, letterSpacing: '-0.035em' }}>About me</h2>
            {text.map((p, i) => (
              <p key={i} style={{ margin: '14px 0 0', fontSize: 18, lineHeight: 1.5 }}>{p}</p>
            ))}
            <img src={photo} alt={photoAlt} {...{ fetchpriority: 'high' }}
              style={{ display: 'block', marginTop: text.length ? 22 : 14, width: '100%', maxHeight: '43vh', aspectRatio: '696 / 640', borderRadius: 6, objectFit: 'cover', objectPosition: '50% 20%' }} />
          </div>
          <div className="picks">
            {links.length > 0 && <>
              <h2 style={{ margin: '0 0 clamp(6px, 1.5vh, 14px)', fontSize: 'var(--th)', fontWeight: 600, lineHeight: 1.1, letterSpacing: '-0.025em' }}>Links</h2>
              {links.map((x) => (
                <EntryButton key={x.key} entry={x} on={x.key === ui.sel} open={open && x.key === ui.sel}
                  onPeek={(e) => { if (!open && moved(e)) show(x.key, false); }}
                  onExpand={() => { if (open && ui.sel === x.key) close(); else show(x.key, true); }} />
              ))}
            </>}
            {courses.length > 0 && (
              <section aria-label="Coursework" className="courses" style={{ marginTop: links.length ? 'clamp(18px, 3.4vh, 34px)' : 0 }}>
                <h2 style={{ margin: '0 0 10px', fontSize: 'var(--th)', fontWeight: 600, lineHeight: 1.1, letterSpacing: '-0.025em' }}>Coursework</h2>
                <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                  {courses.map((c, i) => (
                    <li key={`${i}:${c.code}`} style={{ display: 'flex', gap: 12, fontSize: 15, lineHeight: 1.35, padding: '3px 0' }}>
                      <span style={{ color: '#8B8F9C', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', flex: '0 0 auto', minWidth: '4.6em' }}>{c.code}</span>
                      <span style={{ color: '#C3C5CD' }}>{c.name}{c.graduate && <span style={{ color: '#8B8F9C' }}> · grad</span>}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          <div ref={stage} className={open ? 'sky open' : 'sky'} style={S.stage}>
            <canvas ref={cv} aria-hidden="true" style={S.canvas} />
            {open && cur && (
              <article className="detail arrive" aria-label={cur.full} style={S.detail}>
                <div style={S.topBar}><CloseX onClick={close} /></div>
                <EntryDetail cur={cur} tags={false} newTab={false} />
              </article>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

export default AboutPage;
