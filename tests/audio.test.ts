import { describe, expect, it } from 'vitest';
import { analysisWindow, withTimeout } from '../src/lib/audio.ts';

describe('analysis timeout', () => {
  it('stops work that never finishes and explains why', async () => {
    await expect(withTimeout(new Promise(() => undefined), 15, 'Reading was stopped.')).rejects.toThrow(
      'Reading was stopped.',
    );
  });

  it('returns the result when the work finishes first', async () => {
    await expect(withTimeout(Promise.resolve('ready'), 50, 'stopped')).resolves.toBe('ready');
  });
});

describe('analysis window', () => {
  it('listens to a short track in full and a long track at the middle minute', () => {
    expect(analysisWindow(45)).toEqual({ offset: 0, seconds: 45, full: true });
    expect(analysisWindow(90)).toEqual({ offset: 0, seconds: 90, full: true });
    expect(analysisWindow(450)).toEqual({ offset: 195, seconds: 60, full: false });
    expect(analysisWindow(120)).toEqual({ offset: 30, seconds: 60, full: false });
  });
});
