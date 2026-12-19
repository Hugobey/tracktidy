import { lookupRecordingAlbum, searchRecordingNames, type ArtworkDeps, type RecordingName } from './artwork.ts';

export type ParsedName = {
  artist: string;
  title: string;
  album?: string;
};

export type NameInput = {
  sourceName: string;
  artist: string;
  title: string;
  album?: string;
};

export type NameOutcome = 'matched' | 'confirmed' | 'unchanged' | 'unsplit';

export type NameDecision = ParsedName & {
  outcome: NameOutcome;
  lookupFailed: boolean;
};

export type MatchCounts = {
  matched: number;
  confirmed: number;
  unsplit: number;
  unchanged: number;
  lookupFailed: boolean;
};

/** Bracket tags YouTube adds around a real title. Musical versions such as Extended Mix stay. */
const BRACKET_NOISE =
  /^(?:official(?:\s+music)?\s+video|official\s+audio|official\s+visuali[sz]er|official(?:\s+lyrics?)?(?:\s+video)?|lyric(?:s)?(?:\s+video)?|with\s+lyrics|visuali[sz]er|music\s+video|full\s+song|free\s+download|out\s+now|provided\s+to\s+youtube(?:\s+by\s+.+)?|hd(?:\s+video)?|hq|sd|4k|uhd|1080p|720p|audio|video|youtube|mv|ncs(?:\s+release)?|topic|y2mate|ytmp3|savefrom)$/i;

/** Words that can be dropped from the end of a line. Bare words like Audio stay unless they are in brackets. */
const TAIL_NOISE =
  /^(?:official(?:\s+music)?\s+video|official\s+audio|official\s+visuali[sz]er|official(?:\s+lyrics?)?(?:\s+video)?|lyric(?:s)?\s+video|with\s+lyrics|visuali[sz]er|music\s+video|full\s+song|free\s+download|out\s+now|provided\s+to\s+youtube(?:\s+by\s+.+)?|hd(?:\s+video)?|4k(?:\s+video)?|youtube|ncs(?:\s+release)?|topic)$/i;

/** A cut of the song. These stay on the title. */
const VERSION = /\b(?:re?mix|mixes|edit|dub|vip|live|instrumental|acoustic|extended|rework|bootleg|cover|vocal\s+mix|original\s+mix)\b/i;
const ALBUM_NAME = /\b(?:soundtrack|motion picture|\balbum\b|\bost\b)\b/i;
const LABEL_NAME = /\b(?:records|recordings)\b/i;
const YEAR = /^(?:19|20)\d{2}$/;
const RELEASE_DATE = /^\d{1,2}\s+[A-Za-z]+\s+(?:19|20)\d{2}$/;
const CATALOG = /^(?=.*\d)[A-Z][A-Z0-9]{1,11}$/;
const FEATURE = /^(?:feat|ft|featuring)\b/i;

function norm(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function sameText(left: string, right: string): boolean {
  const a = norm(left);
  const b = norm(right);
  return a.length > 0 && a === b;
}

function noiseText(value: string): string {
  return value.trim().toLowerCase().replace(/[._]+/g, ' ').replace(/\s+/g, ' ');
}

export function fileStem(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? filename;
  return base.replace(/\.mp3$/i, '').trim();
}

export function stripYoutubeNoise(value: string): string {
  let next = value.replace(/\.mp3$/i, ' ').trim();
  next = next.replace(/https?:\/\/\S+/gi, ' ');
  next = next.replace(/^(?:www\.)?(?:y2mate|ytmp3|savefrom|clipconverter)(?:\.(?:com|net|cc))?\s*[-–—|:]\s*/i, '');
  next = next.replace(/^\d{1,3}\s*[.\-–—]\s+(?=\S)/, '');
  next = next.replace(/\s*[([【]\s*([^()[\]【】]+)\s*[)\]】]/g, (full, inner: string) =>
    BRACKET_NOISE.test(noiseText(inner)) ? ' ' : full,
  );
  let guard = 0;
  while (guard < 6) {
    guard += 1;
    const tail = next.match(/^(.*)\s+[|\-–—]\s+(.+)$/);
    if (!tail || !tail[1].trim() || !TAIL_NOISE.test(noiseText(tail[2]))) break;
    next = tail[1];
  }
  next = next.replace(
    /\s+(?:official(?:\s+music)?\s+video|official\s+audio|official\s+visuali[sz]er|lyric\s+video)\s*$/i,
    '',
  );
  return next.replace(/\s+/g, ' ').replace(/^[-–—|]\s+|\s+[-–—|]$/g, '').trim();
}

function isVersion(value: string): boolean {
  return VERSION.test(value);
}

function isAlbumClause(value: string): boolean {
  const text = value.trim();
  if (!text || isVersion(text) || FEATURE.test(text)) return false;
  return ALBUM_NAME.test(text) || LABEL_NAME.test(text) || YEAR.test(text) || RELEASE_DATE.test(text) || CATALOG.test(text);
}

function remembersAsAlbum(value: string): boolean {
  return ALBUM_NAME.test(value) && !isVersion(value);
}

/** Take a soundtrack, label, year, or catalog number off the end of a title. Mixes stay. */
export function peelTitle(value: string): { title: string; album: string } {
  let title = value.trim();
  let album = '';
  let guard = 0;
  while (guard < 6 && title) {
    guard += 1;
    const bracket = title.match(/^(.*)\s*[([【]\s*([^()[\]【】]+)\s*[)\]】]\s*$/);
    if (bracket?.[1].trim()) {
      const inner = bracket[2].replace(
        /\s*[-–—|]?\s*(?:official(?:\s+music)?\s+video|official\s+audio|official\s+visuali[sz]er)\s*$/i,
        '',
      ).trim();
      if (!inner) {
        title = bracket[1].trim();
        continue;
      }
      if (isVersion(inner)) {
        if (inner !== bracket[2].trim()) title = `${bracket[1].trim()} (${inner})`;
        break;
      }
      if (isAlbumClause(inner) || BRACKET_NOISE.test(noiseText(inner))) {
        if (!album && remembersAsAlbum(inner)) album = inner;
        title = bracket[1].trim();
        continue;
      }
    }
    const tail = title.match(/^(.*)\s+[|\-–—]\s+([^()[\]【】]+)$/);
    if (tail?.[1].trim() && isAlbumClause(tail[2].trim())) {
      const side = tail[2].trim();
      if (!album && remembersAsAlbum(side)) album = side;
      title = tail[1].trim();
      continue;
    }
    break;
  }
  return { title: title.replace(/\s+/g, ' ').trim(), album };
}

function dropLastClause(value: string): { title: string; dropped: string } | null {
  const bracket = value.match(/^(.*)\s*[([【]\s*([^()[\]【】]+)\s*[)\]】]\s*$/);
  if (!bracket?.[1].trim()) return null;
  const dropped = bracket[2].trim();
  if (isVersion(dropped) || FEATURE.test(dropped) || BRACKET_NOISE.test(noiseText(dropped))) return null;
  return { title: bracket[1].trim(), dropped };
}

export function looksDirty(value: string): boolean {
  return norm(stripYoutubeNoise(value)) !== norm(value);
}

/** Channel, label, and Topic names are a hint at best. They must not block the catalog artist. */
function untrustedArtist(artist: string): boolean {
  return looksDirty(artist) || /\b(?:topic|vevo|records?|recordings|official|youtube|music)\b/i.test(artist);
}

/** "Dombresky - Dombresky - It's a Party" keeps one artist and the song. */
function dropRepeatedArtist(artist: string, title: string): string {
  let next = title.trim();
  const name = artist.trim();
  if (!name) return next;
  for (let guard = 0; guard < 4; guard += 1) {
    const parts = next.split(/\s+[-–—|]\s+/).map((part) => part.trim()).filter(Boolean);
    if (parts.length < 2 || !sameText(parts[0], name)) break;
    const rest = parts.slice(1).join(' - ').trim();
    if (!rest) break;
    next = rest;
  }
  return next;
}

export function splitArtistTitle(value: string): ParsedName | null {
  const parts = value
    .split(/\s+[-–—]\s+|\s+\|\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length < 2) return null;
  const artist = parts[0];
  const title = dropRepeatedArtist(artist, parts.slice(1).join(' - '));
  if (!/[A-Za-z0-9]/.test(artist) || !/[A-Za-z0-9]/.test(title)) return null;
  if (artist.length > 160 || title.length > 200) return null;
  return { artist, title };
}

function startsWithName(value: string, name: string): boolean {
  const left = norm(value);
  const right = norm(name);
  if (!left || !right) return false;
  return left === right || left.startsWith(`${right} `);
}

function fileIsBetter(artist: string, title: string, strippedTitle: string, fileSplit: ParsedName): boolean {
  if (!artist || !title) return true;
  const artistOk = sameText(artist, fileSplit.artist) || looksDirty(artist);
  const titleOk =
    sameText(strippedTitle, fileSplit.title) ||
    sameText(title, `${fileSplit.artist} - ${fileSplit.title}`) ||
    looksDirty(title);
  if (artistOk && titleOk) return true;
  return sameText(strippedTitle, fileSplit.title) && looksDirty(artist);
}

/** Artist and title parsed from the tags or the filename. Null when the current names should stay. */
export function localProposal(input: NameInput): ParsedName | null {
  const artist = input.artist.trim();
  const title = input.title.trim();
  const strippedArtist = stripYoutubeNoise(artist);
  const strippedTitle = stripYoutubeNoise(title);
  const strippedFile = stripYoutubeNoise(fileStem(input.sourceName));
  const titleSplit = splitArtistTitle(strippedTitle);
  const fileSplit = splitArtistTitle(strippedFile);

  const knownAlbum = input.album ?? '';
  if (
    titleSplit &&
    (!artist || looksDirty(title) || sameText(titleSplit.artist, artist) || startsWithName(strippedTitle, artist))
  ) {
    return finish(titleSplit, knownAlbum);
  }

  if (!title) {
    const artistSplit = splitArtistTitle(strippedArtist);
    if (artistSplit) return finish(artistSplit, knownAlbum);
  }

  if (fileSplit && fileIsBetter(artist, title, strippedTitle, fileSplit)) return finish(fileSplit, knownAlbum);

  const artistSplit = splitArtistTitle(strippedArtist);
  if (artistSplit && strippedTitle && sameText(artistSplit.title, strippedTitle)) return finish(artistSplit, knownAlbum);

  if (strippedArtist && strippedTitle && !splitArtistTitle(strippedTitle) && !splitArtistTitle(strippedArtist)) {
    if (strippedArtist !== artist || strippedTitle !== title) {
      return finish({ artist: strippedArtist, title: strippedTitle }, input.album ?? '');
    }
  }
  return null;
}

function finish(parsed: ParsedName, knownAlbum: string): ParsedName {
  const known = stripKnownAlbum(parsed.title, knownAlbum);
  const peeled = peelTitle(known.title);
  const album = peeled.album || known.album;
  const next: ParsedName = { artist: parsed.artist, title: dropRepeatedArtist(parsed.artist, peeled.title) };
  if (album) next.album = album;
  return next;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripKnownAlbum(title: string, album: string): { title: string; album: string } {
  const name = album.trim();
  if (!name) return { title, album: '' };
  const body = escapeRegExp(name);
  const patterns = [
    new RegExp(`\\s*[([【]\\s*${body}\\s*[)\]】]\\s*$`, 'i'),
    new RegExp(`\\s+[-–—|]\\s+${body}\\s*$`, 'i'),
  ];
  for (const pattern of patterns) {
    if (!pattern.test(title)) continue;
    const next = title.replace(pattern, '').trim();
    if (next) return { title: next, album: name };
  }
  return { title, album: '' };
}

function artistHits(hit: RecordingName, artist: string): boolean {
  if (!artist.trim()) return false;
  return sameText(hit.artist, artist) || hit.credits.some((name) => sameText(name, artist));
}

/** 0 is an exact title. A shorter catalog title is accepted when the extra words are not a mix. */
function titleFit(query: string, hit: string): number {
  if (sameText(query, hit)) return 0;
  const q = norm(query);
  const h = norm(hit);
  if (!q.startsWith(`${h} `)) return Number.POSITIVE_INFINITY;
  const extra = q.slice(h.length).trim();
  if (VERSION.test(extra)) return Number.POSITIVE_INFINITY;
  return 5;
}

function versionBase(query: string, hit: string): boolean {
  const q = norm(query);
  const h = norm(hit);
  if (!h || !q.startsWith(`${h} `)) return false;
  return VERSION.test(q.slice(h.length));
}

function byHintThenScore(query: ParsedName, left: RecordingName, right: RecordingName): number {
  const hintLeft = artistHits(left, query.artist) ? 0 : 1;
  const hintRight = artistHits(right, query.artist) ? 0 : 1;
  if (hintLeft !== hintRight) return hintLeft - hintRight;
  return right.score - left.score;
}

/**
 * The artist written on the track is the MusicBrainz credit.
 * The title is the recording title. A mix stays when the catalog only has the shorter song.
 * A hit whose artist is not the one we looked up is ignored.
 */
export function adoptRecording(query: ParsedName, hits: readonly RecordingName[]): ParsedName | null {
  const picked = pickRecording(query, hits, Boolean(query.artist.trim()));
  if (!picked) return null;
  return { artist: picked.artist, title: picked.title };
}

type ChosenRecording = ParsedName & { recordingId: string };

function pickRecording(query: ParsedName, hits: readonly RecordingName[], requireArtist: boolean): ChosenRecording | null {
  const fitting = hits.filter((hit) => {
    if (requireArtist && !artistHits(hit, query.artist)) return false;
    return titleFit(query.title, hit.title) < Number.POSITIVE_INFINITY;
  });
  if (fitting.length > 0) {
    fitting.sort((left, right) => {
      const fit = titleFit(query.title, left.title) - titleFit(query.title, right.title);
      if (fit !== 0) return fit;
      return byHintThenScore(query, left, right);
    });
    const top = fitting[0];
    return { artist: top.artist, title: top.title, recordingId: top.id };
  }
  const versions = hits.filter((hit) => {
    if (requireArtist && !artistHits(hit, query.artist)) return false;
    return versionBase(query.title, hit.title);
  });
  if (versions.length === 0) return null;
  versions.sort((left, right) => byHintThenScore(query, left, right));
  return { artist: versions[0].artist, title: query.title, recordingId: versions[0].id };
}

/** Title to look up, plus the best artist hint from the tags or the filename. */
function searchCandidate(input: NameInput): ParsedName | null {
  const tagArtist = input.artist.trim();
  const rawTitle = input.title.trim();
  const knownAlbum = input.album ?? '';
  const fileSplit = splitArtistTitle(stripYoutubeNoise(fileStem(input.sourceName)));
  const titleSplit = splitArtistTitle(stripYoutubeNoise(rawTitle));
  const proposed = localProposal(input);

  if (
    fileSplit &&
    titleSplit &&
    sameText(fileSplit.artist, titleSplit.artist) &&
    sameText(peelTitle(fileSplit.title).title, peelTitle(titleSplit.title).title) &&
    !sameText(tagArtist, fileSplit.artist)
  ) {
    return finish(fileSplit, knownAlbum);
  }

  if (titleSplit && !sameText(titleSplit.artist, tagArtist)) {
    const fileAgrees = Boolean(fileSplit && sameText(fileSplit.artist, titleSplit.artist));
    if (untrustedArtist(tagArtist) || fileAgrees) return finish(titleSplit, knownAlbum);
  }

  if (proposed) return proposed;

  if (fileSplit) {
    const fileTitle = peelTitle(fileSplit.title).title;
    const tagTitle = peelTitle(stripYoutubeNoise(rawTitle)).title;
    if (tagTitle && sameText(fileTitle, tagTitle) && !sameText(fileSplit.artist, tagArtist)) {
      return finish(fileSplit, knownAlbum);
    }
  }

  if (tagArtist && rawTitle) return finish({ artist: tagArtist, title: stripYoutubeNoise(rawTitle) }, knownAlbum);
  if (fileSplit) return finish(fileSplit, knownAlbum);
  const peeled = peelTitle(stripYoutubeNoise(rawTitle));
  if (peeled.title) return finish({ artist: tagArtist, title: peeled.title }, knownAlbum);
  return null;
}

async function lookupRecording(local: ParsedName, deps: ArtworkDeps): Promise<ChosenRecording | null> {
  // A title-only search ranks text, not the well-known recording, so the artist hint has to match.
  const trusted = Boolean(local.artist) && !untrustedArtist(local.artist);
  if (!trusted) return null;
  const hinted = pickRecording(local, await searchRecordingNames(local.artist, local.title, deps), true);
  if (hinted) return hinted;
  if (!sameText(local.artist, local.title)) {
    const flipped = { artist: local.title, title: local.artist };
    const swapped = pickRecording(flipped, await searchRecordingNames(flipped.artist, flipped.title, deps), true);
    if (swapped) return swapped;
  }
  const shorter = dropLastClause(local.title);
  if (!shorter) return null;
  return pickRecording(
    { artist: local.artist, title: shorter.title },
    await searchRecordingNames(local.artist, shorter.title, deps),
    true,
  );
}

function decisionFrom(local: ParsedName, name: ParsedName, outcome: NameOutcome, lookupFailed: boolean): NameDecision {
  const album = name.album || local.album;
  return {
    artist: name.artist,
    title: name.title,
    ...(album ? { album } : {}),
    outcome,
    lookupFailed,
  };
}

function parsedFallback(input: NameInput, lookupFailed: boolean): NameDecision {
  const artist = input.artist.trim();
  const title = input.title.trim();
  const proposed = searchCandidate(input);
  if (proposed && (proposed.artist !== artist || proposed.title !== title || proposed.album)) {
    if (sameText(proposed.artist, artist) && sameText(proposed.title, title) && !proposed.album) {
      return { outcome: 'unchanged', artist, title, lookupFailed };
    }
    return decisionFrom(proposed, proposed, 'matched', lookupFailed);
  }
  return { outcome: artist && title ? 'unchanged' : 'unsplit', artist, title, lookupFailed };
}

export async function resolveTrackName(input: NameInput, deps: ArtworkDeps = {}): Promise<NameDecision> {
  const artist = input.artist.trim();
  const title = input.title.trim();
  const local = searchCandidate(input);
  if (!local?.title) {
    return { outcome: artist && title ? 'unchanged' : 'unsplit', artist, title, lookupFailed: false };
  }
  try {
    const chosen = await lookupRecording(local, deps);
    if (chosen) {
      const name: ParsedName = { artist: chosen.artist, title: dropRepeatedArtist(chosen.artist, chosen.title) };
      const catalogAlbum = await lookupRecordingAlbum(chosen.recordingId, local.album ?? '', deps);
      const album = catalogAlbum || local.album;
      if (album) name.album = album;
      const albumAlready = (input.album ?? '').trim();
      const albumChanged = Boolean(name.album) && name.album !== albumAlready;
      if (name.artist === artist && name.title === title && !albumChanged) {
        return { outcome: 'unchanged', artist, title, lookupFailed: false };
      }
      return decisionFrom(local, name, 'confirmed', false);
    }
  } catch {
    return parsedFallback(input, true);
  }
  return parsedFallback(input, false);
}

export function matchSummary(counts: MatchCounts): string {
  if (counts.matched === 0 && counts.confirmed === 0 && counts.unsplit === 0) {
    return 'These tracks already have an artist and a title.';
  }
  const parts: string[] = [];
  if (counts.confirmed > 0) {
    const noun = counts.confirmed === 1 ? 'track' : 'tracks';
    parts.push(`MusicBrainz set the artist, title, and album on ${counts.confirmed} ${noun}.`);
  }
  const parsed = counts.matched - counts.confirmed;
  if (parsed > 0) {
    const noun = parsed === 1 ? 'track keeps' : 'tracks keep';
    parts.push(`${parsed} ${noun} the name parsed from the file.`);
  }
  if (counts.lookupFailed && parsed > 0 && counts.confirmed === 0) {
    parts.push('MusicBrainz did not answer, so the names stay as parsed.');
  }
  if (counts.confirmed > 0 && counts.lookupFailed) {
    parts.push('MusicBrainz stopped answering, so the rest stay as parsed.');
  }
  if (counts.unsplit > 0) {
    const noun = counts.unsplit === 1 ? 'track' : 'tracks';
    parts.push(`${counts.unsplit} ${noun} had no artist and title to split.`);
  }
  return parts.join(' ');
}
