import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../components/Button.tsx';
import { CrateLibrary } from '../components/CrateLibrary.tsx';
import { GenreSelector } from '../components/GenreSelector.tsx';
import { TokenPills } from '../components/LibraryArray.tsx';
import { Logo } from '../components/Logo.tsx';
import { ProAccount } from '../components/ProAccount.tsx';
import { SiteFooter } from '../components/SiteFooter.tsx';
import { SiteHead } from '../components/SiteHead.tsx';
import { usePro } from '../components/pro-context.ts';
import { detectBpm, detectKey, frequencyBands, readWaveAudio, withTimeout } from '../lib/audio.ts';
import { applyTextCleanup, readableTrackText } from '../lib/crate.ts';
import { onCrateFiles, takeCrateFiles } from '../lib/crate-files.ts';
import { openCrateZip, storedBlob } from '../lib/crate-zip.ts';
import { writeTrack } from '../lib/id3.ts';
import {
  artworkLookupKey,
  artworkSettled,
  artworkStep,
  displayedCover,
  autoCleanFields,
  ANALYSIS_SECONDS_PRIOR,
  duplicateStep,
  duplicateTrackIds,
  formatTrackEstimate,
  FREE_LIBRARY_LIMIT,
  FREE_LOCK_PEEK,
  isLibraryRowLocked,
  LIBRARY_PAGE,
  libraryFieldsDiffer,
  libraryPageTake,
  ALBUM_LOOKUP,
  albumIsDownloadFolder,
  analysisRetryDelay,
  blankFillDelay,
  crateLinkNote,
  isTonalMiss,
  matchNamesStep,
  matchRetryDelay,
  sharedAlbumKeys,
  trackNeedsGenre,
  trackNeedsNameMatch,
  acceptCatalogGenre,
  acceptSequencedGenre,
  genreIsSpecific,
  GENRE_RETRY_MS,
  MATCH_AUTO_LIMIT,
  matchWaitAfterLookup,
  resumeMeasureSettled,
  settleFinishedLookup,
  trackAudio,
  patternReviewFields,
  trackMatchesFilter,
  visibleLibraryStatus,
  WAVE_BARS,
  type ArtworkRow,
  type CrateStepState,
  type CrateLink,
  type LibraryFilter,
  type LibraryTrack,
  type MatchStepState,
  type RowAttention,
} from '../lib/library-clean.ts';
import { DEMO_LIBRARY, LIBRARY_DESCRIPTION, LIBRARY_PATH, LIBRARY_TITLE } from '../lib/library-demo.ts';
import { capPlaylist, downloadFolder, filesFromDrop, PLAYLIST_LIMIT } from '../lib/library-files.ts';
import {
  DEFAULT_LIBRARY_TOKENS,
  libraryPatternLabel,
  moveToken,
  renderLibraryFilename,
  toggleToken,
  type LibraryToken,
} from '../lib/library-name.ts';
import { takeEditorFields } from '../lib/library-link.ts';
import { loadCrate, packCrate, saveCrate, sealCrate, unpackCrate, unsealRows, withoutSealedRows } from '../lib/library-store.ts';
import { useWorkspace } from '../context/WorkspaceContext.tsx';
import { fitArtwork, loadArtwork, searchDiscogsArtwork } from '../lib/artwork.ts';
import { clipForListener, HEAR_AGAIN_MS, lookupAudioGenre, resolveRowGenre, shouldHearTrack } from '../lib/audio-genre.ts';
import { DISCOGS_QUIET_MS } from '../lib/discogs.ts';
import { matchSummary, resolveDiscogsTrack, type MatchCounts, type NameDecision } from '../lib/identify.ts';
import { stopPreview } from '../lib/preview-audio.ts';
import { readTrack, rejectionForFile } from '../lib/metadata.ts';
import { maxFileBytes } from '../lib/mp3.ts';
import { PRO_COPY } from '../lib/pro.ts';
import { TrackSessionContext } from '../session/session-context.ts';
import '../styles/library.css';
import { EMPTY_FIELDS, type TrackFields } from '../lib/types.ts';

type CrateKind = 'demo' | 'files' | 'empty';

function CrateLoading() {
  return (
    <div className="lib-loading" role="status" aria-label="Loading your crate">
      {Array.from({ length: 8 }, (_, index) => (
        <div className="lib-loading-row" key={index}>
          <span className="lib-skel lib-skel-box" />
          <span className="lib-skel lib-skel-chip" />
          <span className="lib-skel lib-skel-line" />
          <span className="lib-skel lib-skel-field" />
          <span className="lib-skel lib-skel-field" />
          <span className="lib-skel lib-skel-wave" />
          <span className="lib-skel lib-skel-chip" />
          <span className="lib-skel lib-skel-chip" />
          <span className="lib-skel lib-skel-chip lib-skel-wide" />
          <span className="lib-skel lib-skel-line" />
          <span className="lib-skel lib-skel-chip" />
        </div>
      ))}
    </div>
  );
}

function StepIndex({ done, index }: { done: boolean; index: string }) {
  return (
    <span className="lib-step-index" aria-hidden="true">
      {done ? (
        <svg viewBox="0 0 12 12">
          <path d="M2.2 6.2 4.8 8.8 9.8 3.4" />
        </svg>
      ) : (
        index
      )}
    </span>
  );
}

function CrateStepRow({
  tone,
  index,
  label,
  done,
  total,
  detail,
  state,
}: {
  tone: string;
  index: string;
  label: string;
  done: number;
  total: number;
  detail: string | null;
  state: CrateStepState | MatchStepState;
}) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const finished = state === 'done';
  const text = detail
    ? `${label}, ${done} of ${total} tracks, ${detail}`
    : `${label}, ${done} of ${total} tracks`;
  return (
    <div className={`lib-step lib-step-${tone} lib-step-${state}`} role="status">
      <StepIndex done={finished} index={index} />
      <span className="lib-step-label">{label}</span>
      <span className="lib-progress-count">
        {done} of {total}
      </span>
      <span className="lib-progress-eta">{detail ?? ''}</span>
      <span
        className="lib-progress-track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={Math.max(total, 0)}
        aria-valuenow={done}
        aria-label={text}
      >
        <span className="lib-progress-fill" style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

function CrateSteps({
  analyzed,
  total,
  estimate,
  matchJob,
  matching,
  art,
  duplicates,
}: {
  analyzed: number;
  total: number;
  estimate: string | null;
  matchJob: { done: number; total: number } | null;
  matching: boolean;
  art: { done: number; total: number; state: MatchStepState; detail: 'Not started' | 'Done' | null };
  duplicates: { done: number; total: number; state: CrateStepState; detail: string | null };
}) {
  const analyzeFinished = total > 0 && analyzed >= total;
  const match = matchNamesStep(matchJob, matching, total);
  return (
    <div className="lib-steps">
      <CrateStepRow
        tone="analyze"
        index="1"
        label="Analyze"
        done={analyzed}
        total={total}
        detail={analyzeFinished ? 'Done' : estimate}
        state={analyzeFinished ? 'done' : 'active'}
      />
      <CrateStepRow
        tone="match"
        index="2"
        label="Match names"
        done={match.done}
        total={match.total}
        detail={match.detail}
        state={match.state}
      />
      <CrateStepRow tone="art" index="3" label="Artwork" done={art.done} total={art.total} detail={art.detail} state={art.state} />
      <CrateStepRow
        tone="dup"
        index="4"
        label="Duplicates"
        done={duplicates.done}
        total={duplicates.total}
        detail={duplicates.detail}
        state={duplicates.state}
      />
    </div>
  );
}

function artworkRow(row: LibraryTrack): ArtworkRow {
  return {
    id: row.id,
    failed: row.failed,
    skeleton: row.skeleton,
    coverUrl: row.coverUrl,
    artist: row.fields.artist,
    title: row.fields.title,
    coverChecked: row.coverChecked === true,
  };
}

function cloneTrack(row: LibraryTrack): LibraryTrack {
  return {
    ...row,
    fields: { ...row.fields },
    cleaned: { ...row.cleaned },
    original: { ...row.original },
    bands: row.bands ? row.bands.map((band) => ({ ...band })) : null,
  };
}

/** A busy album lookup keeps the genre unset so the crate can ask again. A finished lookup does not. */
function genreSettled(decision: Pick<NameDecision, 'genre' | 'lookupFailed' | 'albumLookupFailed' | 'genreLookupFailed'>): boolean {
  return Boolean(decision.genre) || (!decision.lookupFailed && decision.albumLookupFailed !== true && decision.genreLookupFailed !== true);
}

/** The middle of the file, sent only when the listener should run for this pass. */
async function bytesForGenreModel(row: LibraryTrack, hear: boolean): Promise<ArrayBuffer | null> {
  if (!hear) return null;
  const file = trackAudio(row);
  if (!file) return null;
  try {
    const clip = clipForListener(new Uint8Array(await file.arrayBuffer()));
    const copy = new Uint8Array(clip.byteLength);
    copy.set(clip);
    return copy.buffer;
  } catch {
    return null;
  }
}

/** Write a genre onto the row without touching the artist, title, or album. */
function withGenre(row: LibraryTrack, genre: string, settled: boolean): LibraryTrack {
  const next = genre && genre !== row.fields.genre ? genre : row.fields.genre;
  return {
    ...row,
    fields: next === row.fields.genre ? row.fields : { ...row.fields, genre: next },
    cleaned: next === row.cleaned.genre ? row.cleaned : { ...row.cleaned, genre: next },
    genreMatched: settled || row.genreMatched === true,
  };
}

/** Write a Match names result onto the row. The cleaned copy moves with it so the row stays "cleaned". */
function withMatchedName(row: LibraryTrack, decision: NameDecision, albumDone = true): LibraryTrack {
  const fields = { ...row.fields };
  if (decision.outcome === 'matched' || decision.outcome === 'confirmed') {
    fields.artist = readableTrackText(decision.artist);
    fields.title = readableTrackText(decision.title);
    if (decision.album && decision.album !== row.fields.album) fields.album = decision.album;
  }
  if (decision.genre && decision.genre !== row.fields.genre) fields.genre = decision.genre;
  return {
    ...row,
    fields,
    cleaned: { ...row.cleaned, artist: fields.artist, title: fields.title, album: fields.album, genre: fields.genre },
    namesMatched: true,
    albumMatched: albumDone ? true : row.albumMatched === true,
    albumLookup: albumDone ? ALBUM_LOOKUP : (row.albumLookup ?? 0),
    genreMatched: genreSettled(decision) || row.genreMatched === true,
  };
}

function crateAlbumKeys(list: readonly LibraryTrack[]): Set<string> {
  return sharedAlbumKeys(list.filter((row) => !row.failed && !row.skeleton).map((row) => row.fields.album));
}

function matchInput(row: LibraryTrack, shared: ReadonlySet<string>) {
  return {
    sourceName: row.sourceName,
    artist: row.fields.artist,
    title: row.fields.title,
    album: row.fields.album,
    genre: row.fields.genre,
    folderAlbum: albumIsDownloadFolder(row.fields.album, shared, row.folderLabel ?? ''),
  };
}

function browserOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

function lookupMiss(row: Pick<LibraryTrack, 'fields'>): NameDecision & { cover: string } {
  return {
    artist: row.fields.artist,
    title: row.fields.title,
    album: row.fields.album,
    outcome: 'unchanged',
    lookupFailed: true,
    genreLookupFailed: true,
    albumLookupFailed: true,
    cover: '',
  };
}

function sameAttention(left: ReadonlyMap<string, RowAttention>, right: ReadonlyMap<string, RowAttention>): boolean {
  if (left.size !== right.size) return false;
  for (const [id, mode] of left) {
    if (right.get(id) !== mode) return false;
  }
  return true;
}

const LINK_COPY: Record<CrateLink, string> = {
  offline: PRO_COPY.libraryOffline,
  paused: PRO_COPY.libraryRetryPaused,
  busy: PRO_COPY.libraryBusyRetry,
  waiting: PRO_COPY.libraryLookupRetry,
};

type RetryPause = 'lookup' | 'wave' | 'measure' | 'read';

function failedTrack(sourceName: string, id: string, file: File | null = null): LibraryTrack {
  const empty = { ...EMPTY_FIELDS };
  return {
    id,
    sourceName,
    fields: empty,
    original: { ...empty },
    cleaned: { ...empty },
    file,
    bands: null,
    analysing: false,
    coverUrl: null,
    skeleton: false,
    scanning: false,
    failed: true,
    enterDelay: 0,
    remixFrame: 'TIT3',
    fallback: null,
  };
}

function blankTrack(sourceName: string, delay: number): LibraryTrack {
  const empty = { ...EMPTY_FIELDS };
  return {
    id: crypto.randomUUID(),
    sourceName,
    fields: empty,
    original: { ...empty },
    cleaned: { ...empty },
    file: null,
    bands: null,
    analysing: true,
    coverUrl: null,
    skeleton: true,
    scanning: false,
    failed: false,
    enterDelay: delay,
    remixFrame: 'TIT3',
    fallback: null,
  };
}

async function readLibraryFile(file: File): Promise<LibraryTrack | string> {
  if (file.size > maxFileBytes()) return `${file.name} is over 100 MB, so it was not added.`;
  try {
    const rejected = await rejectionForFile(file);
    if (rejected) return 'skip';
    const parsed = await readTrack(file, { filename: file.name, duration: false });
    const original = { ...parsed.fields };
    const cleaned = autoCleanFields(original);
    cleaned.genre = parsed.fields.genre;
    const overlay = takeEditorFields(file.name);
    const fields = overlay ? { ...cleaned, ...overlay } : cleaned;
    const folder = downloadFolder(file);
    return {
      id: crypto.randomUUID(),
      sourceName: file.name,
      fields,
      original,
      cleaned,
      file,
      bands: null,
      analysing: true,
      coverUrl: parsed.coverUrl,
      skeleton: false,
      scanning: false,
      failed: false,
      enterDelay: 0,
      remixFrame: parsed.remixFrame,
      fallback: parsed.fallback,
      folderLabel: albumIsDownloadFolder(fields.album, new Set(), folder) ? folder : undefined,
    };
  } catch {
    return `${file.name} could not be read.`;
  }
}

export default function LibraryPage() {
  const pro = usePro();
  const session = useContext(TrackSessionContext);
  const navigate = useNavigate();
  const workspace = useWorkspace();
  const rows = workspace.libraryRows;
  const kind = workspace.kind;
  const tokens = workspace.tokens;
  const undoCount = workspace.history.length;
  const redoCount = workspace.future.length;
  const [loadId, setLoadId] = useState(0);
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [note, setNote] = useState<string | null>(null);
  const [linkNote, setLinkNote] = useState<string | null>(null);
  const [rowAttention, setRowAttention] = useState<ReadonlyMap<string, RowAttention>>(() => new Map());
  const [reading, setReading] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [genreDraft, setGenreDraft] = useState('');
  const [bpmDraft, setBpmDraft] = useState('');
  const [deleteArmed, setDeleteArmed] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [matching, setMatching] = useState(false);
  const [matchJob, setMatchJob] = useState<{ done: number; total: number } | null>(null);
  const [artBusy, setArtBusy] = useState(false);
  const [artFinished, setArtFinished] = useState<ReadonlySet<string>>(() => new Set());
  const [queued, setQueued] = useState(0);
  const dragDepth = useRef(0);
  const run = useRef(0);
  const rowsRef = useRef<LibraryTrack[]>(rows);
  const rowsEpoch = useRef(0);
  /** Genre cell closed for this page load. An empty cell stays open until the later passes run out. */
  const genreDone = useRef(new Set<string>());
  /** Discogs failed. Kept out of the queue until the backoff timer fires. */
  const genreCooling = useRef(new Set<string>());
  /** Next time this row may be sent to the listener. */
  const hearAfter = useRef(new Map<string, number>());
  /** Waiting for the next ordered genre pass. The row stays quiet instead of saying Retrying. */
  const genreQueued = useRef(new Set<string>());
  /** Listener misses for this row. Past the cap, the row waits for Retry. */
  const genrePasses = useRef(new Map<string, number>());
  const genreHold = useRef(0);
  /** After a Discogs 429, later tracks in this crate use the other catalogs. */
  const discogsQuietUntil = useRef(0);
  const tokensRef = useRef(tokens);
  const kindRef = useRef(kind);
  const proRef = useRef(pro.pro);
  const hydratedRef = useRef(false);
  const modalRef = useRef(pro.modalOpen);
  const selectedRef = useRef(selected);
  const openUpgradeRef = useRef(pro.openUpgrade);
  const workspaceRef = useRef(workspace);
  const fileRef = useRef<HTMLInputElement>(null);
  const failedWaves = useRef(new Set<string>());
  const stops = useRef(new Set<string>());
  const deleteTimer = useRef<number | null>(null);
  const demoGen = useRef(0);
  const addFilesRef = useRef<(files: File[]) => Promise<void>>(async () => undefined);
  const enrichRef = useRef<(tracks: LibraryTrack[], alive?: () => boolean) => Promise<void>>(async () => undefined);
  const ensureDrainRef = useRef<() => Promise<void>>(async () => undefined);
  const scheduleAnalysisRef = useRef<() => void>(() => undefined);
  const scheduleArtRef = useRef<() => void>(() => undefined);
  const controlsRef = useRef<HTMLDivElement>(null);
  const paceRef = useRef<{ done: number; at: number } | null>(null);
  const [secondsEach, setSecondsEach] = useState(ANALYSIS_SECONDS_PRIOR);
  const queueRef = useRef<File[]>([]);
  const wantMore = useRef(false);
  const draining = useRef(false);
  const enrichChain = useRef(Promise.resolve());
  const artChain = useRef(Promise.resolve());
  const artQueued = useRef(new Set<string>());
  const artJobs = useRef(0);
  const artGen = useRef(0);
  const fileCovers = useRef(new Map<string, string | null>());
  const analyzingIds = useRef(new Set<string>());
  const visibleKey = useRef('');
  const skippedRef = useRef(0);
  const errorNotesRef = useRef<string[]>([]);
  const addedRef = useRef(0);
  const matchingRef = useRef(false);
  const matchGen = useRef(0);
  const matchQueued = useRef(new Set<string>());
  const albumHold = useRef(0);
  const albumRetry = useRef<number | null>(null);
  const albumTries = useRef(new Map<string, number>());
  /** Empty albums asked once on this page load, after a pass that stopped before the studio album. */
  const albumAsked = useRef(new Set<string>());
  /** Dropped lookups for this page load. The row stays open until these run out. */
  const matchAttempts = useRef(new Map<string, number>());
  /** Finished lookups that left the genre cell empty. */
  const blankPasses = useRef(new Map<string, number>());
  /** Earliest time a dropped row may be asked again. */
  const matchNotBefore = useRef(new Map<string, number>());
  const matchRetryTimer = useRef<number | null>(null);
  const artRetry = useRef<number | null>(null);
  /** Rows whose automatic catalog or analysis tries are finished. */
  const pausedIds = useRef(new Set<string>());
  const pauseReason = useRef(new Map<string, Set<RetryPause>>());
  /** Read failed, but the File is still on the row so Retry can open it again. */
  const readFailed = useRef(new Set<string>());
  const analysisWait = useRef(new Map<string, number>());
  const waveTries = useRef(new Map<string, number>());
  const measureTries = useRef(new Map<string, number>());
  const analysisTimer = useRef<number | null>(null);
  const measuringIds = useRef(new Set<string>());
  const activeMatch = useRef<string | null>(null);
  const activeMeasure = useRef<string | null>(null);
  /** Rows left mid-lookup when the browser went offline. */
  const offlineHeld = useRef(new Set<string>());
  /** Discogs 429. The crate line stays up until this time. */
  const catalogBusyUntil = useRef(0);
  const publishAttentionRef = useRef<() => void>(() => undefined);
  const retryRowRef = useRef<(id: string) => void>(() => undefined);
  const resumeNetworkRef = useRef<() => void>(() => undefined);
  const matchChain = useRef(Promise.resolve());
  const matchJobRef = useRef<{ done: number; total: number } | null>(null);
  const scheduleMatchRef = useRef<() => void>(() => undefined);
  const undoRef = useRef<() => void>(() => undefined);
  const redoRef = useRef<() => void>(() => undefined);

  useEffect(() => () => stopPreview(), []);

  useEffect(() => {
    if (!confirmClear) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setConfirmClear(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmClear]);

  const epochAtRender = rowsEpoch.current;
  useEffect(() => {
    workspaceRef.current = workspace;
    // A match can write the genre after this render was created. Copying the
    // older list back into the ref drops that genre before the next track.
    // Rows removed by Clear crate are not copied back.
    if (rowsEpoch.current === epochAtRender) {
      const live = withoutSealedRows(rows);
      rowsRef.current = live;
      if (live !== rows) setRows(live);
    }
    tokensRef.current = tokens;
    kindRef.current = kind;
    proRef.current = pro.pro;
    hydratedRef.current = hydrated;
    modalRef.current = pro.modalOpen;
    selectedRef.current = selected;
    openUpgradeRef.current = pro.openUpgrade;
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (modalRef.current) return;
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable) return;
      }
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return;
      event.preventDefault();
      if (event.shiftKey) redoRef.current();
      else undoRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
    const onDragEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth.current += 1;
      setDragOver(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
    };
    const onDragLeave = () => {
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragOver(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!event.dataTransfer?.files?.length && !event.dataTransfer?.items?.length) return;
      event.preventDefault();
      dragDepth.current = 0;
      setDragOver(false);
      const transfer = event.dataTransfer;
      if (!transfer) return;
      void filesFromDrop(transfer).then((files) => {
        if (files.length > 0) void addFilesRef.current(files);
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

  useEffect(() => {
    const current = workspaceRef.current;
    current.setViewMode('crate');
    let cancelled = false;
    void (async () => {
      if (current.hasHydrated()) {
        if (!cancelled) setHydrated(true);
        return;
      }
      let stored: Awaited<ReturnType<typeof loadCrate>> = null;
      try {
        stored = await loadCrate();
      } catch {
        stored = null;
      }
      if (cancelled) return;
      if (stored && stored.rows) {
        const unpacked = unpackCrate(stored);
        const nextTokens = unpacked.tokens.length > 0 ? unpacked.tokens : DEFAULT_LIBRARY_TOKENS;
        const view = current.finishHydrate({ kind: unpacked.kind, tokens: nextTokens, rows: unpacked.rows });
        rowsRef.current = view.rows;
        tokensRef.current = view.tokens;
        kindRef.current = view.kind;
      } else {
        const view = current.finishHydrate(null);
        rowsRef.current = view.rows;
        tokensRef.current = view.tokens;
        kindRef.current = view.kind;
      }
      if (!cancelled) setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function setRows(action: LibraryTrack[] | ((current: LibraryTrack[]) => LibraryTrack[])) {
    const current = withoutSealedRows(rowsRef.current);
    const produced = typeof action === 'function' ? action(current) : action;
    const next = withoutSealedRows(produced);
    rowsEpoch.current += 1;
    rowsRef.current = workspace.replaceRows(next);
  }

  function setKind(next: CrateKind) {
    kindRef.current = next;
    workspace.setKind(next);
  }

  function remember() {
    workspace.pushHistory();
  }

  function undo() {
    const restored = workspace.undo();
    if (!restored) return;
    rowsRef.current = restored.rows;
    tokensRef.current = restored.tokens;
    kindRef.current = restored.kind;
    setSelected(new Set());
    const missing = restored.rows.filter((row) => trackAudio(row) && !row.bands && !row.failed);
    if (missing.length > 0) void paintBands(missing);
  }

  function redo() {
    const restored = workspace.redo();
    if (!restored) return;
    rowsRef.current = restored.rows;
    tokensRef.current = restored.tokens;
    kindRef.current = restored.kind;
    setSelected(new Set());
    const missing = restored.rows.filter((row) => trackAudio(row) && !row.bands && !row.failed);
    if (missing.length > 0) void paintBands(missing);
  }

  async function paintBands(tracks: LibraryTrack[]) {
    for (const track of tracks) {
      const file = trackAudio(track);
      if (!file) continue;
      const audio = await readWaveAudio(await file.arrayBuffer());
      if (!audio) {
        setRows((current) => {
          const next = current.map((row) =>
            row.id === track.id ? { ...row, analysing: false, scanning: false, failed: true } : row,
          );
          rowsRef.current = next;
          return next;
        });
        continue;
      }
      const bands = frequencyBands(audio, WAVE_BARS);
      setRows((current) => {
        const next = current.map((row) => (row.id === track.id && !row.bands ? { ...row, bands, analysing: false } : row));
        rowsRef.current = next;
        return next;
      });
    }
  }

  function stopAnalysing(trackId: string, failed: boolean) {
    setRows((current) => {
      const next = current.map((row) =>
        row.id === trackId ? { ...row, analysing: false, scanning: false, skeleton: false, failed: failed || row.failed } : row,
      );
      rowsRef.current = next;
      return next;
    });
  }

  async function enrich(tracks: LibraryTrack[], alive: () => boolean = () => true) {
    for (const track of tracks) {
      if (!alive()) return;
      const source = trackAudio(track);
      if (!source || failedWaves.current.has(track.id) || stops.current.has(track.id)) {
        if (!source) stopAnalysing(track.id, false);
        continue;
      }
      try {
        const bytes = await withTimeout(source.arrayBuffer(), 20000, `${track.sourceName} could not be read.`);
        if (!alive()) return;
        const audio = await readWaveAudio(bytes);
        if (!alive()) return;
        if (!audio || stops.current.has(track.id)) {
          if (stops.current.has(track.id)) stopAnalysing(track.id, true);
          else noteAnalysisMiss(track.id);
          continue;
        }
        const bands = frequencyBands(audio, WAVE_BARS);
        failedWaves.current.delete(track.id);
        waveTries.current.delete(track.id);
        clearPause(track.id, 'wave');
        // The Clean mark stops as soon as the waveform exists. Tempo and key fill in after that.
        setRows((current) => {
          const next = current.map((row) =>
            row.id === track.id ? { ...row, bands, analysing: false, scanning: false, skeleton: false, failed: false } : row,
          );
          rowsRef.current = next;
          return next;
        });
        if (!alive()) return;
        await readTempo(audio, track.id, alive);
        if (!alive()) return;
        const holder = rowsRef.current.find((row) => row.id === track.id);
        const coverKeptOff = workspace.trackById(track.id)?.coverRemoved ?? false;
        if (holder && !coverKeptOff && !fileCovers.current.has(track.id)) {
          try {
            const parsed = await withTimeout(
              readTrack(source, { filename: track.sourceName, duration: false }),
              15000,
              `${track.sourceName} artwork was not read.`,
            );
            fileCovers.current.set(track.id, parsed.coverUrl);
            if (parsed.coverUrl) {
              setRows((current) => {
                const next = current.map((row) => (row.id === track.id && !row.coverUrl ? { ...row, coverUrl: parsed.coverUrl } : row));
                rowsRef.current = next;
                return next;
              });
            }
          } catch {
            /* The row can stay without a thumbnail. */
          }
        }
      } catch {
        if (!alive()) return;
        noteAnalysisMiss(track.id);
      }
    }
  }

  async function askUpgrade(message: string) {
    if (hydratedRef.current) {
      try {
        await saveCrate(packCrate(kindRef.current, tokensRef.current, rowsRef.current));
      } catch {
        /* The playlist stays in this tab if storage is busy. */
      }
    }
    openUpgradeRef.current(message);
  }

  function publishRows(next: LibraryTrack[]) {
    rowsRef.current = next;
    setRows(next);
  }

  function needsAnalysis(row: LibraryTrack): boolean {
    const waveMissing = !row.bands || row.bands.length === 0;
    const measureMissing = !resumeMeasureSettled(row);
    return Boolean(trackAudio(row))
      && (waveMissing || measureMissing)
      && !row.failed
      && !row.skeleton
      && !failedWaves.current.has(row.id)
      && !stops.current.has(row.id)
      && !analyzingIds.current.has(row.id);
  }

  function scheduleEnrich(tracks: LibraryTrack[], alive: () => boolean): Promise<void> {
    const fresh = tracks.filter((row) => trackAudio(row) && !analyzingIds.current.has(row.id));
    if (fresh.length === 0) return Promise.resolve();
    fresh.forEach((row) => analyzingIds.current.add(row.id));
    const job = enrichChain.current.then(async () => {
      try {
        if (!alive()) return;
        await enrichRef.current(fresh, alive);
      } finally {
        fresh.forEach((row) => analyzingIds.current.delete(row.id));
      }
    });
    enrichChain.current = job.then(
      () => undefined,
      () => undefined,
    );
    return job;
  }

  /** Tempo, key, and waveform for every loaded row. A free crate stops at the blurred peek. */
  function schedulePendingAnalysis() {
    if (kindRef.current === 'demo') return;
    const limit = proRef.current ? rowsRef.current.length : FREE_LIBRARY_LIMIT + FREE_LOCK_PEEK;
    const pending: LibraryTrack[] = [];
    for (let index = 0; index < rowsRef.current.length && index < limit; index += 1) {
      const row = rowsRef.current[index];
      if (row && needsAnalysis(row)) pending.push(row);
    }
    if (pending.length === 0) return;
    const generation = run.current;
    void scheduleEnrich(pending, () => run.current === generation);
    const ids = new Set(pending.map((row) => row.id));
    if (!rowsRef.current.some((row) => ids.has(row.id) && !row.analysing)) return;
    publishRows(rowsRef.current.map((row) => (ids.has(row.id) ? { ...row, analysing: true } : row)));
  }

  function rememberArtwork(key: string) {
    setArtFinished((current) => {
      if (current.has(key)) return current;
      const next = new Set(current);
      next.add(key);
      return next;
    });
  }

  function resetArtwork() {
    artGen.current += 1;
    artQueued.current.clear();
    fileCovers.current.clear();
    artJobs.current = 0;
    if (artRetry.current !== null) {
      window.clearTimeout(artRetry.current);
      artRetry.current = null;
    }
    setArtBusy(false);
    setArtFinished(new Set());
  }

  function armArtRetry() {
    if (artRetry.current !== null) return;
    artRetry.current = window.setTimeout(() => {
      artRetry.current = null;
      scheduleArtRef.current();
    }, 60000);
  }

  function rememberFileCover(id: string, url: string | null) {
    if (!fileCovers.current.has(id)) fileCovers.current.set(id, url);
  }

  /** A catalog picture replaces what is showing. A miss keeps it, or restores the file picture when the row is empty. */
  function withCover(row: LibraryTrack, found: string): LibraryTrack {
    const fileCover = fileCovers.current.has(row.id) ? (fileCovers.current.get(row.id) ?? null) : null;
    const coverUrl = displayedCover(row.coverUrl, fileCover, found);
    if (coverUrl === row.coverUrl) return row;
    return { ...row, coverUrl };
  }

  async function usableCover(url: string): Promise<string> {
    try {
      await loadArtwork(url);
      return url;
    } catch {
      return '';
    }
  }

  /** The file picture stays in the download unless a catalog cover replaced it. */
  async function artworkForExport(row: LibraryTrack): Promise<'keep' | { data: Uint8Array; mime: string }> {
    const url = row.coverUrl;
    const fileUrl = fileCovers.current.get(row.id) ?? null;
    if (!url || url === fileUrl) return 'keep';
    try {
      const loaded = await loadArtwork(url);
      const fitted = await fitArtwork(loaded.bytes, loaded.mime);
      return { data: fitted.bytes, mime: fitted.mime };
    } catch {
      return 'keep';
    }
  }

  /** Cover lookup for loaded tracks that have an artist and a title. */
  function scheduleArtwork() {
    if (kindRef.current !== 'files' || !hydratedRef.current) return;
    if (!browserOnline()) return;
    const limit = proRef.current
      ? rowsRef.current.length
      : Math.min(rowsRef.current.length, FREE_LIBRARY_LIMIT + FREE_LOCK_PEEK);
    const finished = artFinished;
    const pending: LibraryTrack[] = [];
    for (let index = 0; index < limit; index += 1) {
      const row = rowsRef.current[index];
      if (!row || row.skeleton || row.failed || artQueued.current.has(row.id)) continue;
      if (!isLibraryRowLocked(index, proRef.current) && trackNeedsNameMatch(row)) continue;
      // The genre lookup already asks iTunes, Deezer, and MusicBrainz before Discogs, and it stores the cover.
      // Searching artwork here would call Discogs on its own while that lookup is still open.
      if (trackNeedsGenre(row)) continue;
      if (workspaceRef.current.trackById(row.id)?.coverRemoved) {
        rememberArtwork(artworkLookupKey(row.id, row.fields.artist, row.fields.title));
        continue;
      }
      if (artworkSettled(artworkRow(row), finished)) continue;
      pending.push(row);
    }
    if (pending.length === 0) return;
    pending.forEach((row) => artQueued.current.add(row.id));
    const generation = artGen.current;
    const crateRun = run.current;
    artJobs.current += 1;
    setArtBusy(true);
    const job = artChain.current.then(async () => {
      const release = (id: string) => artQueued.current.delete(id);
      for (const track of pending) {
        if (artGen.current !== generation || run.current !== crateRun) {
          pending.forEach((item) => release(item.id));
          return;
        }
        const latest = rowsRef.current.find((row) => row.id === track.id) ?? track;
        const artist = latest.fields.artist.trim();
        const title = latest.fields.title.trim();
        if (workspaceRef.current.trackById(latest.id)?.coverRemoved || !artist || !title) {
          release(track.id);
          rememberArtwork(artworkLookupKey(latest.id, artist, title));
          continue;
        }
        if (!browserOnline()) {
          release(track.id);
          break;
        }
        let url: string | null = null;
        let artworkFailed = false;
        try {
          const hits = await searchDiscogsArtwork({
            artist,
            title,
            album: latest.fields.album,
            remix: latest.fields.remix,
          });
          url = hits[0]?.thumbUrl ? await usableCover(hits[0].thumbUrl) : null;
        } catch {
          artworkFailed = true;
          url = null;
        }
        if (artGen.current !== generation || run.current !== crateRun) {
          pending.forEach((item) => release(item.id));
          return;
        }
        const current = rowsRef.current.find((row) => row.id === track.id) ?? latest;
        release(track.id);
        if (artworkFailed) {
          if (browserOnline()) armArtRetry();
          continue;
        }
        rememberArtwork(artworkLookupKey(track.id, artist, title));
        const sameName = current.fields.artist.trim() === artist && current.fields.title.trim() === title;
        if (!sameName || workspaceRef.current.trackById(current.id)?.coverRemoved) continue;
        setRows((rowsNow) =>
          rowsNow.map((row) => (row.id === current.id ? { ...withCover(row, url ?? ''), coverChecked: true } : row)),
        );
      }
    });
    const settled = job.then(
      () => undefined,
      () => undefined,
    );
    artChain.current = settled;
    void settled.finally(() => {
      artJobs.current = Math.max(0, artJobs.current - 1);
      if (artJobs.current === 0) setArtBusy(false);
    });
  }

  function publishNote() {
    const notes = [...errorNotesRef.current];
    const skipped = skippedRef.current;
    if (skipped > 0) {
      notes.push(
        `${skipped} ${skipped === 1 ? 'file was not an MP3' : 'files were not MP3s'}, so ${skipped === 1 ? 'it was' : 'they were'} not added.`,
      );
    }
    if (addedRef.current === 0 && queueRef.current.length === 0 && notes.length === 0) {
      setNote('No MP3s were added.');
      return;
    }
    setNote(notes.length > 0 ? notes.join(' ') : null);
  }

  function pauseRow(id: string, reason: RetryPause) {
    const reasons = pauseReason.current.get(id) ?? new Set<RetryPause>();
    reasons.add(reason);
    pauseReason.current.set(id, reasons);
    pausedIds.current.add(id);
  }

  function clearPause(id: string, reason: RetryPause) {
    const reasons = pauseReason.current.get(id);
    if (!reasons) return;
    reasons.delete(reason);
    if (reasons.size === 0) {
      pauseReason.current.delete(id);
      pausedIds.current.delete(id);
    }
  }

  function forgetRetry(id: string) {
    pausedIds.current.delete(id);
    pauseReason.current.delete(id);
    readFailed.current.delete(id);
    matchAttempts.current.delete(id);
    matchNotBefore.current.delete(id);
    blankPasses.current.delete(id);
    analysisWait.current.delete(id);
    waveTries.current.delete(id);
    measureTries.current.delete(id);
    offlineHeld.current.delete(id);
    genreDone.current.delete(id);
    genreCooling.current.delete(id);
    hearAfter.current.delete(id);
    genreQueued.current.delete(id);
    genrePasses.current.delete(id);
    albumAsked.current.delete(id);
    failedWaves.current.delete(id);
    stops.current.delete(id);
    measuringIds.current.delete(id);
    if (activeMatch.current === id) activeMatch.current = null;
    if (activeMeasure.current === id) activeMeasure.current = null;
  }

  /** One clip per minute. The listener runs instead of waiting on a Discogs style. */
  function takeHear(id: string): boolean {
    const nextHearAt = hearAfter.current.get(id) ?? 0;
    if (!shouldHearTrack(nextHearAt, Date.now())) return false;
    hearAfter.current.set(id, Date.now() + HEAR_AGAIN_MS);
    return true;
  }

  /** Drop the automatic waits for one row so Retry starts clean. The File stays. */
  function releaseRowRetry(id: string) {
    pausedIds.current.delete(id);
    pauseReason.current.delete(id);
    matchAttempts.current.delete(id);
    matchNotBefore.current.delete(id);
    blankPasses.current.delete(id);
    analysisWait.current.delete(id);
    waveTries.current.delete(id);
    measureTries.current.delete(id);
    offlineHeld.current.delete(id);
    genreDone.current.delete(id);
    genreCooling.current.delete(id);
    hearAfter.current.delete(id);
    genreQueued.current.delete(id);
    genrePasses.current.delete(id);
    albumAsked.current.delete(id);
    failedWaves.current.delete(id);
    stops.current.delete(id);
    if (activeMatch.current === id) activeMatch.current = null;
    if (activeMeasure.current === id) activeMeasure.current = null;
  }

  function pruneRetries() {
    const live = new Set(rowsRef.current.map((row) => row.id));
    for (const id of [...pausedIds.current]) {
      if (!live.has(id)) forgetRetry(id);
    }
    for (const id of [...offlineHeld.current]) {
      if (!live.has(id)) offlineHeld.current.delete(id);
    }
    for (const id of [...matchNotBefore.current.keys()]) {
      if (!live.has(id)) matchNotBefore.current.delete(id);
    }
    for (const id of [...analysisWait.current.keys()]) {
      if (!live.has(id)) analysisWait.current.delete(id);
    }
  }

  function pausedLine(): string {
    for (const reasons of pauseReason.current.values()) {
      if (reasons.has('lookup')) return PRO_COPY.libraryRetryPaused;
    }
    return PRO_COPY.libraryRetryAnalysis;
  }

  function publishAttention() {
    pruneRetries();
    const now = Date.now();
    const next = new Map<string, RowAttention>();
    for (const id of pausedIds.current) next.set(id, 'paused');
    const markRetry = (id: string) => {
      if (genreQueued.current.has(id)) return;
      if (!next.has(id)) next.set(id, 'retrying');
    };
    for (const [id, at] of matchNotBefore.current) {
      if (at > now) markRetry(id);
    }
    for (const [id, at] of analysisWait.current) {
      if (at > now) markRetry(id);
    }
    for (const id of genreCooling.current) markRetry(id);
    for (const id of offlineHeld.current) markRetry(id);
    const matchingId = activeMatch.current;
    if (matchingId) next.set(matchingId, 'checking');
    const measuringId = activeMeasure.current;
    if (measuringId && !next.has(measuringId)) {
      const tries = measureTries.current.get(measuringId) ?? 0;
      next.set(measuringId, tries > 0 ? 'retrying' : 'checking');
    }
    setRowAttention((current) => (sameAttention(current, next) ? current : next));
    const waiting =
      [...matchNotBefore.current.entries()].some(([id, at]) => at > now && !genreQueued.current.has(id)) ||
      [...analysisWait.current.values()].some((at) => at > now) ||
      genreCooling.current.size > 0 ||
      offlineHeld.current.size > 0 ||
      (measuringId !== null && (measureTries.current.get(measuringId) ?? 0) > 0);
    const link = crateLinkNote({
      offline: !browserOnline(),
      paused: pausedIds.current.size > 0,
      busy: now < catalogBusyUntil.current,
      waiting,
    });
    const text = link === 'paused' ? pausedLine() : link ? LINK_COPY[link] : null;
    setLinkNote((current) => (current === text ? current : text));
  }

  function holdOffline(ids: readonly string[]) {
    for (const id of ids) offlineHeld.current.add(id);
    for (const id of matchNotBefore.current.keys()) offlineHeld.current.add(id);
    if (matchRetryTimer.current !== null) {
      window.clearTimeout(matchRetryTimer.current);
      matchRetryTimer.current = null;
    }
    publishAttention();
  }

  function armAnalysisRetry() {
    if (analysisTimer.current !== null) {
      window.clearTimeout(analysisTimer.current);
      analysisTimer.current = null;
    }
    let soonest = Infinity;
    for (const at of analysisWait.current.values()) {
      if (at < soonest) soonest = at;
    }
    if (!Number.isFinite(soonest)) return;
    analysisTimer.current = window.setTimeout(() => {
      analysisTimer.current = null;
      releaseDueAnalysis();
      if (analysisWait.current.size > 0) armAnalysisRetry();
    }, Math.max(0, soonest - Date.now()));
  }

  function releaseDueAnalysis() {
    const now = Date.now();
    const due: string[] = [];
    for (const [id, at] of analysisWait.current) {
      if (at <= now) {
        analysisWait.current.delete(id);
        due.push(id);
      }
    }
    const again: LibraryTrack[] = [];
    let openWave = false;
    for (const id of due) {
      const row = rowsRef.current.find((item) => item.id === id);
      if (!row || stops.current.has(id)) continue;
      if (row.bands && !row.failed) again.push(row);
      else {
        failedWaves.current.delete(id);
        openWave = true;
      }
    }
    if (openWave) scheduleAnalysisRef.current();
    for (const row of again) void remeasure(row);
    if (due.length > 0) publishAttention();
  }

  function noteAnalysisMiss(id: string) {
    if (stops.current.has(id)) {
      stopAnalysing(id, true);
      return;
    }
    const tries = (waveTries.current.get(id) ?? 0) + 1;
    waveTries.current.set(id, tries);
    failedWaves.current.add(id);
    const wait = analysisRetryDelay(tries);
    if (wait === null) {
      analysisWait.current.delete(id);
      pauseRow(id, 'wave');
      stopAnalysing(id, true);
    } else {
      analysisWait.current.set(id, Date.now() + wait);
      clearPause(id, 'wave');
      setRows((current) => {
        const next = current.map((row) =>
          row.id === id ? { ...row, analysing: true, scanning: false, skeleton: false, failed: false } : row,
        );
        rowsRef.current = next;
        return next;
      });
      armAnalysisRetry();
    }
    publishAttention();
  }

  function noteMeasureMiss(id: string) {
    if (stops.current.has(id)) return;
    const tries = (measureTries.current.get(id) ?? 0) + 1;
    measureTries.current.set(id, tries);
    const wait = analysisRetryDelay(tries);
    if (wait === null) {
      analysisWait.current.delete(id);
      pauseRow(id, 'measure');
    } else {
      analysisWait.current.set(id, Date.now() + wait);
      clearPause(id, 'measure');
      armAnalysisRetry();
    }
    publishAttention();
  }

  async function readTempo(audio: AudioBuffer, id: string, alive: () => boolean) {
    const latest = rowsRef.current.find((row) => row.id === id);
    if (!latest || !alive() || stops.current.has(id)) return;
    const needsBpm = !latest.fields.bpm.trim();
    const needsKey = !latest.fields.key.trim();
    if (!needsBpm && !needsKey) {
      measureTries.current.delete(id);
      clearPause(id, 'measure');
      if (!latest.measureSettled) {
        setRows((current) => current.map((row) => (row.id === id ? { ...row, measureSettled: true } : row)));
      }
      publishAttention();
      return;
    }
    activeMeasure.current = id;
    publishAttention();
    let bpm = '';
    let key = '';
    let missed = false;
    try {
      if (needsBpm && alive()) {
        try {
          bpm = (await detectBpm(audio, 12000)).bpm;
        } catch (error) {
          const message = error instanceof Error ? error.message : '';
          if (!isTonalMiss(message)) missed = true;
        }
      }
      if (needsKey && alive() && !stops.current.has(id)) {
        try {
          key = (await detectKey(audio, 12000)).camelot;
        } catch (error) {
          const message = error instanceof Error ? error.message : '';
          if (!isTonalMiss(message)) missed = true;
        }
      }
    } finally {
      if (activeMeasure.current === id) activeMeasure.current = null;
    }
    if (!alive() || stops.current.has(id)) {
      publishAttention();
      return;
    }
    if (missed) {
      if (bpm || key) {
        setRows((current) => {
          const next = current.map((row) => {
            if (row.id !== id) return row;
            const fields = { ...row.fields };
            const cleaned = { ...row.cleaned };
            if (!fields.bpm.trim() && bpm) {
              fields.bpm = bpm;
              cleaned.bpm = bpm;
            }
            if (!fields.key.trim() && key) {
              fields.key = key;
              cleaned.key = key;
            }
            return { ...row, fields, cleaned };
          });
          rowsRef.current = next;
          return next;
        });
      }
      noteMeasureMiss(id);
      return;
    }
    setRows((current) => {
      const next = current.map((row) => {
        if (row.id !== id) return row;
        const fields = { ...row.fields };
        const cleaned = { ...row.cleaned };
        if (!fields.bpm.trim() && bpm) {
          fields.bpm = bpm;
          cleaned.bpm = bpm;
        }
        if (!fields.key.trim() && key) {
          fields.key = key;
          cleaned.key = key;
        }
        return { ...row, fields, cleaned, measureSettled: true };
      });
      rowsRef.current = next;
      return next;
    });
    measureTries.current.delete(id);
    analysisWait.current.delete(id);
    clearPause(id, 'measure');
    publishAttention();
  }

  async function remeasure(row: LibraryTrack) {
    if (measuringIds.current.has(row.id) || stops.current.has(row.id)) return;
    const source = trackAudio(row);
    if (!source) return;
    measuringIds.current.add(row.id);
    try {
      const bytes = await withTimeout(source.arrayBuffer(), 20000, `${row.sourceName} could not be read.`);
      const audio = await readWaveAudio(bytes);
      if (!audio) {
        noteAnalysisMiss(row.id);
        return;
      }
      await readTempo(audio, row.id, () => !stops.current.has(row.id));
    } catch {
      noteMeasureMiss(row.id);
    } finally {
      measuringIds.current.delete(row.id);
    }
  }

  function noteThrownMatch(id: string) {
    if (!browserOnline()) {
      holdOffline([id]);
      return;
    }
    if (matchNotBefore.current.has(id) || pauseReason.current.get(id)?.has('lookup')) {
      publishAttention();
      return;
    }
    const failures = (matchAttempts.current.get(id) ?? 0) + 1;
    matchAttempts.current.set(id, failures);
    const wait = matchRetryDelay(failures);
    if (wait !== null) {
      matchNotBefore.current.set(id, Date.now() + wait);
      clearPause(id, 'lookup');
      armMatchRetry();
    } else {
      matchNotBefore.current.delete(id);
      pauseRow(id, 'lookup');
    }
    publishAttention();
  }

  function resumeNetwork() {
    if (!browserOnline()) {
      if (matchRetryTimer.current !== null) {
        window.clearTimeout(matchRetryTimer.current);
        matchRetryTimer.current = null;
      }
      publishAttention();
      return;
    }
    offlineHeld.current.clear();
    matchNotBefore.current.clear();
    if (matchRetryTimer.current !== null) {
      window.clearTimeout(matchRetryTimer.current);
      matchRetryTimer.current = null;
    }
    for (const id of analysisWait.current.keys()) analysisWait.current.set(id, Date.now());
    if (analysisTimer.current !== null) {
      window.clearTimeout(analysisTimer.current);
      analysisTimer.current = null;
    }
    releaseDueAnalysis();
    publishAttention();
    scheduleMatchRef.current();
    scheduleArtRef.current();
  }

  function clearMatchRetries() {
    matchAttempts.current.clear();
    blankPasses.current.clear();
    matchNotBefore.current.clear();
    pausedIds.current.clear();
    pauseReason.current.clear();
    readFailed.current.clear();
    analysisWait.current.clear();
    waveTries.current.clear();
    measureTries.current.clear();
    offlineHeld.current.clear();
    genreQueued.current.clear();
    genrePasses.current.clear();
    activeMatch.current = null;
    activeMeasure.current = null;
    catalogBusyUntil.current = 0;
    if (matchRetryTimer.current !== null) {
      window.clearTimeout(matchRetryTimer.current);
      matchRetryTimer.current = null;
    }
    if (analysisTimer.current !== null) {
      window.clearTimeout(analysisTimer.current);
      analysisTimer.current = null;
    }
    publishAttention();
  }

  function armMatchRetry() {
    if (matchRetryTimer.current !== null) {
      window.clearTimeout(matchRetryTimer.current);
      matchRetryTimer.current = null;
    }
    let soonest = Infinity;
    for (const at of matchNotBefore.current.values()) {
      if (at < soonest) soonest = at;
    }
    if (!Number.isFinite(soonest)) return;
    const delay = matchingRef.current ? Math.max(1000, soonest - Date.now()) : Math.max(0, soonest - Date.now());
    matchRetryTimer.current = window.setTimeout(() => {
      matchRetryTimer.current = null;
      if (matchingRef.current) {
        armMatchRetry();
        return;
      }
      const now = Date.now();
      for (const [id, at] of matchNotBefore.current) {
        if (at <= now) matchNotBefore.current.delete(id);
      }
      scheduleMatchRef.current();
      publishAttention();
      if (matchNotBefore.current.size > 0) armMatchRetry();
    }, delay);
  }

  function dropQueue() {
    queueRef.current = [];
    wantMore.current = false;
    run.current += 1;
    matchGen.current += 1;
    matchQueued.current.clear();
    clearMatchRetries();
    matchingRef.current = false;
    matchJobRef.current = null;
    setMatchJob(null);
    setMatching(false);
    setQueued(0);
    setReading(false);
  }

  function publishMatchJob(job: { done: number; total: number } | null) {
    const prev = matchJobRef.current;
    if (job === prev) return;
    if (job && prev && job.done === prev.done && job.total === prev.total) return;
    matchJobRef.current = job;
    setMatchJob(job);
  }

  /** Editable rows still waiting for the automatic name pass, plus files not read yet. */
  function matchScopeCounts(): { done: number; total: number; pending: LibraryTrack[] } {
    const limit = proRef.current ? rowsRef.current.length : Math.min(rowsRef.current.length, FREE_LIBRARY_LIMIT);
    const pending: LibraryTrack[] = [];
    let done = 0;
    let waiting = 0;
    let filled = 0;
    for (let index = 0; index < limit; index += 1) {
      const row = rowsRef.current[index];
      if (!row) continue;
      if (row.skeleton) {
        waiting += 1;
        continue;
      }
      filled += 1;
      if (pauseReason.current.get(row.id)?.has('lookup')) continue;
      if (offlineHeld.current.has(row.id)) {
        waiting += 1;
        continue;
      }
      if (Date.now() < (matchNotBefore.current.get(row.id) ?? 0)) {
        waiting += 1;
        continue;
      }
      const nameHeld = Date.now() < albumHold.current;
      const genreHeld = Date.now() < genreHold.current;
      const wantName = trackNeedsNameMatch(row);
      const wantAlbum = !row.lookupSettled && !row.fields.album.trim() && !albumAsked.current.has(row.id);
      const wantGenre =
        trackNeedsGenre(row) && !genreDone.current.has(row.id) && !genreCooling.current.has(row.id);
      if ((wantName && !nameHeld) || (wantGenre && !genreHeld) || (wantAlbum && !nameHeld)) {
        if (!matchQueued.current.has(row.id)) pending.push(row);
        continue;
      }
      if (wantName || wantAlbum || (trackNeedsGenre(row) && !genreDone.current.has(row.id))) {
        waiting += 1;
        continue;
      }
      done += 1;
    }
    const room = proRef.current ? queueRef.current.length : Math.max(0, FREE_LIBRARY_LIMIT - filled);
    const incoming = Math.min(queueRef.current.length, room);
    return {
      done,
      total: done + pending.length + matchQueued.current.size + waiting + incoming,
      pending,
    };
  }

  function publishMatchProgress(running: boolean) {
    const counts = matchScopeCounts();
    if (counts.total === 0) {
      publishMatchJob(null);
      setMatching(false);
      return;
    }
    publishMatchJob({ done: counts.done, total: counts.total });
    setMatching(running || counts.done < counts.total);
  }

  function armAlbumRetry() {
    if (albumRetry.current !== null) return;
    const wait = Math.max(0, albumHold.current - Date.now());
    albumRetry.current = window.setTimeout(() => {
      albumRetry.current = null;
      if (Date.now() < albumHold.current) {
        armAlbumRetry();
        return;
      }
      genreCooling.current.clear();
      scheduleMatchRef.current();
      publishAttention();
    }, wait);
  }

  function noteAlbumAttempt(id: string, missed: boolean): boolean {
    if (!missed) {
      albumTries.current.delete(id);
      return true;
    }
    // A busy lookup must not lock the download-folder name in place.
    const tries = (albumTries.current.get(id) ?? 0) + 1;
    albumTries.current.set(id, tries);
    albumHold.current = Date.now() + (tries >= 6 ? 120000 : 60000);
    armAlbumRetry();
    return false;
  }

  /** Discogs runs first. A dropped lookup retries on its own. A 429 leaves that row for later and keeps searching the rest. */
  function scheduleMatchNames() {
    if (!hydratedRef.current || kindRef.current !== 'files') return;
    if (draining.current) return;
    if (!browserOnline()) {
      const held = matchScopeCounts();
      holdOffline([...held.pending.map((row) => row.id), ...matchNotBefore.current.keys()]);
      if (!matchingRef.current) publishMatchProgress(false);
      return;
    }
    offlineHeld.current.clear();
    if (matchingRef.current) return;
    const { pending } = matchScopeCounts();
    if (pending.length === 0) {
      publishMatchProgress(false);
      return;
    }
    const generation = matchGen.current;
    pending.forEach((row) => matchQueued.current.add(row.id));
    matchingRef.current = true;
    publishMatchProgress(true);
    const job = matchChain.current.then(async () => {
      try {
        const shared = crateAlbumKeys(rowsRef.current);
        let halted = false;
        const stopCrate = () => {
          halted = true;
          holdOffline(pending.map((row) => row.id));
        };
        const matchOne = async (track: LibraryTrack) => {
          if (halted || matchGen.current !== generation) {
            halted = true;
            return;
          }
          if (!browserOnline()) {
            stopCrate();
            return;
          }
          try {
          const latest = rowsRef.current.find((row) => row.id === track.id);
          matchQueued.current.delete(track.id);
          const needsName = Boolean(latest && trackNeedsNameMatch(latest) && Date.now() >= albumHold.current);
          const needsAlbum = Boolean(
            latest &&
              !latest.lookupSettled &&
              !latest.fields.album.trim() &&
              !albumAsked.current.has(latest.id) &&
              Date.now() >= albumHold.current,
          );
          const needsGenre = Boolean(
            latest &&
              trackNeedsGenre(latest) &&
              !genreDone.current.has(latest.id) &&
              !genreCooling.current.has(latest.id) &&
              Date.now() >= genreHold.current,
          );
          if (!latest || (!needsName && !needsGenre && !needsAlbum)) {
            publishMatchProgress(true);
            return;
          }
          let current = latest;
          if (!browserOnline()) {
            stopCrate();
            return;
          }
          activeMatch.current = current.id;
          publishAttention();
          let decision: NameDecision & { cover: string };
          try {
            const quiet = Date.now() < discogsQuietUntil.current;
            decision = await resolveDiscogsTrack(matchInput(current, shared), quiet ? { skipDiscogs: true } : {});
          } catch {
            decision = lookupMiss(current);
          } finally {
            if (activeMatch.current === current.id) activeMatch.current = null;
          }
          if (matchGen.current !== generation) {
            halted = true;
            return;
          }
          if (!browserOnline()) {
            stopCrate();
            return;
          }
          current = rowsRef.current.find((row) => row.id === track.id) ?? current;
          const discogsFailed = Boolean(decision.lookupFailed || decision.genreLookupFailed);
          const discogsBusy = decision.discogsBusy === true;
          const transportFailed = discogsFailed && !discogsBusy;
          const failures = transportFailed ? (matchAttempts.current.get(current.id) ?? 0) + 1 : 0;
          if (transportFailed) matchAttempts.current.set(current.id, failures);
          else matchAttempts.current.delete(current.id);
          const retryDelay = transportFailed ? matchRetryDelay(failures) : null;
          const transportRetry = retryDelay !== null;
          const transportGaveUp = transportFailed && retryDelay === null;
          const discogsEmpty = decision.discogsEmpty === true;
          const hear = needsGenre && takeHear(current.id);
          const heard = needsGenre
            ? await resolveRowGenre(
                await bytesForGenreModel(current, hear),
                decision.genre ?? '',
                discogsFailed,
                undefined,
                discogsEmpty,
              )
            : { genre: decision.genre ?? '', genreFailed: discogsFailed, fromListener: false };
          if (matchGen.current !== generation) {
            halted = true;
            return;
          }
          current = rowsRef.current.find((row) => row.id === track.id) ?? current;
          const foundGenre = !heard.genreFailed && heard.genre ? heard.genre : '';
          const heardFromListener = heard.fromListener === true && foundGenre !== '';
          const heardSpecific = genreIsSpecific(foundGenre) || heardFromListener;
          let next = current;
          // A broad catalog label stays blank while a style is still owed.
          // A listener match is a dropdown genre and closes the cell.
          if (foundGenre && (heardFromListener || decision.stylePending !== true || heardSpecific) && trackNeedsGenre(next) && foundGenre !== next.fields.genre) {
            const settled = !trackNeedsGenre({
              ...next,
              failed: false,
              skeleton: false,
              fields: { ...next.fields, genre: foundGenre },
            });
            next = withGenre(next, foundGenre, settled);
          }
          // A busy Discogs answer quiets the rest of this pass. This row waits, then asks again.
          if (discogsBusy) {
            discogsQuietUntil.current = Math.max(discogsQuietUntil.current, Date.now() + DISCOGS_QUIET_MS);
          }
          const discogsUnavailable = discogsBusy || Date.now() < discogsQuietUntil.current;
          const pendingStyle = decision.stylePending === true && !heardSpecific;
          const quietLeft = discogsQuietUntil.current - Date.now();
          const styleWait = pendingStyle ? (discogsUnavailable ? Math.max(quietLeft, 1000) : 2000) : null;
          const sequenced = acceptSequencedGenre(next.fields.genre, decision.catalogSettled === true) && !pendingStyle;
          let later: number | null = null;
          if (!sequenced && !pendingStyle && !discogsUnavailable && !transportRetry && !transportGaveUp && trackNeedsGenre(next)) {
            const passes = (blankPasses.current.get(next.id) ?? 0) + 1;
            blankPasses.current.set(next.id, passes);
            later = blankFillDelay(passes);
          } else if (!trackNeedsGenre(next) || discogsUnavailable || pendingStyle) {
            blankPasses.current.delete(next.id);
          }
          const wait = matchWaitAfterLookup(transportRetry ? retryDelay : null, discogsUnavailable, later, styleWait);
          if (wait !== null) {
            matchNotBefore.current.set(next.id, Date.now() + wait);
            clearPause(next.id, 'lookup');
            armMatchRetry();
          } else matchNotBefore.current.delete(next.id);
          if (!trackNeedsGenre(next) || heardFromListener) {
            genreDone.current.add(next.id);
            clearPause(next.id, 'lookup');
          }
          if (needsName && !transportRetry) {
            const nameMissed = discogsBusy && (decision.lookupFailed || decision.albumLookupFailed === true);
            const albumDone = noteAlbumAttempt(current.id, nameMissed);
            if (trackNeedsNameMatch(current)) {
              next = withMatchedName(next, { ...decision, genre: next.fields.genre }, albumDone);
            }
          }
          if (!discogsFailed && decision.album && decision.album !== next.fields.album) {
            next = {
              ...next,
              fields: { ...next.fields, album: decision.album },
              cleaned: { ...next.cleaned, album: decision.album },
            };
          }
          if (!discogsFailed) {
            const picture = decision.cover ? await usableCover(decision.cover) : '';
            next = { ...withCover(next, picture), coverChecked: true };
            rememberArtwork(artworkLookupKey(current.id, next.fields.artist, next.fields.title));
          }
          if ((acceptCatalogGenre(next.fields.genre, discogsUnavailable) || sequenced) && !pendingStyle && !transportRetry) {
            const namesDone = !trackNeedsNameMatch(next);
            next = { ...next, genreMatched: true, lookupSettled: namesDone ? true : next.lookupSettled === true };
            genreDone.current.add(next.id);
            clearPause(next.id, 'lookup');
          } else if (discogsUnavailable && !transportRetry && wait === null && trackNeedsGenre(next)) {
            pauseRow(next.id, 'lookup');
          }
          next = settleFinishedLookup(next, wait !== null);
          if (!transportRetry && !(discogsFailed && discogsBusy) && (needsAlbum || needsName)) albumAsked.current.add(current.id);
          if (wait === null && !discogsUnavailable) {
            const stillOpen = trackNeedsGenre(next) || (needsName && trackNeedsNameMatch(next));
            if (stillOpen) pauseRow(next.id, 'lookup');
            else clearPause(next.id, 'lookup');
          }
          if (next !== current) {
            setRows(rowsRef.current.map((row) => (row.id === next.id ? next : row)));
          }
          publishMatchProgress(true);
          publishAttention();
          } catch {
            if (!browserOnline()) {
              stopCrate();
              return;
            }
            noteThrownMatch(track.id);
          }
        };
        const genreStillOpen = (id: string) => {
          const row = rowsRef.current.find((item) => item.id === id);
          return Boolean(row && trackNeedsGenre(row) && !genreDone.current.has(id));
        };
        /**
         * Another listen for this row before the next track starts.
         * A failed listener is tried again. A real answer that is not a specific genre stops here.
         */
        const hearOpenGenre = async (id: string): Promise<'filled' | 'again' | 'done'> => {
          const row = rowsRef.current.find((item) => item.id === id);
          if (!row || !genreStillOpen(id)) return 'filled';
          hearAfter.current.delete(id);
          matchNotBefore.current.delete(id);
          genreCooling.current.delete(id);
          clearPause(id, 'lookup');
          genreQueued.current.add(id);
          activeMatch.current = id;
          publishAttention();
          try {
            const bytes = await bytesForGenreModel(row, true);
            if (!bytes || bytes.byteLength === 0) return 'again';
            const heard = await lookupAudioGenre(bytes);
            if (heard.lookupFailed || heard.unavailable) return 'again';
            const genre = heard.genre.trim();
            if (!genre) return 'done';
            const latest = rowsRef.current.find((item) => item.id === id) ?? row;
            const next = withGenre(latest, genre, true);
            genreDone.current.add(id);
            genreQueued.current.delete(id);
            genrePasses.current.delete(id);
            clearPause(id, 'lookup');
            matchNotBefore.current.delete(id);
            setRows(rowsRef.current.map((item) => (item.id === id ? next : item)));
            return 'filled';
          } catch {
            return 'again';
          } finally {
            if (activeMatch.current === id) activeMatch.current = null;
            publishAttention();
          }
        };
        let index = 0;
        while (index < pending.length && !halted && matchGen.current === generation) {
          if (!browserOnline()) {
            stopCrate();
            break;
          }
          const track = pending[index];
          index += 1;
          if (!track) continue;
          await matchOne(track);
          let outcome: 'filled' | 'again' | 'done' = genreStillOpen(track.id) ? 'again' : 'filled';
          let extra = 0;
          while (extra < 2 && outcome === 'again' && !halted && matchGen.current === generation) {
            extra += 1;
            outcome = await hearOpenGenre(track.id);
          }
          if (!genreStillOpen(track.id)) {
            genreQueued.current.delete(track.id);
            genrePasses.current.delete(track.id);
            continue;
          }
          if (outcome === 'again') {
            const passes = (genrePasses.current.get(track.id) ?? 0) + 1;
            genrePasses.current.set(track.id, passes);
            if (passes >= MATCH_AUTO_LIMIT) {
              genreQueued.current.delete(track.id);
              matchNotBefore.current.delete(track.id);
              pauseRow(track.id, 'lookup');
              publishAttention();
              continue;
            }
            hearAfter.current.delete(track.id);
          } else {
            hearAfter.current.set(track.id, Date.now() + HEAR_AGAIN_MS);
          }
          const quietLeft = discogsQuietUntil.current - Date.now();
          const wait = outcome === 'done' && quietLeft > 0 ? Math.max(GENRE_RETRY_MS, quietLeft) : GENRE_RETRY_MS;
          matchNotBefore.current.set(track.id, Date.now() + wait);
          genreQueued.current.add(track.id);
          genreCooling.current.delete(track.id);
          clearPause(track.id, 'lookup');
          armMatchRetry();
          publishAttention();
        }
      } finally {
        pending.forEach((row) => matchQueued.current.delete(row.id));
        if (activeMatch.current && pending.some((row) => row.id === activeMatch.current)) activeMatch.current = null;
        if (matchGen.current === generation) {
          matchingRef.current = false;
          publishMatchProgress(false);
          publishAttention();
        }
      }
    });
    matchChain.current = job.then(
      () => undefined,
      () => undefined,
    );
    void matchChain.current.then(() => {
      if (matchGen.current === generation && browserOnline()) scheduleMatchRef.current();
    });
  }

  async function ingestBatch(batch: File[], id: number, options?: { analyze?: boolean; note?: boolean }): Promise<boolean> {
    const analyze = options?.analyze !== false;
    const announce = options?.note !== false;
    const slots = batch.map((file, index) => blankTrack(file.name, Math.min(index, 8) * 30));
    if (run.current !== id) return false;
    publishRows([...rowsRef.current.map(cloneTrack), ...slots]);
    for (let index = 0; index < slots.length; index += 1) {
      const slot = slots[index];
      const file = batch[index];
      if (!slot || !file) continue;
      publishRows(rowsRef.current.map((row) => ({ ...row, scanning: row.id === slot.id })));
      let result: LibraryTrack | string;
      try {
        result = await withTimeout(readLibraryFile(file), 20000, `${file.name} took too long to read.`);
      } catch (error) {
        result = error instanceof Error ? error.message : `${file.name} could not be read.`;
      }
      if (run.current !== id) return false;
      if (stops.current.has(slot.id)) {
        const stopped = typeof result === 'string'
          ? failedTrack(file.name, slot.id, file)
          : {
              ...result,
              id: slot.id,
              skeleton: false,
              scanning: false,
              analysing: false,
              failed: true,
              enterDelay: slot.enterDelay,
            };
        if (typeof result === 'string') {
          if (result !== 'skip') errorNotesRef.current.push(result);
        } else addedRef.current += 1;
        publishRows(rowsRef.current.map((row) => (row.id === slot.id ? stopped : row)));
        continue;
      }
      if (result === 'skip' || typeof result === 'string') {
        if (result === 'skip') skippedRef.current += 1;
        else errorNotesRef.current.push(result);
        publishRows(
          result === 'skip'
            ? rowsRef.current.filter((row) => row.id !== slot.id)
            : rowsRef.current.map((row) => (row.id === slot.id ? failedTrack(file.name, slot.id, file) : row)),
        );
        if (result !== 'skip') {
          readFailed.current.add(slot.id);
          pauseRow(slot.id, 'read');
          publishAttention();
        }
        continue;
      }
      const live: LibraryTrack = {
        ...result,
        id: slot.id,
        skeleton: false,
        scanning: analyze,
        analysing: analyze,
        enterDelay: slot.enterDelay,
      };
      rememberFileCover(slot.id, result.coverUrl);
      publishRows(rowsRef.current.map((row) => (row.id === slot.id ? live : { ...row, scanning: false })));
      if (analyze) {
        await scheduleEnrich([live], () => run.current === id);
        if (run.current !== id) return false;
        publishRows(rowsRef.current.map((row) => ({ ...row, scanning: false, skeleton: row.id === slot.id ? false : row.skeleton })));
      }
      addedRef.current += 1;
    }
    if (run.current !== id) return false;
    if (rowsRef.current.length === 0 && queueRef.current.length === 0) {
      kindRef.current = 'empty';
      setKind('empty');
    }
    if (announce) publishNote();
    return true;
  }

  /** Read every file still waiting behind the 40-track page, without waiting for tempo analysis. */
  async function readRemainingQueue(): Promise<boolean> {
    wantMore.current = false;
    const id = run.current;
    while (draining.current && run.current === id) {
      await new Promise((resolve) => window.setTimeout(resolve, 40));
    }
    if (run.current !== id) return false;
    const total = rowsRef.current.length + queueRef.current.length;
    while (run.current === id && queueRef.current.length > 0) {
      const done = total - queueRef.current.length;
      setNote(`Reading tracks, ${done} of ${total}.`);
      const batch = queueRef.current.splice(0, LIBRARY_PAGE);
      setQueued(queueRef.current.length);
      const ok = await ingestBatch(batch, id, { analyze: false, note: false });
      if (!ok) return false;
    }
    const finished = run.current === id;
    if (finished) schedulePendingAnalysis();
    return finished;
  }

  async function ensureDrain() {
    if (draining.current) return;
    draining.current = true;
    const id = run.current;
    setReading(true);
    try {
      let guard = 0;
      while (run.current === id && wantMore.current && guard < 10000) {
        guard += 1;
        const room = Math.max(0, PLAYLIST_LIMIT - rowsRef.current.length);
        const take = Math.min(libraryPageTake(rowsRef.current.length, queueRef.current.length, proRef.current), room);
        if (take <= 0) {
          wantMore.current = false;
          break;
        }
        wantMore.current = false;
        const before = rowsRef.current.length;
        const batch = queueRef.current.splice(0, take);
        setQueued(queueRef.current.length);
        const keepGoing = await ingestBatch(batch, id, { analyze: false, note: false });
        if (!keepGoing) return;
        const roomLeft = libraryPageTake(rowsRef.current.length, queueRef.current.length, proRef.current);
        const fillPeek = !proRef.current && rowsRef.current.length < FREE_LIBRARY_LIMIT + FREE_LOCK_PEEK;
        const underCap = rowsRef.current.length < PLAYLIST_LIMIT;
        if (roomLeft > 0 && underCap && (proRef.current || rowsRef.current.length === before || fillPeek)) wantMore.current = true;
      }
    } finally {
      draining.current = false;
      if (wantMore.current && libraryPageTake(rowsRef.current.length, queueRef.current.length, proRef.current) > 0) {
        void ensureDrain();
      } else if (run.current === id) {
        publishNote();
        setReading(false);
        schedulePendingAnalysis();
        scheduleMatchRef.current();
      }
    }
  }

  function onLoadMore() {
    if (libraryPageTake(rowsRef.current.length, queueRef.current.length, proRef.current) <= 0) return;
    wantMore.current = true;
    void ensureDrain();
  }

  function onVisibleIds(ids: string[]) {
    if (draining.current || ids.length === 0) return;
    const key = ids.join('\n');
    if (key === visibleKey.current) return;
    visibleKey.current = key;
    schedulePendingAnalysis();
  }

  async function addFiles(files: File[]) {
    if (files.length === 0) return;
    const replacing = kindRef.current !== 'files';
    const already = replacing ? 0 : rowsRef.current.length + queueRef.current.length;
    const { accepted, omitted } = capPlaylist(files, already);
    if (accepted.length === 0) {
      if (omitted > 0) {
        setNote(`A playlist holds ${PLAYLIST_LIMIT} tracks. ${omitted} ${omitted === 1 ? 'file was' : 'files were'} left out.`);
      }
      return;
    }
    run.current += 1;
    remember();
    workspace.markDirty();
    skippedRef.current = 0;
    errorNotesRef.current = [];
    addedRef.current = 0;
    if (omitted > 0) {
      errorNotesRef.current.push(
        `A playlist holds ${PLAYLIST_LIMIT} tracks. ${omitted} ${omitted === 1 ? 'file was' : 'files were'} left out.`,
      );
    }
    if (replacing) {
      stopPreview();
      queueRef.current = [];
      kindRef.current = 'files';
      setKind('files');
      setSelected(new Set());
      matchGen.current += 1;
      matchQueued.current.clear();
      clearMatchRetries();
      matchingRef.current = false;
      matchJobRef.current = null;
      setMatchJob(null);
      setMatching(false);
      resetArtwork();
      rowsRef.current = [];
    }
    queueRef.current.push(...accepted);
    setQueued(queueRef.current.length);
    setNote(null);
    setFilter('all');
    const total = rowsRef.current.length + queueRef.current.length;
    // One explanation, on the add that crosses the free 50. A later add stays quiet.
    const pastFree = !proRef.current && already <= FREE_LIBRARY_LIMIT && total > FREE_LIBRARY_LIMIT;
    wantMore.current = true;
    await ensureDrain();
    if (pastFree) void askUpgrade(PRO_COPY.libraryOverflow);
  }

  useEffect(() => {
    addFilesRef.current = addFiles;
    enrichRef.current = enrich;
    ensureDrainRef.current = ensureDrain;
    scheduleAnalysisRef.current = schedulePendingAnalysis;
    scheduleArtRef.current = scheduleArtwork;
    scheduleMatchRef.current = scheduleMatchNames;
    publishAttentionRef.current = publishAttention;
    retryRowRef.current = retryRow;
    resumeNetworkRef.current = resumeNetwork;
    undoRef.current = undo;
    redoRef.current = redo;
  });

  useEffect(() => {
    if (!hydrated) return undefined;
    const queued = takeCrateFiles();
    if (queued.length > 0) void addFilesRef.current(queued);
    const stop = onCrateFiles(() => {
      const next = takeCrateFiles();
      if (next.length > 0) void addFilesRef.current(next);
    });
    return () => stop();
  }, [hydrated]);

  useEffect(() => {
    if (!hydrated || kind !== 'demo') return undefined;
    const id = ++demoGen.current;
    let cancelled = false;
    const alive = () => !cancelled && demoGen.current === id;
    void (async () => {
      const loaded = new Map<string, Pick<LibraryTrack, 'file' | 'remixFrame' | 'fallback' | 'coverUrl'>>();
      for (const track of DEMO_LIBRARY) {
        if (!alive()) return;
        try {
          const response = await fetch(track.href);
          if (!response.ok) continue;
          const bytes = await response.arrayBuffer();
          const file = new File([bytes], track.sourceName, { type: 'audio/mpeg' });
          const parsed = await readTrack(file, { filename: track.sourceName, duration: false });
          loaded.set(track.id, {
            file,
            remixFrame: parsed.remixFrame,
            fallback: parsed.fallback,
            coverUrl: parsed.coverUrl,
          });
        } catch {
          /* The row stays visible. The waveform waits for bytes. */
        }
      }
      if (!alive()) return;
      if (loaded.size === 0) {
        setNote(PRO_COPY.libraryUnread);
        return;
      }
      const merged = rowsRef.current.map((row) => {
        const next = loaded.get(row.id);
        if (!next || trackAudio(row)) return row;
        return { ...row, ...next, analysing: true };
      });
      publishRows(merged);
      await enrich(merged.filter((row) => trackAudio(row)), alive);
    })();
    return () => {
      cancelled = true;
    };
  }, [hydrated, kind, loadId]);

  useEffect(() => {
    if (!hydrated || kind === 'demo') return undefined;
    if (draining.current) return undefined;
    scheduleAnalysisRef.current();
    return undefined;
  }, [hydrated, kind]);

  useEffect(() => {
    if (!hydrated || kind !== 'files') return undefined;
    scheduleMatchRef.current();
    scheduleArtRef.current();
    return undefined;
  }, [hydrated, kind, rows, queued, pro.pro]);

  useEffect(() => () => {
    if (albumRetry.current !== null) window.clearTimeout(albumRetry.current);
    if (artRetry.current !== null) window.clearTimeout(artRetry.current);
    if (matchRetryTimer.current !== null) window.clearTimeout(matchRetryTimer.current);
    if (analysisTimer.current !== null) window.clearTimeout(analysisTimer.current);
  }, []);

  useEffect(() => {
    if (!hydrated || !pro.pro) return undefined;
    if (libraryPageTake(rowsRef.current.length, queueRef.current.length, true) <= 0) {
      scheduleAnalysisRef.current();
      return undefined;
    }
    wantMore.current = true;
    void ensureDrainRef.current();
    return undefined;
  }, [hydrated, pro.pro]);

  useEffect(() => {
    const onOffline = () => {
      if (matchRetryTimer.current !== null) {
        window.clearTimeout(matchRetryTimer.current);
        matchRetryTimer.current = null;
      }
      publishAttentionRef.current();
    };
    const onOnline = () => resumeNetworkRef.current();
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      resumeNetworkRef.current();
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    if (!browserOnline()) publishAttentionRef.current();
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return undefined;
    const timer = window.setTimeout(() => {
      void saveCrate(packCrate(kindRef.current, tokensRef.current, withoutSealedRows(rowsRef.current))).catch(() => undefined);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [hydrated, kind, tokens, rows]);

  useEffect(() => {
    return () => {
      if (deleteTimer.current !== null) window.clearTimeout(deleteTimer.current);
    };
  }, []);

  function rowLocked(id: string): boolean {
    if (proRef.current) return false;
    const index = rowsRef.current.findIndex((row) => row.id === id);
    return index >= FREE_LIBRARY_LIMIT;
  }

  function patch(id: string, key: keyof TrackFields, value: string) {
    const row = rowsRef.current.find((item) => item.id === id);
    if (!row || rowLocked(id) || row.fields[key] === value) return;
    const view = workspace.updateTrack(id, { [key]: value });
    if (view) rowsRef.current = view;
  }

  function commitTokens(next: LibraryToken[]) {
    workspace.setTokens(next, true);
    tokensRef.current = next;
  }

  function removeRow(id: string) {
    if (rowLocked(id)) return;
    stopPreview(id);
    remember();
    forgetRetry(id);
    const next = rowsRef.current.filter((row) => row.id !== id);
    rowsRef.current = next;
    setRows(next);
    setSelected((current) => {
      if (!current.has(id)) return current;
      const copy = new Set(current);
      copy.delete(id);
      return copy;
    });
    if (next.length === 0) {
      kindRef.current = 'empty';
      setKind('empty');
    }
    publishAttention();
  }

  function toggleRow(id: string) {
    if (rowLocked(id)) return;
    setSelected((current) => {
      const copy = new Set(current);
      if (copy.has(id)) copy.delete(id);
      else copy.add(id);
      return copy;
    });
  }

  function toggleAll() {
    const visible = rows.filter((row) => trackMatchesFilter(visibleLibraryStatus(row, patternReviewFields(tokens)), filter) && !rowLocked(row.id));
    const ids = visible.map((row) => row.id);
    const allOn = ids.length > 0 && ids.every((id) => selected.has(id));
    setSelected((current) => {
      const copy = new Set(current);
      if (allOn) ids.forEach((id) => copy.delete(id));
      else ids.forEach((id) => copy.add(id));
      return copy;
    });
  }

  function mapSelected(update: (row: LibraryTrack) => LibraryTrack) {
    const ids = selectedRef.current;
    if (ids.size === 0) return;
    const edits: { id: string; patch: Partial<TrackFields> }[] = [];
    for (const row of rowsRef.current) {
      if (!ids.has(row.id) || rowLocked(row.id)) continue;
      const updated = update(row);
      if (JSON.stringify(updated.fields) === JSON.stringify(row.fields)) continue;
      edits.push({ id: row.id, patch: updated.fields });
    }
    const view = workspace.updateTracks(edits);
    if (view) rowsRef.current = view;
  }

  function applyGenre(value: string) {
    const ids = selectedRef.current;
    const useAll = ids.size === 0;
    const edits = rowsRef.current
      .filter((row) => !row.skeleton && !rowLocked(row.id) && (useAll || ids.has(row.id)) && row.fields.genre !== value)
      .map((row) => ({ id: row.id, patch: { genre: value } }));
    const view = workspace.updateTracks(edits);
    if (view) rowsRef.current = view;
  }

  function resetRow(id: string) {
    const row = rowsRef.current.find((item) => item.id === id);
    if (!row || row.skeleton || rowLocked(id) || !libraryFieldsDiffer(row.fields, row.cleaned)) return;
    const view = workspace.updateTrack(id, { ...row.cleaned });
    if (view) rowsRef.current = view;
  }

  async function editRow(id: string) {
    if (rowLocked(id)) {
      void askUpgrade(PRO_COPY.libraryLimit);
      return;
    }
    const row = rowsRef.current.find((item) => item.id === id);
    if (!row || row.skeleton) return;
    const file = trackAudio(row);
    if (!file) {
      setNote(row.failed ? PRO_COPY.libraryFailed : 'This track is still loading.');
      return;
    }
    try {
      await saveCrate(packCrate(kindRef.current, tokensRef.current, rowsRef.current));
    } catch {
      /* The editor still opens with the copy held in this tab. */
    }
    workspace.openTrack(row.id);
    session?.openLibraryTrack({
      id: row.id,
      sourceName: row.sourceName,
      file,
      fields: { ...row.fields },
      original: { ...row.original },
      remixFrame: row.remixFrame,
      fallback: row.fallback,
    });
    navigate('/app');
  }

  function applyBpm() {
    const value = bpmDraft;
    mapSelected((row) => ({ ...row, fields: { ...row.fields, bpm: value } }));
  }

  async function matchNames() {
    if (matchingRef.current) return;
    albumHold.current = 0;
    const selectedIds = new Set(selectedRef.current);
    const openLoaded = rowsRef.current.filter((row) => !row.skeleton && !rowLocked(row.id));
    const selectedEntirePage =
      selectedIds.size > 0 && openLoaded.length > 0 && openLoaded.every((row) => selectedIds.has(row.id));
    const useAll = selectedIds.size === 0 || selectedEntirePage;
    const gen = matchGen.current + 1;
    matchGen.current = gen;
    matchingRef.current = true;
    setMatching(true);
    const counts: MatchCounts = { matched: 0, confirmed: 0, unsplit: 0, unchanged: 0, lookupFailed: false, genre: 0 };
    const edits: { id: string; patch: { artist?: string; title?: string; album?: string; genre?: string } }[] = [];
    try {
      if (useAll && proRef.current && queueRef.current.length > 0) {
        const loaded = await readRemainingQueue();
        if (!loaded || matchGen.current !== gen) return;
      }
      schedulePendingAnalysis();
      const targets = rowsRef.current.filter(
        (row) => !row.skeleton && !rowLocked(row.id) && (useAll || selectedIds.has(row.id)),
      );
      if (targets.length === 0) {
        setNote(PRO_COPY.libraryLimit);
        return;
      }
      publishMatchJob({ done: 0, total: targets.length });
      setNote(null);
      const shared = crateAlbumKeys(rowsRef.current);
      let skipDiscogs = Date.now() < discogsQuietUntil.current;
      const albumMissed = new Set<string>();
      const genreReady = new Set<string>();
      const covers = new Map<string, string>();
      for (let index = 0; index < targets.length; index += 1) {
        if (matchGen.current !== gen) return;
        const row = targets[index];
        if (!row) continue;
        if (!browserOnline()) {
          publishAttention();
          return;
        }
        let decision: NameDecision & { cover: string };
        try {
          decision = await resolveDiscogsTrack(matchInput(row, shared), skipDiscogs ? { skipDiscogs: true } : {});
        } catch {
          decision = lookupMiss(row);
        }
        if (decision.discogsBusy) {
          skipDiscogs = true;
          discogsQuietUntil.current = Math.max(discogsQuietUntil.current, Date.now() + DISCOGS_QUIET_MS);
        }
        if (matchGen.current !== gen) return;
        if (!browserOnline()) {
          publishAttention();
          return;
        }
        const discogsFailed = Boolean(decision.lookupFailed || decision.genreLookupFailed);
        const discogsEmpty = decision.discogsEmpty === true;
        const hear = takeHear(row.id);
        const heard = await resolveRowGenre(
          await bytesForGenreModel(row, hear),
          decision.genre ?? '',
          discogsFailed,
          undefined,
          discogsEmpty,
        );
        if (matchGen.current !== gen) return;
        const heardFromListener = heard.fromListener === true && !heard.genreFailed && Boolean(heard.genre);
        const heardSpecific = genreIsSpecific(!heard.genreFailed ? heard.genre : '') || heardFromListener;
        const genreLabel = (heardFromListener || !decision.stylePending || heardSpecific) && !heard.genreFailed && heard.genre && heard.genre !== row.fields.genre ? heard.genre : '';
        const cover = !discogsFailed && decision.cover ? await usableCover(decision.cover) : '';
        if (!discogsFailed) covers.set(row.id, cover);
        if (genreLabel || !discogsFailed) {
          setRows(
            rowsRef.current.map((item) => {
              if (item.id !== row.id) return item;
              const withLabel = genreLabel ? withGenre(item, genreLabel, true) : item;
              return discogsFailed ? withLabel : withCover(withLabel, cover);
            }),
          );
        }
        if ((!heard.genreFailed && !decision.stylePending) || heardSpecific) genreReady.add(row.id);
        if (decision.lookupFailed) counts.lookupFailed = true;
        if (decision.lookupFailed || decision.albumLookupFailed) albumMissed.add(row.id);
        if ((!decision.stylePending || heardSpecific) && (genreLabel || heardSpecific || genreSettled(decision))) genreReady.add(row.id);
        const patch: { artist?: string; title?: string; album?: string; genre?: string } = {};
        if (decision.outcome === 'unsplit') counts.unsplit += 1;
        else if (decision.outcome === 'unchanged') {
          counts.unchanged += 1;
          if (decision.album && decision.album !== row.fields.album) patch.album = decision.album;
        } else {
          counts.matched += 1;
          if (decision.outcome === 'confirmed') counts.confirmed += 1;
          if (decision.artist !== row.fields.artist) patch.artist = decision.artist;
          if (decision.title !== row.fields.title) patch.title = decision.title;
          if (decision.album && decision.album !== row.fields.album) patch.album = decision.album;
        }
        if (genreLabel) {
          patch.genre = genreLabel;
          counts.genre = (counts.genre ?? 0) + 1;
        }
        if (patch.artist || patch.title || patch.album || patch.genre) edits.push({ id: row.id, patch });
        publishMatchJob({ done: index + 1, total: targets.length });
      }
      if (matchGen.current !== gen) return;
      const live = new Set(rowsRef.current.map((row) => row.id));
      const patches = new Map(edits.filter((edit) => live.has(edit.id)).map((edit) => [edit.id, edit.patch]));
      const targetIds = new Set(targets.map((row) => row.id));
      const flagged = rowsRef.current.map((row) => {
        if (!targetIds.has(row.id)) return row;
        const albumDone = noteAlbumAttempt(row.id, albumMissed.has(row.id));
        const patch = patches.get(row.id);
        const base = covers.has(row.id) ? withCover(row, covers.get(row.id) ?? '') : row;
        if (covers.has(row.id)) {
          rememberArtwork(
            artworkLookupKey(row.id, patch?.artist ?? base.fields.artist, patch?.title ?? base.fields.title),
          );
        }
        const stillOpen = albumMissed.has(row.id) && !genreReady.has(row.id);
        const finished: LibraryTrack = {
          ...base,
          namesMatched: true,
          albumMatched: albumDone ? true : row.albumMatched === true,
          albumLookup: albumDone ? ALBUM_LOOKUP : (row.albumLookup ?? 0),
          genreMatched: genreReady.has(row.id) || row.genreMatched === true,
          coverChecked: covers.has(row.id) ? true : row.coverChecked === true,
          lookupSettled: stillOpen ? false : row.lookupSettled === true,
        };
        return settleFinishedLookup(finished, stillOpen);
      });
      if (flagged.some((row, index) => row !== rowsRef.current[index])) setRows(flagged);
      if (patches.size > 0) {
        remember();
        setRows(
          flagged.map((row) => {
            const patch = patches.get(row.id);
            if (!patch) return row;
            const fields = { ...row.fields, ...patch };
            return {
              ...row,
              fields,
              cleaned: {
                ...row.cleaned,
                artist: fields.artist,
                title: fields.title,
                album: fields.album,
                genre: fields.genre,
              },
            };
          }),
        );
      }
      setNote(matchSummary(counts));
    } finally {
      if (matchGen.current === gen) {
        matchingRef.current = false;
        setMatching(false);
        scheduleMatchRef.current();
      }
    }
  }

  function armDelete() {
    if (deleteArmed) {
      if (deleteTimer.current !== null) window.clearTimeout(deleteTimer.current);
      setDeleteArmed(false);
      const ids = selectedRef.current;
      if (ids.size === 0) return;
      ids.forEach((id) => {
        stopPreview(id);
        if (!rowLocked(id)) forgetRetry(id);
      });
      remember();
      const next = rowsRef.current.filter((row) => rowLocked(row.id) || !ids.has(row.id));
      rowsRef.current = next;
      setRows(next);
      setSelected(new Set());
      if (next.length === 0) {
        kindRef.current = 'empty';
        setKind('empty');
      }
      publishAttention();
      return;
    }
    setDeleteArmed(true);
    deleteTimer.current = window.setTimeout(() => setDeleteArmed(false), 3000);
  }

  function loadDemo() {
    stopPreview();
    resetArtwork();
    dropQueue();
    const next = workspace.loadDemo();
    unsealRows(next.map((row) => row.id));
    kindRef.current = 'demo';
    rowsRef.current = next;
    setFilter('all');
    setSelected(new Set());
    setNote(null);
    setLoadId((value) => value + 1);
  }

  async function rereadFailed(row: LibraryTrack) {
    const file = row.file;
    if (!file) return;
    const id = row.id;
    publishRows(
      rowsRef.current.map((item) =>
        item.id === id ? { ...item, failed: false, scanning: true, analysing: true, skeleton: false } : item,
      ),
    );
    let result: LibraryTrack | string;
    try {
      result = await withTimeout(readLibraryFile(file), 20000, `${file.name} took too long to read.`);
    } catch (error) {
      result = error instanceof Error ? error.message : `${file.name} could not be read.`;
    }
    if (typeof result === 'string') {
      if (result !== 'skip') {
        readFailed.current.add(id);
        pauseRow(id, 'read');
        publishRows(rowsRef.current.map((item) => (item.id === id ? failedTrack(file.name, id, file) : item)));
      }
      publishAttention();
      return;
    }
    readFailed.current.delete(id);
    clearPause(id, 'read');
    const live: LibraryTrack = {
      ...result,
      id,
      skeleton: false,
      scanning: false,
      analysing: true,
      failed: false,
      enterDelay: row.enterDelay,
    };
    rememberFileCover(id, result.coverUrl);
    publishRows(rowsRef.current.map((item) => (item.id === id ? live : item)));
    await scheduleEnrich([live], () => !stops.current.has(id));
    scheduleMatchRef.current();
    publishAttention();
  }

  function retryRow(id: string) {
    if (rowLocked(id) || kindRef.current === 'demo') return;
    const row = rowsRef.current.find((item) => item.id === id);
    if (!row) return;
    releaseRowRetry(id);
    publishAttention();
    if (readFailed.current.has(id) && row.file) {
      void rereadFailed(row);
      return;
    }
    const next = rowsRef.current.map((item) =>
      item.id === id
        ? {
            ...item,
            failed: false,
            analysing: Boolean(trackAudio(item) && (!item.bands || !item.fields.bpm.trim() || !item.fields.key.trim())),
            scanning: false,
            skeleton: false,
            lookupSettled: false,
            measureSettled: false,
            coverChecked: false,
          }
        : item,
    );
    publishRows(next);
    schedulePendingAnalysis();
    scheduleMatchRef.current();
    scheduleArtRef.current();
  }

  function stopRow(id: string) {
    stops.current.add(id);
    pausedIds.current.delete(id);
    pauseReason.current.delete(id);
    analysisWait.current.delete(id);
    matchNotBefore.current.delete(id);
    offlineHeld.current.delete(id);
    if (activeMatch.current === id) activeMatch.current = null;
    if (activeMeasure.current === id) activeMeasure.current = null;
    const next = rowsRef.current.map((row) =>
      row.id === id ? { ...row, skeleton: false, scanning: false, analysing: false, failed: true } : row,
    );
    publishRows(next);
    publishAttention();
    if (!draining.current && !next.some((row) => row.skeleton || row.scanning || row.analysing)) setReading(false);
  }

  function clearCrate() {
    if (rows.length === 0 && queueRef.current.length === 0 && kind === 'empty') return;
    setConfirmClear(true);
  }

  function commitClear() {
    stopPreview();
    const ids = [...rowsRef.current, ...rows].map((row) => row.id);
    if (session?.editorTrackId) ids.push(session.editorTrackId);
    const stamp = sealCrate(ids);
    matchGen.current += 1;
    matchingRef.current = false;
    setMatching(false);
    setConfirmClear(false);
    setMatchJob(null);
    resetArtwork();
    dropQueue();
    workspace.forgetHistory();
    kindRef.current = 'empty';
    rowsRef.current = [];
    setKind('empty');
    setRows([]);
    setSelected(new Set());
    setNote(null);
    void saveCrate(packCrate('empty', tokensRef.current, []), stamp).catch(() => undefined);
  }

  async function downloadZip() {
    if (rows.length === 0) return;
    if (!pro.pro) {
      void askUpgrade(PRO_COPY.libraryExport);
      return;
    }
    const ready = rows.flatMap((row) => {
      const name = renderLibraryFilename(tokens, row.fields);
      const file = trackAudio(row);
      return name && file ? [{ name, file, row }] : [];
    });
    const skipped = rows.length - ready.length;
    if (ready.length === 0) {
      setNote(skipped > 0 ? PRO_COPY.libraryLoading : 'Add a filename token before downloading.');
      return;
    }
    setZipping(true);
    try {
      const zip = openCrateZip();
      for (const entry of ready) {
        const written = writeTrack(await entry.file.arrayBuffer(), {
          fields: entry.row.fields,
          original: entry.row.original,
          remixFrame: entry.row.remixFrame,
          fallback: entry.row.fallback,
          artwork: await artworkForExport(entry.row),
        });
        await zip.add(entry.name, storedBlob(written.bytes));
      }
      const url = URL.createObjectURL(await zip.close());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'tracktidy-library.zip';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setNote(skipped > 0 ? 'Some tracks were still loading, so they were left out of the ZIP.' : null);
    } finally {
      setZipping(false);
    }
  }

  const visible = rows.filter((row) => trackMatchesFilter(visibleLibraryStatus(row, patternReviewFields(tokens)), filter));
  const lockedIds = new Set(pro.pro ? [] : rows.slice(FREE_LIBRARY_LIMIT).map((row) => row.id));
  const totalTracks = rows.length + queued;
  const processedTracks = rows.filter((row) => {
    if (row.skeleton || row.scanning || row.analysing) return false;
    if (row.failed || !trackAudio(row)) return true;
    return Boolean(row.bands);
  }).length;
  const counts = {
    all: totalTracks,
    cleaned: rows.filter((row) => visibleLibraryStatus(row, patternReviewFields(tokens)) === 'cleaned').length,
    review: rows.filter((row) => trackMatchesFilter(visibleLibraryStatus(row, patternReviewFields(tokens)), 'review')).length,
  };
  const needsFix = rows.some((row) => !row.failed && visibleLibraryStatus(row, patternReviewFields(tokens)) === 'review');
  const showTools = hydrated && (rows.length > 0 || undoCount > 0);
  const selectedCount = selected.size;
  const remainingTracks = Math.max(0, totalTracks - processedTracks);
  const estimate = hydrated && remainingTracks > 0 ? formatTrackEstimate(remainingTracks, secondsEach) : null;
  const namedRows = rows.filter((row) => !row.skeleton);
  const duplicateIds = new Set(
    duplicateTrackIds(
      namedRows.map((row) => ({
        id: row.id,
        artist: row.fields.artist,
        title: row.fields.title,
        remix: row.fields.remix,
        sourceName: row.sourceName,
        failed: row.failed,
      })),
    ),
  );
  const duplicates = duplicateStep(duplicateIds.size, namedRows.length, totalTracks);
  const artLimit = pro.pro ? rows.length : Math.min(rows.length, FREE_LIBRARY_LIMIT + FREE_LOCK_PEEK);
  const art = artworkStep({
    enabled: hydrated && kind === 'files',
    rows: rows.map(artworkRow),
    queued: hydrated && kind === 'files' && pro.pro ? queued : 0,
    limit: artLimit,
    running: artBusy,
    finished: artFinished,
  });

  useEffect(() => {
    if (!hydrated || totalTracks === 0) {
      paceRef.current = null;
      return;
    }
    const now = performance.now();
    const previous = paceRef.current;
    paceRef.current = { done: processedTracks, at: now };
    if (!previous || processedTracks <= previous.done) return;
    const sample = (now - previous.at) / (processedTracks - previous.done) / 1000;
    if (sample < 0.3 || sample > 40) return;
    setSecondsEach((current) => (current === ANALYSIS_SECONDS_PRIOR ? sample : current * 0.65 + sample * 0.35));
  }, [hydrated, processedTracks, totalTracks]);

  useLayoutEffect(() => {
    const controls = controlsRef.current;
    const pageNode = controls?.closest('.lib-page');
    const page = pageNode instanceof HTMLElement ? pageNode : null;
    const bar = page?.querySelector('.appbar');
    if (!controls || !page) return undefined;
    const apply = () => {
      const barHeight = Math.round(bar?.getBoundingClientRect().height ?? 76);
      page.style.setProperty('--lib-controls-top', `${barHeight}px`);
      page.style.setProperty('--lib-stick', `${barHeight + controls.offsetHeight}px`);
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(controls);
    if (bar) observer.observe(bar);
    return () => observer.disconnect();
  }, [hydrated, estimate, note, reading]);

  return (
    <div className={dragOver ? 'tool lib-page drag-active' : 'tool lib-page'}>
      <SiteHead title={LIBRARY_TITLE} description={LIBRARY_DESCRIPTION} path={LIBRARY_PATH} index={false} />
      {dragOver ? (
        <div className="lib-drop-overlay" role="status">
          <p>{PRO_COPY.libraryRelease}</p>
        </div>
      ) : null}
      <a className="skip" href="#content">
        Skip to content
      </a>
      <header className="appbar">
        <Link to="/" className="logo-link" aria-label="TrackTidy, home">
          <Logo />
        </Link>
        <p className="appbar-kicker">Crate</p>
        <div className="appbar-actions">
          <ProAccount />
          <Button
            variant="primary"
            title={pro.pro ? PRO_COPY.active : PRO_COPY.freePreviewTip}
            disabled={!hydrated || rows.length === 0 || zipping}
            onClick={() => void downloadZip()}
          >
            {zipping ? 'Preparing…' : PRO_COPY.libraryDownload}
          </Button>
        </div>
      </header>
      <main id="content" className="workspace">
        <section className="lib" aria-label="Crate">
          <div className="lib-intro">
            <p className="kicker kicker-blue" title={pro.pro ? PRO_COPY.active : PRO_COPY.freePreviewTip}>
              {pro.pro ? PRO_COPY.active : PRO_COPY.freePreview}
            </p>
            <h1>{PRO_COPY.libraryTitle}</h1>
            <p className="lede">{PRO_COPY.libraryBody}</p>
          </div>
          <div className="lib-controls" ref={controlsRef}>
            {hydrated && totalTracks > 0 ? (
              <CrateSteps
                analyzed={processedTracks}
                total={totalTracks}
                estimate={estimate}
                matchJob={matchJob}
                matching={matching}
                art={art}
                duplicates={duplicates}
              />
            ) : null}
            {!hydrated ? (
              <p className="lib-progress" role="status">
                Loading your crate
              </p>
            ) : null}
            <div className="lib-foot">
              <label className="btn btn-secondary crate-add">
                {reading ? 'Reading…' : PRO_COPY.libraryAdd}
                <input
                  ref={fileRef}
                  type="file"
                  accept=".mp3,audio/mpeg"
                  multiple
                  disabled={reading || !hydrated}
                  onChange={(event) => {
                    const list = event.target.files;
                    if (!list || list.length === 0) return;
                    const files = [...list];
                    event.target.value = '';
                    void addFiles(files);
                  }}
                />
              </label>
              <label className="btn btn-secondary crate-add">
                {PRO_COPY.libraryFolder}
                <input
                  type="file"
                  multiple
                  disabled={reading || !hydrated}
                  ref={(node) => {
                    node?.setAttribute('webkitdirectory', '');
                    node?.setAttribute('directory', '');
                  }}
                  onChange={(event) => {
                    const list = event.target.files;
                    if (!list || list.length === 0) return;
                    const files = [...list];
                    event.target.value = '';
                    void addFiles(files);
                  }}
                />
              </label>
              <button className="btn btn-secondary" type="button" disabled={!hydrated} onClick={loadDemo}>
                {PRO_COPY.libraryLoad}
              </button>
              <button className="btn btn-quiet" type="button" disabled={!hydrated} onClick={clearCrate}>
                {PRO_COPY.libraryClear}
              </button>
            </div>
          </div>
          <div className="lib-below">
            {reading ? <p className="pro-note">Cleaning tracks.</p> : null}
            {note ? <p className="pro-note">{note}</p> : null}
            {linkNote ? (
              <p className="pro-note" role="status">
                {linkNote}
              </p>
            ) : null}
            <p className="hint">{PRO_COPY.libraryStay}</p>
          </div>
          {showTools ? (
            <div className="lib-tools">
              <div className="lib-toolbar">
                <div className="lib-filters" role="tablist" aria-label="Filter tracks">
                  {(
                    [
                      ['all', PRO_COPY.libraryAll, counts.all],
                      ['cleaned', PRO_COPY.libraryCleaned, counts.cleaned],
                      ['review', PRO_COPY.libraryReview, counts.review],
                    ] as const
                  ).map(([id, label, count]) => (
                    <button
                      key={id}
                      type="button"
                      className={id === 'review' && needsFix ? 'lib-filter lib-filter-review' : 'lib-filter'}
                      aria-pressed={filter === id}
                      onClick={() => setFilter(id)}
                    >
                      {label}
                      <span>{count}</span>
                    </button>
                  ))}
                </div>
                <div className="lib-history">
                  <button
                    type="button"
                    className="lib-filter lib-match"
                    disabled={matching || reading || rows.length === 0}
                    onClick={() => void matchNames()}
                  >
                    {matching ? PRO_COPY.libraryMatching : PRO_COPY.libraryMatch}
                  </button>
                  <button type="button" className="lib-history-btn" aria-label={PRO_COPY.libraryUndo} disabled={undoCount === 0} onClick={undo}>
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M6.2 4.1 3.2 7.1l3 3" />
                      <path d="M3.6 7.1h6.2a3.1 3.1 0 0 1 0 6.2H8" />
                    </svg>
                  </button>
                  <button type="button" className="lib-history-btn" aria-label={PRO_COPY.libraryRedo} disabled={redoCount === 0} onClick={redo}>
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M9.8 4.1 12.8 7.1l-3 3" />
                      <path d="M12.4 7.1H6.2a3.1 3.1 0 0 0 0 6.2H8" />
                    </svg>
                  </button>
                </div>
              </div>
              <div className="lib-pattern-row">
                <span>{PRO_COPY.libraryPattern}</span>
                <TokenPills
                  tokens={tokens}
                  onToggle={(id) => commitTokens(toggleToken(tokensRef.current, id))}
                  onMove={(from, to) => {
                    if (from === to) return;
                    commitTokens(moveToken(tokensRef.current, from, to));
                  }}
                />
                <p className="lib-pattern">{libraryPatternLabel(tokens)}</p>
                <GenreSelector
                  value={genreDraft}
                  variant="bulk"
                  label={PRO_COPY.librarySetGenre}
                  onChange={(value) => {
                    setGenreDraft(value);
                    applyGenre(value);
                  }}
                />
              </div>
            </div>
          ) : null}
          {hydrated && rows.length === 0 ? (
            <div
              className={dragOver ? 'drop-well drop-hot' : 'drop-well'}
              role="button"
              tabIndex={0}
              onClick={() => fileRef.current?.click()}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                fileRef.current?.click();
              }}
            >
              <p className="drop-title">{dragOver ? PRO_COPY.libraryRelease : PRO_COPY.libraryDrop}</p>
              <p className="drop-copy">{PRO_COPY.libraryBrowse}</p>
            </div>
          ) : null}
          {hydrated && kind === 'demo' && rows.length > 0 ? <p className="pro-note">{PRO_COPY.libraryDemoNote}</p> : null}
          {!hydrated ? <CrateLoading /> : null}
          {hydrated && rows.length > 0 ? (
            <CrateLibrary
              rows={visible}
              selected={selected}
              onToggleRow={toggleRow}
              onToggleAll={toggleAll}
              onField={patch}
              onRemove={removeRow}
              onReset={resetRow}
              onEdit={(id) => void editRow(id)}
              onStop={stopRow}
              selectedCount={selectedCount}
              genreDraft={genreDraft}
              bpmDraft={bpmDraft}
              deleteArmed={deleteArmed}
              onGenre={(value) => {
                setGenreDraft(value);
                applyGenre(value);
              }}
              onBpmDraft={setBpmDraft}
              onApplyBpm={applyBpm}
              onClean={() => mapSelected((row) => ({ ...row, fields: applyTextCleanup(row.fields, 'strip') }))}
              onCase={() => mapSelected((row) => ({ ...row, fields: applyTextCleanup(row.fields, 'case') }))}
              onMatch={() => void matchNames()}
              matching={matching}
              onDelete={armDelete}
              lockedIds={lockedIds}
              onUnlock={() => pro.openUpgrade(PRO_COPY.libraryLimit)}
              queued={queued}
              hasMore={libraryPageTake(rows.length, queued, pro.pro) > 0}
              onLoadMore={onLoadMore}
              onVisibleIds={onVisibleIds}
              reviewFields={patternReviewFields(tokens)}
              duplicateIds={duplicateIds}
              rowAttention={rowAttention}
              onRetry={(id) => retryRowRef.current(id)}
            />
          ) : null}
        </section>
      </main>
      {confirmClear ? (
        <div className="pro-layer" role="presentation" onMouseDown={() => setConfirmClear(false)}>
          <div
            className="pro-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="clear-crate-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <h2 id="clear-crate-title">Clear crate</h2>
            <p>Remove all tracks from your crate? This cannot be undone.</p>
            <div className="lib-confirm-actions">
              <button className="btn btn-quiet" type="button" onClick={() => setConfirmClear(false)}>
                Cancel
              </button>
              <button className="btn btn-primary lib-danger-btn" type="button" onClick={commitClear}>
                Remove tracks
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <SiteFooter />
    </div>
  );
}
