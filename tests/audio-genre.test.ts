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

  it('keeps the Discogs genre when the model is not installed', async () => {
    const decision = await resolveRowGenre(new ArrayBuffer(8), 'House', false, async () => ({
      genre: '',
      lookupFailed: false,
      unavailable: true,
    }));
    expect(decision).toEqual({ genre: 'House', genreFailed: false });
  });

  it('uses the model when it hears a dropdown genre', async () => {
    const decision = await resolveRowGenre(new ArrayBuffer(8), '', true, async () => ({
      genre: 'Trance',
      lookupFailed: false,
      unavailable: false,
    }));
    expect(decision).toEqual({ genre: 'Trance', genreFailed: false });
  });

  it('does not call the model when the file is not in the crate', async () => {
    let called = false;
    const decision = await resolveRowGenre(null, 'Techno', false, async () => {
      called = true;
      return { genre: 'Trance', lookupFailed: false, unavailable: false };
    });
    expect(called).toBe(false);
    expect(decision).toEqual({ genre: 'Techno', genreFailed: false });
  });
});
