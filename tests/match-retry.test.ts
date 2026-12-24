import { describe, expect, it } from 'vitest';
import { GENRE_RETRY_MS, blankFillDelay, matchRetryDelay } from '../src/lib/library-clean.ts';

describe('match retry', () => {
  it('asks a dropped lookup again until a genre is written', () => {
    expect(matchRetryDelay(1)).toBe(4000);
    expect(matchRetryDelay(2)).toBe(12000);
    expect(matchRetryDelay(3)).toBe(GENRE_RETRY_MS);
    expect(matchRetryDelay(8)).toBe(GENRE_RETRY_MS);
    expect(matchRetryDelay(0)).toBeNull();
  });

  it('keeps walking an empty genre until a label is written', () => {
    expect(blankFillDelay(1)).toBe(GENRE_RETRY_MS);
    expect(blankFillDelay(6)).toBe(GENRE_RETRY_MS);
    expect(blankFillDelay(0)).toBeNull();
  });
});
