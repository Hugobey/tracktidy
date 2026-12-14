/** One local preview at a time. The file never leaves the browser. */

type PreviewAudio = {
  paused: boolean;
  play: () => Promise<void>;
  pause: () => void;
  /** Matches HTMLAudioElement so a real audio element is assignable. */
  onended: HTMLAudioElement['onended'];
};

let createAudio = (url: string): PreviewAudio => new Audio(url);
let token = 0;
let playing = false;
let currentId: string | null = null;
let audio: PreviewAudio | null = null;
let url: string | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function release(): void {
  if (audio) audio.onended = null;
  audio?.pause();
  if (url) URL.revokeObjectURL(url);
  audio = null;
  url = null;
  currentId = null;
  playing = false;
}

function start(element: PreviewAudio): void {
  token += 1;
  const gen = token;
  playing = true;
  emit();
  void element.play().then(() => {
    if (gen !== token) element.pause();
  }).catch(() => {
    if (gen !== token) return;
    token += 1;
    release();
    emit();
  });
}

export function isPreviewPlaying(id: string): boolean {
  return playing && currentId === id;
}

export function subscribePreview(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Stop the current preview. With an id, stop only when that track is the one playing. */
export function stopPreview(id?: string): void {
  if (id && id !== currentId) return;
  if (!audio && !url) return;
  token += 1;
  release();
  emit();
}

/** Play this track, pause it, or replace whatever is already playing. */
export function togglePreview(id: string, buffer: ArrayBuffer): void {
  if (buffer.byteLength === 0) return;
  if (currentId === id && audio) {
    if (playing) {
      token += 1;
      audio.pause();
      playing = false;
      emit();
      return;
    }
    start(audio);
    return;
  }
  token += 1;
  release();
  const nextUrl = URL.createObjectURL(new Blob([buffer], { type: 'audio/mpeg' }));
  const element = createAudio(nextUrl);
  audio = element;
  url = nextUrl;
  currentId = id;
  element.onended = () => {
    if (!audio || audio !== element) return;
    playing = false;
    emit();
  };
  start(element);
}

/** Tests replace the audio element. Production uses a normal HTML audio element. */
export function setPreviewAudioForTests(factory: ((url: string) => PreviewAudio) | null): void {
  createAudio = factory ?? ((nextUrl: string) => new Audio(nextUrl));
}
