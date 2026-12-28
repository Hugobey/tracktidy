const USER_AGENT = 'TrackTidy/0.1 +https://www.track-tidy.com';
export const SOURCE_MS = 20000;
/** Last.fm's challenge page can sit open. It must not hold iTunes and Deezer for the full catalog wait. */
export const LASTFM_MS = 4000;

function lastfmTimeout() {
  return process.env.VITEST ? 40 : LASTFM_MS;
}
const CHROME_BINARIES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
];

let chromeQueue = Promise.resolve();

/** Chrome is a local Node tool. Cloudflare never loads these modules. */
async function nodeChrome() {
  try {
    const childName = 'node:child_process';
    const fsName = 'node:fs';
    const [{ spawn }, { existsSync }] = await Promise.all([import(childName), import(fsName)]);
    return { spawn, existsSync };
  } catch {
    return null;
  }
}

async function chromeBinary() {
  const node = await nodeChrome();
  if (!node) return null;
  const path = CHROME_BINARIES.find((item) => node.existsSync(item));
  return path ? { path, spawn: node.spawn } : null;
}

/** Last.fm answers a server request with a JavaScript check. A local browser can finish that check. */
async function readChrome(url) {
  const found = await chromeBinary();
  if (!found) return { failed: true, body: '' };
  const job = chromeQueue.then(() => dumpChrome(found.spawn, found.path, url));
  chromeQueue = job.then(
    () => new Promise((resolve) => setTimeout(resolve, 750)),
    () => new Promise((resolve) => setTimeout(resolve, 750)),
  );
  return job;
}

function dumpChrome(spawn, bin, url) {
  return new Promise((resolve) => {
    const child = spawn(
      bin,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--timeout=20000',
        '--virtual-time-budget=12000',
        '--dump-dom',
        url,
      ],
      { stdio: ['ignore', 'pipe', 'ignore'] },
    );
    const chunks = [];
    let size = 0;
    let settled = false;
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish('');
    }, 22000);
    const finish = (body) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!body || body.includes('Client Challenge') || body.includes('Rate Limited')) {
        resolve({ failed: true, body: '' });
        return;
      }
      resolve({ failed: false, body });
    };
    child.stdout.on('data', (chunk) => {
      size += chunk.length;
      if (size <= 2_000_000) chunks.push(chunk);
    });
    child.on('error', () => finish(''));
    child.on('close', () => finish(Buffer.concat(chunks).toString('utf8')));
  });
}

function norm(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function bare(value) {
  return norm(String(value ?? '').replace(/\([^)]*\)|\[[^\]]*\]/g, ' '));
}

function versionOf(value) {
  const match = String(value ?? '').match(/\(([^)]*)\)/);
  return norm(match?.[1] ?? '');
}

function distance(left, right) {
  if (left === right) return 0;
  if (!left) return right.length;
  if (!right) return left.length;
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const saved = row[j];
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + cost);
      previous = saved;
    }
  }
  return row[right.length];
}

function artistKey(value) {
  return norm(String(value ?? '').split(/\s+(?:feat\.?|ft\.?|featuring)\s+/i)[0]?.split(/\s+[-–—]\s+/)[0] ?? '');
}

/** Same artist, or a one-character slip on a name long enough to be the same person. */
export function artistAccepts(query, candidate) {
  const left = artistKey(query);
  const right = artistKey(candidate);
  if (!left || !right) return false;
  if (left === right) return true;
  return left.length >= 5 && right.length >= 5 && distance(left, right) <= 1;
}

/**
 * A close spelling can replace the filename title.
 * A remix of the same song does not.
 */
export function titleCorrects(query, candidate) {
  const left = bare(query);
  const right = bare(candidate);
  if (!left || !right || left === right) return false;
  const limit = left.length >= 8 ? 2 : 1;
  if (distance(left, right) > limit) return false;
  const queryVersion = versionOf(query);
  const candidateVersion = versionOf(candidate);
  if (queryVersion && !candidateVersion) return false;
  if (!queryVersion && candidateVersion) return false;
  if (queryVersion && candidateVersion && distance(queryVersion, candidateVersion) > 1) return false;
  return true;
}

function titleRank(query, candidate) {
  const left = bare(query);
  const right = bare(candidate);
  if (!left || !right) return -1;
  let rank;
  if (left === right) rank = 100;
  else if (titleCorrects(query, candidate)) rank = 90 - distance(left, right);
  else if (right.startsWith(`${left} `) || left.startsWith(`${right} `)) rank = 70;
  else return -1;
  const queryVersion = versionOf(query);
  const candidateVersion = versionOf(candidate);
  if (queryVersion && candidateVersion && distance(queryVersion, candidateVersion) <= 1) rank += 5;
  if (queryVersion && !candidateVersion) rank -= 15;
  if (!queryVersion && candidateVersion) rank -= 10;
  return rank;
}

function cleanAlbum(name) {
  return String(name ?? '').replace(/\s+-\s+(?:single|ep)$/i, '').trim();
}

function emptyHit() {
  return { artist: '', title: '', album: '', cover: '', tags: [], rank: -1 };
}

function consider(queryArtist, queryTitle, hit) {
  if (!hit || !artistAccepts(queryArtist, hit.artist)) return emptyHit();
  const rank = titleRank(queryTitle, hit.title);
  if (rank < 70) return emptyHit();
  return {
    artist: String(hit.artist ?? '').trim(),
    title: String(hit.title ?? '').trim(),
    album: cleanAlbum(hit.album),
    cover: typeof hit.cover === 'string' ? hit.cover.trim() : '',
    tags: Array.isArray(hit.tags) ? hit.tags.filter((tag) => typeof tag === 'string' && tag.trim()) : [],
    rank,
  };
}

/** One release from the catalogs that agreed, with Discogs still applied later. */
export function combineCatalog(artist, title, hits) {
  const accepted = (Array.isArray(hits) ? hits : []).map((hit) => consider(artist, title, hit)).filter((hit) => hit.rank >= 70);
  if (accepted.length === 0) {
    return { artist: '', title: '', album: '', cover: '', tags: [], lookupFailed: false };
  }
  accepted.sort((left, right) => right.rank - left.rank);
  const best = accepted[0];
  const correcting = accepted.find((hit) => titleCorrects(title, hit.title));
  const tags = [];
  for (const hit of accepted) {
    for (const tag of hit.tags) {
      if (!tags.some((item) => norm(item) === norm(tag))) tags.push(tag.trim());
    }
  }
  const album = accepted.find((hit) => hit.album)?.album ?? '';
  const cover = accepted.find((hit) => hit.cover)?.cover ?? '';
  return {
    artist: best.artist,
    title: correcting ? correcting.title : best.title,
    album,
    cover,
    tags,
    lookupFailed: false,
  };
}

async function getJson(url, fetchImpl) {
  try {
    const response = await fetchImpl(url, {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(SOURCE_MS) : undefined,
    });
    if (!response.ok) return { failed: true, body: null };
    return { failed: false, body: await response.json() };
  } catch {
    return { failed: true, body: null };
  }
}

function enlargeItunes(url) {
  if (typeof url !== 'string' || !url.startsWith('https://')) return '';
  return url.replace(/\/\d+x\d+bb(\.[a-z]+)$/i, '/600x600bb$1');
}

async function searchItunes(artist, title, fetchImpl) {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(`${artist} ${title}`)}&entity=song&limit=8`;
  const result = await getJson(url, fetchImpl);
  if (result.failed) return { failed: true };
  const rows = result.body && Array.isArray(result.body.results) ? result.body.results : [];
  const hits = rows.map((row) => ({
    artist: row?.artistName,
    title: row?.trackName,
    album: row?.collectionName,
    cover: enlargeItunes(row?.artworkUrl100 || row?.artworkUrl60 || ''),
    tags: typeof row?.primaryGenreName === 'string' ? [row.primaryGenreName] : [],
  }));
  return { failed: false, hit: hits };
}

async function searchDeezer(artist, title, fetchImpl) {
  const url = `https://api.deezer.com/search?q=${encodeURIComponent(`${artist} ${title}`)}&limit=8`;
  const result = await getJson(url, fetchImpl);
  if (result.failed) return { failed: true };
  const rows = result.body && Array.isArray(result.body.data) ? result.body.data : [];
  const ranked = rows
    .map((row) =>
      consider(artist, title, {
        artist: row?.artist?.name,
        title: row?.title,
        album: row?.album?.title,
        cover: row?.album?.cover_xl || row?.album?.cover_big || row?.album?.cover_medium || '',
        tags: [],
      }),
    )
    .filter((hit) => hit.rank >= 70)
    .sort((left, right) => right.rank - left.rank);
  const best = ranked[0];
  if (!best) return { failed: false, hit: [] };
  const albumId = rows.find((row) => row?.title === best.title && row?.artist?.name === best.artist)?.album?.id;
  let tags = [];
  if (albumId) {
    const album = await getJson(`https://api.deezer.com/album/${albumId}`, fetchImpl);
    const genres = album.body?.genres?.data;
    if (Array.isArray(genres)) tags = genres.map((genre) => genre?.name).filter((name) => typeof name === 'string');
  }
  return { failed: false, hit: [{ ...best, tags }] };
}

const BROWSER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

async function getHtml(url, fetchImpl, timeoutMs = SOURCE_MS) {
  try {
    const response = await fetchImpl(url, {
      headers: { Accept: 'text/html', 'Accept-Language': 'en', 'User-Agent': BROWSER_AGENT },
      signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined,
    });
    if (!response.ok) return { failed: true, body: '' };
    const body = await response.text();
    if (body.includes('Client Challenge') && fetchImpl === fetch && !process.env.VITEST) return readChrome(url);
    if (!body || body.includes('Client Challenge') || body.includes('Rate Limited')) return { failed: true, body: '' };
    return { failed: false, body };
  } catch {
    return { failed: true, body: '' };
  }
}

function decodeHtml(value) {
  return String(value ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, digits) => {
      const code = Number(digits);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function lastfmDecode(segment) {
  const spaced = String(segment ?? '').replace(/\+/g, ' ');
  try {
    return decodeHtml(decodeURIComponent(spaced));
  } catch {
    return decodeHtml(spaced);
  }
}

function attr(tag, name) {
  const match = String(tag ?? '').match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, 'i'));
  return match?.[1] ?? '';
}

function anchor(html) {
  const match = String(html ?? '').match(/<a\b([^>]*)>([\s\S]*?)<\/a>/i);
  if (!match) return { href: '', text: '', title: '' };
  return { href: attr(match[1], 'href'), text: decodeHtml(match[2]), title: decodeHtml(attr(match[1], 'title')) };
}

function musicParts(href) {
  const path = String(href ?? '').split('?')[0];
  const match = path.match(/^\/music\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?\/?$/);
  if (!match) return { artist: '', album: '', title: '' };
  const second = match[2] ?? '';
  return {
    artist: lastfmDecode(match[1]),
    album: second && second !== '_' ? lastfmDecode(second) : '',
    title: match[3] ? lastfmDecode(match[3]) : '',
  };
}

function tracksHtml(html) {
  const marker = html.search(/\/search\/tracks/i);
  if (marker < 0) return '';
  const close = html.indexOf('</h2>', marker);
  if (close < 0) return '';
  const start = close + '</h2>'.length;
  const next = html.indexOf('<h2', start);
  return html.slice(start, next < 0 ? html.length : next);
}

function cell(row, className) {
  const match = row.match(new RegExp(`<td\\b[^>]*\\b${className}\\b[^>]*>[\\s\\S]*?<\\/td>`, 'i'));
  return match?.[0] ?? '';
}

function enlargeLastfm(url) {
  const clean = decodeHtml(url);
  if (!clean.startsWith('https://lastfm-img.freetls.fastly.net/')) return '';
  return clean.replace(/\/i\/u\/[^/]+\//, '/i/u/300x300/');
}

/** The search row has no tags. The first track's own page lists them. */
function pageTags(html) {
  const list =
    html.match(/<ul\b[^>]*\btags-list--global\b[^>]*>[\s\S]*?<\/ul>/i)?.[0] ??
    html.match(/<ul\b[^>]*\btags-list\b[^>]*>[\s\S]*?<\/ul>/i)?.[0] ??
    '';
  if (!list) return [];
  const tags = [];
  const re = /<a\b[^>]*href="\/tag\/[^"]+"[^>]*>([\s\S]*?)<\/a>/gi;
  let found = re.exec(list);
  while (found && tags.length < 8) {
    const name = decodeHtml(found[1]);
    if (name && !tags.some((tag) => norm(tag) === norm(name))) tags.push(name);
    found = re.exec(list);
  }
  return tags;
}

function firstTrack(html) {
  const section = tracksHtml(html);
  const row = section.match(/<tr\b[^>]*\bchartlist-row\b[^>]*>[\s\S]*?<\/tr>/i)?.[0] ?? '';
  if (!row) return null;
  const name = anchor(cell(row, 'chartlist-name'));
  const artistCell = anchor(cell(row, 'chartlist-artist'));
  const art = row.match(/<a\b[^>]*\bcover-art\b[^>]*>[\s\S]*?<\/a>/i)?.[0] ?? '';
  const named = musicParts(name.href);
  const artist = artistCell.text || artistCell.title || named.artist;
  const title = name.text || name.title || named.title;
  if (!artist || !title) return null;
  return {
    artist,
    title,
    album: musicParts(anchor(art).href).album,
    cover: enlargeLastfm(art.match(/\bsrc\s*=\s*"([^"]+)"/i)?.[1] ?? ''),
    trackHref: name.href.startsWith('/music/') ? name.href : '',
  };
}

async function searchLastfm(artist, title, fetchImpl) {
  const wait = lastfmTimeout();
  const page = await getHtml(`https://www.last.fm/search?${new URLSearchParams({ q: `${artist} ${title}` })}`, fetchImpl, wait);
  if (page.failed) return { failed: true };
  const track = firstTrack(page.body);
  if (!track) return { failed: false, hit: [] };
  let tags = [];
  if (track.trackHref) {
    const detail = await getHtml(new URL(track.trackHref, 'https://www.last.fm').href, fetchImpl, wait);
    if (!detail.failed) tags = pageTags(detail.body);
  }
  return {
    failed: false,
    hit: [{ artist: track.artist, title: track.title, album: track.album, cover: track.cover, tags }],
  };
}

/** One catalog. The lookup calls these in order instead of all at once. */
export async function searchCatalogProvider(provider, artist, title, fetchImpl = fetch) {
  if (provider === 'deezer') return searchDeezer(artist, title, fetchImpl);
  if (provider === 'itunes') return searchItunes(artist, title, fetchImpl);
  return { failed: true, hit: [] };
}

function emptyBody(lookupFailed) {
  return { artist: '', title: '', album: '', cover: '', tags: [], lookupFailed };
}

/**
 * iTunes, Deezer, and the Last.fm search page at the same time.
 * Last.fm uses the first row in the Tracks section. A miss from one catalog does not drop the others.
 */
export async function handleCatalog(artistRaw, titleRaw, fetchImpl = fetch) {
  const artist = typeof artistRaw === 'string' ? artistRaw.trim() : '';
  const title = typeof titleRaw === 'string' ? titleRaw.trim() : '';
  if (!artist || !title) return { status: 400, body: emptyBody(false) };
  const results = await Promise.all([
    searchItunes(artist, title, fetchImpl),
    searchDeezer(artist, title, fetchImpl),
    searchLastfm(artist, title, fetchImpl),
  ]);
  const hits = results.flatMap((result) => (result && Array.isArray(result.hit) ? result.hit : []));
  const failed = results.length > 0 && results.every((result) => result?.failed === true);
  if (hits.length === 0) return { status: 200, body: emptyBody(failed) };
  return { status: 200, body: { ...combineCatalog(artist, title, hits), lookupFailed: false } };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ ...emptyBody(false), error: 'Use a GET request.' });
    return;
  }
  const result = await handleCatalog(req.query?.artist, req.query?.title);
  res.setHeader('Cache-Control', 'no-store');
  res.status(result.status).json(result.body);
}
