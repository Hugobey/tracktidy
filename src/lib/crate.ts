import type { TrackFields } from './types.ts';

export const CRATE_LIMIT = 24;

export const CRATE_TOKENS = ['artist', 'title', 'bpm', 'key'] as const;
export type CrateToken = (typeof CRATE_TOKENS)[number];

const SMALL = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'for', 'to', 'vs', 'feat', 'ft']);
const ROMAN = /^(?:ii|iii|iv|vi|vii|viii|ix|xi|xii|xiii|xiv|xv)$/;
const NAME_KEYS = ['artist', 'title', 'remix'] as const;

const PROMO = [
  /https?:\/\/\S+/gi,
  /\bwww\.\S+/gi,
  /[[(]\s*\d+\s*kbps\s*[\])]/gi,
  /[[(]\s*master\s*[\])]/gi,
  /[[(]\s*promo\s*[\])]/gi,
  /[[(]\s*free\s*download\s*[\])]/gi,
];

export function stripPromoText(value: string): string {
  let next = value;
  for (const pattern of PROMO) next = next.replace(pattern, ' ');
  return next.replace(/\s+/g, ' ').replace(/\s+([)\].;,])/g, '$1').trim();
}

function letterBody(word: string): string {
  return word.replace(/[^A-Za-z']/g, '').toLowerCase();
}

/** True when every letter is already upper or every letter is already lower. Mixed spellings stay. */
function uniformCase(word: string): boolean {
  let upper = 0;
  let lower = 0;
  for (const char of word) {
    if (!/[A-Za-z]/.test(char)) continue;
    if (char.toLowerCase() !== char) upper += 1;
    else lower += 1;
  }
  return upper + lower > 0 && (upper === 0 || lower === 0);
}

function caseLetters(word: string, style: 'title' | 'lower' | 'upper'): string {
  let capNext = true;
  let out = '';
  for (const char of word) {
    if (!/[A-Za-z]/.test(char)) {
      out += char;
      if (char === '-' || char === '&' || char === '/' || char === '+' || char === '.' || char === '_') capNext = true;
      else if (char === "'") {
        const prev = out.slice(0, -1).match(/[A-Za-z]+$/);
        capNext = Boolean(prev && prev[0].length === 1);
      } else if (!/[A-Za-z]/.test(out)) capNext = true;
      else capNext = false;
      continue;
    }
    if (style === 'lower') out += char.toLowerCase();
    else if (style === 'upper') out += char.toUpperCase();
    else out += capNext ? char.toUpperCase() : char.toLowerCase();
    capNext = false;
  }
  return out;
}

function titleCaseWord(word: string, force: boolean): string {
  if (word.includes('$')) return word.replace(/[A-Za-z]/, (letter) => letter.toUpperCase());
  const body = letterBody(word);
  if (!force && SMALL.has(body)) return caseLetters(word, 'lower');
  if (!uniformCase(word)) return word;
  if (ROMAN.test(body)) return caseLetters(word, 'upper');
  return caseLetters(word, 'title');
}

export function titleCaseText(value: string): string {
  const words = value.split(/(\s+)/);
  let seen = 0;
  const letterWords = words.filter((word) => /[A-Za-z]/.test(word)).length;
  return words
    .map((word) => {
      if (!/[A-Za-z]/.test(word)) return word;
      seen += 1;
      return titleCaseWord(word, seen === 1 || seen === letterWords);
    })
    .join('');
}

/** One readable form for a track name. ALL CAPS and all-lowercase become the same title case. */
export function readableTrackText(value: string): string {
  return titleCaseText(stripPromoText(value.replace(/_/g, ' ')));
}

/** Artist, title, and remix only. BPM, key, album, and genre stay as they are. */
export function readableNameFields(fields: TrackFields): TrackFields {
  let changed = false;
  const next = { ...fields };
  for (const key of NAME_KEYS) {
    const value = readableTrackText(fields[key] ?? '');
    if (value !== fields[key]) {
      next[key] = value;
      changed = true;
    }
  }
  return changed ? next : fields;
}

export function crateTemplate(active: Record<CrateToken, boolean>): string {
  const name = [active.artist ? '{artist}' : '', active.title ? '{title}' : ''].filter(Boolean).join(' - ');
  const tail = [active.bpm ? '({bpm} BPM)' : '', active.key ? '[{key}]' : ''].filter(Boolean).join(' ');
  return [name, tail].filter(Boolean).join(' ').trim();
}

export function tokensFromTemplate(template: string): Record<CrateToken, boolean> {
  const lower = template.toLowerCase();
  return {
    artist: lower.includes('{artist}'),
    title: lower.includes('{title}'),
    bpm: lower.includes('{bpm}'),
    key: lower.includes('{key}'),
  };
}

export function fieldChanged(fields: TrackFields, original: TrackFields, key: keyof TrackFields): boolean {
  return fields[key].trim() !== original[key].trim();
}

export function applyTextCleanup(fields: TrackFields, mode: 'strip' | 'case'): TrackFields {
  const keys = ['artist', 'title', 'album', 'genre'] as const;
  const next = { ...fields };
  for (const key of keys) {
    next[key] = mode === 'strip' ? stripPromoText(fields[key]) : titleCaseText(fields[key]);
  }
  return next;
}
