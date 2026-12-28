import { genreChoice } from '../constants/genres.ts';
import {
  chooseAlbum,
  lookupRecordingDetail,
  releaseIsSideCollection,
  searchRecordingNames,
  type ArtworkDeps,
  type RecordingLookup,
  type RecordingName,
} from './artwork.ts';
import { catalogCoverSrc, EMPTY_CATALOG, lookupOpenCatalog, mergeRelease, type CatalogHit } from './catalog.ts';
import { lookupDiscogsFile, lookupDiscogsStyles, type DiscogsRelease } from './discogs.ts';
import { lookupTrackMetadata } from './track-lookup.ts';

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
  /** The album tag is the download folder or a shared playlist name, not the release. */
  folderAlbum?: boolean;
  /** Genre already written on the file. Used when Discogs has no fitting style. */
  genre?: string;
};

export type NameOutcome = 'matched' | 'confirmed' | 'unchanged' | 'unsplit';

export type NameDecision = ParsedName & {
  outcome: NameOutcome;
  lookupFailed: boolean;
  /** The release lookup did not finish. The artist and title can still be confirmed. */
  albumLookupFailed?: boolean;
  /** Discogs did not answer. The crate can ask for the genre again. */
  genreLookupFailed?: boolean;
  /** Dropdown genre taken from the Discogs style list. */
  genre?: string;
  /** Discogs answered and the style list was empty. The audio model may fill the genre. */
  discogsEmpty?: boolean;
  /** Discogs returned 429. The rest of this crate waits. A 503 does not. */
  discogsBusy?: boolean;
  /** iTunes, Deezer, and MusicBrainz finished with a genre, so the row does not ask again. */
  catalogSettled?: boolean;
  /** A broad label is not final. Discogs or MusicBrainz still has to answer. */
  stylePending?: boolean;
};

export type MatchCounts = {
  matched: number;
  confirmed: number;
  unsplit: number;
  unchanged: number;
  lookupFailed: boolean;
  /** Tracks whose genre was filled from the matched recording. */
  genre?: number;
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

function queryClause(value: string): boolean {
  return isVersion(value) || FEATURE.test(value) || BRACKET_NOISE.test(noiseText(value)) || /\bversions?\b/i.test(value);
}

/** Song title to search. A trailing mix, edit, or featured artist is not part of the catalog title. */
function catalogQueryTitle(title: string): string {
  let next = title.trim();
  for (let guard = 0; guard < 4 && next; guard += 1) {
    const bracket = next.match(/^(.*)\s*[([【]\s*([^()[\]【】]+)\s*[)\]】]\s*$/);
    if (bracket?.[1].trim() && queryClause(bracket[2].trim())) {
      next = bracket[1].trim();
      continue;
    }
    const tail = next.match(/^(.*)\s+[-–—|]\s+([^()[\]【】]+)$/);
    if (tail?.[1].trim() && queryClause(tail[2].trim())) {
      next = tail[1].trim();
      continue;
    }
    break;
  }
  return next.replace(/\s+/g, ' ').trim();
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

/** "Hold On VOCAL HOUSE CLASSIC" keeps the song. A title that is all caps stays whole. */
export function dropShoutedTail(value: string): string {
  const match = value.match(/^(.*[a-z].*?)\s+((?:[A-Z]{2,})(?:\s+[A-Z]{2,})+)$/);
  const head = match?.[1]?.trim() ?? '';
  return head || value.trim();
}

function acceptSplit(artist: string, title: string): ParsedName | null {
  const name = artist.trim();
  const song = dropShoutedTail(title);
  if (!/[A-Za-z0-9]/.test(name) || !/[A-Za-z0-9]/.test(song)) return null;
  if (name.length > 160 || song.length > 200) return null;
  return { artist: name, title: song };
}

/**
 * Artist and song from "Artist - Title", "Artist -Title", or Soul Vision 'Don't Stop'.
 * A hyphen inside a word, as in Nu-Disco, is not a split.
 */
export function splitArtistTitle(value: string): ParsedName | null {
  const prepared = value.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  const parts = prepared
    .split(/\s+[-–—]\s*|\s*[-–—]\s+|\s+\|\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    const split = acceptSplit(parts[0] ?? '', dropRepeatedArtist(parts[0] ?? '', parts.slice(1).join(' - ')));
    if (split) return split;
  }
  const open = prepared.indexOf(" '");
  if (open > 0) {
    const rest = prepared.slice(open + 2);
    const close = rest.search(/'\s*(?:\(|$)/);
    if (close > 0) {
      const extra = rest.slice(close + 1).trim();
      const song = `${rest.slice(0, close).trim()}${extra ? ` ${extra}` : ''}`;
      const split = acceptSplit(prepared.slice(0, open), song);
      if (split) return split;
    }
  }
  return null;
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
  const keepAlbum = input.folderAlbum !== true;
  if (
    titleSplit &&
    (!artist || looksDirty(title) || sameText(titleSplit.artist, artist) || startsWithName(strippedTitle, artist))
  ) {
    return finish(titleSplit, knownAlbum, keepAlbum);
  }

  if (!title) {
    const artistSplit = splitArtistTitle(strippedArtist);
    if (artistSplit) return finish(artistSplit, knownAlbum, keepAlbum);
  }

  if (fileSplit && fileIsBetter(artist, title, strippedTitle, fileSplit)) return finish(fileSplit, knownAlbum, keepAlbum);

  const artistSplit = splitArtistTitle(strippedArtist);
  if (artistSplit && strippedTitle && sameText(artistSplit.title, strippedTitle)) return finish(artistSplit, knownAlbum, keepAlbum);

  if (strippedArtist && strippedTitle && !splitArtistTitle(strippedTitle) && !splitArtistTitle(strippedArtist)) {
    if (strippedArtist !== artist || strippedTitle !== title) {
      return finish({ artist: strippedArtist, title: strippedTitle }, input.album ?? '', keepAlbum);
    }
  }
  return null;
}

function finish(parsed: ParsedName, knownAlbum: string, keepKnown = true): ParsedName {
  if (!keepKnown) {
    // A soundtrack in the filename still counts. The folder or playlist tag does not.
    const named = peelTitle(parsed.title);
    const known = stripKnownAlbum(named.title, knownAlbum);
    const peeled = peelTitle(known.title);
    const album = named.album || peeled.album;
    const next: ParsedName = { artist: parsed.artist, title: dropShoutedTail(dropRepeatedArtist(parsed.artist, peeled.title)) };
    if (album) next.album = album;
    return next;
  }
  const known = stripKnownAlbum(parsed.title, knownAlbum);
  const peeled = peelTitle(known.title);
  const album = peeled.album || known.album;
  const next: ParsedName = { artist: parsed.artist, title: dropShoutedTail(dropRepeatedArtist(parsed.artist, peeled.title)) };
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

function rankRecordings(query: ParsedName, hits: readonly RecordingName[], requireArtist: boolean): ChosenRecording[] {
  const fitting = hits.filter((hit) => {
    if (requireArtist && !artistHits(hit, query.artist)) return false;
    return titleFit(query.title, hit.title) < Number.POSITIVE_INFINITY;
  });
  if (fitting.length > 0) {
    // Compilation copies often score 100. The original recording scores lower when a
    // featured artist is in the credit, and it is the one with the earliest release date.
    const topScore = fitting.reduce((best, hit) => Math.max(best, hit.score), 0);
    const pool = fitting.filter((hit) => hit.score >= topScore - 40);
    const ranked = pool.length > 0 ? pool : fitting;
    ranked.sort((left, right) => {
      const fit = titleFit(query.title, left.title) - titleFit(query.title, right.title);
      if (fit !== 0) return fit;
      const hintLeft = artistHits(left, query.artist) ? 0 : 1;
      const hintRight = artistHits(right, query.artist) ? 0 : 1;
      if (hintLeft !== hintRight) return hintLeft - hintRight;
      const dated = (left.firstReleaseDate || '9999').localeCompare(right.firstReleaseDate || '9999');
      if (dated !== 0) return dated;
      return right.score - left.score;
    });
    return ranked.map((hit) => ({ artist: hit.artist, title: hit.title, recordingId: hit.id }));
  }
  const versions = hits.filter((hit) => {
    if (requireArtist && !artistHits(hit, query.artist)) return false;
    return versionBase(query.title, hit.title);
  });
  if (versions.length === 0) return [];
  versions.sort((left, right) => byHintThenScore(query, left, right));
  return versions.map((hit) => ({ artist: hit.artist, title: query.title, recordingId: hit.id }));
}

function pickRecording(query: ParsedName, hits: readonly RecordingName[], requireArtist: boolean): ChosenRecording | null {
  return rankRecordings(query, hits, requireArtist)[0] ?? null;
}

/** Title to look up, plus the best artist hint from the tags or the filename. */
function searchCandidate(input: NameInput): ParsedName | null {
  const tagArtist = input.artist.trim();
  const rawTitle = input.title.trim();
  const knownAlbum = input.album ?? '';
  const keepAlbum = input.folderAlbum !== true;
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
    return finish(fileSplit, knownAlbum, keepAlbum);
  }

  if (titleSplit && !sameText(titleSplit.artist, tagArtist)) {
    const fileAgrees = Boolean(fileSplit && sameText(fileSplit.artist, titleSplit.artist));
    if (untrustedArtist(tagArtist) || fileAgrees) return finish(titleSplit, knownAlbum, keepAlbum);
  }

  if (proposed) return proposed;

  if (fileSplit) {
    const fileTitle = peelTitle(fileSplit.title).title;
    const tagTitle = peelTitle(stripYoutubeNoise(rawTitle)).title;
    if (tagTitle && sameText(fileTitle, tagTitle) && !sameText(fileSplit.artist, tagArtist)) {
      return finish(fileSplit, knownAlbum, keepAlbum);
    }
  }

  if (tagArtist && rawTitle) return finish({ artist: tagArtist, title: stripYoutubeNoise(rawTitle) }, knownAlbum, keepAlbum);
  if (fileSplit) return finish(fileSplit, knownAlbum, keepAlbum);
  const peeled = peelTitle(stripYoutubeNoise(rawTitle));
  if (peeled.title) return finish({ artist: tagArtist, title: peeled.title }, knownAlbum, keepAlbum);
  return null;
}

async function lookupRecordings(local: ParsedName, deps: ArtworkDeps): Promise<ChosenRecording[]> {
  // A title-only search ranks text, not the well-known recording, so the artist hint has to match.
  const trusted = Boolean(local.artist) && !untrustedArtist(local.artist);
  if (!trusted) return [];
  const hinted = rankRecordings(local, await searchRecordingNames(local.artist, local.title, deps), true);
  if (hinted.length > 0) return hinted;
  const base = catalogQueryTitle(local.title);
  if (base && !sameText(base, local.title)) {
    const broader = rankRecordings(local, await searchRecordingNames(local.artist, base, deps), true);
    if (broader.length > 0) return broader;
  }
  if (!sameText(local.artist, local.title)) {
    const flipped = { artist: local.title, title: local.artist };
    const swapped = rankRecordings(flipped, await searchRecordingNames(flipped.artist, flipped.title, deps), true);
    if (swapped.length > 0) return swapped;
  }
  const shorter = dropLastClause(local.title);
  if (!shorter) return [];
  return rankRecordings(
    { artist: local.artist, title: shorter.title },
    await searchRecordingNames(local.artist, shorter.title, deps),
    true,
  );
}

const ALBUM_CANDIDATES = 6;

/** The first release that is the song's own album, EP, or single. Compilations are skipped. */
async function albumFromRecordings(
  ranked: readonly ChosenRecording[],
  hint: string,
  deps: ArtworkDeps,
): Promise<{ artist: string; title: string; album: string; failed: boolean }> {
  const first = ranked[0];
  let adopted = first;
  let album = '';
  for (const candidate of ranked.slice(0, ALBUM_CANDIDATES)) {
    let detail: RecordingLookup | null;
    try {
      detail = await lookupRecordingDetail(candidate.recordingId, deps);
    } catch {
      return { artist: first.artist, title: first.title, album: '', failed: true };
    }
    const choice = detail ? chooseAlbum(detail.releases, hint) : null;
    if (!choice || releaseIsSideCollection(choice, hint)) continue;
    adopted = candidate;
    album = choice.title.trim();
    break;
  }
  return { artist: adopted.artist, title: adopted.title, album, failed: false };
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

function withFileGenre(decision: NameDecision, fileGenre: string | undefined): NameDecision {
  if (decision.genre) return decision;
  const fit = genreChoice([fileGenre ?? '']);
  const genre = fit.specific || fit.broad;
  return genre ? { ...decision, genre } : decision;
}

function parsedFallback(input: NameInput, lookupFailed: boolean): NameDecision {
  const artist = input.artist.trim();
  const title = input.title.trim();
  const proposed = searchCandidate(input);
  if (proposed && (proposed.artist !== artist || proposed.title !== title || proposed.album)) {
    if (sameText(proposed.artist, artist) && sameText(proposed.title, title) && !proposed.album) {
      return withFileGenre({ outcome: 'unchanged', artist, title, lookupFailed }, input.genre);
    }
    return withFileGenre(decisionFrom(proposed, proposed, 'matched', lookupFailed), input.genre);
  }
  return withFileGenre(
    { outcome: artist && title ? 'unchanged' : 'unsplit', artist, title, lookupFailed },
    input.genre,
  );
}

/** Discogs styles win. The file genre is used when Discogs has no fitting style. A Discogs failure does not clear the name. */
async function applyDiscogsGenre(decision: NameDecision, input: NameInput, deps: ArtworkDeps): Promise<NameDecision> {
  const fileFit = genreChoice([input.genre ?? '']);
  const fallback = fileFit.specific || fileFit.broad;
  const artist = decision.artist.trim() || input.artist.trim();
  const title = decision.title.trim() || input.title.trim();
  if (!artist || !title) return decision;
  // A test that stubs MusicBrainz does not call Discogs unless it passes a discogs lookup.
  if (!deps.discogs && deps.fetch) return decision;
  const lookup = deps.discogs ?? ((name: string, song: string) => lookupDiscogsStyles(name, song));
  try {
    const found = await lookup(artist, title);
    if (found.lookupFailed) {
      return { ...decision, ...(decision.genre ? {} : fallback ? { genre: fallback } : {}), genreLookupFailed: true };
    }
    const choice = genreChoice(found.styles);
    const genre = choice.specific || choice.broad || fallback || decision.genre;
    if (!genre) return decision;
    return { ...decision, genre };
  } catch {
    return { ...decision, ...(decision.genre ? {} : fallback ? { genre: fallback } : {}), genreLookupFailed: true };
  }
}

/** Artist, title, and album only. The Discogs request runs beside this, not after it. */
async function resolveCatalogName(input: NameInput, deps: ArtworkDeps): Promise<NameDecision> {
  const artist = input.artist.trim();
  const title = input.title.trim();
  const local = searchCandidate(input);
  if (!local?.title) {
    return withFileGenre(
      { outcome: artist && title ? 'unchanged' : 'unsplit', artist, title, lookupFailed: false },
      input.genre,
    );
  }
  try {
    const ranked = await lookupRecordings(local, deps);
    if (ranked.length > 0) {
      const found = await albumFromRecordings(ranked, local.album ?? '', deps);
      const name: ParsedName = { artist: found.artist, title: dropRepeatedArtist(found.artist, found.title) };
      const album = found.failed ? '' : found.album || local.album || '';
      if (album) name.album = album;
      const albumAlready = (input.album ?? '').trim();
      const albumChanged = Boolean(name.album) && name.album !== albumAlready;
      const pending = found.failed ? { albumLookupFailed: true as const } : {};
      const decision =
        name.artist === artist && name.title === title && !albumChanged
          ? { outcome: 'unchanged' as const, artist, title, lookupFailed: false, ...pending }
          : { ...decisionFrom(local, name, 'confirmed', false), ...pending };
      return withFileGenre(decision, input.genre);
    }
  } catch {
    return parsedFallback(input, true);
  }
  return parsedFallback(input, false);
}

function attachDiscogsGenre(decision: NameDecision, genre: NameDecision): NameDecision {
  const chosen = genre.genre || decision.genre;
  return {
    ...decision,
    ...(chosen ? { genre: chosen } : {}),
    ...(genre.genreLookupFailed ? { genreLookupFailed: true } : {}),
  };
}

export async function resolveTrackName(input: NameInput, deps: ArtworkDeps = {}): Promise<NameDecision> {
  if (deps.skipDiscogs) return resolveCatalogName(input, deps);
  const local = searchCandidate(input);
  const artist = input.artist.trim() || local?.artist?.trim() || '';
  const title = input.title.trim() || local?.title?.trim() || '';
  // Discogs starts now. MusicBrainz can take several paced requests after this.
  // The returned promise stays pending until the style list is in, so the crate
  // cannot advance and drop the genre.
  const genrePromise = applyDiscogsGenre(
    withFileGenre({ artist, title, outcome: 'unchanged', lookupFailed: false }, input.genre),
    { ...input, artist, title },
    deps,
  );
  const decision = await resolveCatalogName(input, deps);
  return attachDiscogsGenre(decision, await genrePromise);
}

/** Dropdown genre for a row whose name is already matched. Does not look up the album. */
export async function resolveTrackGenre(
  input: NameInput,
  deps: ArtworkDeps = {},
): Promise<{ genre: string; lookupFailed: boolean }> {
  const decision = await applyDiscogsGenre(
    withFileGenre(
      { artist: input.artist.trim(), title: input.title.trim(), outcome: 'unchanged', lookupFailed: false },
      input.genre,
    ),
    input,
    deps,
  );
  return { genre: decision.genre ?? '', lookupFailed: decision.genreLookupFailed === true };
}

/** Words outside mix brackets. Three or more can still hide an artist at the front. */
function catalogFor(
  deps: ArtworkDeps,
  artist: string,
  title: string,
): Promise<CatalogHit> {
  if (deps.catalog) return deps.catalog(artist, title);
  if (!deps.discogs && !deps.fetch && !deps.discogsFile) return lookupOpenCatalog(artist, title);
  return Promise.resolve(EMPTY_CATALOG);
}

function releaseFrom(
  named: NameDecision,
  found: { styles?: string[]; album?: string; cover?: string; lookupFailed?: boolean; busy?: boolean },
  catalog: CatalogHit,
): NameDecision & { cover: string } {
  const merged = mergeRelease({
    artist: named.artist,
    title: named.title,
    album: named.album ?? '',
    genre: named.genre ?? '',
    styles: found.styles ?? [],
    discogsAlbum: found.album ?? '',
    discogsCover: found.cover ?? '',
    discogsFailed: found.lookupFailed === true,
    catalog,
  });
  const busy = found.busy ? { discogsBusy: true as const } : {};
  if (merged.lookupFailed) {
    return { ...named, lookupFailed: true, genreLookupFailed: true, albumLookupFailed: true, cover: '', ...busy };
  }
  const next: NameDecision = { ...named, lookupFailed: false, discogsEmpty: merged.discogsEmpty, ...busy };
  if (merged.changedName) {
    next.artist = merged.artist;
    next.title = merged.title;
    if (next.outcome === 'unchanged' || next.outcome === 'matched' || next.outcome === 'unsplit') next.outcome = 'confirmed';
  }
  if (merged.genre) next.genre = merged.genre;
  if (merged.album && merged.album !== (next.album ?? '').trim()) {
    next.album = merged.album;
    if (next.outcome === 'unchanged' || next.outcome === 'matched') next.outcome = 'confirmed';
  }
  return { ...next, cover: merged.cover };
}

function looseCandidate(value: string): boolean {
  const bare = value.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
  return bare.split(' ').filter(Boolean).length >= 3;
}

/** The filename with the track number, extension, and underscores removed. */
export function filenameResidue(sourceName: string): string {
  return dropShoutedTail(stripYoutubeNoise(fileStem(sourceName)).replace(/_/g, ' ').replace(/\s+/g, ' ').trim());
}

/**
 * Artist and title come from the tags or the filename. Discogs supplies the studio album,
 * the genre, and the cover. A filename with no dash can still be split when Discogs
 * confirms the artist at the front of the name. This path does not call MusicBrainz.
 */
export async function resolveDiscogsTrack(
  input: NameInput,
  deps: ArtworkDeps = {},
): Promise<NameDecision & { cover: string }> {
  const decision = parsedFallback(input, false);
  let artist = decision.artist.trim() || input.artist.trim();
  let title = decision.title.trim() || input.title.trim();
  if (!title) title = filenameResidue(input.sourceName);
  const named: NameDecision = title && (title !== decision.title || artist !== decision.artist)
    ? { ...decision, artist, title, outcome: decision.outcome === 'unsplit' ? 'matched' : decision.outcome }
    : { ...decision, artist, title };
  // Live lookups ask iTunes, Deezer, and MusicBrainz before Discogs.
  // Tests pass their own Discogs or catalog stub and keep the older path.
  if (!deps.discogs && !deps.catalog && !deps.fetch && !deps.discogsFile && artist && title) {
    try {
      const hit = await lookupTrackMetadata(artist, title, { skipDiscogs: deps.skipDiscogs === true, genre: input.genre });
      const cover = hit.cover.startsWith('/api/discogs-cover?') ? hit.cover : catalogCoverSrc(hit.cover);
      const missed = hit.lookupFailed && !hit.artist && hit.tags.length === 0 && hit.styles.length === 0 && !hit.album;
      const choice = genreChoice([...hit.tags, ...hit.styles]);
      const decision = releaseFrom(
        named,
        { styles: hit.styles, album: '', cover: '', lookupFailed: missed, busy: hit.discogsBusy },
        {
          artist: hit.artist,
          title: hit.title,
          album: hit.album,
          cover,
          tags: hit.stylePending ? [] : hit.tags,
          lookupFailed: false,
        },
      );
      if (hit.stylePending && !genreChoice([decision.genre ?? '']).specific) {
        const kept = named.genre && genreChoice([named.genre]).specific ? named.genre : undefined;
        return { ...decision, genre: kept, catalogSettled: false, stylePending: true };
      }
      if (!hit.lookupFailed && !hit.discogsBusy && !hit.stylePending && (Boolean(choice.specific) || hit.discogsAnswered)) {
        return { ...decision, catalogSettled: true };
      }
      return decision;
    } catch {
      return { ...named, lookupFailed: true, genreLookupFailed: true, albumLookupFailed: true, cover: '' };
    }
  }
  // A Discogs 429 on the shared production address must not be asked again for the
  // rest of this pass. iTunes, Deezer, and Last.fm still fill the row.
  if (deps.skipDiscogs) {
    if (!artist || !title) return { ...named, cover: '' };
    return releaseFrom(
      named,
      { styles: [], album: '', cover: '', lookupFailed: false },
      await catalogFor(deps, named.artist.trim() || artist, named.title.trim() || title),
    );
  }
  if (!artist && title && looseCandidate(title) && (deps.discogsFile || !deps.fetch)) {
    try {
      const loose = await (deps.discogsFile ?? lookupDiscogsFile)(input.sourceName || title);
      if (loose.lookupFailed) {
        const namedLoose: NameDecision = {
          ...named,
          ...(loose.artist && loose.title ? { artist: loose.artist, title: loose.title, outcome: 'confirmed' as const } : { outcome: 'matched' as const }),
          lookupFailed: true,
        };
        if ((loose.artist && loose.title) || (named.artist && named.title)) {
          const extra = await catalogFor(deps, loose.artist || named.artist, loose.title || named.title);
          const merged = releaseFrom(namedLoose, loose, extra);
          return loose.busy ? { ...merged, discogsBusy: true as const } : merged;
        }
        return {
          ...namedLoose,
          genreLookupFailed: true,
          albumLookupFailed: true,
          cover: '',
          ...(loose.busy ? { discogsBusy: true as const } : {}),
        };
      }
      if (loose.artist && loose.title) {
        const extra = await catalogFor(deps, loose.artist, loose.title);
        const namedLoose: NameDecision = {
          ...named,
          artist: loose.artist,
          title: loose.title,
          outcome: 'confirmed',
          lookupFailed: false,
        };
        return releaseFrom(namedLoose, loose, extra);
      }
    } catch {
      return { ...named, outcome: 'matched', lookupFailed: true, genreLookupFailed: true, albumLookupFailed: true, cover: '' };
    }
  }
  if (!artist || !title) return { ...named, cover: '' };
  if (!deps.discogs && deps.fetch) return { ...named, cover: '' };
  artist = named.artist.trim() || artist;
  title = named.title.trim() || title;
  const lookup =
    deps.discogs ??
    ((name: string, song: string) => lookupDiscogsStyles(name, song) as Promise<DiscogsRelease>);
  const catalogPromise = catalogFor(deps, artist, title);
  try {
    const found = await lookup(artist, title);
    return releaseFrom(named, found, await catalogPromise);
  } catch {
    return releaseFrom(named, { styles: [], album: '', cover: '', lookupFailed: true }, await catalogPromise);
  }
}

export function matchSummary(counts: MatchCounts): string {
  const genres = counts.genre ?? 0;
  if (counts.matched === 0 && counts.confirmed === 0 && counts.unsplit === 0 && genres === 0) {
    return 'These tracks already have an artist and a title.';
  }
  const parts: string[] = [];
  if (counts.confirmed > 0) {
    const noun = counts.confirmed === 1 ? 'track' : 'tracks';
    parts.push(`Discogs set the album on ${counts.confirmed} ${noun}.`);
  }
  if (genres > 0) {
    const noun = genres === 1 ? 'track' : 'tracks';
    parts.push(`The matching genre was written on ${genres} ${noun}.`);
  }
  const parsed = counts.matched - counts.confirmed;
  if (parsed > 0) {
    const noun = parsed === 1 ? 'track keeps' : 'tracks keep';
    parts.push(`${parsed} ${noun} the name parsed from the file.`);
  }
  if (counts.lookupFailed && parsed > 0 && counts.confirmed === 0) {
    parts.push('Discogs did not answer, so the names stay as parsed.');
  }
  if (counts.confirmed > 0 && counts.lookupFailed) {
    parts.push('Discogs stopped answering, so the rest stay as parsed.');
  }
  if (counts.unsplit > 0) {
    const noun = counts.unsplit === 1 ? 'track' : 'tracks';
    parts.push(`${counts.unsplit} ${noun} had no artist and title to split.`);
  }
  return parts.join(' ');
}
