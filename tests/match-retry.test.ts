import { describe, expect, it } from 'vitest';
import { BLANK_FILL_LIMIT, MATCH_RETRY_LIMIT, blankFillDelay, matchRetryDelay } from '../src/lib/library-clean.ts';

describe('match retry', () => {
  it('asks a dropped lookup again, then stops', () => {
    expect(matchRetryDelay(1)).toBe(4000);
    expect(matchRetryDelay(2)).toBe(12000);
    expect(matchRetryDelay(MATCH_RETRY_LIMIT)).toBeNull();
    expect(matchRetryDelay(0)).toBeNull();
  });

  it('walks an empty genre again, then leaves it', () => {
    expect(blankFillDelay(1)).toBe(15000);
    expect(blankFillDelay(2)).toBe(45000);
    expect(blankFillDelay(BLANK_FILL_LIMIT)).toBeNull();
    expect(blankFillDelay(0)).toBeNull();
  });
});
