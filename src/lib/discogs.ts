export type DiscogsRelease = {
  styles: string[];
  album: string;
  /** Same-origin cover URL. Empty when Discogs has no usable image. */
  cover: string;
  lookupFailed: boolean;
  /** Discogs returned 429. This tab skips Discogs until the quiet window ends. A 503 does not set this. */
  busy?: boolean;
};

export type DiscogsFileHit = DiscogsRelease & {
  artist: string;
  title: string;
};

/** One lookup at a time, with a gap between starts. Tests use no gap. */
export function createDiscogsQueue(gapMs: number) {
  let chain: Promise<void> = Promise.resolve();
  let readyAt = 0;
  return function enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = chain.then(async () => {
      const wait = readyAt - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      readyAt = Date.now() + gapMs;
      return job();
    });
    chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
}

const DISCOGS_GAP_MS = 1100;
const DISCOGS_FETCH_MS = 70000;
/** Cloudflare's shared address stays over Discogs' limit. A one-minute pause only asks again. */
export const DISCOGS_QUIET_MS = 10 * 60 * 1000;
const enqueueDiscogs = createDiscogsQueue(import.meta.env.VITEST ? 0 : DISCOGS_GAP_MS);

/** After a 429, this tab does not call Discogs again until this time. */
let discogsBusyUntil = 0;

export function noteDiscogsBusy(waitMs = DISCOGS_QUIET_MS): void {
  const wait = Number.isFinite(waitMs) && waitMs > 0 ? waitMs : DISCOGS_QUIET_MS;
  discogsBusyUntil = Math.max(discogsBusyUntil, Date.now() + wait);
}

export function releaseDiscogsQuiet(): void {
  discogsBusyUntil = 0;
}

function discogsIsQuiet(): boolean {
  return Date.now() < discogsBusyUntil;
}

function discogsRequest(): RequestInit {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return { signal: AbortSignal.timeout(DISCOGS_FETCH_MS) };
  }
  return {};
}

/** Browser path for a Discogs image. Anything else is refused so the page never fetches i.discogs.com. */
export function discogsCoverSrc(remote: string): string {
  try {
    const url = new URL(remote);
    if (url.protocol !== 'https:' || url.hostname !== 'i.discogs.com' || url.username || url.password) return '';
    if (url.pathname.toLowerCase().includes('spacer')) return '';
    return `/api/discogs-cover?src=${encodeURIComponent(url.toString())}`;
  } catch {
    return '';
  }
}

/** Album, styles, and cover from one Discogs search. The token stays on the server. */
export async function lookupDiscogsRelease(artist: string, title: string): Promise<DiscogsRelease> {
  const name = artist.trim();
  const song = title.trim();
  const empty = { styles: [], album: '', cover: '', lookupFailed: false };
  if (!name || !song) return empty;
  if (discogsIsQuiet()) return { ...empty, lookupFailed: true, busy: true };
  return enqueueDiscogs(async () => {
    if (discogsIsQuiet()) return { ...empty, lookupFailed: true, busy: true };
    try {
      const params = new URLSearchParams({ artist: name, title: song });
      const response = await fetch(`/api/discogs-genre?${params}`, discogsRequest());
      if (response.status === 429) {
        noteDiscogsBusy();
        return { ...empty, lookupFailed: true, busy: true };
      }
      if (response.status >= 500 || !response.ok) return { ...empty, lookupFailed: true };
      const body: unknown = await response.json();
      const record = body && typeof body === 'object' ? body : {};
      const styles =
        'styles' in record && Array.isArray(record.styles)
          ? record.styles.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          : [];
      const album = 'album' in record && typeof record.album === 'string' ? record.album.trim() : '';
      const remote = 'cover' in record && typeof record.cover === 'string' ? record.cover.trim() : '';
      return { styles, album, cover: discogsCoverSrc(remote), lookupFailed: false };
    } catch {
      return { ...empty, lookupFailed: true };
    }
  });
}

/** Artist and title from a filename Discogs can confirm, plus the album, styles, and cover. */
export async function lookupDiscogsFile(file: string): Promise<DiscogsFileHit> {
  const name = file.trim();
  const empty = { styles: [], album: '', cover: '', artist: '', title: '', lookupFailed: false };
  if (!name) return empty;
  if (discogsIsQuiet()) return { ...empty, lookupFailed: true, busy: true };
  return enqueueDiscogs(async () => {
    if (discogsIsQuiet()) return { ...empty, lookupFailed: true, busy: true };
    try {
      const params = new URLSearchParams({ file: name });
      const response = await fetch(`/api/discogs-genre?${params}`, discogsRequest());
      if (response.status === 429) {
        noteDiscogsBusy();
        return { ...empty, lookupFailed: true, busy: true };
      }
      if (response.status >= 500 || !response.ok) return { ...empty, lookupFailed: true };
      const body: unknown = await response.json();
      const record = body && typeof body === 'object' ? body : {};
      const styles =
        'styles' in record && Array.isArray(record.styles)
          ? record.styles.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          : [];
      const album = 'album' in record && typeof record.album === 'string' ? record.album.trim() : '';
      const remote = 'cover' in record && typeof record.cover === 'string' ? record.cover.trim() : '';
      const artist = 'artist' in record && typeof record.artist === 'string' ? record.artist.trim() : '';
      const title = 'title' in record && typeof record.title === 'string' ? record.title.trim() : '';
      return { styles, album, cover: discogsCoverSrc(remote), artist, title, lookupFailed: false };
    } catch {
      return { ...empty, lookupFailed: true };
    }
  });
}

/** Styles from Discogs for one song. The token stays on the server. */
export async function lookupDiscogsStyles(
  artist: string,
  title: string,
): Promise<{ styles: string[]; album?: string; cover?: string; lookupFailed: boolean }> {
  return lookupDiscogsRelease(artist, title);
}
