let runtimeKey: string | undefined;
let runtimeHost: string | undefined;

/** Keeps a key returned by the Worker for this page. The build does not receive that secret. */
export function rememberPostHogRuntime(key: string | null, host: string | null): void {
  runtimeKey = normalizeKey(key ?? undefined) ?? undefined;
  runtimeHost = normalizeHost(host ?? undefined) ?? undefined;
}

function normalizeKey(raw: string | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const key = raw.trim();
  return key && key !== 'phc_your_project_token' ? key : null;
}

function normalizeHost(raw: string | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const host = raw.trim();
  return host && host !== 'https://your-posthog-host' ? host : null;
}

/** A project key is public in the browser. An empty or unconfigured value leaves PostHog off. */
export function posthogKey(raw: string | undefined = runtimeKey ?? import.meta.env.VITE_POSTHOG_KEY): string | null {
  return normalizeKey(raw);
}

export function posthogHost(raw: string | undefined = runtimeHost ?? import.meta.env.VITE_POSTHOG_HOST): string | null {
  return normalizeHost(raw);
}

/** Drops a query string and hash so a page view is only the path. */
export function stripUrlQuery(value: string): string {
  try {
    const url = new URL(value);
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    const withoutHash = value.split('#')[0] ?? value;
    return withoutHash.split('?')[0] ?? value;
  }
}
