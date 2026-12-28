import { describe, expect, it } from 'vitest';
import { describeGenres, lookupKey, mergeProviderHit, nextLookupProvider } from '../api/lookup-plan.js';

describe('lookup order', () => {
  it('asks iTunes first and stops once a specific genre is confirmed', () => {
    expect(nextLookupProvider({ asked: [], confident: false, specific: false, anyGenre: false, skipDiscogs: false })).toBe('itunes');
    expect(nextLookupProvider({ asked: ['itunes'], confident: true, specific: true, anyGenre: true, skipDiscogs: false })).toBe('');
  });

  it('keeps looking for a style after a broad genre, including Discogs', () => {
    expect(nextLookupProvider({ asked: ['itunes'], confident: true, specific: false, anyGenre: true, skipDiscogs: false })).toBe('deezer');
    expect(nextLookupProvider({ asked: ['itunes', 'deezer'], confident: true, specific: false, anyGenre: true, skipDiscogs: false })).toBe('musicbrainz');
    expect(nextLookupProvider({ asked: ['itunes', 'deezer', 'musicbrainz'], confident: true, specific: false, anyGenre: true, skipDiscogs: false })).toBe('discogs');
    expect(nextLookupProvider({ asked: ['itunes', 'deezer', 'musicbrainz'], confident: true, specific: false, anyGenre: true, skipDiscogs: true })).toBe('');
  });

  it('asks Discogs when the genre is still empty or the name is still unconfirmed', () => {
    expect(nextLookupProvider({ asked: ['itunes', 'deezer', 'musicbrainz'], confident: true, specific: false, anyGenre: false, skipDiscogs: false })).toBe('discogs');
    expect(nextLookupProvider({ asked: ['itunes', 'deezer', 'musicbrainz'], confident: false, specific: false, anyGenre: true, skipDiscogs: false })).toBe('discogs');
    expect(nextLookupProvider({ asked: ['itunes', 'deezer', 'musicbrainz'], confident: false, specific: false, anyGenre: false, skipDiscogs: true })).toBe('');
  });

  it('normalizes a repeated title and keeps the first confirmed name', () => {
    expect(lookupKey('Daft Punk', 'One More Time')).toBe(lookupKey('daft punk', 'one more time'));
    const merged = mergeProviderHit(
      { artist: 'Daft Punk', title: 'One More Time', album: 'Discovery', cover: '', tags: ['Electro'], confident: true },
      { artist: 'Someone Else', title: 'Other', album: '', cover: 'https://example.com/a.jpg', tags: ['House'] },
    );
    expect(merged.artist).toBe('Daft Punk');
    expect(merged.title).toBe('One More Time');
    expect(merged.album).toBe('Discovery');
    expect(merged.cover).toBe('https://example.com/a.jpg');
    expect(merged.tags).toEqual(['Electro', 'House']);
  });

  it('treats House as a style and Electro as a broad genre', () => {
    expect(describeGenres(['House']).specific).toBe(true);
    expect(describeGenres(['Electro']).specific).toBe(false);
    expect(describeGenres(['Electro']).anyGenre).toBe(true);
    expect(describeGenres(['Dance']).anyGenre).toBe(false);
  });
});
