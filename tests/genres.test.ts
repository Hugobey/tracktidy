import { describe, expect, it } from 'vitest';
import { bestGenreMatch, dropdownGenre, inferGenreTags, parseGenreTags, settleGenre } from '../src/constants/genres.ts';

describe('genre tags', () => {
  it('splits delimited TCON values and keeps known phrases intact', () => {
    expect(parseGenreTags('Breaks;Electro;Electronic;House;Tech House')).toEqual([
      'Breaks',
      'Electro',
      'Electronic',
      'House',
      'Tech House',
    ]);
    expect(parseGenreTags('house, House / techno')).toEqual(['House', 'Techno']);
    expect(parseGenreTags('Disco / Nu-Disco')).toEqual(['Disco / Nu-Disco']);
    expect(parseGenreTags('Minimal / Deep Tech; Hip-Hop / R&B')).toEqual(['Minimal / Deep Tech', 'Hip-Hop / R&B']);
  });

  it('infers curated genres from local text and ignores lookalike words', () => {
    expect(inferGenreTags(['my tech house tune.mp3', '', ''])).toEqual(['Tech House']);
    expect(inferGenreTags(['warehouse-session.mp3'])).toEqual([]);
    expect(settleGenre('', { filename: 'late_night.mp3', album: 'Deep House Nights', comment: 'afro house edit' })).toBe(
      'Deep House;Afro House',
    );
    expect(settleGenre('Breaks;Electro', { filename: 'techno.mp3' })).toBe('Breaks;Electro');
  });

  it('fits a free-text genre to the closest dropdown label', () => {
    expect(bestGenreMatch('French House')).toBe('House');
    expect(bestGenreMatch('tech-house')).toBe('Tech House');
    expect(bestGenreMatch('DnB')).toBe('Drum & Bass');
    expect(bestGenreMatch('melodic techno')).toBe('Melodic House & Techno');
    expect(bestGenreMatch('nu disco')).toBe('Disco / Nu-Disco');
    expect(bestGenreMatch('Electronic')).toBeNull();
    expect(bestGenreMatch('Dance')).toBeNull();
    expect(parseGenreTags('French House; DnB; Electronic')).toEqual(['House', 'Drum & Bass', 'Electronic']);
    expect(settleGenre('Soulful House')).toBe('House');
    expect(dropdownGenre(['electronic', 'French House'])).toBe('House');
    expect(dropdownGenre(['electronic'])).toBe('Electro');
    expect(dropdownGenre(['tech house', 'house'])).toBe('Tech House');
    expect(dropdownGenre(['house', 'tech house'])).toBe('Tech House');
    expect(bestGenreMatch('electro house')).toBe('House');
  });
});