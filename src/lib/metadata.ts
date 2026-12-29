import { parseBuffer } from 'music-metadata';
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

function copyBytes(data: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new ArrayBuffer(data.byteLength);
  const view = new Uint8Array(copy);
  view.set(data);
  return view;
}

/** Inspecting a tag larger than this copies too much of the file before the parser runs. */
const TAG_PLAN_BYTES = 2 * 1024 * 1024;

const FALLBACK_NOTICE =
  'This MP3 uses an ID3 tag that can’t be updated in place. If you edit a field, TrackTidy writes a new ID3v2.3 tag. Common text and artwork are kept when they can be read. Cue points and uncommon frames may be dropped.';

function emptyFields(): TrackFields {
  return { artist: '', title: '', remix: '', album: '', genre: '', bpm: '', key: '' };
}

function fallbackPlan(): TagPlan {
  return { canPatch: false, hasV1: false, notice: FALLBACK_NOTICE };
}

function unreadTrack(plan: TagPlan): ReadTrack {
  return {
    fields: emptyFields(),
    remixFrame: 'TIT3',
    technical: { duration: null, bitrate: null, sampleRate: null, channels: null },
    kept: [],
    coverUrl: null,
    cover: null,
    plan,
    fallback: plan.canPatch
      ? null
      : { year: null, track: '', albumArtist: '', comment: '', composer: '', pictures: [] },
    comment: '',
  };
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

function copyRange(bytes: Uint8Array, start: number, end: number): Uint8Array<ArrayBuffer> {
  const slice = bytes.subarray(start, end);
  const copy = new Uint8Array(slice.byteLength);
  copy.set(slice);
  return copy;
}

/** ID3 from the start of the file, plus an ID3v1 trailer when the file has one. */
function tagPlanFor(bytes: Uint8Array): TagPlan {
  const head = bytes.subarray(0, 10);
  let tagEnd = Math.min(bytes.length, head.length);
  if (head.length >= 10 && head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) {
    tagEnd = Math.min(bytes.length, 10 + synchsafe(head, 6));
  }
  // A declared tag bigger than the cap is still a valid MP3. Skip the copy and rewrite on export.
  if (tagEnd > TAG_PLAN_BYTES) return fallbackPlan();
  const tag = copyRange(bytes, 0, tagEnd);
  if (endsWithTag(tag) || bytes.length < 128) return inspectTag(tag.buffer);
  const tail = copyRange(bytes, bytes.length - 128, bytes.length);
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
  // One read. Repeated Blob slices fail on some files in the production build, and a bad tag must not drop the file.
  const bytes = source instanceof Blob ? new Uint8Array(await source.arrayBuffer()) : new Uint8Array(source.slice(0));
  let plan = fallbackPlan();
  try {
    plan = tagPlanFor(bytes);
  } catch {
    plan = fallbackPlan();
  }
  let metadata;
  try {
    // The crate already checked the MP3 frame. Hinting the type skips the guesser, which rejects some tagged files.
    metadata = await parseBuffer(
      bytes,
      { mimeType: 'audio/mpeg', size: bytes.length },
      { duration: hints.duration !== false, skipPostHeaders: true },
    );
  } catch {
    return unreadTrack(plan);
  }
  const common = metadata.common;
  const subtitles = Array.isArray(common.subtitle) ? common.subtitle : [];
  const remixers = Array.isArray(common.remixer) ? common.remixer : [];
  const subtitle = clean(subtitles.find((value) => clean(value)));
  const remixer = clean(remixers.filter((value) => clean(value)).join(', '));
  const genres = Array.isArray(common.genre) ? common.genre : [];
  const fields: TrackFields = {
    artist: clean(common.artist),
    title: clean(common.title),
    remix: subtitle || remixer,
    album: clean(common.album),
    genre: genres.map((value) => clean(value)).filter(Boolean).join(';'),
    bpm: formatBpm(common.bpm),
    key: clean(common.key),
  };

  const pictures = Array.isArray(common.picture) ? common.picture : [];
  let coverUrl: string | null = null;
  let cover: { data: Uint8Array; mime: ImageMime } | null = null;
  const coverPicture = pictures.find((picture) => picture.type === 'Cover (front)') ?? pictures[0];
  if (coverPicture?.data && coverPicture.data.byteLength > 0 && coverPicture.data.byteLength <= 8_000_000) {
    try {
      const named = coverPicture.format?.toLowerCase() ?? '';
      const mime =
        named === 'image/jpeg' || named === 'image/jpg'
          ? 'image/jpeg'
          : named === 'image/png'
            ? 'image/png'
            : sniffImage(coverPicture.data);
      const picture = copyBytes(coverPicture.data);
      coverUrl = URL.createObjectURL(new Blob([picture], { type: mime || coverPicture.format || 'image/jpeg' }));
      if (mime && picture.byteLength <= 1_500_000) cover = { data: picture, mime };
    } catch {
      coverUrl = null;
      cover = null;
    }
  }

  const year = common.year ?? null;
  const trackNo = common.track?.no ?? null;
  const trackOf = common.track?.of ?? null;
  const track = trackNo !== null ? (trackOf ? `${trackNo}/${trackOf}` : String(trackNo)) : '';
  const albumArtist = clean(common.albumartist);
  const comments = Array.isArray(common.comment) ? common.comment : [];
  const comment = clean(comments.find((entry) => clean(entry.text))?.text);
  const composers = Array.isArray(common.composer) ? common.composer : [];
  const composer = composers.map((value) => clean(value)).filter(Boolean).join(', ');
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
        pictures: pictures.slice(0, 4).flatMap((picture, index) => {
          if (!picture.data || picture.data.byteLength === 0 || picture.data.byteLength > 1_500_000) return [];
          return [
            {
              data: copyBytes(picture.data),
              type: pictureTypeFromLabel(picture.type, index),
              description: clean(picture.description) || 'cover',
            },
          ];
        }),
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
