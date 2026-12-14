/** How many tracks one playlist can hold in this browser. */
export const PLAYLIST_LIMIT = 500;

type DirReader = { readEntries: (ok: (entries: FileSystemEntry[]) => void, err?: (error: DOMException) => void) => void };

/** Keep the first files that still fit. `already` is tracks already in the crate. */
export function capPlaylist<T>(files: readonly T[], already = 0): { accepted: T[]; omitted: number } {
  const room = Math.max(0, PLAYLIST_LIMIT - Math.max(0, already));
  if (files.length <= room) return { accepted: [...files], omitted: 0 };
  return { accepted: files.slice(0, room), omitted: files.length - room };
}

function readEntries(reader: DirReader): Promise<FileSystemEntry[]> {
  return new Promise((resolve) => {
    const all: FileSystemEntry[] = [];
    const pull = () => {
      reader.readEntries((batch) => {
        const copy = [...batch];
        if (copy.length === 0) {
          resolve(all);
          return;
        }
        all.push(...copy);
        // Chrome hands back about 100 entries at a time and can drop the rest
        // if the next read starts before that batch is copied out.
        setTimeout(pull, 0);
      }, () => resolve(all));
    };
    pull();
  });
}

async function walk(entry: FileSystemEntry, into: File[]): Promise<void> {
  if (into.length >= PLAYLIST_LIMIT) return;
  if (entry.isFile) {
    const fileEntry = entry as FileSystemFileEntry;
    const file = await new Promise<File>((resolve, reject) => fileEntry.file(resolve, reject));
    if (into.length < PLAYLIST_LIMIT) into.push(file);
    return;
  }
  if (!entry.isDirectory) return;
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const children = await readEntries(reader);
  for (const child of children) {
    if (into.length >= PLAYLIST_LIMIT) return;
    await walk(child, into);
  }
}

/** Files from a drop, including a folder dropped from the desktop. */
export async function filesFromDrop(transfer: DataTransfer): Promise<File[]> {
  const entries = [...transfer.items]
    .map((item) => item.webkitGetAsEntry())
    .filter((entry): entry is FileSystemEntry => Boolean(entry));
  if (entries.length === 0) return [...transfer.files];
  const files: File[] = [];
  for (const entry of entries) await walk(entry, files);
  return files.length > 0 ? files : [...transfer.files];
}
