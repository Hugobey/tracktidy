import { describe, expect, it } from 'vitest';
import worker, { handleApi } from '../worker/index.js';

describe('Cloudflare API worker', () => {
  it('keeps a missing Discogs token from calling Discogs', async () => {
    const previous = process.env.DISCOGS_TOKEN;
    delete process.env.DISCOGS_TOKEN;
    const response = await handleApi(new Request('https://tracktidy.test/api/discogs-genre?artist=Romanthony&title=Bring%20U%20Up'), {});
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.styles).toEqual([]);
    if (previous === undefined) delete process.env.DISCOGS_TOKEN;
    else process.env.DISCOGS_TOKEN = previous;
  });

  it('uses the token passed by the worker binding', async () => {
    const previous = process.env.DISCOGS_TOKEN;
    delete process.env.DISCOGS_TOKEN;
    const response = await handleApi(
      new Request('https://tracktidy.test/api/discogs-genre?artist=&title='),
      { DISCOGS_TOKEN: 'token-test' },
    );
    expect(process.env.DISCOGS_TOKEN).toBe('token-test');
    expect(response.status).toBe(400);
    if (previous === undefined) delete process.env.DISCOGS_TOKEN;
    else process.env.DISCOGS_TOKEN = previous;
  });

  it('rejects a POST to a GET route', async () => {
    const response = await handleApi(new Request('https://tracktidy.test/api/catalog', { method: 'POST' }), {});
    expect(response.status).toBe(405);
  });

  it('returns the PostHog settings stored on the worker', async () => {
    const previousKey = process.env.VITE_POSTHOG_KEY;
    const previousHost = process.env.VITE_POSTHOG_HOST;
    const key = `phc_${'a'.repeat(44)}`;
    try {
      const response = await handleApi(new Request('https://tracktidy.test/api/posthog-config'), {
        VITE_POSTHOG_KEY: key,
        VITE_POSTHOG_HOST: 'https://eu.i.posthog.com',
      });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ key, host: 'https://eu.i.posthog.com' });
      const missing = await handleApi(new Request('https://tracktidy.test/api/posthog-config'), {
        VITE_POSTHOG_KEY: 'phc_short',
      });
      expect(await missing.json()).toEqual({ key: null, host: null });
    } finally {
      if (previousKey === undefined) delete process.env.VITE_POSTHOG_KEY;
      else process.env.VITE_POSTHOG_KEY = previousKey;
      if (previousHost === undefined) delete process.env.VITE_POSTHOG_HOST;
      else process.env.VITE_POSTHOG_HOST = previousHost;
    }
  });

  it('answers the listener route without loading a model', async () => {
    const response = await worker.fetch(new Request('https://tracktidy.test/api/audio-genre', { method: 'POST', body: 'clip' }), {});
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ labels: [], error: 'unavailable' });
  });

  it('does not publish the local checkout route', async () => {
    const response = await handleApi(new Request('https://tracktidy.test/api/dev-checkout', { method: 'POST' }), {});
    expect(response.status).toBe(404);
  });
});
