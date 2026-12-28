import { describe, expect, it } from 'vitest';
import { ALBUM_LOOKUP, crateResumePlan, matchPassWidth, settleFinishedLookup } from '../src/lib/library-clean.ts';
import type { LibraryTrack } from '../src/lib/library-clean.ts';
import { packCrate, storedCoverUrl, unpackCrate } from '../src/lib/library-store.ts';
import type { TrackFields } from '../src/lib/types.ts';

const house: TrackFields = {
  artist: 'Kavinsky',
  title: 'Nightcall',
  remix: '',
  album: 'Outrun',
  genre: 'House',
  bpm: '124',
  key: '8A',
};

function row(id: string, patch: Partial<LibraryTrack> = {}): LibraryTrack {
  const fields = { ...house, ...patch.fields };
  const cleaned = { ...fields, ...patch.cleaned };
  return {
    id,
    sourceName: `${id}.mp3`,
    fields,
    cleaned,
    original: { ...fields },
    file: new File([new Uint8Array([1, 2, 3])], `${id}.mp3`, { type: 'audio/mpeg' }),
    bands: [
      { low: 0.2, mid: 0.5, high: 0.1 },
      { low: 0.4, mid: 0.2, high: 0.3 },
    ],
    analysing: true,
    coverUrl: '/api/discogs-cover?src=discogs',
    skeleton: false,
    scanning: false,
    failed: false,
    enterDelay: 12,
    remixFrame: 'TIT3',
    fallback: null,
    namesMatched: true,
    albumMatched: true,
    albumLookup: ALBUM_LOOKUP,
    genreMatched: true,
    lookupSettled: true,
    measureSettled: true,
    coverChecked: true,
    ...patch,
    fields,
    cleaned,
  };
}

describe('crate resume', () => {
  it('saves a finished row and displays it without looking busy', () => {
    const saved = packCrate('files', [{ id: 'artist', on: true }], [row('done')]);
    expect(saved.rows[0]?.bands).toHaveLength(2);
    expect(saved.rows[0]?.lookupSettled).toBe(true);
    expect(saved.rows[0]?.measureSettled).toBe(true);
    expect(saved.rows[0]?.coverChecked).toBe(true);
    expect(saved.rows[0]?.coverUrl).toBe('/api/discogs-cover?src=discogs');
    const loaded = unpackCrate(saved).rows[0];
    expect(loaded?.analysing).toBe(false);
    expect(loaded?.bands).toEqual([
      { low: 0.2, mid: 0.5, high: 0.1 },
      { low: 0.4, mid: 0.2, high: 0.3 },
    ]);
    expect(loaded?.lookupSettled).toBe(true);
    expect(loaded?.measureSettled).toBe(true);
    expect(loaded?.coverChecked).toBe(true);
    expect(loaded?.file?.size).toBe(3);
    expect(crateResumePlan(unpackCrate(saved).rows)).toEqual({ lookup: [], measure: [], wave: [] });
  });

  it('drops a blob cover and keeps a catalog cover', () => {
    expect(storedCoverUrl('blob:http://localhost/abc')).toBeNull();
    expect(storedCoverUrl('/api/discogs-cover?src=1')).toBe('/api/discogs-cover?src=1');
    const packed = packCrate('files', [], [row('blob', { coverUrl: 'blob:http://localhost/abc', coverChecked: false, lookupSettled: false })]);
    expect(packed.rows[0]?.coverUrl).toBeNull();
    const restored = unpackCrate(packed).rows[0];
    expect(restored?.coverUrl).toBeNull();
    expect(restored?.coverChecked).toBe(true);
  });

  it('retries an empty genre and a missing measure, and redraws a missing wave', () => {
    const finished = row('done');
    const dance = row('dance', {
      fields: { ...house, genre: 'Dance' },
      lookupSettled: false,
      genreMatched: true,
    });
    const empty = row('empty', {
      fields: { ...house, genre: '' },
      lookupSettled: false,
      genreMatched: true,
    });
    const quiet = row('quiet', {
      fields: { ...house, bpm: '' },
      measureSettled: false,
    });
    const nowave = row('nowave', { bands: null });
    const plan = crateResumePlan([finished, dance, empty, quiet, nowave]);
    expect(plan.lookup).toEqual(['empty']);
    expect(plan.measure).toEqual(['quiet']);
    expect(plan.wave).toEqual(['nowave']);
    const loadedQuiet = unpackCrate(packCrate('files', [], [quiet])).rows[0];
    expect(loadedQuiet?.analysing).toBe(true);
    expect(loadedQuiet?.measureSettled).toBe(false);
    const loadedWave = unpackCrate(packCrate('files', [], [nowave])).rows[0];
    expect(loadedWave?.analysing).toBe(true);
    expect(loadedWave?.lookupSettled).toBe(true);
  });

  it('derives a finished lookup from an older save that already has a genre', () => {
    const older = row('older', { lookupSettled: false, measureSettled: false });
    const loaded = unpackCrate(packCrate('files', [], [older])).rows[0];
    expect(loaded?.lookupSettled).toBe(true);
    expect(loaded?.measureSettled).toBe(true);
    expect(crateResumePlan([loaded!])).toEqual({ lookup: [], measure: [], wave: [] });
  });

  it('closes a finished lookup and leaves an empty genre open', () => {
    const open = row('open', { lookupSettled: false, fields: { ...house, genre: '' }, genreMatched: false });
    expect(settleFinishedLookup(open, false).lookupSettled).toBe(false);
    expect(settleFinishedLookup(open, true)).toBe(open);
    const closed = settleFinishedLookup(row('closed', { lookupSettled: false }), false);
    expect(closed.lookupSettled).toBe(true);
    expect(settleFinishedLookup(closed, false)).toBe(closed);
  });

  it('keeps Discogs serial and overlaps the other catalogs after a 429', () => {
    expect(matchPassWidth(false)).toBe(1);
    expect(matchPassWidth(true)).toBe(4);
  });
});
