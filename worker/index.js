import catalog from '../api/catalog.js';
import checkPro from '../api/check-pro.js';
import confirmCheckout from '../api/confirm-checkout.js';
import discogsCover from '../api/discogs-cover.js';
import discogsGenre from '../api/discogs-genre.js';
import lookup, { bindLookupGate, lookupStatsHandler } from '../api/lookup.js';
import posthogConfig from '../api/posthog-config.js';
import { proxyAudioGenre } from './audio-listener.js';

export { LookupGate } from './lookup-gate.js';

const routes = new Map([
  ['/api/catalog', catalog],
  ['/api/check-pro', checkPro],
  ['/api/confirm-checkout', confirmCheckout],
  ['/api/discogs-cover', discogsCover],
  ['/api/discogs-genre', discogsGenre],
  ['/api/lookup', lookup],
  ['/api/lookup-stats', lookupStatsHandler],
  ['/api/posthog-config', posthogConfig],
]);

function applySecrets(env) {
  if (!env || typeof process === 'undefined' || !process.env) return;
  if (typeof env.DISCOGS_TOKEN === 'string') process.env.DISCOGS_TOKEN = env.DISCOGS_TOKEN;
  if (typeof env.STRIPE_SECRET_KEY === 'string') process.env.STRIPE_SECRET_KEY = env.STRIPE_SECRET_KEY;
  if (typeof env.VITE_POSTHOG_KEY === 'string') process.env.VITE_POSTHOG_KEY = env.VITE_POSTHOG_KEY;
  if (typeof env.VITE_POSTHOG_HOST === 'string') process.env.VITE_POSTHOG_HOST = env.VITE_POSTHOG_HOST;
  if (typeof env.DISCOGS_RELAY_URL === 'string') process.env.DISCOGS_RELAY_URL = env.DISCOGS_RELAY_URL;
  if (typeof env.DISCOGS_RELAY_SECRET === 'string') process.env.DISCOGS_RELAY_SECRET = env.DISCOGS_RELAY_SECRET;
  if (typeof env.AUDIO_LISTENER_URL === 'string') process.env.AUDIO_LISTENER_URL = env.AUDIO_LISTENER_URL;
  if (typeof env.AUDIO_LISTENER_SECRET === 'string') process.env.AUDIO_LISTENER_SECRET = env.AUDIO_LISTENER_SECRET;
  bindLookupGate(env.LOOKUP_GATE);
}

/** Run one Vercel-style API handler from a Cloudflare request. Page files never come through here. */
export async function handleApi(request, env = {}) {
  applySecrets(env);
  const url = new URL(request.url);
  const handler = routes.get(url.pathname);
  if (!handler) {
    return Response.json({ error: 'Not found.' }, { status: 404, headers: { 'cache-control': 'no-store' } });
  }
  const query = {};
  for (const [key, value] of url.searchParams) query[key] = value;
  let status = 200;
  const headers = new Headers();
  let payload;
  let sent = false;
  const res = {
    status(code) {
      status = code;
      return this;
    },
    setHeader(name, value) {
      headers.set(name, value);
      return this;
    },
    json(body) {
      sent = true;
      if (!headers.has('content-type')) headers.set('content-type', 'application/json; charset=utf-8');
      payload = JSON.stringify(body);
      return this;
    },
    end(body) {
      sent = true;
      payload = body;
      return this;
    },
  };
  try {
    await handler({ method: request.method, query }, res);
  } catch {
    return Response.json(
      { error: 'The request could not be completed.' },
      { status: 502, headers: { 'cache-control': 'no-store' } },
    );
  }
  if (!sent) return new Response(null, { status, headers });
  return new Response(payload, { status, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/audio-genre') return proxyAudioGenre(request, env);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return handleApi(request, env);
    if (env && env.ASSETS) return env.ASSETS.fetch(request);
    return new Response(null, { status: 404 });
  },
};
