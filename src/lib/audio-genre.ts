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

/** Discogs supplies the genre. The audio file is never uploaded. */
export async function lookupAudioGenre(_buffer: ArrayBuffer): Promise<HeardGenre> {
  return unavailable;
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
