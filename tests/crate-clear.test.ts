import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { upsertAnalyzedTrack, type LibraryEditorTrack } from '../src/lib/library-link.ts';
import {
  crateRevision,
  crateSaveAllowed,
  loadCrate,
  saveCrate,
  sealCrate,
  unsealRows,
  type StoredCrate,
} from '../src/lib/library-store.ts';
import type { TrackFields } from '../src/lib/types.ts';

const fields: TrackFields = {
  artist: 'Romanthony',
  title: 'Hold On',
  remix: '',
  album: '',
  genre: 'House',
  bpm: '126',
  key: '8A',
};

function crate(ids: string[]): StoredCrate {
  return {
    kind: 'files',
    tokens: [{ id: 'artist', on: true }, { id: 'title', on: true }],
    rows: ids.map((id) => ({
      id,
      sourceName: `${id}.mp3`,
      fields: { ...fields },
      cleaned: { ...fields },
      original: { ...fields },
      file: null,
      remixFrame: 'TIT3',
      fallback: null,
    })),
  };
}

function editorTrack(id: string): LibraryEditorTrack {
  return {
    id,
    sourceName: `${id}.mp3`,
    file: new File([new Uint8Array([1, 2, 3])], `${id}.mp3`, { type: 'audio/mpeg' }),
    fields: { ...fields },
    original: { ...fields },
    remixFrame: 'TIT3',
    fallback: null,
  };
}

function installMemoryIdb(): () => void {
  const table = new Map<string, unknown>();
  const original = globalThis.indexedDB;
  globalThis.indexedDB = {
    open() {
      const request = {} as IDBOpenDBRequest;
      queueMicrotask(() => {
        const db = {
          objectStoreNames: { contains: () => true },
          close() {},
          transaction() {
            const tx = {
              oncomplete: null as (() => void) | null,
              onerror: null as (() => void) | null,
              objectStore() {
                return {
                  put(value: unknown, key: string) {
                    table.set(key, value);
                  },
                  get(key: string) {
                    const req = { result: undefined as unknown, onsuccess: null as (() => void) | null };
                    queueMicrotask(() => {
                      req.result = table.get(key);
                      req.onsuccess?.();
                    });
                    return req;
                  },
                };
              },
            };
            queueMicrotask(() => tx.oncomplete?.());
            return tx;
          },
        };
        Object.assign(request, { result: db });
        request.onsuccess?.(new Event('success'));
      });
      return request;
    },
  } as unknown as IDBFactory;
  return () => {
    if (original === undefined) Reflect.deleteProperty(globalThis, 'indexedDB');
    else globalThis.indexedDB = original;
  };
}

describe('clear crate', () => {
  let restore: () => void;

  beforeAll(() => {
    restore = installMemoryIdb();
  });

  afterAll(() => {
    restore();
  });

  it('drops a save that started before the crate was cleared', async () => {
    await saveCrate(crate(['hold-on']));
    const started = crateRevision();
    const late = loadCrate().then(async (stored) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (stored) await saveCrate(stored, started);
    });
    const stamp = sealCrate(['hold-on']);
    await saveCrate({ kind: 'empty', tokens: crate([]).tokens, rows: [] }, stamp);
    await late;
    const stored = await loadCrate();
    expect(stored?.kind).toBe('empty');
    expect(stored?.rows).toEqual([]);
    unsealRows(['hold-on']);
  });

  it('does not let the open editor write a cleared track back', async () => {
    await saveCrate(crate(['bring-u-up']));
    const stamp = sealCrate(['bring-u-up']);
    await saveCrate({ kind: 'empty', tokens: crate([]).tokens, rows: [] }, stamp);
    const kept = await upsertAnalyzedTrack(editorTrack('bring-u-up'));
    expect(kept).toBe('bring-u-up');
    const stored = await loadCrate();
    expect(stored?.rows).toEqual([]);
    unsealRows(['bring-u-up']);
  });

  it('still stores a track added after the clear', async () => {
    const stamp = sealCrate(['old-track']);
    await saveCrate({ kind: 'empty', tokens: crate([]).tokens, rows: [] }, stamp);
    await upsertAnalyzedTrack(editorTrack('new-track'));
    const stored = await loadCrate();
    expect(stored?.kind).toBe('files');
    expect(stored?.rows.map((row) => row.id)).toEqual(['new-track']);
    expect(crateSaveAllowed(stamp, crate(['old-track']))).toBe(false);
    expect(crateSaveAllowed(crateRevision(), crate(['new-track']))).toBe(true);
    unsealRows(['old-track']);
  });
});
