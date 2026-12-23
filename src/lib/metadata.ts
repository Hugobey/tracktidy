import { parseBlob } from 'music-metadata';
import { settleGenre } from '../constants/genres.ts';
import { sniffImage, type ImageMime } from './artwork.ts';
import { formatBpm } from './format.ts';
import { inspectTag, pictureTypeFromLabel } from './id3.ts';
import { maxFileBytes, rejectionMessage } from './mp3.ts';
import type { FallbackPayload, TagPlan, TechnicalInfo, TrackFields } from './types.ts';

export type ReadTrack = {
  fields: TrackFields;
  remixFrame: 'TIT3' | 'TPE4';
  technical: TechnicalInfo;
  kept: string[];
  coverUrl: string | null;
  /** JPEG or PNG cover bytes. Other image types stay in the file until the user replaces them. */
  cover: { data: Uint8Array; mime: ImageMime } | null;
  plan: TagPlan;
  fallback: FallbackPayload | null;
  comment: string;
};

function clean(value: string | undefined | null): string {
  return value?.split('\0').join('').trim() ?? '';
}

function copyBytes(data: Uint8Array): Uint8Array {
  const copy = new ArrayBuffer(data.byteLength);
  const view = new Uint8Array(copy);
  view.set(data);
  return view;
}

function arrayBufferOf(data: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(data.byteLength);
  new Uint8Array(copy).set(data);
  return copy;
}

function synchsafe(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f)
  );
}

function endsWithTag(bytes: Uint8Array): boolean {
  if (bytes.length < 128) return false;
  const start = bytes.length - 128;
  return bytes[start] === 0x54 && bytes[start + 1] === 0x41 && bytes[start + 2] === 0x47;
}

/** ID3 from the start of the file, plus an ID3v1 trailer when the file has one. */
async function tagPlanFor(blob: Blob): Promise<TagPlan> {
  const head = new Uint8Array(await blob.slice(0, 10).arrayBuffer());
  let tagEnd = Math.min(blob.size, head.length);
  if (head.length >= 10 && head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) {
    tagEnd = Math.min(blob.size, 10 + synchsafe(head, 6));
  }
  const tag = new Uint8Array(await blob.slice(0, tagEnd).arrayBuffer());
  if (endsWithTag(tag) || blob.size < 128) return inspectTag(tag.buffer);
  const tail = new Uint8Array(await blob.slice(blob.size - 128).arrayBuffer());
  if (!endsWithTag(tail)) return inspectTag(tag.buffer);
  const marked = new Uint8Array(tag.byteLength + tail.byteLength);
  marked.set(tag);
  marked.set(tail, tag.byteLength);
  return inspectTag(marked.buffer);
}

/**
 * Reject a drop from its header. The whole MP3 is not copied into memory.
 * A leading ID3 tag is skipped so the check sees the audio frame after it.
 */
export async function rejectionForFile(file: File): Promise<string | null> {
  if (file.size === 0) return rejectionMessage(file.name, new Uint8Array());
  if (file.size > maxFileBytes()) return `${file.name} is over 100 MB, so it was not added.`;
  const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
  if (head.length >= 10 && head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) {
    const audioAt = 10 + synchsafe(head, 6);
    const window = new Uint8Array(await file.slice(audioAt, audioAt + 8192).arrayBuffer());
    const packed = new Uint8Array(10 + window.length);
    packed.set(head.subarray(0, 10));
    packed[6] = 0;
    packed[7] = 0;
    packed[8] = 0;
    packed[9] = 0;
    packed.set(window, 10);
    return rejectionMessage(file.name, packed);
  }
  const sample = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  return rejectionMessage(file.name, sample);
}

export async function readTrack(
  source: ArrayBuffer | Blob,
  hints: { filename?: string; duration?: boolean } = {},
): Promise<ReadTrack> {
  const blob = source instanceof Blob ? source : new Blob([source], { type: 'audio/mpeg' });
  const plan = await tagPlanFor(blob);
  // A full duration scan reads every frame. The crate only needs the tags, so it passes duration: false.
  const metadata = await parseBlob(blob, {
    duration: hints.duration !== false,
    skipPostHeaders: true,
  });
  const common = metadata.common;
  const subtitle = clean(common.subtitle?.find((value) => clean(value)));
  const remixer = clean(common.remixer?.filter((value) => clean(value)).join(', '));
  const fields: TrackFields = {
    artist: clean(common.artist),
    title: clean(common.title),
    remix: subtitle || remixer,
    album: clean(common.album),
    genre: common.genre?.map((value) => clean(value)).filter(Boolean).join(';') ?? '',
    bpm: formatBpm(common.bpm),
    key: clean(common.key),
  };

  const pictures = common.picture ?? [];
  let coverUrl: string | null = null;
  let cover: { data: Uint8Array; mime: ImageMime } | null = null;
  const coverPicture = pictures.find((picture) => picture.type === 'Cover (front)') ?? pictures[0];
  if (coverPicture) {
    const named = coverPicture.format?.toLowerCase() ?? '';
    const mime =
      named === 'image/jpeg' || named === 'image/jpg'
        ? 'image/jpeg'
        : named === 'image/png'
          ? 'image/png'
          : sniffImage(coverPicture.data);
    coverUrl = URL.createObjectURL(
      new Blob([arrayBufferOf(coverPicture.data)], { type: mime || coverPicture.format || 'image/jpeg' }),
    );
    if (mime) cover = { data: copyBytes(coverPicture.data), mime };
  }

  const year = common.year ?? null;
  const track =
    common.track.no !== null
      ? common.track.of
        ? `${common.track.no}/${common.track.of}`
        : String(common.track.no)
      : '';
  const albumArtist = clean(common.albumartist);
  const comment = clean(common.comment?.find((entry) => clean(entry.text))?.text);
  const composer = common.composer?.map((value) => clean(value)).filter(Boolean).join(', ') ?? '';
  fields.genre = settleGenre(fields.genre, { filename: hints.filename, album: fields.album, comment });

  const kept: string[] = [];
  if (year) kept.push(`year ${year}`);
  if (track) kept.push(`track ${track}`);
  if (albumArtist && albumArtist !== fields.artist) kept.push('album artist');
  if (comment) kept.push('comment');
  if (composer) kept.push('composer');
  if (pictures.length > 0) kept.push(pictures.length === 1 ? 'artwork' : `${pictures.length} images`);

  const fallback: FallbackPayload | null = plan.canPatch
    ? null
    : {
        year,
        track,
        albumArtist,
        comment,
        composer,
        pictures: pictures.slice(0, 4).map((picture, index) => ({
          data: copyBytes(picture.data),
          type: pictureTypeFromLabel(picture.type, index),
          description: clean(picture.description) || 'cover',
        })),
      };

  return {
    fields,
    remixFrame: remixer && !subtitle ? 'TPE4' : 'TIT3',
    technical: {
      duration: metadata.format.duration ?? null,
      bitrate: metadata.format.bitrate ?? null,
      sampleRate: metadata.format.sampleRate ?? null,
      channels: metadata.format.numberOfChannels ?? null,
    },
    kept,
    coverUrl,
    cover,
    plan,
    fallback,
    comment,
  };
}
