import { describe, expect, it } from 'vitest';
import { discogsStyleNames, handleDiscogsGenre } from '../api/discogs-genre.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Discogs genre lookup', () => {
  it('puts styles ahead of the broader genre and drops duplicates', () => {
    expect(
      discogsStyleNames({
        results: [
          { style: ['Electro House', 'Synth-pop'], genre: ['Electronic'] },
          { style: ['electro house'], genre: ['House'] },
        ],
      }),
    ).toEqual(['Electro House', 'Synth-pop', 'Electronic', 'House']);
  });

  it('does not call Discogs when the token is missing', async () => {
    let called = false;
    const result = await handleDiscogsGenre('Kavinsky', 'Nightcall', '', () => {
      called = true;
      return Promise.resolve(jsonResponse({}));
    });
    expect(called).toBe(false);
    expect(result.status).toBe(503);
    expect(result.body.styles).toEqual([]);
  });

  it('reads styles from a release search', async () => {
    let url = '';
    let auth = '';
    const result = await handleDiscogsGenre('Kavinsky', 'Nightcall', 'token-test', (input, init) => {
      url = String(input);
      auth = new Headers(init?.headers).get('Authorization') ?? '';
      return Promise.resolve(
        jsonResponse({
          results: [{ style: ['Tech House'], genre: ['Electronic'] }],
        }),
      );
    });
    expect(result).toEqual({ status: 200, body: { styles: ['Tech House', 'Electronic'] } });
    expect(url).toContain('type=release');
    expect(url).toContain('track=Nightcall');
    expect(url).toContain('artist=Kavinsky');
    expect(auth).toBe('Discogs token=token-test');
    expect(url).not.toContain('token-test');
  });

  it('reports a busy Discogs response', async () => {
    const result = await handleDiscogsGenre('Fisher', 'Losing It', 'token-test', () =>
      Promise.resolve(new Response('', { status: 429 })),
    );
    expect(result.status).toBe(429);
    expect(result.body.styles).toEqual([]);
  });
});
