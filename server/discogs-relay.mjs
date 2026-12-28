/**
 * Discogs relay. Run this on a machine with its own outbound address.
 * The Worker sends the search here so Discogs does not see Cloudflare's shared address.
 *
 *   DISCOGS_TOKEN=... DISCOGS_RELAY_SECRET=... HOST=0.0.0.0 node server/discogs-relay.mjs
 *
 * Then set DISCOGS_RELAY_URL and DISCOGS_RELAY_SECRET on the Worker.
 * The token stays on this machine. The relay does not raise Discogs' own limit.
 */
import { createServer } from 'node:http';

const token = process.env.DISCOGS_TOKEN?.trim() ?? '';
const secret = process.env.DISCOGS_RELAY_SECRET?.trim() ?? '';
const port = Number(process.env.PORT || 8788);
const host = process.env.HOST?.trim() || '127.0.0.1';
const USER_AGENT = 'TrackTidy/0.1 +https://www.track-tidy.com';

function denied(res, status, error) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify({ error }));
}

const server = createServer(async (req, res) => {
  if (!token || !secret) {
    denied(res, 503, 'The relay is missing its Discogs token or secret.');
    return;
  }
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  if (req.method !== 'GET' || url.pathname !== '/v1/database/search') {
    denied(res, 404, 'Not found.');
    return;
  }
  const header = req.headers.authorization ?? '';
  if (header !== `Bearer ${secret}`) {
    denied(res, 401, 'The relay secret does not match.');
    return;
  }
  const target = new URL('https://api.discogs.com/database/search');
  target.search = url.search;
  try {
    const response = await fetch(target, {
      headers: {
        Accept: 'application/vnd.discogs.v2.discogs+json',
        Authorization: `Discogs token=${token}`,
        'User-Agent': USER_AGENT,
      },
      signal: AbortSignal.timeout(25000),
    });
    const body = Buffer.from(await response.arrayBuffer());
    const headers = {
      'content-type': response.headers.get('content-type') || 'application/json',
      'cache-control': 'no-store',
    };
    for (const name of ['retry-after', 'x-discogs-ratelimit', 'x-discogs-ratelimit-used', 'x-discogs-ratelimit-remaining']) {
      const value = response.headers.get(name);
      if (value) headers[name] = value;
    }
    res.writeHead(response.status, headers);
    res.end(body);
  } catch {
    denied(res, 502, 'Discogs could not be reached.');
  }
});

server.listen(port, host);
