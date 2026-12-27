const DEFAULT_HOST = 'https://eu.i.posthog.com';

/** The project key is public in the browser. A Worker secret still must match a real phc_ key. */
export function publicPostHogConfig(env = process.env) {
  const key = typeof env.VITE_POSTHOG_KEY === 'string' ? env.VITE_POSTHOG_KEY.trim() : '';
  const hostRaw = typeof env.VITE_POSTHOG_HOST === 'string' ? env.VITE_POSTHOG_HOST.trim() : '';
  const host = hostRaw || DEFAULT_HOST;
  const keyOk =
    key.startsWith('phc_') &&
    key !== 'phc_your_project_token' &&
    key.length >= 40 &&
    /^[A-Za-z0-9_]+$/.test(key);
  const hostOk = host.startsWith('https://') && !host.includes('your-posthog-host') && !/\s/.test(host);
  if (!keyOk || !hostOk) return { key: null, host: null };
  return { key, host };
}

export default function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).setHeader('allow', 'GET').json({ key: null, host: null });
    return;
  }
  res.setHeader('cache-control', 'no-store');
  res.json(publicPostHogConfig());
}
