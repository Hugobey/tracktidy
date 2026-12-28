import { describe, expect, it } from 'vitest';
import {
  ANALYSIS_AUTO_LIMIT,
  GENRE_RETRY_MS,
  MATCH_AUTO_LIMIT,
  acceptCatalogGenre,
  acceptSequencedGenre,
  analysisRetryDelay,
  blankFillDelay,
  crateLinkNote,
  isTonalMiss,
  matchRetryDelay,
  matchWaitAfterLookup,
} from '../src/lib/library-clean.ts';

describe('match retry', () => {
  it('retries a dropped lookup a few times, then stops for the row button', () => {
    expect(matchRetryDelay(1)).toBe(4000);
    expect(matchRetryDelay(2)).toBe(12000);
    expect(matchRetryDelay(3)).toBe(GENRE_RETRY_MS);
    expect(matchRetryDelay(MATCH_AUTO_LIMIT)).toBe(GENRE_RETRY_MS);
    expect(matchRetryDelay(MATCH_AUTO_LIMIT + 1)).toBeNull();
    expect(matchRetryDelay(8)).toBeNull();
    expect(matchRetryDelay(0)).toBeNull();
  });

  it('walks an empty genre a few times, then stops for the row button', () => {
    expect(blankFillDelay(1)).toBe(GENRE_RETRY_MS);
    expect(blankFillDelay(MATCH_AUTO_LIMIT)).toBe(GENRE_RETRY_MS);
    expect(blankFillDelay(MATCH_AUTO_LIMIT + 1)).toBeNull();
    expect(blankFillDelay(0)).toBeNull();
  });

  it('retries a tempo or decode miss twice, then stops', () => {
    expect(analysisRetryDelay(1)).toBe(4000);
    expect(analysisRetryDelay(2)).toBe(12000);
    expect(analysisRetryDelay(ANALYSIS_AUTO_LIMIT)).toBeNull();
    expect(analysisRetryDelay(0)).toBeNull();
  });

  it('treats a quiet mix as a finished answer', () => {
    expect(isTonalMiss('Not enough tonal information to estimate a key.')).toBe(true);
    expect(isTonalMiss('Tempo detection took too long and was stopped.')).toBe(false);
  });

  it('waits out a busy Discogs pass unless the genre is already specific', () => {
    expect(matchWaitAfterLookup(4000, true, 20000)).toBe(4000);
    expect(matchWaitAfterLookup(null, true, 20000)).toBeNull();
    expect(matchWaitAfterLookup(null, false, 20000)).toBe(20000);
    expect(acceptCatalogGenre('Electro', true)).toBe(false);
    expect(acceptCatalogGenre('Pop / Dance', true)).toBe(false);
    expect(acceptCatalogGenre('House', true)).toBe(true);
    expect(acceptCatalogGenre('  ', true)).toBe(false);
    expect(acceptCatalogGenre('Electro', false)).toBe(false);
    expect(matchWaitAfterLookup(null, true, 20000, 600000)).toBe(600000);
    expect(acceptSequencedGenre('Electro', true)).toBe(true);
    expect(acceptSequencedGenre('House', true)).toBe(true);
    expect(acceptSequencedGenre('Electro', false)).toBe(false);
    expect(acceptSequencedGenre('  ', true)).toBe(false);
  });

  it('picks one crate line, with offline ahead of a paused row', () => {
    expect(crateLinkNote({ offline: true, paused: true, busy: true, waiting: true })).toBe('offline');
    expect(crateLinkNote({ offline: false, paused: true, busy: true, waiting: true })).toBe('paused');
    expect(crateLinkNote({ offline: false, paused: false, busy: true, waiting: true })).toBe('busy');
    expect(crateLinkNote({ offline: false, paused: false, busy: false, waiting: true })).toBe('waiting');
    expect(crateLinkNote({ offline: false, paused: false, busy: false, waiting: false })).toBeNull();
  });
});
