import { describe, expect, it } from 'vitest';
import { MATCH_RETRY_LIMIT, matchRetryDelay } from '../src/lib/library-clean.ts';

describe('match retry', () => {
  it('asks a dropped lookup again, then stops', () => {
    expect(matchRetryDelay(1)).toBe(4000);
    expect(matchRetryDelay(2)).toBe(12000);
    expect(matchRetryDelay(MATCH_RETRY_LIMIT)).toBeNull();
    expect(matchRetryDelay(0)).toBeNull();
  });
});
