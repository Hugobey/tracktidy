/**
 * The free Worker cannot load the audio model.
 * It forwards one short clip to the listener and returns that JSON.
 * A missing listener is unavailable, so the crate keeps moving.
 */

const MAX_BYTES = 2_000_000;
/**
 * The clock starts when the clip begins to upload.
 * The model may use 90s after the file arrives, so a slow connection needs the rest.
 */
export const LISTENER_MS = 180_000;

function json(body, status) {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
}

/** https, or http on this machine. Anything else is refused. */
export function listenerTarget(env = {}) {
  const raw = String(env.AUDIO_LISTENER_URL || '').trim();
  const secret = String(env.AUDIO_LISTENER_SECRET || '').trim();
  if (!raw || !secret) return null;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const local = url.hostname === '127.0.0.1' || url.hostname === 'localhost';
  if (url.protocol === 'http:' && !local) return null;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  return { url: url.toString(), secret };
}

/** POST /api/audio-genre. The body is the clip. The Worker does not score it. */
export async function proxyAudioGenre(request, env = {}, fetchImpl = fetch) {
  if (request.method !== 'POST') return json({ labels: [], error: 'Use a POST request.' }, 405);
  const target = listenerTarget(env);
  if (!target) return json({ labels: [], error: 'unavailable' }, 503);
  const declared = Number(request.headers.get('content-length') || '0');
  if (Number.isFinite(declared) && declared > MAX_BYTES) return json({ labels: [], error: 'too large' }, 413);
  try {
    const response = await fetchImpl(target.url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${target.secret}`,
        'content-type': 'application/octet-stream',
      },
      body: request.body,
      signal: AbortSignal.timeout(LISTENER_MS),
      duplex: 'half',
    });
    const text = await response.text();
    return new Response(text || '{"labels":[]}', {
      status: response.status,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  } catch {
    return json({ labels: [], error: 'unavailable' }, 503);
  }
}
