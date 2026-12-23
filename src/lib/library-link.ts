import { DEFAULT_LIBRARY_TOKENS } from './library-name.ts';
import { crateRevision, crateRowSealed, loadCrate, saveCrate } from './library-store.ts';
import type { FallbackPayload, TrackFields } from './types.ts';

export type LibraryEditorTrack = {
  id: string;
  sourceName: string;
  file: File;
  fields: TrackFields;
  original: TrackFields;
  remixFrame: 'TIT3' | 'TPE4';
  fallback: FallbackPayload | null;
};

const pending = new Map<string, TrackFields>();

export function stashEditorFields(name: string, fields: TrackFields): void {
  pending.set(name, { ...fields });
}

export function takeEditorFields(name: string): TrackFields | null {
  const found = pending.get(name);
  if (!found) return null;
  pending.delete(name);
  return { ...found };
}

async function writeRows(match: (row: { id: string; sourceName: string }) => boolean, fields: TrackFields): Promise<void> {
  const stamp = crateRevision();
  const stored = await loadCrate();
  if (!stored || stamp !== crateRevision()) return;
  let hit = false;
  const rows = stored.rows.flatMap((row) => {
    if (crateRowSealed(row.id, row.sourceName)) return [];
    if (!match(row)) return [row];
    hit = true;
    return [{ ...row, fields: { ...fields } }];
  });
  if (!hit) return;
  await saveCrate({ ...stored, rows }, stamp);
}

export function writeCrateFields(id: string, fields: TrackFields): Promise<void> {
  return writeRows((row) => row.id === id, fields);
}

export function writeCrateFieldsBySource(sourceName: string, fields: TrackFields): Promise<void> {
  return writeRows((row) => row.sourceName === sourceName, fields);
}

/** Keep a track the editor has opened, including for a free crate. Demo rows are replaced by this file. Returns the stored row id. */
export async function upsertAnalyzedTrack(input: LibraryEditorTrack): Promise<string> {
  if (crateRowSealed(input.id, input.sourceName)) return input.id;
  const stamp = crateRevision();
  const stored = await loadCrate();
  if (stamp !== crateRevision() || crateRowSealed(input.id, input.sourceName)) return input.id;
  const row = {
    id: input.id,
    sourceName: input.sourceName,
    fields: { ...input.fields },
    cleaned: { ...input.fields },
    original: { ...input.original },
    file: input.file,
    remixFrame: input.remixFrame,
    fallback: input.fallback,
  };
  const kept = (stored?.rows ?? []).filter((item) => !crateRowSealed(item.id, item.sourceName));
  if (!stored || stored.kind !== 'files' || kept.length === 0) {
    await saveCrate({
      kind: 'files',
      tokens: stored && stored.tokens.length > 0 ? stored.tokens.map((token) => ({ ...token })) : DEFAULT_LIBRARY_TOKENS.map((token) => ({ ...token })),
      rows: [row],
    }, stamp);
    return row.id;
  }
  const index = kept.findIndex((item) => item.id === input.id || item.sourceName === input.sourceName);
  if (index >= 0) {
    const keptId = kept[index].id;
    const rows = kept.map((item, itemIndex) =>
      itemIndex === index
        ? { ...item, fields: { ...input.fields }, file: input.file.size > 0 ? input.file : item.file, sourceName: input.sourceName }
        : item,
    );
    await saveCrate({ ...stored, kind: 'files', rows }, stamp);
    return keptId;
  }
  await saveCrate({ ...stored, kind: 'files', rows: [...kept, row] }, stamp);
  return row.id;
}
