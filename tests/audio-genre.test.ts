import { describe, expect, it } from 'vitest';
import { genreFromAudioLabels, resolveRowGenre } from '../src/lib/audio-genre.ts';

describe('audio genre model', () => {
  it('maps the Discogs400 style names onto the dropdown', () => {
    expect(
      genreFromAudioLabels([
        { label: 'Electronic---Trance', score: 0.52 },
        { label: 'Electronic---Tech Trance', score: 0.45 },
        { label: 'Electronic---Hands Up', score: 0.23 },
      ]),
    ).toBe('Trance');
    expect(
      genreFromAudioLabels([
        { label: 'Electronic---Drum n Bass', score: 0.32 },
        { label: 'Electronic---Jungle', score: 0.2 },
      ]),
    ).toBe('Drum & Bass');
    expect(genreFromAudioLabels([{ label: 'Electronic---Tech House', score: 0.6 }])).toBe('Tech House');
  });

  it('ignores a score too soft to trust', () => {
    expect(genreFromAudioLabels([{ label: 'Electronic---House', score: 0.07 }])).toBe('');
  });

  it('keeps the file genre when Discogs is empty and the model is not installed', async () => {
    const decision = await resolveRowGenre(
      new ArrayBuffer(8),
      'House',
      false,
      async () => ({
        genre: '',
        lookupFailed: false,
        unavailable: true,
      }),
      true,
    );
    expect(decision).toEqual({ genre: 'House', genreFailed: false });
  });

  it('uses the model when Discogs returns an empty style list', async () => {
    const decision = await resolveRowGenre(
      new ArrayBuffer(8),
      '',
      false,
      async () => ({
        genre: 'Trance',
        lookupFailed: false,
        unavailable: false,
      }),
      true,
    );
    expect(decision).toEqual({ genre: 'Trance', genreFailed: false });
  });

  it('does not call the model when Discogs already returned a style', async () => {
    let called = false;
    const decision = await resolveRowGenre(new ArrayBuffer(8), 'House', false, async () => {
      called = true;
      return { genre: 'Trance', lookupFailed: false, unavailable: false };
    });
    expect(called).toBe(false);
    expect(decision).toEqual({ genre: 'House', genreFailed: false });
  });

  it('does not call the model when Discogs is busy', async () => {
    let called = false;
    const decision = await resolveRowGenre(new ArrayBuffer(8), '', true, async () => {
      called = true;
      return { genre: 'Trance', lookupFailed: false, unavailable: false };
    }, true);
    expect(called).toBe(false);
    expect(decision).toEqual({ genre: '', genreFailed: true });
  });

  it('retries later when the model fails on an empty Discogs list', async () => {
    const decision = await resolveRowGenre(
      new ArrayBuffer(8),
      '',
      false,
      async () => ({
        genre: '',
        lookupFailed: true,
        unavailable: false,
      }),
      true,
    );
    expect(decision).toEqual({ genre: '', genreFailed: true });
  });

  it('does not call the model when the file is not in the crate', async () => {
    let called = false;
    const decision = await resolveRowGenre(null, '', false, async () => {
      called = true;
      return { genre: 'Trance', lookupFailed: false, unavailable: false };
    }, true);
    expect(called).toBe(false);
    expect(decision).toEqual({ genre: '', genreFailed: false });
  });
});
