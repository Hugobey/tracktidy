import { describe, expect, it } from 'vitest';
import { capPlaylist, folderFromPath, PLAYLIST_LIMIT } from '../src/lib/library-files.ts';

describe('playlist limit', () => {
  it('keeps a playlist up to 500 tracks', () => {
    expect(PLAYLIST_LIMIT).toBe(500);
    expect(capPlaylist(['a', 'b'], 0)).toEqual({ accepted: ['a', 'b'], omitted: 0 });
    expect(capPlaylist(Array.from({ length: 600 }, (_, index) => index), 0).accepted).toHaveLength(500);
    expect(capPlaylist(Array.from({ length: 600 }, (_, index) => index), 0).omitted).toBe(100);
    expect(capPlaylist(['a', 'b', 'c'], 490)).toEqual({ accepted: ['a', 'b', 'c'], omitted: 0 });
    expect(capPlaylist(['a', 'b', 'c', 'd'], 498)).toEqual({ accepted: ['a', 'b'], omitted: 2 });
    expect(capPlaylist(['a', 'b'], 500)).toEqual({ accepted: [], omitted: 2 });
    expect(folderFromPath('Techno Downloads/Kavinsky - Nightcall.mp3')).toBe('Techno Downloads');
    expect(folderFromPath('/Users/hugo/Techno Downloads/Kavinsky - Nightcall.mp3')).toBe('Techno Downloads');
    expect(folderFromPath('Kavinsky - Nightcall.mp3')).toBe('');
  });
});
