import { readFileSync } from 'node:fs';
import { parseBuffer } from 'music-metadata';
import { describe, expect, it, vi } from 'vitest';
import { isMp3 } from '../src/lib/mp3.ts';
import { applyRouteMeta } from '../scripts/prerender-routes.ts';
import { applyTextCleanup, crateTemplate, fieldChanged, readableTrackText, stripPromoText, titleCaseText, tokensFromTemplate } from '../src/lib/crate.ts';
import { ALBUM_LOOKUP, albumIsDownloadFolder, artworkLookupKey, artworkSettled, artworkStep, autoCleanFields, chooseCover, displayedCover, duplicateStep, duplicateTrackIds, formatTrackEstimate, FREE_LIBRARY_LIMIT, genreFamily, isLibraryRowLocked, libraryPageTake, libraryStatus, libraryWindow, matchNamesStep, patternReviewFields, sharedAlbumKeys, trackMatchesFilter, trackNeedsGenre, trackNeedsNameMatch, visibleLibraryStatus } from '../src/lib/library-clean.ts';
import { DEFAULT_LIBRARY_TOKENS, renderLibraryFilename, sameOutputName } from '../src/lib/library-name.ts';
import { zipTracks } from '../src/lib/crate-zip.ts';
import { handleCheckPro } from '../api/check-pro.js';
import { handleConfirmCheckout } from '../api/confirm-checkout.js';
import { sessionGrantsPro } from '../api/stripe-paid.js';
import { emailHasPaid } from '../api/stripe-paid.js';
import {
  PRO_COPY,
  applyProQuery,
  armCheckoutReturn,
  checkoutReturnPath,
  claimCheckoutReturn,
  claimPendingCheckoutReturn,
  CHECKOUT_PENDING_KEY,
  copyHasDash,
  dismissCheckoutToast,
  dismissNudge,
  checkoutSessionIdFromValue,
  isCheckoutSessionId,
  readCheckoutSessionId,
  nudgeVisible,
  libraryLockedNote,
  clearProLicense,
  readProSnapshot,
  setLocalDevPlan,
  recordCompletedProcess,
} from '../src/lib/pro.ts';
import { stripeHostedUrl, stripePaymentUrl } from '../src/lib/stripe.ts';
import { createLocalCheckout, proSuccessUrl } from '../api/dev-checkout.js';
import { INDEXABLE_ROUTES, sitemapXml } from '../src/lib/site.ts';
import type { TrackFields } from '../src/lib/types.ts';

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
}

const fields = {
  artist: 'nora voss',
  title: 'night circuit',
  remix: '',
  album: '',
  genre: 'house',
  bpm: '124',
  key: '8A',
} satisfies TrackFields;

describe('pro copy', () => {
  it('keeps the crate headlines free of em dashes and double hyphens', () => {
    expect(PRO_COPY.nudgeTitle).toBe('Prepping a full crate? Unlock Bulk Visual Tag Editing.');
    expect(PRO_COPY.nudgeBody).toBe(
      'Edit ID3 tags inline across all tracks, strip promo junk in one click, and build custom filename templates.',
    );
    expect(PRO_COPY.nudgeAction).toBe('Try Crate Library');
    expect(PRO_COPY.modalTitle).toBe('Upgrade to Track Tidy Pro');
    expect(PRO_COPY.modalBody).toBe('One payment unlocks Track Tidy Pro on this browser.');
    expect(PRO_COPY.price).toBe('$7.99');
    expect(PRO_COPY.priceTerm).toBe('for a month');
    expect(PRO_COPY.signup).toBe('Get monthly access');
    expect(PRO_COPY.active).toBe('Track Tidy Pro');
    expect(PRO_COPY.freePreview).toBe('Free Preview');
    expect(PRO_COPY.checkoutToast).toBe('Payment confirmed. Track Tidy Pro is unlocked.');
    expect(PRO_COPY.perkUploads).toBe('Unlimited track uploads');
    expect(PRO_COPY.perkZip).toBe('Unlimited ZIP exports');
    expect(PRO_COPY.perkDetect).toBe('AI cleanup, BPM & key detection');
    expect(PRO_COPY.perkSort).toBe('Split by genre');
    expect(PRO_COPY.perkDj).toBe('Works with any DJ software: Rekordbox, Serato, Virtual DJ & more');
    expect(PRO_COPY.emailPlaceholder).toBe('dj@example.com');
    expect(PRO_COPY.checkout).toBe('Continue to Checkout');
    expect(PRO_COPY.restoreLabel).toBe('Already upgraded? Restore with your email');
    expect(PRO_COPY.banner).toBe('Track Tidy Pro unlocked');
    expect(PRO_COPY.library).toBe('Library');
    expect(PRO_COPY.libraryTitle).toBe('Your crate.');
    expect(PRO_COPY.libraryLimit).toBe('Free Preview keeps the first 50 tracks clear. Track Tidy Pro unlocks the rest of the crate.');
    expect(PRO_COPY.libraryOverflow).toBe(
      'You added more than 50 tracks. The first 50 stay editable. The rest stay locked until Track Tidy Pro.',
    );
    expect(PRO_COPY.libraryExport).toBe('Downloading this crate as a ZIP stays on Track Tidy Pro.');
    expect(PRO_COPY.libraryTrackDownload).toBe('Downloading this track from the crate stays on Track Tidy Pro.');
    expect(PRO_COPY.libraryBrowse).toBe('Or press to browse. One track or a playlist. Free Preview keeps the first 50 clear.');
    expect(PRO_COPY.crateNudge).toBe('Prepping a whole set? Drop your entire folder to auto-clean tags at once.');
    expect(PRO_COPY.libraryDownload).toBe('Download Crate ZIP');
    expect(PRO_COPY.libraryConfirm).toBe('Confirm?');
    for (const line of Object.values(PRO_COPY)) expect(copyHasDash(line)).toBe(false);
    const sources = [
      'src/lib/pro.ts',
      'src/lib/crate.ts',
      'src/constants/genres.ts',
      'src/lib/library-link.ts',
      'src/components/UpgradeModal.tsx',
      'src/components/GenreSelector.tsx',
      'src/components/ProNudge.tsx',
      'src/components/ProAccount.tsx',
      'src/components/LocalPlanSwitch.tsx',
      'src/components/CrateGrid.tsx',
      'src/components/ProProvider.tsx',
      'src/components/ProBanner.tsx',
      'src/components/LibraryArray.tsx',
      'src/lib/stripe.ts',
      'src/lib/library-demo.ts',
      'src/lib/library-clean.ts',
      'src/lib/library-files.ts',
      'src/lib/library-name.ts',
      'src/lib/library-store.ts',
      'src/components/CrateNudge.tsx',
      'src/pages/LibraryPage.tsx',
      'src/pages/SuccessPage.tsx',
      'src/styles/library.css',
    ];
    for (const file of sources) {
      const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
      expect(text, file).not.toContain('\u2014');
      expect(text, file).not.toContain('\u2013');
    }
  });
});

describe('crate artwork and duplicates', () => {
  it('groups the same artist and title and finishes a cover lookup', () => {
    const ids = duplicateTrackIds([
      { id: 'a', artist: 'Dombresky', title: "It's a Party" },
      { id: 'b', artist: 'dombresky', title: 'its a party' },
      { id: 'c', artist: 'Bicep', title: 'Glue' },
      { id: 'd', artist: '', title: '' },
      { id: 'e', artist: 'Bicep', title: 'Glue', failed: true },
    ]);
    expect(ids).toEqual(['a', 'b']);
    expect(
      duplicateTrackIds([
        { id: 'r1', artist: 'Romanthony', title: 'Bring U Up' },
        { id: 'r2', artist: 'Romanthony', title: 'Floorpiece' },
        { id: 'r3', artist: 'Romanthony', title: 'Hold On', remix: 'Original Mix' },
        { id: 'r4', artist: 'Romanthony', title: 'Hold On', remix: 'Dub' },
        { id: 'r5', artist: 'Romanthony', title: 'Romanthony', sourceName: 'Romanthony - Bring U Up.mp3' },
        { id: 'r6', artist: 'Romanthony', title: 'Romanthony', sourceName: 'Romanthony - Floorpiece.mp3' },
        { id: 'r7', artist: 'Romanthony', title: 'Hold On', sourceName: 'Romanthony - Hold On.mp3' },
        { id: 'r8', artist: 'Romanthony', title: 'Hold On', sourceName: '02 Romanthony - Hold On.mp3' },
        { id: 'r9', artist: 'Romanthony', title: 'The Collection', sourceName: 'Romanthony - Bring U Up.mp3' },
        { id: 'r10', artist: 'Romanthony', title: 'The Collection', sourceName: 'Romanthony - Floorpiece.mp3' },
        { id: 'r11', artist: 'Romanthony', title: 'Hold On', sourceName: 'Romanthony - Hold On (Dub Mix).mp3' },
        { id: 'r12', artist: '', title: 'Hold On' },
        { id: 'r13', artist: '', title: 'Hold On' },
      ]),
    ).toEqual(['r7', 'r8']);
    expect(duplicateStep(0, 0, 0)).toEqual({ done: 0, total: 0, state: 'idle', detail: 'Not started' });
    expect(duplicateStep(0, 2, 4)).toEqual({ done: 2, total: 4, state: 'active', detail: null });
    expect(duplicateStep(2, 4, 4)).toEqual({ done: 4, total: 4, state: 'warn', detail: '2 tracks' });
    expect(duplicateStep(0, 4, 4)).toEqual({ done: 4, total: 4, state: 'done', detail: 'None' });
    const row = { id: 'a', failed: false, skeleton: false, coverUrl: null, artist: 'Bicep', title: 'Glue' };
    const key = artworkLookupKey('a', 'Bicep', 'Glue');
    expect(artworkSettled({ ...row, skeleton: true }, new Set())).toBe(false);
    expect(artworkSettled({ ...row, coverUrl: 'cover' }, new Set())).toBe(false);
    expect(artworkSettled({ ...row, coverUrl: 'cover' }, new Set([key]))).toBe(true);
    expect(chooseCover('blob:file', '/api/discogs-cover?src=1')).toBe('/api/discogs-cover?src=1');
    expect(chooseCover('blob:file', '')).toBe('blob:file');
    expect(chooseCover('blob:file', null)).toBe('blob:file');
    expect(chooseCover(null, '')).toBeNull();
    expect(displayedCover('blob:file', 'blob:file', '/api/discogs-cover?src=1')).toBe('/api/discogs-cover?src=1');
    expect(displayedCover('blob:file', 'blob:file', '')).toBe('blob:file');
    expect(displayedCover('/api/discogs-cover?src=1', 'blob:file', '')).toBe('/api/discogs-cover?src=1');
    expect(displayedCover(null, 'blob:file', '')).toBe('blob:file');
    expect(displayedCover(null, null, '')).toBeNull();
    expect(artworkSettled({ ...row, artist: '' }, new Set())).toBe(true);
    expect(artworkSettled({ ...row, coverChecked: true }, new Set())).toBe(true);
    expect(artworkSettled(row, new Set([key]))).toBe(true);
    expect(artworkStep({ enabled: false, rows: [row], queued: 0, limit: 1, running: false, finished: new Set() })).toEqual({
      done: 0,
      total: 1,
      state: 'idle',
      detail: 'Not started',
    });
    expect(artworkStep({ enabled: true, rows: [row], queued: 2, limit: 1, running: true, finished: new Set() })).toEqual({
      done: 0,
      total: 3,
      state: 'active',
      detail: null,
    });
    expect(artworkStep({ enabled: true, rows: [row], queued: 0, limit: 1, running: false, finished: new Set([key]) })).toEqual({
      done: 1,
      total: 1,
      state: 'done',
      detail: 'Done',
    });
  });
});

describe('crate editing', () => {
  it('auto cleans playlist tags and marks incomplete rows for review', () => {
    const cleaned = autoCleanFields({
      ...fields,
      artist: 'nora voss',
      title: 'night circuit [320kbps] (Master)',
      genre: 'house',
    });
    expect(cleaned.artist).toBe('Nora Voss');
    expect(cleaned.title).toBe('Night Circuit');
    expect(cleaned.bpm).toBe('124');
    expect(cleaned.key).toBe('8A');
    expect(libraryStatus(cleaned, cleaned)).toBe('cleaned');
    const missing = { ...cleaned, key: '' };
    expect(libraryStatus(missing, { ...cleaned, key: '' })).toBe('review');
    expect(visibleLibraryStatus({ fields: missing, cleaned: missing, analysing: true })).toBe('pending');
    expect(libraryStatus({ ...cleaned, genre: 'Techno' }, cleaned)).toBe('edited');
    const namesOnly = patternReviewFields([
      { id: 'artist', on: true },
      { id: 'title', on: true },
      { id: 'bpm', on: false },
      { id: 'key', on: false },
      { id: 'genre', on: false },
    ]);
    expect(namesOnly).toEqual(['artist', 'title']);
    expect(libraryStatus({ ...cleaned, bpm: '', key: '' }, { ...cleaned, bpm: '', key: '' }, namesOnly)).toBe('cleaned');
    expect(libraryStatus({ ...cleaned, artist: '' }, cleaned, namesOnly)).toBe('review');
    expect(libraryStatus({ ...cleaned, title: '' }, cleaned, namesOnly)).toBe('review');
    const withGenre = patternReviewFields([
      { id: 'artist', on: true },
      { id: 'title', on: true },
      { id: 'genre', on: true },
    ]);
    expect(libraryStatus({ ...cleaned, genre: '' }, { ...cleaned, genre: '' }, withGenre)).toBe('review');
    expect(libraryStatus({ ...cleaned, genre: '' }, { ...cleaned, genre: '' }, namesOnly)).toBe('cleaned');
    expect(matchNamesStep(null, false, 4)).toEqual({ done: 0, total: 4, state: 'idle', detail: 'Not started' });
    expect(matchNamesStep({ done: 4, total: 4 }, true, 4).state).toBe('active');
    expect(matchNamesStep({ done: 4, total: 4 }, false, 4)).toEqual({ done: 4, total: 4, state: 'done', detail: 'Done' });
    const fresh = { namesMatched: false, failed: false, skeleton: false, fields: cleaned, cleaned };
    expect(trackNeedsNameMatch(fresh)).toBe(true);
    expect(trackNeedsNameMatch({ ...fresh, namesMatched: true })).toBe(true);
    expect(trackNeedsNameMatch({ ...fresh, namesMatched: true, albumMatched: true })).toBe(true);
    expect(trackNeedsNameMatch({ ...fresh, namesMatched: true, albumMatched: true, albumLookup: 1 })).toBe(true);
    expect(trackNeedsNameMatch({ ...fresh, namesMatched: true, albumMatched: true, albumLookup: ALBUM_LOOKUP })).toBe(false);
    expect(trackNeedsGenre(fresh)).toBe(false);
    expect(trackNeedsGenre({ ...fresh, fields: { ...cleaned, genre: '' } })).toBe(true);
    expect(trackNeedsGenre({ ...fresh, fields: { ...cleaned, genre: 'Electronic' } })).toBe(true);
    expect(trackNeedsGenre({ ...fresh, fields: { ...cleaned, genre: '' }, genreMatched: true })).toBe(true);
    expect(trackNeedsGenre({ ...fresh, fields: { ...cleaned, genre: '' }, lookupSettled: true })).toBe(false);
    expect(trackNeedsNameMatch({ ...fresh, lookupSettled: true })).toBe(false);
    expect(trackNeedsGenre({ ...fresh, failed: true, fields: { ...cleaned, genre: '' } })).toBe(false);
    const shared = sharedAlbumKeys(['Techno Downloads', 'techno downloads', 'OutRun']);
    expect(shared.has('techno downloads')).toBe(true);
    expect(shared.has('outrun')).toBe(false);
    expect(albumIsDownloadFolder('Techno Downloads', shared, '')).toBe(true);
    expect(albumIsDownloadFolder('OutRun', shared, '')).toBe(false);
    expect(albumIsDownloadFolder('Nightcall', new Set(), 'Nightcall')).toBe(true);
    expect(trackNeedsNameMatch({ ...fresh, failed: true })).toBe(false);
    expect(trackNeedsNameMatch({ ...fresh, skeleton: true })).toBe(false);
    expect(trackNeedsNameMatch({ ...fresh, fields: { ...cleaned, artist: 'Changed' } })).toBe(false);
    expect(autoCleanFields({ ...fields, title: 'harbour line (free download)' }).title).toBe('Harbour Line');
    expect(trackMatchesFilter('edited', 'all')).toBe(true);
    expect(trackMatchesFilter('edited', 'cleaned')).toBe(false);
    expect(trackMatchesFilter('pending', 'review')).toBe(true);
    expect(genreFamily('Deep House')).toBe('house');
    expect(genreFamily('Drum & Bass')).toBe('dnb');
    expect(genreFamily('Hip-Hop')).toBe('hiphop');
    expect(genreFamily('Techno')).toBe('techno');
    expect(genreFamily('')).toBe('empty');
    expect(FREE_LIBRARY_LIMIT).toBe(50);
    expect(isLibraryRowLocked(49, false)).toBe(false);
    expect(isLibraryRowLocked(50, false)).toBe(true);
    expect(isLibraryRowLocked(50, true)).toBe(false);
    expect(libraryLockedNote(1)).toBe('1 more track is waiting in this crate. Free Preview keeps the first 50 clear.');
    expect(libraryLockedNote(12)).toBe('12 more tracks are waiting in this crate. Free Preview keeps the first 50 clear.');
    expect(libraryPageTake(0, 150, true)).toBe(40);
    expect(libraryPageTake(40, 110, true)).toBe(40);
    expect(libraryPageTake(0, 10, true)).toBe(10);
    expect(libraryPageTake(80, 0, true)).toBe(0);
    expect(libraryPageTake(0, 150, false)).toBe(40);
    expect(libraryPageTake(53, 100, false)).toBe(0);
    expect(libraryPageTake(50, 100, false)).toBe(3);
    expect(formatTrackEstimate(0, 5)).toBeNull();
    expect(formatTrackEstimate(8, 5)).toBe('under a minute left');
    expect(formatTrackEstimate(313, 5)).toBe('about 26 min left');
    expect(formatTrackEstimate(100, 50)).toBe('about 1 hr 23 min left');
    expect(formatTrackEstimate(12, Number.NaN)).toBeNull();
    const top = libraryWindow(0, 900, 400, 120, 32);
    expect(top.start).toBe(0);
    expect(top.end).toBeGreaterThan(0);
    expect(top.end).toBeLessThan(120);
    const scrolled = libraryWindow(400 + 32 + 84 * 30, 900, 400, 120, 32);
    expect(scrolled.start).toBeGreaterThan(0);
    expect(scrolled.end).toBeGreaterThan(scrolled.start);
    expect(scrolled.end).toBeLessThanOrEqual(120);
    expect(renderLibraryFilename(DEFAULT_LIBRARY_TOKENS, cleaned)).toBe('Nora Voss - Night Circuit [124 BPM] [8A].mp3');
    expect(
      renderLibraryFilename(
        DEFAULT_LIBRARY_TOKENS.map((token) => ({ ...token, on: token.id === 'artist' || token.id === 'title' || token.id === 'bpm' })),
        { ...cleaned, artist: 'Artist', title: 'Title', bpm: '126' },
      ),
    ).toBe('Artist - Title [126 BPM].mp3');
  });

  it('strips promo text and title-cases without changing a key token', () => {
    expect(stripPromoText('Night Circuit [320kbps] (Master) https://dj.example/free')).toBe('Night Circuit');
    expect(stripPromoText('Nora Voss www.promo.test (promo)')).toBe('Nora Voss');
    expect(stripPromoText('Title (free download)')).toBe('Title');
    expect(titleCaseText('the night circuit')).toBe('The Night Circuit');
    expect(titleCaseText('nora and the night')).toBe('Nora and the Night');
    expect(titleCaseText('LOSING IT')).toBe('Losing It');
    expect(titleCaseText('losing it')).toBe('Losing It');
    expect(titleCaseText("IT'S A PARTY")).toBe("It's a Party");
    expect(titleCaseText("O'NEILL")).toBe("O'Neill");
    expect(titleCaseText('RE-EDIT')).toBe('Re-Edit');
    expect(titleCaseText('r&b')).toBe('R&B');
    expect(titleCaseText('McCartney')).toBe('McCartney');
    expect(titleCaseText('ONE KISS (FEAT. DUA LIPA)')).toBe('One Kiss (feat. Dua Lipa)');
    expect(titleCaseText('part ii')).toBe('Part II');
    expect(titleCaseText('8A')).toBe('8A');
    expect(titleCaseText('F#m')).toBe('F#m');
    expect(titleCaseText('(master)')).toBe('(Master)');
    expect(readableTrackText('losing_it_(original_mix)')).toBe('Losing It (Original Mix)');
    expect(readableTrackText('NIGHT CIRCUIT [320kbps] (Master)')).toBe('Night Circuit');
    expect(readableTrackText('A$AP ROCKY')).toBe('A$AP Rocky');
    expect(autoCleanFields({ ...fields, artist: 'FISHER', title: 'LOSING_IT', genre: 'Tech House' }).artist).toBe('Fisher');
    expect(autoCleanFields({ ...fields, artist: 'FISHER', title: 'LOSING_IT', genre: 'Tech House' }).title).toBe('Losing It');
    expect(autoCleanFields({ ...fields, artist: 'FISHER', title: 'LOSING_IT', genre: 'Tech House' }).genre).toBe('Tech House');
    expect(autoCleanFields({ ...fields, artist: 'FISHER', title: 'LOSING_IT', genre: 'Tech House' }).key).toBe('8A');
    expect(renderLibraryFilename(DEFAULT_LIBRARY_TOKENS, { ...fields, artist: 'FISHER', title: 'losing it' })).toBe(
      'Fisher - Losing It [124 BPM] [8A].mp3',
    );
    expect(sameOutputName('FISHER - LOSING IT [124 BPM] [8A].mp3', 'Fisher - Losing It [124 BPM] [8A].mp3')).toBe(true);
    const cleaned = applyTextCleanup({ ...fields, title: 'night circuit [320kbps]' }, 'strip');
    expect(cleaned.title).toBe('night circuit');
    expect(cleaned.key).toBe('8A');
  });

  it('builds the filename from the selected tokens', () => {
    expect(crateTemplate({ artist: true, title: true, bpm: true, key: true })).toBe('{artist} - {title} ({bpm} BPM) [{key}]');
    expect(crateTemplate({ artist: false, title: true, bpm: false, key: true })).toBe('{title} [{key}]');
    expect(tokensFromTemplate('{Artist} - {TITLE}')).toMatchObject({ artist: true, title: true, bpm: false, key: false });
    expect(fieldChanged({ ...fields, title: ' Night ' }, { ...fields, title: 'Night' }, 'title')).toBe(false);
    expect(fieldChanged({ ...fields, genre: 'Techno' }, fields, 'genre')).toBe(true);
  });

  it('packs a zip without re-encoding the audio bytes', async () => {
    const zipped = await zipTracks([
      { name: 'a.mp3', bytes: new Uint8Array([1, 2, 3]) },
      { name: 'a.mp3', bytes: new Uint8Array([4]) },
    ]);
    expect(zipped[0]).toBe(0x50);
    expect(zipped[1]).toBe(0x4b);
  });
});

describe('stripe checkout', () => {
  it('prefills the checkout email and ignores a non-https url', () => {
    const stripe = stripePaymentUrl('dj@example.com', 'https://buy.stripe.com/test_example');
    expect(new URL(stripe ?? '').searchParams.get('prefilled_email')).toBe('dj@example.com');
    expect(stripePaymentUrl('dj@example.com', 'http://buy.stripe.com/test_example')).toBeNull();
    expect(stripeHostedUrl('https://checkout.stripe.com/c/pay/cs_test_abc')).toContain('checkout.stripe.com');
    expect(stripeHostedUrl('https://buy.stripe.com/test_example')).toContain('buy.stripe.com');
    expect(stripeHostedUrl('https://evil.example/checkout')).toBeNull();
    expect(proSuccessUrl('http://localhost:5173')).toBe('http://localhost:5173/pro?session_id={CHECKOUT_SESSION_ID}');
    expect(proSuccessUrl('http://127.0.0.1:5173/app')).toBe('http://127.0.0.1:5173/pro?session_id={CHECKOUT_SESSION_ID}');
    expect(proSuccessUrl('https://www.track-tidy.com')).toBeNull();
  });

  it('builds a localhost checkout that returns to the crate', async () => {
    const calls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(`${init?.method ?? 'GET'} ${url} ${typeof init?.body === 'string' ? init.body : ''}`);
      if (url.includes('/line_items')) {
        return new Response(JSON.stringify({ data: [{ price: { id: 'price_pro' } }] }), { status: 200 });
      }
      if (url.includes('/checkout/sessions')) {
        return new Response(JSON.stringify({ url: 'https://checkout.stripe.com/c/pay/cs_test_local' }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ data: [{ id: 'plink_test', url: 'https://buy.stripe.com/test_eVqeVe5qMgMa5S0a9j1RC00' }] }),
        { status: 200 },
      );
    }) as typeof fetch;
    const result = await createLocalCheckout({
      secret: 'sk_test_example',
      origin: 'http://localhost:5173',
      email: 'dj@example.com',
      paymentLinkUrl: 'https://buy.stripe.com/test_eVqeVe5qMgMa5S0a9j1RC00',
      fetchImpl,
    });
    expect(result.status).toBe(200);
    expect(result.body.url).toBe('https://checkout.stripe.com/c/pay/cs_test_local');
    const sessionCall = calls.find((line) => line.includes('/checkout/sessions'));
    expect(sessionCall).toContain('success_url=http%3A%2F%2Flocalhost%3A5173%2Fpro%3Fsession_id%3D{CHECKOUT_SESSION_ID}');
    expect(sessionCall).toContain('allow_promotion_codes=true');
    expect(sessionCall).toContain('cancel_url=http%3A%2F%2Flocalhost%3A5173%2Fpro');
    expect(sessionCall).toContain('customer_email=dj%40example.com');
    expect(await createLocalCheckout({ secret: '', origin: 'http://localhost:5173', fetchImpl })).toMatchObject({ status: 503 });
    expect(await createLocalCheckout({ secret: 'sk_test_example', origin: 'https://www.track-tidy.com', fetchImpl })).toMatchObject({
      status: 400,
    });
  });
});

describe('pro storage', () => {
  it('counts completed opens and unlocks from the Pro flag', () => {
    const local = memory();
    const session = memory();
    expect(recordCompletedProcess(local)).toBe(1);
    expect(nudgeVisible(readProSnapshot(local, session))).toBe(false);
    expect(recordCompletedProcess(local)).toBe(2);
    expect(nudgeVisible(readProSnapshot(local, session))).toBe(true);
    dismissNudge(session);
    expect(nudgeVisible(readProSnapshot(local, session))).toBe(false);
    expect(readProSnapshot(local, session).pro).toBe(false);
    local.setItem('tt_user_pro', 'true');
    expect(readProSnapshot(local, session).pro).toBe(true);
    applyProQuery('https://www.track-tidy.com/?demo=false', local, session);
    expect(readProSnapshot(local, session).pro).toBe(true);
    expect(session.getItem('tt_library_entry')).toBeNull();
    local.removeItem('tt_user_pro');
    applyProQuery('https://www.track-tidy.com/?demo=true', local, session);
    expect(local.getItem('tt_user_pro')).toBeNull();
    expect(session.getItem('tt_library_entry')).toBeNull();
    applyProQuery('https://www.track-tidy.com/app?pro_success=true', local, session);
    expect(readProSnapshot(local, session).pro).toBe(false);
    expect(readProSnapshot(local, session).banner).toBe(false);
    expect(session.getItem('tt_crate_open')).toBeNull();
  });

  it('unlocks Pro on the local dev server and lets that preview switch to free', () => {
    const local = memory();
    const session = memory();
    vi.stubGlobal('window', { location: { hostname: 'localhost' } });
    try {
      expect(readProSnapshot(local, session).pro).toBe(true);
      expect(local.getItem('tt_user_pro')).toBeNull();
      setLocalDevPlan('free', local);
      expect(readProSnapshot(local, session).pro).toBe(false);
      local.setItem('tt_user_pro', 'true');
      expect(readProSnapshot(local, session).pro).toBe(false);
      clearProLicense(local);
      expect(local.getItem('tt_user_pro')).toBeNull();
      expect(local.getItem('tt_dev_plan')).toBe('free');
      expect(readProSnapshot(local, session).pro).toBe(false);
      setLocalDevPlan('pro', local);
      expect(readProSnapshot(local, session).pro).toBe(true);
      vi.stubGlobal('window', { location: { hostname: 'www.track-tidy.com' } });
      local.setItem('tt_dev_plan', 'free');
      local.removeItem('tt_user_pro');
      expect(readProSnapshot(local, session).pro).toBe(false);
      local.setItem('tt_user_pro', 'true');
      expect(readProSnapshot(local, session).pro).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('turns the local crate Pro when Stripe returns to /pro after checkout', () => {
    const local = memory();
    const session = memory();
    expect(claimPendingCheckoutReturn('http://localhost:5173/pro', local, session, 'navigate')).toBe(false);
    armCheckoutReturn(session);
    expect(claimPendingCheckoutReturn('http://localhost:5173/pro', local, session, 'back_forward')).toBe(false);
    expect(local.getItem('tt_user_pro')).toBeNull();
    expect(session.getItem(CHECKOUT_PENDING_KEY)).toBeTruthy();
    expect(claimPendingCheckoutReturn('http://localhost:5173/pro', local, session, 'navigate')).toBe(true);
    expect(readProSnapshot(local, session).pro).toBe(true);
    expect(readProSnapshot(local, session).banner).toBe(true);
    expect(session.getItem(CHECKOUT_PENDING_KEY)).toBeNull();
    expect(claimPendingCheckoutReturn('http://localhost:5173/pro', local, session, 'navigate')).toBe(false);
    armCheckoutReturn(session);
    expect(claimPendingCheckoutReturn('https://www.track-tidy.com/pro', local, session, 'navigate')).toBe(false);
    expect(session.getItem(CHECKOUT_PENDING_KEY)).toBeTruthy();
  });

  it('does not unlock Pro from a checkout address alone', () => {
    dismissCheckoutToast();
    const local = memory();
    const session = memory();
    const sessionId = 'cs_test_a1B2c3D4e5';
    expect(isCheckoutSessionId(sessionId)).toBe(true);
    expect(isCheckoutSessionId('not-a-session')).toBe(false);
    expect(checkoutSessionIdFromValue(`${sessionId}.`)).toBe(sessionId);
    expect(readCheckoutSessionId(`https://www.track-tidy.com/pro?session_id=${sessionId}.`)).toBe(sessionId);
    expect(readCheckoutSessionId('https://www.track-tidy.com/pro?session_id=not-a-session.')).toBeNull();
    expect(checkoutReturnPath(sessionId)).toBe(`/pro?upgrade=success&session_id=${sessionId}`);
    const first = claimCheckoutReturn(
      `https://www.track-tidy.com/pro?upgrade=success&session_id=${sessionId}`,
      local,
      session,
    );
    expect(first.unlocked).toBe(false);
    expect(local.getItem('tt_user_pro')).toBeNull();
    expect(readProSnapshot(local, session).pro).toBe(false);
  });
});

describe('stripe restore', () => {
  it('treats a paid charge or checkout session as Pro and ignores a missing secret', async () => {
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/v1/customers')) {
        return new Response(JSON.stringify({ data: [{ id: 'cus_1' }] }), { status: 200 });
      }
      if (url.includes('/v1/charges/search')) return new Response(JSON.stringify({ data: [] }), { status: 200 });
      if (url.includes('/v1/charges')) {
        return new Response(JSON.stringify({ data: [{ paid: true, status: 'succeeded', refunded: false }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as typeof fetch;
    expect(await emailHasPaid('dj@example.com', 'sk_test_example', fetchImpl)).toBe(true);

    const unpaid = (async () => new Response(JSON.stringify({ data: [] }), { status: 200 })) as typeof fetch;
    expect(await emailHasPaid('dj@example.com', 'sk_test_example', unpaid)).toBe(false);

    const sessionPaid = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('customer_details')) {
        return new Response(JSON.stringify({ data: [{ payment_status: 'paid', status: 'complete' }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as typeof fetch;
    expect(await emailHasPaid('dj@example.com', 'sk_test_example', sessionPaid)).toBe(true);
    expect(sessionGrantsPro({ status: 'complete', payment_status: 'no_payment_required' })).toBe(true);
    expect(sessionGrantsPro({ status: 'open', payment_status: 'unpaid' })).toBe(false);
    const promo = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('customer_details')) {
        return new Response(
          JSON.stringify({ data: [{ status: 'complete', payment_status: 'no_payment_required' }] }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as typeof fetch;
    expect(await emailHasPaid('dj@example.com', 'sk_test_example', promo)).toBe(true);
    expect(await handleCheckPro('dj@example.com', '')).toMatchObject({ status: 503, body: { pro: false } });
    expect(await handleCheckPro('not-an-email', 'sk_test_example')).toMatchObject({ status: 400 });

    const reference = 'tt_0123456789abcdef';
    const confirmFetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/cs_test_promo1234')) {
        return new Response(
          JSON.stringify({
            id: 'cs_test_promo1234',
            status: 'complete',
            payment_status: 'no_payment_required',
            customer_details: { email: 'dj@example.com' },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/v1/checkout/sessions?limit=30')) {
        return new Response(
          JSON.stringify({
            data: [
              { status: 'open', payment_status: 'unpaid', client_reference_id: reference },
              {
                status: 'complete',
                payment_status: 'no_payment_required',
                client_reference_id: reference,
                customer_email: 'dj@example.com',
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as typeof fetch;
    expect(
      await handleConfirmCheckout({
        sessionId: 'cs_test_promo1234',
        reference: '',
        secret: 'sk_test_example',
        fetchImpl: confirmFetch,
      }),
    ).toMatchObject({ status: 200, body: { pro: true, email: 'dj@example.com' } });
    expect(
      await handleConfirmCheckout({
        sessionId: '',
        reference,
        secret: 'sk_test_example',
        fetchImpl: confirmFetch,
      }),
    ).toMatchObject({ status: 200, body: { pro: true, email: 'dj@example.com' } });
    expect(
      await handleConfirmCheckout({
        sessionId: 'not-a-session',
        reference: '',
        secret: 'sk_test_example',
        fetchImpl: confirmFetch,
      }),
    ).toMatchObject({ status: 400, body: { pro: false } });
    expect(await handleConfirmCheckout({ sessionId: 'cs_test_promo1234', reference: '', secret: '' })).toMatchObject({
      status: 503,
      body: { pro: false },
    });
    expect(
      await handleConfirmCheckout({ sessionId: 'cs_test_promo1234', reference: '', secret: 'pk_live_example' }),
    ).toMatchObject({
      status: 503,
      body: { pro: false, error: 'The publishable key cannot confirm a payment. Use the secret key.' },
    });
    expect(
      await handleConfirmCheckout({
        sessionId: 'cs_test_promo1234',
        reference: '',
        secret: '  rk_test_example  ',
        fetchImpl: confirmFetch,
      }),
    ).toMatchObject({ status: 200, body: { pro: true, email: 'dj@example.com' } });
    expect(
      await handleConfirmCheckout({
        sessionId: 'cs_test_unpaid999',
        reference: '',
        secret: 'sk_test_example',
        fetchImpl: confirmFetch,
      }),
    ).toMatchObject({ status: 200, body: { pro: false } });
    const dottedCalls: string[] = [];
    const dottedFetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      dottedCalls.push(url);
      if (url.endsWith('/cs_test_dotted123')) {
        return new Response(
          JSON.stringify({ status: 'complete', payment_status: 'paid', customer_details: { email: 'dj@example.com' } }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as typeof fetch;
    expect(
      await handleConfirmCheckout({
        sessionId: 'cs_test_dotted123.',
        reference: '',
        secret: 'sk_test_example',
        fetchImpl: dottedFetch,
      }),
    ).toMatchObject({ status: 200, body: { pro: true, email: 'dj@example.com' } });
    expect(dottedCalls[0]).toContain('/cs_test_dotted123');
    expect(dottedCalls[0]?.endsWith('.')).toBe(false);
  });
});

describe('success page indexing', () => {
  it('prerenders activation as noindex and leaves it out of the sitemap', () => {
    const shell = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const page = applyRouteMeta(
      shell,
      { path: '/success', title: 'TrackTidy Pro', description: 'Restore Track Tidy Pro on this browser with your Stripe email.', index: false },
      'https://www.track-tidy.com',
    );
    expect(page).toContain('name="robots" content="noindex,nofollow"');
    const tool = applyRouteMeta(shell, { path: '/app', title: 'Tool', description: 'Tool' }, 'https://www.track-tidy.com');
    expect(tool).toContain('name="robots" content="index,follow"');
    expect(INDEXABLE_ROUTES.some((route) => route.path === '/success')).toBe(false);
    expect(sitemapXml()).not.toContain('/success');
    const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as {
      rewrites: { source: string; destination: string }[];
    };
    expect(vercel.rewrites).toContainEqual({ source: '/success', destination: '/success/index.html' });
    expect(vercel.rewrites).toContainEqual({ source: '/pro', destination: '/pro/index.html' });
    expect(sitemapXml()).not.toContain('/pro');
  });
});

describe('pro library', () => {
  it('ships readable demo MP3s for the local library', async () => {
    const bytes = readFileSync(new URL('../public/demo/night-circuit.mp3', import.meta.url));
    expect(isMp3(new Uint8Array(bytes))).toBe(true);
    const meta = await parseBuffer(bytes, { mimeType: 'audio/mpeg' });
    expect(meta.common.artist).toBe('nora voss');
    expect(meta.common.title).toBe('night circuit');
    expect(meta.common.bpm).toBe(124);
    expect(meta.common.key).toBe('8A');
  });
});
