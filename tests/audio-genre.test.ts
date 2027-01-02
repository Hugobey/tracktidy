import { describe, expect, it } from 'vitest';
import { clipForListener, genreFromAudioLabels, resolveRowGenre, shouldHearTrack } from '../src/lib/audio-genre.ts';
import { LISTENER_MS, listenerTarget, proxyAudioGenre } from '../worker/audio-listener.js';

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
    expect(genreFromAudioLabels([{ label: 'Electronic---Experimental', score: 0.46 }])).toBe('Experimental');
    expect(genreFromAudioLabels([{ label: 'Electronic---Drone', score: 0.31 }])).toBe('Drone');
    expect(genreFromAudioLabels([{ label: 'Electronic---IDM', score: 0.4 }])).toBe('IDM');
    expect(genreFromAudioLabels([{ label: 'Hip Hop---Trap', score: 0.55 }])).toBe('Trap');
    expect(genreFromAudioLabels([{ label: 'Electronic---Electro', score: 0.4 }])).toBe('Electro');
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
    expect(decision).toEqual({ genre: 'House', genreFailed: false, fromListener: false });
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
    expect(decision).toEqual({ genre: 'Trance', genreFailed: false, fromListener: true });
  });

  it('replaces a Discogs style with the listener', async () => {
    let called = false;
    const decision = await resolveRowGenre(new ArrayBuffer(8), 'House', false, async () => {
      called = true;
      return { genre: 'Trance', lookupFailed: false, unavailable: false };
    });
    expect(called).toBe(true);
    expect(decision).toEqual({ genre: 'Trance', genreFailed: false, fromListener: true });
  });

  it('listens when Discogs is busy and keeps a specific style', async () => {
    let called = false;
    const decision = await resolveRowGenre(new ArrayBuffer(8), '', true, async () => {
      called = true;
      return { genre: 'Trance', lookupFailed: false, unavailable: false };
    }, true);
    expect(called).toBe(true);
    expect(decision).toEqual({ genre: 'Trance', genreFailed: false, fromListener: true });
  });

  it('keeps a listener label that matches the dropdown', async () => {
    const decision = await resolveRowGenre(new ArrayBuffer(8), '', true, async () => ({
      genre: 'Electro',
      lookupFailed: false,
      unavailable: false,
    }), true);
    expect(decision).toEqual({ genre: 'Electro', genreFailed: false, fromListener: true });
  });

  it('keeps the busy failure when the listener is not running', async () => {
    const decision = await resolveRowGenre(new ArrayBuffer(8), '', true, async () => ({
      genre: '',
      lookupFailed: false,
      unavailable: true,
    }), true);
    expect(decision).toEqual({ genre: '', genreFailed: true, fromListener: false });
  });

  it('sends a short middle clip and waits a minute before hearing the same track again', () => {
    const bytes = new Uint8Array(4_000_000);
    bytes[2_000_000] = 0xff;
    bytes[2_000_001] = 0xfb;
    const clip = clipForListener(bytes);
    expect(clip.byteLength).toBeLessThan(bytes.byteLength);
    expect(clip.byteLength).toBeLessThanOrEqual(1_500_000);
    expect(shouldHearTrack(0, 1_000)).toBe(true);
    expect(shouldHearTrack(5_000, 1_000)).toBe(false);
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
    expect(decision).toEqual({ genre: '', genreFailed: true, fromListener: false });
  });

  it('does not call the model when the file is not in the crate', async () => {
    let called = false;
    const decision = await resolveRowGenre(null, '', false, async () => {
      called = true;
      return { genre: 'Trance', lookupFailed: false, unavailable: false };
    }, true);
    expect(called).toBe(false);
    expect(decision).toEqual({ genre: '', genreFailed: false, fromListener: false });
  });
});

describe('audio listener proxy', () => {
  it('refuses a public http listener', () => {
    expect(listenerTarget({ AUDIO_LISTENER_URL: 'http://example.com/v1/listen', AUDIO_LISTENER_SECRET: 's' })).toBeNull();
    expect(listenerTarget({ AUDIO_LISTENER_URL: 'https://listen.example/v1/listen', AUDIO_LISTENER_SECRET: 's' })?.url).toBe(
      'https://listen.example/v1/listen',
    );
  });

  it('answers unavailable when the listener is not configured', async () => {
    const response = await proxyAudioGenre(new Request('https://track-tidy.com/api/audio-genre', { method: 'POST' }), {});
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ labels: [], error: 'unavailable' });
  });

  it('waits long enough for a slow upload and the model', () => {
    expect(LISTENER_MS).toBe(180_000);
  });

  it('forwards one clip and returns the listener JSON', async () => {
    let forwarded = '';
    const response = await proxyAudioGenre(
      new Request('https://track-tidy.com/api/audio-genre', {
        method: 'POST',
        body: 'clip',
        headers: { 'content-length': '4' },
      }),
      { AUDIO_LISTENER_URL: 'https://listen.example/v1/listen', AUDIO_LISTENER_SECRET: 'secret' },
      async (_url, init) => {
        forwarded = String(init?.headers && 'authorization' in init.headers ? init.headers.authorization : '');
        return new Response(JSON.stringify({ labels: [{ label: 'Electronic---House', score: 0.4 }] }), { status: 200 });
      },
    );
    expect(forwarded).toBe('Bearer secret');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ labels: [{ label: 'Electronic---House', score: 0.4 }] });
  });

  it('rejects a clip that is too large before calling the listener', async () => {
    let called = false;
    const response = await proxyAudioGenre(
      new Request('https://track-tidy.com/api/audio-genre', {
        method: 'POST',
        headers: { 'content-length': '3000000' },
      }),
      { AUDIO_LISTENER_URL: 'https://listen.example/v1/listen', AUDIO_LISTENER_SECRET: 'secret' },
      async () => {
        called = true;
        return new Response('{}');
      },
    );
    expect(called).toBe(false);
    expect(response.status).toBe(413);
  });
});
