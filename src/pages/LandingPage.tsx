import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Button } from '../components/Button.tsx';
import { ErrorBanner } from '../components/ErrorBanner.tsx';
import { LandingFaq } from '../components/LandingFaq.tsx';
import { AudioCanvas, LandingTrace } from '../components/LandingTrace.tsx';
import { Logo } from '../components/Logo.tsx';
import { ProAccount } from '../components/ProAccount.tsx';
import { SiteFooter } from '../components/SiteFooter.tsx';
import { SiteHead } from '../components/SiteHead.tsx';
import { SiteNav } from '../components/SiteNav.tsx';
import { useReducedMotion } from '../hooks/useReducedMotion.ts';
import { trackEvent, type AnalyticsEvent } from '../lib/analytics.ts';
import { filesFromDrop } from '../lib/library-files.ts';
import { homeJsonLd, routeMeta } from '../lib/site.ts';
import { useTrackSession } from '../session/session-context.ts';
import '../styles/landing.css';

const home = routeMeta('/');

const VIEWS: Array<[string, AnalyticsEvent]> = [
  ['product', 'before_after_viewed'],
  ['method', 'how_it_works_viewed'],
  ['capabilities', 'features_viewed'],
];

/** Real releases. Tempo and Camelot key are the published figures, not a measurement of a file in this repo. */
const EXAMPLES = [
  {
    id: 'one-more-time',
    artist: 'Daft Punk',
    title: 'One More Time',
    genre: 'French House',
    album: 'Discovery',
    bpm: '123',
    key: '10B',
    source: '01. Daft Punk - One More Time (Discovery).mp3',
    file: 'Daft Punk - One More Time (123 BPM) [10B].mp3',
  },
  {
    id: 'glue',
    artist: 'Bicep',
    title: 'Glue',
    genre: 'House',
    album: 'Bicep',
    bpm: '130',
    key: '9A',
    source: 'BICEP - Glue (Official Video).mp3',
    file: 'Bicep - Glue (130 BPM) [9A].mp3',
  },
  {
    id: 'adore-u',
    artist: 'Fred again.., Obongjayar',
    title: 'adore u',
    genre: 'UK Garage',
    album: 'ten days',
    bpm: '124',
    key: '8B',
    source: 'y2mate.com_fred_again_adore_u.mp3',
    file: 'Fred again.., Obongjayar - adore u (124 BPM) [8B].mp3',
  },
  {
    id: 'losing-it',
    artist: 'FISHER',
    title: 'Losing It',
    genre: 'Tech House',
    album: 'Losing It',
    bpm: '125',
    key: '10B',
    source: 'FISHER - Losing It (free download).mp3',
    file: 'FISHER - Losing It (125 BPM) [10B].mp3',
  },
];

const FEATURED = EXAMPLES[0];

const AUDIO_ACCEPT = '.mp3,.wav,.aif,.aiff,.flac,.m4a,.mp4,.aac,.ogg,.opus,audio/*';

export default function LandingPage() {
  const session = useTrackSession();
  const { hash } = useLocation();
  const reduced = useReducedMotion();
  const [scrolled, setScrolled] = useState(false);
  const [clean, setClean] = useState(false);
  const [hot, setHot] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const acceptRef = useRef(session.acceptFiles);
  const dragDepth = useRef(0);
  const dropped = useRef(false);

  useEffect(() => {
    acceptRef.current = session.acceptFiles;
  });

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (reduced) return;
    const timer = window.setTimeout(() => setClean(true), 900);
    return () => window.clearTimeout(timer);
  }, [reduced]);

  useEffect(() => {
    if (hash !== '#upload') return;
    document.getElementById('hero-choose')?.focus();
  }, [hash]);

  useEffect(() => {
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
    const onDragEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth.current += 1;
      setHot(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
    };
    const onDragLeave = () => {
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setHot(false);
    };
    const onDrop = (event: DragEvent) => {
      const transfer = event.dataTransfer;
      if (!transfer || !hasFiles(event)) return;
      event.preventDefault();
      dragDepth.current = 0;
      dropped.current = true;
      window.setTimeout(() => {
        dropped.current = false;
      }, 400);
      setHot(false);
      const fallback = [...transfer.files];
      void filesFromDrop(transfer)
        .then((files) => {
          const chosen = files.length > 0 ? files : fallback;
          if (chosen.length > 0) acceptRef.current(chosen);
        })
        .catch(() => {
          if (fallback.length > 0) acceptRef.current(fallback);
        });
    };
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  function openPicker() {
    inputRef.current?.click();
  }

  function onStageClick(event: MouseEvent<HTMLElement>) {
    if (dropped.current) {
      dropped.current = false;
      return;
    }
    const target = event.target;
    if (target instanceof Element && target.closest('button, a, input, label')) return;
    openPicker();
  }

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const seen = new Set<string>();
    const nodes = VIEWS.flatMap(([id]) => {
      const node = document.getElementById(id);
      return node ? [node] : [];
    });
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting || entry.intersectionRatio < 0.35) continue;
          const id = entry.target.id;
          if (seen.has(id)) continue;
          const match = VIEWS.find(([watchId]) => watchId === id);
          if (!match) continue;
          seen.add(id);
          trackEvent(match[1]);
          observer.unobserve(entry.target);
        }
      },
      { threshold: [0.35] },
    );
    for (const node of nodes) observer.observe(node);
    const reveals = document.querySelectorAll('.reveal');
    const revealObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('show');
          revealObserver.unobserve(entry.target);
        }
      },
      { threshold: 0.2 },
    );
    reveals.forEach((node) => revealObserver.observe(node));
    return () => {
      observer.disconnect();
      revealObserver.disconnect();
    };
  }, []);

  return (
    <div className="page landing">
      <SiteHead title={home.title} description={home.description} path={home.path} jsonLd={homeJsonLd()} />
      <a className="skip" href="#content">
        Skip to content
      </a>
      <header className={scrolled ? 'nav is-scrolled' : 'nav'}>
        <div className="wrap nav-inner">
          <Link to="/" className="logo-link" aria-label="TrackTidy, home">
            <Logo />
          </Link>
          <SiteNav home />
          <ProAccount />
          <Button
            className="nav-cta"
            variant="secondary"
            onClick={() => {
              trackEvent('product_entry_clicked');
              openPicker();
            }}
          >
            Upload a track
          </Button>
        </div>
      </header>

      <main id="content">
        <section className="hero wrap" id="top">
          <div className="hero-copy">
            <p className="kicker">For DJs, in the browser</p>
            <h1>Clean your library in seconds</h1>
            <p className="lede">
              Read the tags, measure the tempo, estimate the key, and standardise the filename. Less time in the folder. More time on the set. Drop a track on the panel to start.
            </p>
            {session.importError ? (
              <ErrorBanner title="Could not import" testId="drop-error">
                {session.importError}
              </ErrorBanner>
            ) : null}
            {session.phase === 'edit' && session.track ? (
              <p className="resume-strip">
                {session.track.name} is still open in this tab.{' '}
                <Link to="/app" onClick={() => trackEvent('product_entry_clicked')}>
                  Continue editing
                </Link>
              </p>
            ) : null}
          </div>
          <div
            id="upload"
            className={hot ? 'hero-target is-hot' : 'hero-target'}
            role="region"
            aria-labelledby="hero-drop-title"
            onClick={onStageClick}
          >
            <div className="hero-invite">
              <p id="hero-drop-title">{hot ? 'Release to read them' : 'Drop MP3s here'}</p>
              <button
                id="hero-choose"
                className="btn btn-primary"
                type="button"
                onClick={() => {
                  trackEvent('hero_primary_cta_clicked');
                  openPicker();
                }}
              >
                Choose tracks
              </button>
            </div>
            {FEATURED ? (
              <LandingTrace
                reduced={reduced}
                source={FEATURED.source}
                artist={FEATURED.artist}
                title={FEATURED.title}
                bpm={FEATURED.bpm}
                musicalKey={FEATURED.key}
                genre={FEATURED.genre}
                file={FEATURED.file}
              />
            ) : null}
            <input
              ref={inputRef}
              className="file-input"
              type="file"
              aria-label="Choose tracks"
              tabIndex={-1}
              accept={AUDIO_ACCEPT}
              multiple
              onChange={(event) => {
                const chosen = event.target.files;
                if (chosen && chosen.length > 0) session.acceptFiles(chosen);
                event.target.value = '';
              }}
            />
          </div>
        </section>

        <section className="section reveal" id="problem">
          <div className="wrap">
            <h2>A folder is not a library.</h2>
            <p className="land-intro">
              Downloads arrive with track numbers, site names, and empty tags. Tempo and key are missing, or they disagree with the file. The booth is a bad place to fix that.
            </p>
            <ul className="mess">
              {EXAMPLES.map((track) => (
                <li key={track.id}>{track.source}</li>
              ))}
            </ul>
          </div>
        </section>

        <section className="section" id="product">
          <div className="wrap">
            <h2>From a raw file to a name you can find.</h2>
            <div className="transform-bar">
              <p>{clean ? 'Structured' : 'As downloaded'}</p>
              <div className="seg" role="group" aria-label="Library state">
                <button type="button" aria-pressed={!clean} onClick={() => setClean(false)}>
                  Before
                </button>
                <button type="button" aria-pressed={clean} onClick={() => setClean(true)}>
                  After
                </button>
              </div>
            </div>
            <ol className="crate" id="before">
              {EXAMPLES.map((track, index) => (
                <li key={track.id}>
                  <AudioCanvas reduced={reduced} seed={index + 2} bars={18} className="row-wave" />
                  <div>
                    <p className="from">{track.source}</p>
                    <p className="file" hidden={!clean}>
                      {track.file}
                    </p>
                    <p className="meta" hidden={!clean}>
                      {track.artist} · {track.title} · {track.bpm} BPM · {track.key} · {track.genre}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="deck-note">
              Real releases, shown as a rough download and as a crate name. Tempo and key here are the published figures for those recordings.
            </p>
          </div>
        </section>

        <section className="section reveal" id="method">
          <div className="wrap">
            <h2>Understand it, then clean it, then take it with you.</h2>
            <ol className="flow">
              <li>
                <span>01</span>
                <h3>Analyse</h3>
                <div className="plate">
                  <p>BPM</p>
                  <strong>{FEATURED?.bpm}</strong>
                  <p>Key</p>
                  <strong>{FEATURED?.key}</strong>
                  <p>Genre</p>
                  <strong>{FEATURED?.genre}</strong>
                </div>
                <p>Tags already in the file are read first. Missing tempo is measured. Missing key is estimated.</p>
              </li>
              <li className="flow-join" aria-hidden="true" />
              <li>
                <span>02</span>
                <h3>Refine</h3>
                <div className="plate fields">
                  <span>Artist</span>
                  <b>{FEATURED?.artist}</b>
                  <span>Title</span>
                  <b>{FEATURED?.title}</b>
                  <span>Filename</span>
                  <b>{'{artist} - {title} ({bpm} BPM) [{key}]'}</b>
                </div>
                <p>You correct the fields. The filename is shown before anything is written.</p>
              </li>
              <li className="flow-join" aria-hidden="true" />
              <li>
                <span>03</span>
                <h3>Organise</h3>
                <div className="plate">
                  <p className="file">{FEATURED?.file}</p>
                </div>
                <p>The original MP3 is not overwritten. You download a separate file. The audio is not re-encoded.</p>
              </li>
            </ol>
          </div>
        </section>

        <section className="section" id="capabilities">
          <div className="wrap showcase">
            <article className="show-main">
              <p className="kicker">Tempo and key</p>
              <h2>Measured here. Not looked up.</h2>
              <p>
                If BPM is missing, TrackTidy measures it from the audio. Musical key is an estimate, filled in when the key tag is empty. You can correct both before export.
              </p>
              <div className="readout">
                <span>
                  <em>BPM</em>
                  {FEATURED?.bpm}
                </span>
                <span>
                  <em>Key</em>
                  {FEATURED?.key}
                </span>
                <span>
                  <em>Genre</em>
                  {FEATURED?.genre}
                </span>
              </div>
            </article>
            <article>
              <p className="kicker">Metadata</p>
              <h3>Edit what the file claims.</h3>
              <dl className="sample-fields">
                <div>
                  <dt>Artist</dt>
                  <dd>{FEATURED?.artist}</dd>
                </div>
                <div>
                  <dt>Title</dt>
                  <dd>{FEATURED?.title}</dd>
                </div>
                <div>
                  <dt>Album</dt>
                  <dd>{FEATURED?.album}</dd>
                </div>
              </dl>
              <p>Artist, title, remix, album, genre, BPM, and key. Artwork can be kept, removed, or replaced.</p>
            </article>
            <article>
              <p className="kicker">Filename</p>
              <h3>One pattern for the crate.</h3>
              <div className="sample-names">
                <p>{FEATURED?.source}</p>
                <p>{FEATURED?.file}</p>
              </div>
              <p>Presets are included. The pattern can change. Pro applies one template across the crate and downloads a ZIP.</p>
            </article>
            <article className="show-wide">
              <p className="kicker">Preview and export</p>
              <h3>Hear the file. Leave with another copy.</h3>
              <AudioCanvas reduced={reduced} seed={7} bars={72} className="sample-wave" />
              <p>
                The editor plays the MP3 while you work. Export writes the tags and the filename you confirm. Rewriting the tag can drop cue points and uncommon frames.
              </p>
            </article>
          </div>
        </section>

        <section className="section reveal" id="fit">
          <div className="wrap fit">
            <div>
              <h2>It sits beside the software you already play.</h2>
              <p className="land-intro">
                MP3 only, up to 100 MB. WAV, AIFF, FLAC, M4A, and OGG are refused on this device. There is no Rekordbox connection and no Serato connection. Import the cleaned MP3 the way you import any other track.
              </p>
              <ul className="fit-list">
                <li>Files are read in this browser. They are not uploaded.</li>
                <li>No account. Pro, if you buy it, is remembered in this browser.</li>
                <li>Rekordbox may not read every tag exactly as TrackTidy shows it.</li>
              </ul>
            </div>
            <div className="fit-stage">
              <AudioCanvas reduced={reduced} seed={5} bars={88} />
            </div>
          </div>
        </section>

        <section className="section" id="faq">
          <div className="wrap">
            <h2>Questions.</h2>
            <LandingFaq />
          </div>
        </section>

        <section className="section close-band" aria-label="Get started">
          <div className="wrap close-inner">
            <div>
              <h2>Give your music the structure it deserves.</h2>
              <p>Take control of your DJ music collection with TrackTidy.</p>
            </div>
            <Button
              onClick={() => {
                trackEvent('final_cta_clicked');
                openPicker();
              }}
            >
              Upload a track
            </Button>
          </div>
        </section>
      </main>

      <SiteFooter />
      {hot ? (
        <div className="drop-veil" aria-hidden="true">
          <p>Release to read them</p>
        </div>
      ) : null}
    </div>
  );
}
