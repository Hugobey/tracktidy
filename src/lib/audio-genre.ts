import { genreChoice } from '../constants/genres.ts';

export type AudioGenreLabel = { label: string; score: number };

export type HeardGenre = {
  genre: string;
  /** The model ran and failed. A missing install is unavailable, not a failure. */
  lookupFailed: boolean;
  unavailable: boolean;
};

const SCORE_FLOOR = 0.08;

/** The style name after the model's family prefix. "Electronic---Trance" is Trance. */
export function audioStyleName(label: string): string {
  const parts = label
    .split('---')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length > 1) return parts[parts.length - 1] ?? '';
  return label.trim();
}

/** Closest dropdown label for a Discogs400 score list. Soft scores under 0.08 are ignored. */
export function genreFromAudioLabels(labels: readonly AudioGenreLabel[]): string {
  const styles = labels
    .filter((item) => Number.isFinite(item.score) && item.score >= SCORE_FLOOR)
    .map((item) => audioStyleName(item.label))
    .filter(Boolean);
  const choice = genreChoice(styles);
  return choice.specific || choice.broad || '';
}

const unavailable: HeardGenre = { genre: '', lookupFailed: false, unavailable: true };
const failed: HeardGenre = { genre: '', lookupFailed: true, unavailable: false };

/** Ask the local model. The file stays on this machine. Production has no model and leaves Discogs in place. */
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
 * The audio model supplies the dropdown genre when it hears one.
 * Discogs stays in place when the model is missing or hears nothing that fits.
 */
export async function resolveRowGenre(
  buffer: ArrayBuffer | null,
  discogsGenre: string,
  discogsFailed: boolean,
  hear: (buffer: ArrayBuffer) => Promise<HeardGenre> = lookupAudioGenre,
): Promise<{ genre: string; genreFailed: boolean }> {
  if (!buffer || buffer.byteLength === 0) return { genre: discogsGenre, genreFailed: discogsFailed };
  const heard = await hear(buffer);
  if (heard.genre) return { genre: heard.genre, genreFailed: false };
  return { genre: discogsGenre, genreFailed: discogsFailed };
}
