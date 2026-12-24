import { describe, expect, it } from 'vitest';
import { handleApi } from '../worker/index.js';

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

  it('does not publish the local checkout route', async () => {
    const response = await handleApi(new Request('https://tracktidy.test/api/dev-checkout', { method: 'POST' }), {});
    expect(response.status).toBe(404);
  });
});
