const USER_AGENT = 'TrackTidy/0.1 +https://www.track-tidy.com';
const MAX_IMAGE_BYTES = 1_500_000;

/** Hosts the cover proxy may fetch. The browser never loads these directly. */
export function coverImageUrl(value) {
  if (typeof value !== 'string' || value.trim() === '') return '';
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    return '';
  }
  if (url.protocol !== 'https:' || url.username || url.password) return '';
  const host = url.hostname;
  const allowed =
    host === 'i.discogs.com' ||
    host === 'cdn-images.dzcdn.net' ||
    host === 'lastfm-img.freetls.fastly.net' ||
    host.endsWith('.mzstatic.com');
  if (!allowed) return '';
  if (host === 'i.discogs.com' && url.pathname.toLowerCase().includes('spacer')) return '';
  return url.toString();
}

/** Fetch one cover through TrackTidy. The browser cannot read the catalog hosts directly. */
export async function handleDiscogsCover(src, fetchImpl = fetch) {
  const url = coverImageUrl(src);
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
