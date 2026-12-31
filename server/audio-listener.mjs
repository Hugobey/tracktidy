/**
 * Audio listener. Run this on a machine that has the Essentia model.
 * The Worker forwards a short clip here. The model never runs inside Cloudflare.
 *
 *   AUDIO_LISTENER_SECRET=... HOST=0.0.0.0 PORT=8790 node server/audio-listener.mjs
 *
 * Then set AUDIO_LISTENER_URL and AUDIO_LISTENER_SECRET on the Worker.
 * The weights stay on this machine.
 */
import { createServer } from 'node:http';
import { handleAudioGenre } from './audio-genre.js';

const secret = process.env.AUDIO_LISTENER_SECRET?.trim() ?? '';
const port = Number(process.env.PORT || 8790);
const host = process.env.HOST?.trim() || '127.0.0.1';
const MAX_BYTES = 2_000_000;

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BYTES) {
        reject(Object.assign(new Error('too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  if (req.method === 'GET' && url.pathname === '/health') {
    send(res, 200, { ok: true });
    return;
  }
  if (req.method !== 'POST' || url.pathname !== '/v1/listen') {
    send(res, 404, { labels: [], error: 'Not found.' });
    return;
  }
  if (secret) {
    const header = req.headers.authorization ?? '';
    if (header !== `Bearer ${secret}`) {
      send(res, 401, { labels: [], error: 'The listener secret does not match.' });
      return;
    }
  } else if (host !== '127.0.0.1' && host !== 'localhost') {
    send(res, 503, { labels: [], error: 'unavailable' });
    return;
  }
  try {
    const bytes = await readBody(req);
    const result = await handleAudioGenre(bytes);
    send(res, result.status, result.body);
  } catch (error) {
    const status = error && error.status === 413 ? 413 : 400;
    send(res, status, { labels: [], error: status === 413 ? 'too large' : 'The audio could not be read.' });
  }
});

server.listen(port, host);
