export const PROCESS_COUNT_KEY = 'tt_process_count';
export const PRO_FLAG_KEY = 'tt_user_pro';
export const LICENSE_KEY = 'tt_license_key';
export const EMAIL_KEY = 'tt_user_email';
export const INSTANCE_ID_KEY = 'tt_license_instance';
export const INSTANCE_NAME_KEY = 'tt_license_instance_name';
export const NUDGE_LATER_KEY = 'tt_nudge_later';
export const CRATE_OPEN_KEY = 'tt_crate_open';
export const BANNER_KEY = 'tt_pro_banner';
export const LIBRARY_ENTRY_KEY = 'tt_library_entry';
export const CHECKOUT_TOAST_KEY = 'tt_checkout_toast';
/** Set just before leaving for Stripe. The demo Payment Link returns to `/pro` with no query. */
export const CHECKOUT_PENDING_KEY = 'tt_checkout_pending';
/** This browser's Checkout Session stamp. Stripe echoes it on the paid session. */
export const CHECKOUT_REF_KEY = 'tt_checkout_ref';
/** Local Vite only. `free` turns off the automatic Pro preview. Absent stays Pro. */
export const DEV_PLAN_KEY = 'tt_dev_plan';
const CHECKOUT_PENDING_MS = 2 * 60 * 60 * 1000;

/** Session flag for the free multi-track nudge. Never show this string. */
export const CRATE_MULTI_FLAG = 'crate';

export const PRO_TRY_LIMIT = 2;

const CHANGE = 'tracktidy-pro';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const PRO_COPY = {
  nudgeTitle: 'Prepping a full crate? Unlock Bulk Visual Tag Editing.',
  nudgeBody:
    'Edit ID3 tags inline across all tracks, strip promo junk in one click, and build custom filename templates.',
  nudgeAction: 'Try Crate Library',
  nudgeLater: 'Maybe later',
  modalTitle: 'Upgrade to Track Tidy Pro',
  modalBody: 'One payment unlocks Track Tidy Pro on this browser.',
  price: '$7.99',
  priceTerm: '/ month',
  signup: 'Get monthly access',
  perkUploads: 'Unlimited track uploads',
  perkZip: 'Unlimited ZIP exports',
  perkDetect: 'AI cleanup, BPM & key detection',
  perkSort: 'Split by genre, sort by folders, build playlists',
  perkDj: 'Works with any DJ software: Rekordbox, Serato, Virtual DJ & more',
  perkCancel: 'Cancel anytime',
  emailPlaceholder: 'dj@example.com',
  checkout: 'Continue to Checkout',
  restoreLabel: 'Already upgraded? Restore with your email',
  restoreAction: 'Restore Pro',
  upgrade: 'Upgrade to Pro',
  active: 'Track Tidy Pro',
  freePreview: 'Free Preview',
  freePreviewTip: 'Free Preview keeps the first 5 tracks clear.',
  checkoutToast: 'Payment confirmed. Track Tidy Pro Lifetime is unlocked.',
  billing: 'Manage billing',
  signOut: 'Sign out of this browser',
  banner: 'Track Tidy Pro unlocked',
  library: 'Library',
  libraryTitle: 'Your crate.',
  libraryBody: 'Drop a folder or a set of MP3s. Each track is cleaned as it lands, then named from one pattern.',
  libraryDemoNote: 'Demo tracks are already cleaned so you can scan the crate. Drop your own MP3s to add them.',
  libraryEmpty: 'No tracks in this crate yet.',
  libraryDrop: 'Drop a folder or MP3s',
  libraryBrowse: 'Or press to browse. One track or a playlist. Free Preview keeps the first 5 clear.',
  libraryLimit: 'Free Preview keeps the first 5 tracks clear. Track Tidy Pro unlocks the rest of the crate.',
  libraryExport: 'Your crate is prepped and ready. Unlock Track Tidy Pro to export your cleaned playlist as a ZIP',
  crateNudge: 'Prepping a whole set? Drop your entire folder to auto-clean tags at once.',
  crateNudgeAction: 'Open Crate Library',
  libraryUndo: 'Undo',
  libraryRedo: 'Redo',
  libraryMatch: 'Match names',
  libraryMatching: 'Matching…',
  libraryClean: 'Clean Tags',
  libraryCase: 'Title Case',
  librarySetGenre: 'Set Genre',
  librarySetBpm: 'Set BPM',
  libraryDelete: 'Delete Selected',
  libraryConfirm: 'Confirm?',
  libraryAddGenre: 'Add genre',
  librarySelect: 'Select all tracks',
  libraryDownload: 'Download Crate ZIP',
  libraryRelease: 'Release to clean them',
  libraryAdd: 'Add MP3s',
  libraryFolder: 'Add a folder',
  libraryLoad: 'Load demo tracks',
  libraryClear: 'Clear crate',
  libraryStay: 'Files stay in this browser. Nothing is uploaded.',
  libraryLoading: 'Tracks are still loading.',
  libraryUnread: 'Demo tracks could not be read. Add your own MP3s instead.',
  libraryAll: 'All Tracks',
  libraryCleaned: 'Cleaned',
  libraryCleanedHint: 'Unchanged since this file was cleaned.',
  libraryReview: 'Needs Review',
  libraryEdited: 'Edited',
  libraryEditedHint: 'Changed since this file was cleaned.',
  libraryChecking: 'Checking',
  libraryFailed: 'Analysis did not finish. Open the track to edit the tags.',
  libraryStop: 'Stop analysis',
  libraryStrip: 'Strip Promo Tags',
  libraryGenre: 'Bulk Set Genre',
  libraryPattern: 'Filename pattern',
  libraryOutput: 'Output filename',
  libraryWave: 'Waveform',
  libraryPlay: 'Play preview',
  libraryPause: 'Pause preview',
  libraryPreviewWait: 'Preview is not ready',
  libraryFilterEmpty: 'No tracks in this filter.',
  libraryApply: 'Apply',
  crate: 'Crate view',
  hideCrate: 'Hide crate',
  strip: 'Strip URLs & Promo Tags',
  titleCase: 'Title Case All',
  downloadZip: 'Download ZIP',
} as const;

export function copyHasDash(value: string): boolean {
  return value.includes('\u2014') || value.includes('\u2013') || value.includes('--');
}

export function libraryLockedNote(count: number): string {
  const noun = count === 1 ? 'track is' : 'tracks are';
  return `${count} more ${noun} waiting in this crate. Free Preview keeps the first 5 clear.`;
}

function browserStore(kind: 'local' | 'session'): Store | null {
  try {
    if (typeof window === 'undefined') return null;
    return kind === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

function readCount(storage: Store | null): number {
  const raw = storage?.getItem(PROCESS_COUNT_KEY);
  const count = raw ? Number(raw) : 0;
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

export function notifyProChange(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(CHANGE));
}

export function onProChange(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener(CHANGE, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(CHANGE, listener);
    window.removeEventListener('storage', listener);
  };
}

export function recordCompletedProcess(storage: Store | null = browserStore('local')): number {
  const next = readCount(storage) + 1;
  try {
    storage?.setItem(PROCESS_COUNT_KEY, String(next));
  } catch {
    /* The count is only a local nudge. The edit still stands. */
  }
  if (storage === browserStore('local')) notifyProChange();
  return next;
}

export type ProSnapshot = {
  pro: boolean;
  email: string;
  licenseKey: string;
  instanceId: string;
  processCount: number;
  nudgeLater: boolean;
  banner: boolean;
};

export function readProSnapshot(
  local: Store | null = browserStore('local'),
  session: Store | null = browserStore('session'),
): ProSnapshot {
  const licenseKey = local?.getItem(LICENSE_KEY)?.trim() ?? '';
  const flagged = local?.getItem(PRO_FLAG_KEY) === 'true';
  return {
    pro: resolvePro(flagged, local),
    email: local?.getItem(EMAIL_KEY)?.trim() ?? '',
    licenseKey,
    instanceId: local?.getItem(INSTANCE_ID_KEY)?.trim() ?? '',
    processCount: readCount(local),
    nudgeLater: session?.getItem(NUDGE_LATER_KEY) === '1',
    banner: session?.getItem(BANNER_KEY) === '1',
  };
}

export function setProEnabled(on: boolean, storage: Store | null = browserStore('local')): void {
  try {
    if (on) storage?.setItem(PRO_FLAG_KEY, 'true');
    else storage?.removeItem(PRO_FLAG_KEY);
    if (on && isLocalDev()) storage?.setItem(DEV_PLAN_KEY, 'pro');
  } catch {
    /* Private mode can reject storage. This page still updates until reload. */
  }
  if (storage === browserStore('local')) notifyProChange();
}

/** Switches the local Vite preview between Pro and free. Production ignores the key. */
export function setLocalDevPlan(plan: 'pro' | 'free', storage: Store | null = browserStore('local')): void {
  try {
    storage?.setItem(DEV_PLAN_KEY, plan);
  } catch {
    /* The header can still show the last plan until refresh. */
  }
  if (storage === browserStore('local')) notifyProChange();
}

export function dismissProBanner(session: Store | null = browserStore('session')): void {
  try {
    session?.removeItem(BANNER_KEY);
  } catch {
    /* The banner can still close for this render. */
  }
  notifyProChange();
}

/** A Stripe Checkout Session id from the paid return URL. */
export function isCheckoutSessionId(value: string): boolean {
  return /^cs_[A-Za-z0-9_]{8,}$/.test(value);
}

export function checkoutReturnPath(sessionId: string): string {
  return `/pro?upgrade=success&session_id=${encodeURIComponent(sessionId)}`;
}

export function readCheckoutSessionId(href: string): string | null {
  try {
    const sessionId = new URL(href).searchParams.get('session_id')?.trim() ?? '';
    return isCheckoutSessionId(sessionId) ? sessionId : null;
  } catch {
    return null;
  }
}

/** In-memory arm so a strict-mode remount can still show the toast after the query is gone. */
let armedCheckoutToast: string | null = null;

export function dismissCheckoutToast(): void {
  armedCheckoutToast = null;
}

export type CheckoutClaim = {
  unlocked: boolean;
  toast: boolean;
  href: string;
};

/** Enables Pro for a checkout return on /pro, strips that query, and arms the toast once. */
export function claimCheckoutReturn(
  href = typeof window === 'undefined' ? '' : window.location.href,
  local: Store | null = browserStore('local'),
  session: Store | null = browserStore('session'),
): CheckoutClaim {
  const skip = { unlocked: false, toast: armedCheckoutToast !== null, href };
  if (!href) return skip;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return skip;
  }
  if (url.pathname !== '/pro') return { ...skip, href };
  const upgrade = url.searchParams.get('upgrade');
  const sessionId = url.searchParams.get('session_id')?.trim() ?? '';
  if (upgrade !== 'success' || !isCheckoutSessionId(sessionId)) return { ...skip, href };
  setProEnabled(true, local);
  const seen = session?.getItem(CHECKOUT_TOAST_KEY) ?? '';
  if (seen !== sessionId) {
    armedCheckoutToast = sessionId;
    try {
      session?.setItem(CHECKOUT_TOAST_KEY, sessionId);
    } catch {
      /* The toast can still show for this return. */
    }
  }
  url.searchParams.delete('upgrade');
  url.searchParams.delete('session_id');
  const next = `${url.pathname}${url.search}${url.hash}`;
  if (typeof window !== 'undefined' && href === window.location.href) {
    window.history.replaceState(window.history.state, '', next);
  }
  return { unlocked: true, toast: armedCheckoutToast === sessionId, href: next };
}

export type CheckoutNavigation = 'navigate' | 'reload' | 'back_forward' | 'prerender' | 'unknown';

export function readNavigationKind(): CheckoutNavigation {
  try {
    const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (entry?.type === 'navigate' || entry?.type === 'reload' || entry?.type === 'back_forward' || entry?.type === 'prerender') {
      return entry.type;
    }
  } catch {
    /* Older browsers still load the page. The return can be claimed as a fresh visit. */
  }
  return 'unknown';
}

export function isCheckoutReference(value: string): boolean {
  return /^tt_[a-z0-9]{16,64}$/.test(value);
}

export function readCheckoutReference(session: Store | null = browserStore('session')): string | null {
  const value = session?.getItem(CHECKOUT_REF_KEY)?.trim() ?? '';
  return isCheckoutReference(value) ? value : null;
}

/** Remember that this tab is leaving for Stripe, and stamp the session we will ask Stripe about. */
export function armCheckoutReturn(session: Store | null = browserStore('session')): string {
  const reference = `tt_${crypto.randomUUID().replace(/-/g, '')}`;
  try {
    session?.setItem(CHECKOUT_PENDING_KEY, String(Date.now()));
    session?.setItem(CHECKOUT_REF_KEY, reference);
  } catch {
    /* The paid return can still unlock when the address carries the checkout session. */
  }
  return reference;
}

/** A confirmed Stripe session unlocks this browser, including after a full promo code. */
export function applyConfirmedPro(
  email: string,
  local: Store | null = browserStore('local'),
  session: Store | null = browserStore('session'),
): void {
  setProEnabled(true, local);
  const next = email.trim();
  if (next) saveEmail(next, local);
  try {
    session?.setItem(CRATE_OPEN_KEY, '1');
    session?.setItem(BANNER_KEY, '1');
    session?.setItem(LIBRARY_ENTRY_KEY, '1');
    session?.removeItem(CHECKOUT_PENDING_KEY);
    session?.removeItem(CHECKOUT_REF_KEY);
  } catch {
    /* Pro is already stored. The banner can miss this return. */
  }
  notifyProChange();
}

function localDemoHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1';
}

export function isLocalDev(hostname = typeof window === 'undefined' ? '' : window.location.hostname): boolean {
  return Boolean(import.meta.env.DEV) && localDemoHost(hostname);
}

/** Local Vite starts on Pro. `tt_dev_plan=free` turns that preview off. A production build uses the paid flag only. */
function resolvePro(flagged: boolean, local: Store | null): boolean {
  if (!isLocalDev()) return flagged;
  if (local?.getItem(DEV_PLAN_KEY) === 'free') return false;
  return true;
}

/**
 * The demo Payment Link comes back to `http://localhost:5173/pro` and adds nothing.
 * A fresh load of that crate, after this tab started checkout, is the paid return.
 * Back from Stripe without paying keeps the flag and stays free.
 */
export function claimPendingCheckoutReturn(
  href = typeof window === 'undefined' ? '' : window.location.href,
  local: Store | null = browserStore('local'),
  session: Store | null = browserStore('session'),
  navigation: CheckoutNavigation = readNavigationKind(),
): boolean {
  if (!href || navigation === 'back_forward') return false;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' || !localDemoHost(url.hostname)) return false;
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (path !== '/pro') return false;
  const raw = session?.getItem(CHECKOUT_PENDING_KEY) ?? '';
  const started = Number(raw);
  if (!raw || !Number.isFinite(started) || Date.now() - started > CHECKOUT_PENDING_MS) {
    if (raw) {
      try {
        session?.removeItem(CHECKOUT_PENDING_KEY);
      } catch {
        /* An expired flag can linger. It no longer unlocks Pro. */
      }
    }
    return false;
  }
  if (navigation !== 'navigate' && navigation !== 'unknown') return false;
  setProEnabled(true, local);
  try {
    session?.setItem(CRATE_OPEN_KEY, '1');
    session?.setItem(BANNER_KEY, '1');
    session?.setItem(LIBRARY_ENTRY_KEY, '1');
    session?.removeItem(CHECKOUT_PENDING_KEY);
  } catch {
    /* Pro is already stored. The banner can miss this return. */
  }
  notifyProChange();
  return true;
}

/** Applies `pro_success` once, then removes it from the address bar. A leftover `demo` query is ignored and removed. */
export function applyProQuery(
  href = typeof window === 'undefined' ? '' : window.location.href,
  local: Store | null = browserStore('local'),
  session: Store | null = browserStore('session'),
): void {
  if (!href) return;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return;
  }
  const success = url.searchParams.get('pro_success');
  const hadDemo = url.searchParams.has('demo');
  if (success !== 'true' && !hadDemo) return;
  if (success === 'true') {
    setProEnabled(true, local);
    try {
      session?.setItem(CRATE_OPEN_KEY, '1');
      session?.setItem(BANNER_KEY, '1');
      session?.setItem(LIBRARY_ENTRY_KEY, '1');
    } catch {
      /* The unlock still applies when storage accepts the flag. */
    }
    notifyProChange();
  }
  url.searchParams.delete('demo');
  url.searchParams.delete('pro_success');
  if (success === 'true' && typeof window !== 'undefined' && href === window.location.href) {
    url.pathname = '/pro';
  }
  if (typeof window !== 'undefined' && href === window.location.href) {
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  }
}

export function isProUser(): boolean {
  return readProSnapshot().pro;
}

export function saveProLicense(input: { key: string; email: string; instanceId: string }, storage: Store | null = browserStore('local')): void {
  try {
    storage?.setItem(PRO_FLAG_KEY, 'true');
    storage?.setItem(LICENSE_KEY, input.key);
    storage?.setItem(INSTANCE_ID_KEY, input.instanceId);
    if (input.email) storage?.setItem(EMAIL_KEY, input.email);
  } catch {
    /* Private mode can reject storage. This page still unlocks until reload. */
  }
  if (storage === browserStore('local')) notifyProChange();
}

export function saveEmail(email: string, storage: Store | null = browserStore('local')): void {
  try {
    storage?.setItem(EMAIL_KEY, email);
  } catch {
    /* The checkout redirect still carries the address. */
  }
}

export function instanceName(storage: Store | null = browserStore('local')): string {
  const existing = storage?.getItem(INSTANCE_NAME_KEY)?.trim() ?? '';
  if (/^tt-[a-z0-9-]{12,}$/.test(existing)) return existing;
  const name = `tt-${crypto.randomUUID()}`;
  try {
    storage?.setItem(INSTANCE_NAME_KEY, name);
  } catch {
    /* A new name is used for this attempt only. */
  }
  return name;
}

export function clearProLicense(storage: Store | null = browserStore('local')): void {
  try {
    storage?.removeItem(PRO_FLAG_KEY);
    storage?.removeItem(LICENSE_KEY);
    storage?.removeItem(INSTANCE_ID_KEY);
    storage?.removeItem(EMAIL_KEY);
    if (isLocalDev()) storage?.setItem(DEV_PLAN_KEY, 'free');
  } catch {
    /* The in-memory screen still closes Pro for this click. */
  }
  if (storage === browserStore('local')) notifyProChange();
}

export function dismissNudge(session: Store | null = browserStore('session')): void {
  try {
    session?.setItem(NUDGE_LATER_KEY, '1');
  } catch {
    /* The card can still close for this render. */
  }
  notifyProChange();
}

export function nudgeVisible(snapshot: ProSnapshot = readProSnapshot()): boolean {
  return !snapshot.pro && !snapshot.nudgeLater && snapshot.processCount >= PRO_TRY_LIMIT;
}
