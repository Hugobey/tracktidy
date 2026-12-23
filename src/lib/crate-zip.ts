import { BlobReader, BlobWriter, ZipWriter } from '@zip.js/zip.js';

/** One stored entry at a time. ZIP64 is used when a crate does not fit in a classic zip. */
export function openCrateZip(): {
  add: (name: string, data: Blob) => Promise<void>;
  close: () => Promise<Blob>;
} {
  const writer = new ZipWriter(new BlobWriter('application/zip'), { level: 0, zip64: true, useWebWorkers: false });
  const used = new Set<string>();
  return {
    async add(name: string, data: Blob) {
      await writer.add(uniqueZipName(name, used), new BlobReader(data), { level: 0, zip64: true });
    },
    close: () => writer.close(undefined, { zip64: true }),
  };
}

/** A real ArrayBuffer blob. A Uint8Array view is not a Blob part in this TypeScript version. */
export function storedBlob(bytes: Uint8Array, type = 'audio/mpeg'): Blob {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return new Blob([copy], { type });
}

function uniqueZipName(raw: string, used: Set<string>): string {
  let name = raw.trim() || 'track.mp3';
  const key = name.toLowerCase();
  if (used.has(key)) {
    const dot = name.lastIndexOf('.');
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : '.mp3';
    let index = 2;
    while (used.has(`${stem} (${index})${ext}`.toLowerCase())) index += 1;
    name = `${stem} (${index})${ext}`;
  }
  used.add(name.toLowerCase());
  return name;
}

/** Writes the entries one by one. Callers that already hold bytes use this. */
export async function zipTracks(files: { name: string; bytes: Uint8Array }[]): Promise<Uint8Array> {
  const zip = openCrateZip();
  for (const file of files) {
    await zip.add(file.name, storedBlob(file.bytes));
  }
  return new Uint8Array(await (await zip.close()).arrayBuffer());
}
