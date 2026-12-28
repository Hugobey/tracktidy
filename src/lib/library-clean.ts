import { genreChoice } from '../constants/genres.ts';
import type { WaveBand } from './audio.ts';
import { applyTextCleanup, readableNameFields } from './crate.ts';
import type { FallbackPayload, TrackFields } from './types.ts';

export type { WaveBand };

export type LibraryTrack = {
  id: string;
  sourceName: string;
  fields: TrackFields;
  cleaned: TrackFields;
  original: TrackFields;
  /** The original MP3. Bytes stay in this file until one track is read. */
  file: File | null;
  bands: WaveBand[] | null;
  analysing: boolean;
  coverUrl: string | null;
  skeleton: boolean;
  scanning: boolean;
  failed: boolean;
  enterDelay: number;
  remixFrame: 'TIT3' | 'TPE4';
  fallback: FallbackPayload | null;
  /** True after Match names has run for this row. Stops the automatic pass from looking it up again. */
  namesMatched?: boolean;
  /** True after that pass has also looked for the album. */
  albumMatched?: boolean;
  /** Which album research pass has finished. An older save is looked up once more. */
  albumLookup?: number;
  /** True after one genre lookup has finished. Stops a blank genre from being requested again. */
  genreMatched?: boolean;
  /** The name, album, and genre pass finished. A reload displays this row and does not search again. */
  lookupSettled?: boolean;
  /** BPM and key were measured, including a quiet mix that has no key. A reload does not measure again. */
  measureSettled?: boolean;
  /** Cover search finished. A reload does not ask Discogs for artwork again. */
  coverChecked?: boolean;
  /** Download folder name when the album tag was that folder. */
  folderLabel?: string;
};

/** A dropped MP3 that still has bytes to play, measure, or export. */
export function trackAudio(row: { file?: File | null }): File | null {
  const file = row.file;
  return file && file.size > 0 ? file : null;
}

/** Tracks a free crate can edit. Rows after this stay in the crate, blurred. */
export const FREE_LIBRARY_LIMIT = 50;
/** Blurred rows drawn under the lock, then clipped so the rest cannot be scrolled into view. */
export const FREE_LOCK_PEEK = 3;
/** How many queued files are read each time the list nears its end. Analysis keeps going through the whole crate. */
export const LIBRARY_PAGE = 40;
/** Matches the fixed `.lib-row` height in library.css. */
export const LIBRARY_ROW_HEIGHT = 84;
/** Seconds assumed for one track until this crate has a measured pace. */
export const ANALYSIS_SECONDS_PRIOR = 5;

/** Remaining time from a per-track pace. Nothing left to do returns null. */
export function formatTrackEstimate(remaining: number, secondsEach: number): string | null {
  if (remaining <= 0 || !Number.isFinite(secondsEach) || secondsEach <= 0) return null;
  const seconds = remaining * secondsEach;
  if (seconds < 50) return 'under a minute left';
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `about ${minutes} min left`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const hourLabel = `${hours} hr`;
  if (rest === 0) return `about ${hourLabel} left`;
  return `about ${hourLabel} ${rest} min left`;
}
export const LIBRARY_OVERSCAN = 8;
export const WAVE_BARS = 48;

export type GenreFamily = 'house' | 'techno' | 'dnb' | 'hiphop' | 'breaks' | 'other';

/** How many queued files to read on this scroll step. Free crates stop once the peek is filled. */
export function libraryPageTake(shown: number, queued: number, pro: boolean): number {
  if (queued <= 0 || shown < 0) return 0;
  const room = pro ? queued : Math.max(0, FREE_LIBRARY_LIMIT + FREE_LOCK_PEEK - shown);
  if (room <= 0) return 0;
  return Math.min(LIBRARY_PAGE, room, queued);
}

/** Visible row slice for a document-scrolled crate. `listTop` is the list's document offset. */
export function libraryWindow(
  scrollTop: number,
  viewport: number,
  listTop: number,
  count: number,
  head = 0,
): { start: number; end: number } {
  if (count <= 0) return { start: 0, end: 0 };
  const rowsTop = listTop + head;
  const viewEnd = scrollTop + viewport - rowsTop;
  if (viewEnd <= 0) return { start: 0, end: Math.min(count, LIBRARY_PAGE) };
  const viewStart = scrollTop - rowsTop;
  let start = Math.min(count, Math.max(0, Math.floor(viewStart / LIBRARY_ROW_HEIGHT) - LIBRARY_OVERSCAN));
  let end = Math.min(count, Math.max(start, Math.ceil(viewEnd / LIBRARY_ROW_HEIGHT) + LIBRARY_OVERSCAN));
  if (start >= count) {
    end = count;
    start = Math.max(0, count - LIBRARY_PAGE);
  }
  return { start, end };
}

export function isLibraryRowLocked(index: number, pro: boolean): boolean {
  return !pro && index >= FREE_LIBRARY_LIMIT;
}

export function genreFamily(genre: string): GenreFamily | 'empty' {
  const value = genre.trim().toLowerCase().replace(/&/g, ' and ').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!value) return 'empty';
  if (/\b(drum and bass|drum n bass|dnb|jungle)\b/.test(value)) return 'dnb';
  if (/\b(hip hop|hiphop|rap|trap|r and b)\b/.test(value)) return 'hiphop';
  if (/\b(techno|minimal|industrial)\b/.test(value)) return 'techno';
  if (/\b(breakbeat|breaks)\b/.test(value)) return 'breaks';
  if (/\bhouse\b/.test(value)) return 'house';
  return 'other';
}

const WATCHED = ['artist', 'title', 'remix', 'album', 'genre', 'bpm', 'key'] as const;

/** Artist and title are always required. BPM, key, and genre count only when that token is in the filename. */
export type ReviewField = 'artist' | 'title' | 'bpm' | 'key' | 'genre';

const DEFAULT_REVIEW: readonly ReviewField[] = ['artist', 'title', 'bpm', 'key'];

export function patternReviewFields(tokens: readonly { id: string; on: boolean }[]): ReviewField[] {
  const required: ReviewField[] = ['artist', 'title'];
  for (const token of tokens) {
    if (!token.on) continue;
    if (token.id === 'bpm' || token.id === 'key' || token.id === 'genre') required.push(token.id);
  }
  return required;
}

/** First waits after a dropped connection. Later misses wait GENRE_RETRY_MS until the cap. A 429 uses the crate-wide wait. */
const MATCH_RETRY_WAITS = [4000, 12000];

/** Gap before the same track asks Discogs, then the other catalogs, again. */
export const GENRE_RETRY_MS = 20000;

/** Automatic catalog asks for one track. The next miss shows Retry on the row. */
export const MATCH_AUTO_LIMIT = 6;

/** Automatic decode or tempo misses. The next miss shows Retry on the row. */
export const ANALYSIS_AUTO_LIMIT = 3;

const ANALYSIS_RETRY_WAITS = [4000, 12000];

/** What the row is doing while a lookup or a measurement is unfinished. */
export type RowAttention = 'checking' | 'retrying' | 'paused';

/**
 * Wait before asking this track again.
 * `failures` is how many times the lookup dropped. Past MATCH_AUTO_LIMIT the row waits for Retry.
 */
export function matchRetryDelay(failures: number): number | null {
  if (!Number.isFinite(failures) || failures < 1 || failures > MATCH_AUTO_LIMIT) return null;
  return MATCH_RETRY_WAITS[failures - 1] ?? GENRE_RETRY_MS;
}

/**
 * Wait before filling a genre cell that is still empty.
 * `passes` is how many finished lookups left it blank. Past MATCH_AUTO_LIMIT the row waits for Retry.
 */
export function blankFillDelay(passes: number): number | null {
  if (!Number.isFinite(passes) || passes < 1 || passes > MATCH_AUTO_LIMIT) return null;
  return GENRE_RETRY_MS;
}

/**
 * Wait before reading tempo or the waveform again.
 * `tries` counts misses. The third miss stops and the row shows Retry.
 */
export function analysisRetryDelay(tries: number): number | null {
  if (!Number.isFinite(tries) || tries < 1 || tries >= ANALYSIS_AUTO_LIMIT) return null;
  return ANALYSIS_RETRY_WAITS[tries - 1] ?? GENRE_RETRY_MS;
}

/** A quiet mix, not a dropped connection. Do not retry this answer. */
export function isTonalMiss(message: string): boolean {
  return message.toLowerCase().includes('not enough tonal');
}

export type CrateLink = 'offline' | 'paused' | 'busy' | 'waiting';

/** One crate line. Offline wins, then a row that needs Retry, then a busy catalog, then an automatic wait. */
export function crateLinkNote(input: {
  offline: boolean;
  paused: boolean;
  busy: boolean;
  waiting: boolean;
}): CrateLink | null {
  if (input.offline) return 'offline';
  if (input.paused) return 'paused';
  if (input.busy) return 'busy';
  if (input.waiting) return 'waiting';
  return null;
}

export type MatchStepState = 'idle' | 'active' | 'done';
export type CrateStepState = MatchStepState | 'warn';

/** Step 2 is checked only after a match run has finished every track it took. */
export function matchNamesStep(
  job: { done: number; total: number } | null,
  matching: boolean,
  crateSize: number,
): { done: number; total: number; state: MatchStepState; detail: 'Not started' | 'Done' | null } {
  if (!job) {
    return {
      done: 0,
      total: crateSize,
      state: matching ? 'active' : 'idle',
      detail: matching ? null : 'Not started',
    };
  }
  if (!matching && job.total > 0 && job.done >= job.total) {
    return { done: job.done, total: job.total, state: 'done', detail: 'Done' };
  }
  return {
    done: job.done,
    total: job.total,
    state: matching ? 'active' : 'idle',
    detail: null,
  };
}

function normTrackName(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const AUDIO_EXT = new Set(['mp3', 'wav', 'aiff', 'aif', 'flac', 'm4a', 'aac', 'ogg']);

function fileWords(sourceName: string): string[] {
  const words = normTrackName(sourceName)
    .split(' ')
    .filter((word) => word && !AUDIO_EXT.has(word));
  // A leading "02" is a track number. A number later in the name is part of the song.
  if (words.length > 1 && /^\d{1,3}$/.test(words[0])) words.shift();
  return words;
}

/** Words in the filename that are not the artist or the title. That is the mix or the real song. */
function versionWords(file: readonly string[], artist: string, title: string, remix: string): string {
  if (remix) return remix;
  const known = new Set(`${artist} ${title}`.split(' ').filter(Boolean));
  return file.filter((word) => !known.has(word)).join(' ');
}

/**
 * Same artist is not enough. The song title and the version have to match.
 * A title that only repeats the artist is ignored, and the filename is used instead.
 */
export function duplicateTrackIds(
  tracks: readonly {
    id: string;
    artist: string;
    title: string;
    remix?: string;
    sourceName?: string;
    failed?: boolean;
  }[],
): string[] {
  const groups = new Map<string, string[]>();
  for (const track of tracks) {
    if (track.failed) continue;
    const artist = normTrackName(track.artist);
    const title = normTrackName(track.title);
    const remix = normTrackName(track.remix ?? '');
    const file = fileWords(track.sourceName ?? '');
    let key = '';
    if (artist && title && title !== artist) {
      key = `${artist}\n${title}\n${versionWords(file, artist, title, remix)}`;
    } else if (file.length > 0) {
      const name = file.join(' ');
      if (!name || name === artist) continue;
      key = `file\n${name}`;
    }
    if (!key) continue;
    const list = groups.get(key);
    if (list) list.push(track.id);
    else groups.set(key, [track.id]);
  }
  const ids: string[] = [];
  for (const list of groups.values()) {
    if (list.length > 1) ids.push(...list);
  }
  return ids;
}

/** Duplicate scan is finished once every track in the crate has been read. */
export function duplicateStep(
  matches: number,
  checked: number,
  total: number,
): { done: number; total: number; state: CrateStepState; detail: string | null } {
  if (total <= 0) return { done: 0, total: 0, state: 'idle', detail: 'Not started' };
  const found = matches > 0 ? (matches === 1 ? '1 track' : `${matches} tracks`) : null;
  if (checked < total) return { done: checked, total, state: 'active', detail: found };
  if (matches > 0) return { done: total, total, state: 'warn', detail: found };
  return { done: total, total, state: 'done', detail: 'None' };
}

export type ArtworkRow = {
  id: string;
  failed: boolean;
  skeleton: boolean;
  coverUrl: string | null;
  artist: string;
  title: string;
  /** The cover search already finished for this name. */
  coverChecked?: boolean;
};

/** One lookup per track id plus the artist and title that were searched. */
export function artworkLookupKey(id: string, artist: string, title: string): string {
  return `${id}\n${artist.trim().toLowerCase()}\n${title.trim().toLowerCase()}`;
}

/**
 * A found catalog cover replaces the picture from the file.
 * An empty find leaves that picture in place.
 */
export function chooseCover(fileCover: string | null, found: string | null | undefined): string | null {
  const next = found?.trim() ?? '';
  if (next) return next;
  return fileCover;
}

/**
 * What the row should show after a lookup.
 * A catalog picture replaces the current one. A miss keeps the picture already
 * showing, and falls back to the file picture only when the row is empty.
 */
export function displayedCover(
  current: string | null,
  fileCover: string | null,
  found: string | null | undefined,
): string | null {
  return chooseCover(current || fileCover, found);
}

/** A row needs no further cover lookup. A picture already on the row still gets one lookup. */
export function artworkSettled(row: ArtworkRow, finished: ReadonlySet<string>): boolean {
  if (row.failed) return true;
  if (row.coverChecked) return true;
  if (row.skeleton) return false;
  if (!row.artist.trim() || !row.title.trim()) return true;
  return finished.has(artworkLookupKey(row.id, row.artist, row.title));
}

/**
 * Cover lookup for the rows this crate will actually read.
 * `enabled` stays false for the demo crate, which does not call Discogs.
 */
export function artworkStep(input: {
  enabled: boolean;
  rows: readonly ArtworkRow[];
  queued: number;
  limit: number;
  running: boolean;
  finished: ReadonlySet<string>;
}): { done: number; total: number; state: MatchStepState; detail: 'Not started' | 'Done' | null } {
  const queued = Math.max(0, input.queued);
  if (!input.enabled) {
    return { done: 0, total: input.rows.length + queued, state: 'idle', detail: 'Not started' };
  }
  const scope = input.rows.slice(0, Math.max(0, input.limit));
  const total = scope.length + queued;
  if (total === 0) return { done: 0, total: 0, state: 'idle', detail: 'Not started' };
  let done = 0;
  for (const row of scope) {
    if (artworkSettled(row, input.finished)) done += 1;
  }
  if (input.running || done < total) return { done, total, state: 'active', detail: null };
  return { done, total, state: 'done', detail: 'Done' };
}

export type LibraryMark = 'cleaned' | 'review' | 'edited' | 'pending';
export type LibraryFilter = 'all' | 'cleaned' | 'review';

/** Strip promo text, then give artist, title, and remix one readable case. BPM and key stay as read. */
export function autoCleanFields(fields: TrackFields): TrackFields {
  const next = applyTextCleanup(applyTextCleanup(fields, 'strip'), 'case');
  const names = readableNameFields(fields);
  next.artist = names.artist;
  next.title = names.title;
  next.remix = names.remix;
  return next;
}

/** The stored artist, title, and remix follow the same readable rule as a new file. */
export function readableLibraryNames<
  T extends {
    fields: TrackFields;
    cleaned: TrackFields;
    namesMatched?: boolean;
    albumMatched?: boolean;
    albumLookup?: number;
    lookupSettled?: boolean;
  },
>(row: T): T {
  const fields = readableNameFields(row.fields);
  const cleaned = readableNameFields(row.cleaned);
  // A pass that finished without a name has to run again. The filename can still be split.
  if (!fields.artist.trim() && !fields.title.trim() && (row.namesMatched || row.albumMatched || row.lookupSettled)) {
    return { ...row, fields, cleaned, namesMatched: false, albumMatched: false, albumLookup: 0, lookupSettled: false };
  }
  if (fields === row.fields && cleaned === row.cleaned) return row;
  return { ...row, fields, cleaned };
}

export function libraryStatus(
  fields: TrackFields,
  cleaned: TrackFields,
  required?: readonly ReviewField[],
): Exclude<LibraryMark, 'pending'> {
  const needed = required ?? DEFAULT_REVIEW;
  const missing = needed.some((key) => !fields[key].trim());
  if (missing) return 'review';
  const edited = WATCHED.some((key) => fields[key].trim() !== cleaned[key].trim());
  return edited ? 'edited' : 'cleaned';
}

export function libraryFieldsDiffer(fields: TrackFields, cleaned: TrackFields): boolean {
  return WATCHED.some((key) => fields[key].trim() !== cleaned[key].trim());
}

/**
 * Album research that knows a shared folder tag is not the release.
 * 2 searches the song without a trailing mix or featured artist. Older saves are below this.
 */
export const ALBUM_LOOKUP = 2;

function normTag(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Album strings written on two or more tracks. That is a download folder or a playlist name. */
export function sharedAlbumKeys(albums: readonly string[]): Set<string> {
  const counts = new Map<string, number>();
  for (const album of albums) {
    const key = normTag(album);
    if (!key) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const shared = new Set<string>();
  for (const [key, count] of counts) {
    if (count >= 2) shared.add(key);
  }
  return shared;
}

/** True when the album tag is the download folder, or the same playlist name on several tracks. */
export function albumIsDownloadFolder(album: string, shared: ReadonlySet<string>, folderLabel = ''): boolean {
  const key = normTag(album);
  if (!key) return false;
  if (shared.has(key)) return true;
  const folder = normTag(folderLabel);
  return folder.length > 0 && folder === key;
}

/**
 * Automatic Match names. A failed or still-reading row waits. An edited row keeps what was typed.
 * A finished pass stays put until Match names is clicked again. A pass from before folder-aware
 * album research runs once more.
 */
export function trackNeedsNameMatch(
  row: Pick<LibraryTrack, 'namesMatched' | 'albumMatched' | 'albumLookup' | 'lookupSettled' | 'failed' | 'skeleton' | 'fields' | 'cleaned'>,
): boolean {
  if (row.failed || row.skeleton || row.lookupSettled) return false;
  if (libraryFieldsDiffer(row.fields, row.cleaned)) return false;
  if (!row.namesMatched || !row.albumMatched) return true;
  return (row.albumLookup ?? 0) < ALBUM_LOOKUP;
}

/**
 * The genre cell stays open until a specific dropdown label is written.
 * A saved genreMatched flag does not close an empty or vague cell.
 * lookupSettled means the search already finished, so a reload displays the row.
 */
export function trackNeedsGenre(
  row: Pick<LibraryTrack, 'failed' | 'skeleton' | 'lookupSettled' | 'fields'>,
): boolean {
  if (row.failed || row.skeleton || row.lookupSettled) return false;
  return genreChoice([row.fields.genre ?? '']).specific === '';
}

/**
 * A saved crate can display this row without another genre or album search.
 * An empty genre stays open. A written label, including a broad one such as Dance, stays put.
 */
export function resumeLookupSettled(row: {
  lookupSettled?: boolean;
  namesMatched?: boolean;
  albumMatched?: boolean;
  albumLookup?: number;
  genreMatched?: boolean;
  fields: { genre?: string };
}): boolean {
  if (row.lookupSettled === true) return true;
  if (!row.namesMatched || !row.albumMatched) return false;
  if ((row.albumLookup ?? 0) < ALBUM_LOOKUP) return false;
  const genre = row.fields.genre ?? '';
  if (genreChoice([genre]).specific !== '') return true;
  return row.genreMatched === true && genre.trim() !== '';
}

/** BPM and key are already on the row, or the measure pass finished without a number. */
export function resumeMeasureSettled(row: {
  measureSettled?: boolean;
  fields: { bpm?: string; key?: string };
}): boolean {
  if (row.measureSettled === true) return true;
  return Boolean((row.fields.bpm ?? '').trim() && (row.fields.key ?? '').trim());
}

export type CrateResumeRow = {
  id: string;
  failed?: boolean;
  skeleton?: boolean;
  lookupSettled?: boolean;
  namesMatched?: boolean;
  albumMatched?: boolean;
  albumLookup?: number;
  genreMatched?: boolean;
  measureSettled?: boolean;
  bands?: readonly { low: number; mid: number; high: number }[] | null;
  fields: { genre?: string; bpm?: string; key?: string };
};

/** What a reload should still run. A finished row is absent from every list. */
export function crateResumePlan(rows: readonly CrateResumeRow[]): { lookup: string[]; measure: string[]; wave: string[] } {
  const lookup: string[] = [];
  const measure: string[] = [];
  const wave: string[] = [];
  for (const row of rows) {
    if (row.failed || row.skeleton) continue;
    if (!resumeLookupSettled(row)) lookup.push(row.id);
    if (!resumeMeasureSettled(row)) measure.push(row.id);
    if (!row.bands || row.bands.length === 0) wave.push(row.id);
  }
  return { lookup, measure, wave };
}

/**
 * Close the catalog pass when this row will not be searched again.
 * A busy row, or one that still needs a genre or a name, stays open for the next visit.
 */
export function settleFinishedLookup<
  T extends Parameters<typeof trackNeedsNameMatch>[0] & Parameters<typeof trackNeedsGenre>[0] & { lookupSettled?: boolean },
>(row: T, open: boolean): T {
  if (open || row.lookupSettled) return row;
  if (trackNeedsGenre(row) || trackNeedsNameMatch(row)) return row;
  return { ...row, lookupSettled: true };
}

/**
 * Wait before asking this track again.
 * A dropped connection still retries.
 * A broad label waits in styleWait until Discogs or MusicBrainz can be asked.
 * A Discogs 429 with no style wait does not loop: a specific genre is already final.
 */
export function matchWaitAfterLookup(
  transportRetry: number | null,
  discogsUnavailable: boolean,
  blankWait: number | null,
  styleWait: number | null = null,
): number | null {
  if (transportRetry !== null) return transportRetry;
  if (styleWait !== null && styleWait > 0) return styleWait;
  if (discogsUnavailable) return null;
  return blankWait;
}

/** House counts. Electro and Pop / Dance do not. */
export function genreIsSpecific(genre: string): boolean {
  return genreChoice([genre]).specific !== '';
}

/**
 * Close the genre cell when Discogs is busy and the genre is already specific.
 * A broad label such as Electro stays open so the row can ask again later.
 */
export function acceptCatalogGenre(genre: string, discogsUnavailable: boolean): boolean {
  return discogsUnavailable && genreIsSpecific(genre);
}

/**
 * Close the genre cell when the lookup finished, including a broad label Discogs confirmed.
 * An empty cell stays open.
 */
export function acceptSequencedGenre(genre: string, catalogSettled: boolean): boolean {
  return catalogSettled && genre.trim() !== '';
}

/** Discogs stays one lookup at a time. After a 429, iTunes and Deezer can overlap. */
export const CATALOG_CONCURRENCY = 4;

export function matchPassWidth(discogsQuiet: boolean): number {
  return discogsQuiet ? CATALOG_CONCURRENCY : 1;
}

export function visibleLibraryStatus(
  track: { fields: TrackFields; cleaned: TrackFields; analysing: boolean },
  required?: readonly ReviewField[],
): LibraryMark {
  const status = libraryStatus(track.fields, track.cleaned, required);
  if (track.analysing && status === 'review') return 'pending';
  return status;
}

export function trackMatchesFilter(status: LibraryMark, filter: LibraryFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'cleaned') return status === 'cleaned';
  return status === 'review' || status === 'pending';
}
