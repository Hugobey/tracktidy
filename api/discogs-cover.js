import { discogsImageUrl } from './discogs-genre.js';

const USER_AGENT = 'TrackTidy/0.1 +https://www.track-tidy.com';
const MAX_IMAGE_BYTES = 1_500_000;

/** Fetch one Discogs cover through TrackTidy. The browser cannot read i.discogs.com directly. */
export async function handleDiscogsCover(src, fetchImpl = fetch) {
  const url = discogsImageUrl(src);
  if (!url) return { status: 400, body: null, type: '' };
  let response;
  try {
    response = await fetchImpl(url, {
      redirect: 'manual',
      headers: { Accept: 'image/jpeg,image/png', 'User-Agent': USER_AGENT },
    });
  } catch {
    return { status: 502, body: null, type: '' };
  }
  if (response.status >= 300 && response.status < 400) return { status: 502, body: null, type: '' };
  if (!response.ok) return { status: 502, body: null, type: '' };
  const type = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (type !== 'image/jpeg' && type !== 'image/png') return { status: 502, body: null, type: '' };
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) return { status: 502, body: null, type: '' };
  return { status: 200, body: bytes, type };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Use a GET request.' });
    return;
  }
  const result = await handleDiscogsCover(req.query?.src);
  res.setHeader('Cache-Control', result.status === 200 ? 'public, max-age=86400' : 'no-store');
  if (result.status !== 200 || !result.body) {
    res.status(result.status).json({ error: 'That cover could not be loaded.' });
    return;
  }
  res.setHeader('Content-Type', result.type);
  res.status(200).end(Buffer.from(result.body));
}
