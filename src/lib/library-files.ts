/** How many tracks one playlist can hold in this browser. */
export const PLAYLIST_LIMIT = 500;

const downloadFolders = new WeakMap<File, string>();

/** Parent directory of a dropped folder path. A bare filename has none. */
export function folderFromPath(path: string): string {
  const parts = path.split(/[/\\]/).filter(Boolean);
  if (parts.length < 2) return '';
  return parts[parts.length - 2] ?? '';
}

/** Folder a file was dropped from. Empty when the file was chosen on its own. */
export function downloadFolder(file: File): string {
  const marked = downloadFolders.get(file);
  if (marked) return marked;
  const relative = 'webkitRelativePath' in file && typeof file.webkitRelativePath === 'string' ? file.webkitRelativePath : '';
  return folderFromPath(relative);
}

function rememberFolder(file: File, path: string): void {
  const folder = folderFromPath(path);
  if (folder) downloadFolders.set(file, folder);
}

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
    rememberFolder(file, entry.fullPath);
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
  if (entries.length === 0) {
    const picked = [...transfer.files];
    for (const file of picked) rememberFolder(file, file.webkitRelativePath || '');
    return picked;
  }
  const files: File[] = [];
  for (const entry of entries) await walk(entry, files);
  if (files.length > 0) return files;
  const picked = [...transfer.files];
  for (const file of picked) rememberFolder(file, file.webkitRelativePath || '');
  return picked;
}
