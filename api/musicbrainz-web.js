import { createHash } from 'node:crypto';

/** MusicBrainz blocks generic clients. The contact URL is required. */
export const MUSICBRAINZ_USER_AGENT = 'TrackTidy/0.1 ( https://www.track-tidy.com )';

const PAGE_MS = 15000;
const MAX_BODY = 1_000_000;
const HOST = 'musicbrainz.org';

/**
 * Words that mark a different recording.
 * They change the order. They do not drop the only remaining match.
 */
const OTHER_VERSION = ['live', 'remix', 'karaoke', 'lullaby', 'tribute', 'bootleg', 'dj', 'unplugged', 'cappella'];

function decode(value) {
  return String(value ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Number(num)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function words(value) {
  return decode(value)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function hasWord(value, word) {
  return ` ${words(value)} `.includes(` ${word} `);
}

/** Recording rows from a MusicBrainz search page. */
export function parseSearchRows(html) {
  const rows = [];
  const parts = String(html ?? '').split(/<tr\b/i).slice(1);
  for (const part of parts) {
    const chunk = part.split(/<\/tr>/i)[0];
    const recording = chunk.match(/href="\/recording\/([0-9a-f-]{36})"/i);
    if (!recording) continue;
    const title = decode((chunk.match(/href="\/recording\/[0-9a-f-]{36}"[^>]*>\s*<bdi>([^<]*)<\/bdi>/i) || [])[1]);
    if (!title) continue;
    const score = Number((chunk.match(/data-score="(\d+)"/) || [])[1]);
    const comment = decode((chunk.match(/<span class="comment">([\s\S]*?)<\/span>/i) || [])[1] || '');
    const artists = [...chunk.matchAll(/href="\/artist\/[0-9a-f-]{36}"[^>]*>([^<]+)</gi)].map((match) => decode(match[1])).filter(Boolean);
    const album = decode((chunk.match(/href="\/release\/[0-9a-f-]{36}"[^>]*>\s*<bdi>([^<]*)<\/bdi>/i) || [])[1] || '');
    rows.push({
      id: recording[1],
      title,
      artists,
      comment,
      album,
      score: Number.isFinite(score) ? score : 0,
    });
  }
  return rows;
}

/** Lucene query for the website's advanced search. The JSON API is not used. */
export function luceneQuery(artist, title, album = '') {
  const clean = (value) => String(value ?? '').replace(/["\\]/g, '').trim().slice(0, 120);
  const name = clean(artist);
  const song = clean(title);
  if (!name || !song) return '';
  let query = `recording:"${song}" AND artist:"${name}"`;
  const release = clean(album);
  if (release) query += ` AND release:"${release}"`;
  return query;
}

/**
 * Matching rows, best first.
 * The artist and title come from the file or from iTunes. MusicBrainz's own score is only a tie break.
 * A known album is preferred. A lullaby cover can outscore the real track, so the artist still has to match.
 */
export function rankRecordings(rows, artist, title, album = '') {
  const wantArtist = words(artist);
  const wantTitle = words(title);
  const wantAlbum = words(album);
  if (!wantArtist || !wantTitle) return [];
  const ranked = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const names = (row?.artists ?? []).map(words).filter(Boolean);
    const artistOk = names.some((name) => name === wantArtist || name.startsWith(`${wantArtist} `) || wantArtist.startsWith(`${name} `));
    if (!artistOk) continue;
    const got = words(row.title);
    let base = 0;
    if (got === wantTitle) base = 100;
    else if (got.startsWith(`${wantTitle} `)) base = 82;
    else if (wantTitle.startsWith(`${got} `)) base = 74;
    else continue;
    let penalty = 0;
    const extra = `${row.comment || ''} ${row.title || ''}`;
    for (const word of OTHER_VERSION) {
      if (hasWord(extra, word) && !hasWord(title, word)) penalty += 30;
    }
    let sort = base - penalty + Math.min(5, Math.round((Number(row.score) || 0) / 25));
    if (wantAlbum) {
      const gotAlbum = words(row.album);
      if (gotAlbum === wantAlbum || gotAlbum.startsWith(`${wantAlbum} `)) sort += 25;
    }
    if (base >= 70) ranked.push({ row, sort });
  }
  ranked.sort((left, right) => right.sort - left.sort);
  return ranked.map((item) => item.row);
}

export function pickRecording(rows, artist, title, album = '') {
  return rankRecordings(rows, artist, title, album)[0] ?? null;
}

/** Genre names from a recording page. "(none)" is an empty list. */
export function parseRecordingGenres(html) {
  const block = String(html ?? '').match(/<div class="genre-list">([\s\S]*?)<\/div>/i);
  if (!block) return [];
  const fromBdi = [...block[1].matchAll(/<bdi>([^<]+)<\/bdi>/gi)].map((match) => decode(match[1]));
  const fromLinks = [...block[1].matchAll(/href="\/(?:genre|tag)\/[^"]+"[^>]*>([^<]+)</gi)].map((match) => decode(match[1]));
  const names = [];
  for (const name of [...fromBdi, ...fromLinks]) {
    if (!name || /^\(?none\)?$/i.test(name)) continue;
    if (names.some((item) => item.toLowerCase() === name.toLowerCase())) continue;
    names.push(name);
    if (names.length >= 8) break;
  }
  return names;
}

/** A release or release group on this page that matches the album we already know. */
export function pickReleasePath(html, album = '', kind = '') {
  const links = [];
  const pattern = /href="\/(release-group|release)\/([0-9a-f-]{36})"[^>]*>\s*<bdi>([^<]*)<\/bdi>/gi;
  for (const match of String(html ?? '').matchAll(pattern)) {
    if (kind && match[1] !== kind) continue;
    links.push({ kind: match[1], id: match[2], title: decode(match[3]) });
  }
  if (links.length === 0) return '';
  const want = words(album);
  const matched = want
    ? links.find((link) => {
      const got = words(link.title);
      return got === want || got.startsWith(`${want} `) || want.startsWith(`${got} `);
    })
    : null;
  const chosen = matched || links.find((link) => link.kind === 'release-group') || links[0];
  return `/${chosen.kind}/${chosen.id}`;
}

/** The website check. `d` is how many leading zeros the SHA-256 hash must have. */
export function parseBrowserCheck(html) {
  const page = String(html ?? '');
  if (!page.includes('Verifying your browser')) return null;
  const c = (page.match(/\bc="([0-9a-f]+)"/) || [])[1];
  const t = (page.match(/\bt="(\d+)"/) || [])[1];
  const d = Number((page.match(/\bd=(\d+)/) || [])[1]);
  if (!c || !t || !Number.isInteger(d) || d < 1) return null;
  return { c, t, d };
}

/** Solve one check. Difficulty above 5 is refused so a lookup cannot spin. */
export function solveBrowserCheck(c, difficulty) {
  const d = Number(difficulty);
  if (!c || !Number.isInteger(d) || d < 1 || d > 5) return '';
  const prefix = '0'.repeat(d);
  const limit = d >= 5 ? 2_000_000 : 500_000;
  for (let n = 0; n < limit; n += 1) {
    const hash = createHash('sha256').update(String(c) + n).digest('hex');
    if (hash.startsWith(prefix)) return String(n);
  }
  return '';
}

function openSocket(connect) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error, socket) => {
      if (settled) return;
      settled = true;
      if (error) reject(error instanceof Error ? error : new Error('MusicBrainz connection failed'));
      else resolve(socket);
    };
    const socket = connect({ host: HOST, port: 443, servername: HOST }, () => {
      if (typeof socket.setTimeout === 'function') socket.setTimeout(0);
      finish(null, socket);
    });
    socket.once('error', (error) => {
      socket.destroy();
      finish(error);
    });
    if (typeof socket.setTimeout === 'function') {
      socket.setTimeout(PAGE_MS, () => {
        socket.destroy();
        finish(new Error('timeout'));
      });
    }
  });
}

function createSession(socket) {
  let buffer = Buffer.alloc(0);
  let waiter = null;
  let failed = null;
  const cookies = [];
  const wake = () => {
    if (!waiter) return;
    const current = waiter;
    waiter = null;
    current();
  };
  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    wake();
  });
  socket.on('error', (error) => {
    failed = error instanceof Error ? error : new Error('MusicBrainz connection failed');
    wake();
  });
  socket.on('end', () => {
    failed = failed || new Error('MusicBrainz closed the connection');
    wake();
  });

  function waitFor(size) {
    if (buffer.length >= size) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        waiter = null;
        reject(new Error('timeout'));
      }, PAGE_MS);
      const finish = () => {
        if (buffer.length >= size) {
          clearTimeout(timer);
          resolve();
          return;
        }
        if (failed) {
          clearTimeout(timer);
          reject(failed);
          return;
        }
        waiter = finish;
      };
      waiter = finish;
    });
  }

  async function takeUntil(pattern) {
    const needle = Buffer.from(pattern);
    while (buffer.indexOf(needle) === -1) {
      if (failed) throw failed;
      await waitFor(buffer.length + 1);
    }
    const at = buffer.indexOf(needle);
    const slice = buffer.subarray(0, at);
    buffer = buffer.subarray(at + needle.length);
    return slice;
  }

  async function takeBytes(size) {
    await waitFor(size);
    const slice = buffer.subarray(0, size);
    buffer = buffer.subarray(size);
    return slice;
  }

  async function readChunked() {
    const parts = [];
    let total = 0;
    while (total < MAX_BODY) {
      const line = (await takeUntil('\r\n')).toString('ascii');
      const size = Number.parseInt(line.split(';')[0], 16);
      if (!Number.isFinite(size) || size < 0) throw new Error('MusicBrainz sent a bad page');
      if (size === 0) {
        while (true) {
          const trailer = await takeUntil('\r\n');
          if (trailer.length === 0) break;
        }
        break;
      }
      parts.push(await takeBytes(size));
      total += size;
      await takeBytes(2);
    }
    return Buffer.concat(parts);
  }

  function rememberCookies(headers) {
    const raw = headers['set-cookie'] || [];
    for (const item of raw) {
      const pair = String(item).split(';')[0].trim();
      const name = pair.split('=')[0];
      if (!name) continue;
      const index = cookies.findIndex((cookie) => cookie.startsWith(`${name}=`));
      if (index >= 0) cookies.splice(index, 1);
      cookies.push(pair);
    }
  }

  async function readResponse() {
    const head = (await takeUntil('\r\n\r\n')).toString('latin1');
    const [statusLine, ...headerLines] = head.split('\r\n');
    const status = Number((statusLine.match(/\s(\d{3})\b/) || [])[1]);
    const headers = {};
    for (const line of headerLines) {
      const split = line.indexOf(':');
      if (split < 0) continue;
      const key = line.slice(0, split).trim().toLowerCase();
      const value = line.slice(split + 1).trim();
      if (key === 'set-cookie') {
        headers['set-cookie'] = headers['set-cookie'] || [];
        headers['set-cookie'].push(value);
      } else {
        headers[key] = value;
      }
    }
    rememberCookies(headers);
    let body = Buffer.alloc(0);
    if ((headers['transfer-encoding'] || '').toLowerCase().includes('chunked')) {
      body = await readChunked();
    } else if (headers['content-length'] != null) {
      const length = Number(headers['content-length']);
      if (Number.isFinite(length) && length > 0) body = await takeBytes(Math.min(length, MAX_BODY));
    }
    return { status, headers, body: body.toString('utf8') };
  }

  return {
    async request({ method, path, headers = {}, body = '' }) {
      const payload = body ? Buffer.from(body) : null;
      const lines = [
        `${method} ${path} HTTP/1.1`,
        `Host: ${HOST}`,
        `User-Agent: ${MUSICBRAINZ_USER_AGENT}`,
        'Accept: text/html',
        'Connection: keep-alive',
      ];
      if (cookies.length > 0) lines.push(`Cookie: ${cookies.join('; ')}`);
      for (const [key, value] of Object.entries(headers)) lines.push(`${key}: ${value}`);
      if (payload) lines.push(`Content-Length: ${payload.length}`);
      const head = Buffer.from(`${lines.join('\r\n')}\r\n\r\n`);
      socket.write(payload ? Buffer.concat([head, payload]) : head);
      return readResponse();
    },
  };
}

async function passCheck(session, response, path) {
  const check = parseBrowserCheck(response.body);
  if (!check) return response;
  const nonce = solveBrowserCheck(check.c, check.d);
  if (!nonce) return { status: 403, headers: {}, body: '' };
  const form = new URLSearchParams({
    c: check.c,
    t: check.t,
    n: nonce,
    r: path,
    d: String(check.d),
  }).toString();
  const posted = await session.request({
    method: 'POST',
    path: '/__meb_verify',
    body: form,
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Referer: `https://${HOST}${path}`,
    },
  });
  if (posted.status !== 301 && posted.status !== 302 && posted.status !== 303) return posted;
  let next = posted.headers.location || path;
  if (next.startsWith('http')) {
    const url = new URL(next);
    next = `${url.pathname}${url.search}`;
  }
  if (!next.startsWith('/')) next = path;
  return session.request({ method: 'GET', path: next });
}

function searchPath(query) {
  return `/search?${new URLSearchParams({ query, type: 'recording', method: 'advanced', limit: '8' })}`;
}

function blocked(response) {
  if (!response || response.status === 503 || response.status === 429) {
    return { failed: false, hit: [], limited: true, held: false };
  }
  if (String(response.body ?? '').includes('Verifying your browser')) {
    return { failed: false, hit: [], limited: true, held: false };
  }
  if (response.status !== 200) return { failed: true, hit: [], limited: false };
  return null;
}

async function loadSearch(session, query) {
  const path = searchPath(query);
  const search = await passCheck(session, await session.request({ method: 'GET', path }), path);
  return search;
}

/**
 * Open the MusicBrainz website on one connection, pick the matching recording, and read its genres.
 * The browser check is tied to that connection. A new connection is rejected.
 * `album` is the release already found on iTunes or Deezer, when there is one.
 */
export async function readMusicBrainzSite(artist, title, album = '') {
  const name = String(artist ?? '').trim();
  const song = String(title ?? '').trim();
  const release = String(album ?? '').trim();
  if (!name || !song) return { failed: false, hit: [], limited: false };
  let socket;
  try {
    const { connect } = await import('node:tls');
    socket = await openSocket(connect);
    const session = createSession(socket);
    let search = await loadSearch(session, luceneQuery(name, song, release));
    const firstStop = blocked(search);
    if (firstStop) return firstStop;
    let ranked = rankRecordings(parseSearchRows(search.body), name, song, release);
    if (ranked.length === 0 && release) {
      search = await loadSearch(session, luceneQuery(name, song));
      const secondStop = blocked(search);
      if (secondStop) return secondStop;
      ranked = rankRecordings(parseSearchRows(search.body), name, song, release);
    }
    if (ranked.length === 0) return { failed: false, hit: [], limited: false };
    const row = ranked[0];
    const recordingPath = `/recording/${row.id}`;
    const page = await passCheck(session, await session.request({ method: 'GET', path: recordingPath }), recordingPath);
    const stop = blocked(page);
    if (stop) return stop;
    let tags = parseRecordingGenres(page.body);
    if (tags.length === 0) {
      const releasePath = pickReleasePath(page.body, release || row.album);
      if (releasePath) {
        const releasePage = await passCheck(session, await session.request({ method: 'GET', path: releasePath }), releasePath);
        if (releasePage.status === 503 || releasePage.status === 429 || String(releasePage.body ?? '').includes('Verifying your browser')) {
          return { failed: false, hit: [], limited: true, held: false };
        }
        if (releasePage.status === 200) tags = parseRecordingGenres(releasePage.body);
        if (tags.length === 0 && releasePage.status === 200) {
          const groupPath = pickReleasePath(releasePage.body, release || row.album, 'release-group');
          if (groupPath && groupPath !== releasePath) {
            const groupPage = await passCheck(session, await session.request({ method: 'GET', path: groupPath }), groupPath);
            if (groupPage.status === 200) tags = parseRecordingGenres(groupPage.body);
          }
        }
      }
    }
    return {
      failed: false,
      hit: [{
        artist: row.artists[0] || name,
        title: row.title,
        album: row.album || '',
        cover: '',
        tags,
      }],
      limited: false,
    };
  } catch {
    return { failed: true, hit: [], limited: false };
  } finally {
    if (socket) socket.destroy();
  }
}
