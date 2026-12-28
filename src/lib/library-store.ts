import type { LibraryToken } from './library-name.ts';
import { resumeLookupSettled, resumeMeasureSettled, type LibraryTrack } from './library-clean.ts';
import type { WaveBand } from './audio.ts';
import type { FallbackPayload, TrackFields } from './types.ts';

const DB_NAME = 'tracktidy-library';
const STORE = 'crate';

export type StoredTrack = {
  id: string;
  sourceName: string;
  fields: TrackFields;
  cleaned: TrackFields;
  original: TrackFields;
  /** The MP3 blob. Older saves used `buffer` and are wrapped into a file on load. */
  file: Blob | null;
  buffer?: ArrayBuffer | null;
  remixFrame: 'TIT3' | 'TPE4';
  fallback: FallbackPayload | null;
  namesMatched?: boolean;
  albumMatched?: boolean;
  albumLookup?: number;
  genreMatched?: boolean;
  lookupSettled?: boolean;
  measureSettled?: boolean;
  coverChecked?: boolean;
  /** Drawn waveform. Restored so a reload does not decode the file again. */
  bands?: WaveBand[] | null;
  /** Same-origin cover path. Blob URLs from the file are not stored. */
  coverUrl?: string | null;
  folderLabel?: string;
};

export type StoredCrate = {
  kind: 'demo' | 'files' | 'empty';
  tokens: LibraryToken[];
  rows: StoredTrack[];
};

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}

function storedBands(bands: LibraryTrack['bands'] | undefined): WaveBand[] | null {
  if (!bands || bands.length === 0) return null;
  const next: WaveBand[] = [];
  for (const band of bands) {
    if (!band || !Number.isFinite(band.low) || !Number.isFinite(band.mid) || !Number.isFinite(band.high)) return null;
    next.push({ low: band.low, mid: band.mid, high: band.high });
  }
  return next;
}

/** Catalog covers survive a reload. A blob URL from the file does not. */
export function storedCoverUrl(url: string | null | undefined): string | null {
  if (typeof url !== 'string') return null;
  return url.startsWith('/api/discogs-cover?') ? url : null;
}

export function packCrate(kind: StoredCrate['kind'], tokens: LibraryToken[], rows: LibraryTrack[]): StoredCrate {
  return {
    kind,
    tokens: tokens.map((token) => ({ ...token })),
    rows: rows.map((row) => ({
      id: row.id,
      sourceName: row.sourceName,
      fields: { ...row.fields },
      cleaned: { ...row.cleaned },
      original: { ...row.original },
      file: row.file,
      remixFrame: row.remixFrame,
      fallback: row.fallback,
      namesMatched: row.namesMatched === true,
      albumMatched: row.albumMatched === true,
      albumLookup: typeof row.albumLookup === 'number' && row.albumLookup > 0 ? row.albumLookup : 0,
      genreMatched: row.genreMatched === true,
      lookupSettled: row.lookupSettled === true,
      measureSettled: row.measureSettled === true,
      coverChecked: row.coverChecked === true,
      bands: storedBands(row.bands),
      coverUrl: storedCoverUrl(row.coverUrl),
      folderLabel: row.folderLabel?.trim() || undefined,
    })),
  };
}

function fileFromStored(row: StoredTrack): File | null {
  const saved = row.file;
  if (saved instanceof Blob && saved.size > 0) {
    return saved instanceof File ? saved : new File([saved], row.sourceName, { type: saved.type || 'audio/mpeg' });
  }
  if (row.buffer && row.buffer.byteLength > 0) return new File([row.buffer], row.sourceName, { type: 'audio/mpeg' });
  return null;
}

export function unpackCrate(stored: StoredCrate): { kind: StoredCrate['kind']; tokens: LibraryToken[]; rows: LibraryTrack[] } {
  return {
    kind: stored.kind,
    tokens: stored.tokens.map((token) => ({ ...token })),
    rows: stored.rows.map((row) => {
      const file = fileFromStored(row);
      const { buffer: _buffer, file: _saved, bands: _bands, coverUrl: _cover, ...rest } = row;
      const fields = { ...row.fields };
      const measureSettled = resumeMeasureSettled({ measureSettled: row.measureSettled, fields });
      const lookupSettled = resumeLookupSettled({ ...row, fields });
      const bands = storedBands(row.bands);
      const coverUrl = storedCoverUrl(row.coverUrl);
      const coverChecked = row.coverChecked === true || lookupSettled;
      // A finished row displays at once. Only a missing wave or measure looks busy.
      const analysing = Boolean(file) && (!bands || !measureSettled);
      return {
      ...rest,
      file,
      fields,
      cleaned: { ...row.cleaned },
      original: { ...row.original },
      bands,
      analysing,
      coverUrl,
      skeleton: false,
      scanning: false,
      failed: false,
      enterDelay: 0,
      namesMatched: row.namesMatched === true,
      albumMatched: row.albumMatched === true,
      albumLookup: typeof row.albumLookup === 'number' && row.albumLookup > 0 ? row.albumLookup : 0,
      genreMatched: row.genreMatched === true,
      lookupSettled,
      measureSettled,
      coverChecked,
      folderLabel: row.folderLabel?.trim() || undefined,
      };
    }),
  };
}

let saveTail: Promise<void> = Promise.resolve();
let revision = 0;
/** Ids and file names removed by Clear crate. A later save must not put them back. */
let sealedIds = new Set<string>();

export function crateRevision(): number {
  return revision;
}

/** Forget these rows. Saves that started earlier, or that still contain them, are dropped. */
export function sealCrate(ids: readonly string[]): number {
  sealedIds = new Set(ids.filter((id) => id.trim() !== ''));
  revision += 1;
  return revision;
}

/** Let these rows be saved again. Other cleared rows stay blocked for this page load. */
export function unsealRows(ids: readonly string[]): void {
  for (const id of ids) {
    if (id.trim() !== '') sealedIds.delete(id);
  }
}

export function crateRowSealed(id: string, sourceName: string): boolean {
  return sealedIds.has(id) || (sourceName !== '' && sealedIds.has(sourceName));
}

export function withoutSealedRows<T extends { id: string; sourceName: string }>(rows: T[]): T[] {
  if (sealedIds.size === 0) return rows;
  const next = rows.filter((row) => !crateRowSealed(row.id, row.sourceName));
  return next.length === rows.length ? rows : next;
}

export function crateSaveAllowed(stamp: number, crate: { rows: { id: string; sourceName: string }[] }): boolean {
  if (stamp !== revision) return false;
  return !crate.rows.some((row) => crateRowSealed(row.id, row.sourceName));
}

async function saveCrateNow(crate: StoredCrate): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(crate, 'session');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export function saveCrate(crate: StoredCrate, stamp = revision): Promise<void> {
  const run = saveTail.then(async () => {
    if (!crateSaveAllowed(stamp, crate)) return;
    await saveCrateNow(crate);
  });
  saveTail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function loadCrate(): Promise<StoredCrate | null> {
  if (typeof indexedDB === 'undefined') return null;
  const db = await database();
  const stored = await new Promise<StoredCrate | null>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const request = tx.objectStore(STORE).get('session');
    request.onsuccess = () => resolve((request.result as StoredCrate | undefined) ?? null);
    request.onerror = () => reject(request.error);
  });
  db.close();
  if (!stored || !Array.isArray(stored.rows) || !Array.isArray(stored.tokens)) return null;
  return stored;
}
