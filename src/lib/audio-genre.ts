import { genreChoice } from '../constants/genres.ts';

export type AudioGenreLabel = { label: string; score: number };

export type HeardGenre = {
  genre: string;
  /** The model ran and failed. A missing install is unavailable, not a failure. */
  lookupFailed: boolean;
  unavailable: boolean;
};

const SCORE_FLOOR = 0.08;
/** One listen per track until this passes, so a busy catalog does not upload on every pass. */
export const HEAR_AGAIN_MS = 60_000;
const CLIP_BYTES = 1_500_000;

/** The style name after the model's family prefix. "Electronic---Trance" is Trance. */
export function audioStyleName(label: string): string {
  const parts = label
    .split('---')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length > 1) return parts[parts.length - 1] ?? '';
  return label.trim();
}

/**
 * A short slice from the middle of the file.
 * The Worker forwards this clip. It does not upload the whole track.
 */
export function clipForListener(bytes: Uint8Array, max = CLIP_BYTES): Uint8Array {
  if (bytes.byteLength <= max) return bytes;
  const middle = Math.floor(bytes.byteLength / 2);
  let start = Math.max(0, middle - Math.floor(max / 2));
  const scanEnd = Math.min(bytes.byteLength - 1, start + 16_384);
  for (let index = start; index < scanEnd; index += 1) {
    if (bytes[index] === 0xff && (bytes[index + 1] & 0xe0) === 0xe0) {
      start = index;
      break;
    }
  }
  return bytes.subarray(start, Math.min(bytes.byteLength, start + max));
}

/** The row still needs a genre. Discogs does not decide whether the listener runs. */
export function shouldHearTrack(nextHearAt: number, now: number): boolean {
  return nextHearAt <= now;
}

function listedStyle(genre: string): string {
  const choice = genreChoice([genre]);
  return choice.specific || choice.broad || '';
}

/** Closest dropdown label for a Discogs400 score list. Soft scores under 0.08 are ignored. */
export function genreFromAudioLabels(labels: readonly AudioGenreLabel[]): string {
  const ranked = labels.filter((item) => Number.isFinite(item.score) && item.score >= SCORE_FLOOR);
  const styles = ranked.map((item) => audioStyleName(item.label)).filter(Boolean);
  const choice = genreChoice(styles);
  if (choice.specific || choice.broad) return choice.specific || choice.broad;
  for (const item of ranked) {
    const family = item.label.split('---')[0]?.trim() ?? '';
    const parent = listedStyle(family);
    if (parent) return parent;
  }
  return '';
}

const unavailable: HeardGenre = { genre: '', lookupFailed: false, unavailable: true };
const failed: HeardGenre = { genre: '', lookupFailed: true, unavailable: false };

/**
 * Ask the listener. Local dev scores on this machine.
 * The live Worker forwards the clip to the listener and does not score it.
 */
export async function lookupAudioGenre(buffer: ArrayBuffer): Promise<HeardGenre> {
  if (buffer.byteLength === 0) return unavailable;
  try {
    const response = await fetch('/api/audio-genre', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: buffer,
    });
    if (response.status === 404 || response.status === 503 || response.status === 413) return unavailable;
    if (!response.ok) return failed;
    const body: unknown = await response.json();
    const record = body && typeof body === 'object' ? body : {};
    const raw = 'labels' in record && Array.isArray(record.labels) ? record.labels : [];
    const labels = raw.flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const label = 'label' in item && typeof item.label === 'string' ? item.label : '';
      const score = 'score' in item && typeof item.score === 'number' ? item.score : Number.NaN;
      if (!label || !Number.isFinite(score)) return [];
      return [{ label, score }];
    });
    return { genre: genreFromAudioLabels(labels), lookupFailed: false, unavailable: false };
  } catch {
    return failed;
  }
}

/**
 * The listener supplies the genre. Any dropdown match replaces a Discogs style.
 * A listener that is not running leaves the catalog genre in place.
 */
export async function resolveRowGenre(
  buffer: ArrayBuffer | null,
  discogsGenre: string,
  discogsFailed: boolean,
  hear: (buffer: ArrayBuffer) => Promise<HeardGenre> = lookupAudioGenre,
  _discogsEmpty = false,
): Promise<{ genre: string; genreFailed: boolean; fromListener: boolean }> {
  const catalog = discogsGenre.trim();
  if (!buffer || buffer.byteLength === 0) return { genre: catalog, genreFailed: catalog ? false : discogsFailed, fromListener: false };
  const heard = await hear(buffer);
  const listed = listedStyle(heard.genre);
  if (listed) return { genre: listed, genreFailed: false, fromListener: true };
  if (heard.lookupFailed) return { genre: catalog, genreFailed: catalog ? false : true, fromListener: false };
  if (heard.unavailable) return { genre: catalog, genreFailed: catalog ? false : discogsFailed, fromListener: false };
  return { genre: catalog, genreFailed: catalog ? false : discogsFailed, fromListener: false };
}
