import { beforeEach, describe, expect, it } from 'vitest';
import { resetArtworkSearchForTests, type ArtworkDeps, type RecordingName } from '../src/lib/artwork.ts';
import {
  adoptRecording,
  localProposal,
  matchSummary,
  resolveDiscogsTrack,
  resolveTrackGenre,
  resolveTrackName,
  splitArtistTitle,
  stripYoutubeNoise,
} from '../src/lib/identify.ts';

const RECORDING = '01234567-89ab-4cde-8f01-23456789abcd';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function recording(artist: string, title: string, credits = [artist], score = 100): RecordingName {
  return { id: RECORDING, artist, title, credits, score };
}

describe('youtube name parsing', () => {
  it('strips official video wording and splits artist and title', () => {
    expect(stripYoutubeNoise('BICEP - Glue (Official Music Video).mp3')).toBe('BICEP - Glue');
    expect(localProposal({ sourceName: 'BICEP - Glue (Official Music Video).mp3', artist: '', title: '' })).toEqual({
      artist: 'BICEP',
      title: 'Glue',
    });
  });

  it('keeps a real parenthetical and drops the youtube tag around it', () => {
    expect(
      localProposal({
        sourceName: 'Peggy Gou - (It Goes Like) Nanana [Official Audio].mp3',
        artist: '',
        title: 'Peggy Gou - (It Goes Like) Nanana [Official Audio]',
      }),
    ).toEqual({ artist: 'Peggy Gou', title: '(It Goes Like) Nanana' });
    expect(
      localProposal({
        sourceName: 'Artist - Title (Extended Mix) (Official Video).mp3',
        artist: '',
        title: '',
      }),
    ).toEqual({ artist: 'Artist', title: 'Title (Extended Mix)' });
  });

  it('drops site prefixes, track numbers, pipes, and topic channels', () => {
    expect(stripYoutubeNoise('y2mate.com - Fred again.. - adore u (Official Video)')).toBe('Fred again.. - adore u');
    expect(splitArtistTitle('Fred again.. - adore u')).toEqual({ artist: 'Fred again..', title: 'adore u' });
    expect(stripYoutubeNoise('Artist - Title | Official Audio')).toBe('Artist - Title');
    expect(stripYoutubeNoise('01 - Artist - Title')).toBe('Artist - Title');
    expect(stripYoutubeNoise('Bicep - Topic')).toBe('Bicep');
    expect(splitArtistTitle('Nu-Disco Anthem')).toBeNull();
    expect(splitArtistTitle('Romanthony -Hold On VOCAL HOUSE CLASSIC')).toEqual({
      artist: 'Romanthony',
      title: 'Hold On',
    });
    expect(
      localProposal({
        sourceName: "012 - Soul Vision 'Don't Stop' (Dario D'Attis Remix).mp3",
        artist: '',
        title: '',
      }),
    ).toEqual({ artist: 'Soul Vision', title: "Don't Stop (Dario D'Attis Remix)" });
    expect(
      localProposal({
        sourceName: '005 - Romanthony -Hold On VOCAL HOUSE CLASSIC.mp3',
        artist: '',
        title: '',
      }),
    ).toEqual({ artist: 'Romanthony', title: 'Hold On' });
    expect(
      localProposal({
        sourceName: '006 - Romanthony - Too Long (Doctor Dru Remix).mp3',
        artist: '',
        title: '',
      }),
    ).toEqual({ artist: 'Romanthony', title: 'Too Long (Doctor Dru Remix)' });
  });

  it('reads a youtube title out of the title tag', () => {
    expect(
      localProposal({
        sourceName: 'audio.mp3',
        artist: '',
        title: 'BICEP - Glue (Official Music Video)',
      }),
    ).toEqual({ artist: 'BICEP', title: 'Glue' });
  });

  it('replaces a topic channel when the filename has the song', () => {
    expect(
      localProposal({
        sourceName: 'Bicep - Glue (Official Video).mp3',
        artist: 'Bicep - Topic',
        title: 'Glue',
      }),
    ).toEqual({ artist: 'Bicep', title: 'Glue' });
  });

  it('leaves a filled artist alone when the title is already just the song', () => {
    expect(
      localProposal({
        sourceName: 'Bicep - Glue (Official Video).mp3',
        artist: 'Some Channel',
        title: 'Glue',
      }),
    ).toBeNull();
  });

  it('takes an album, label, or year off the title and keeps the mix', () => {
    expect(
      localProposal({
        sourceName: 'Kavinsky - Nightcall (Drive Original Movie Soundtrack).mp3',
        artist: 'Kavinsky',
        title: 'Nightcall (Drive Original Movie Soundtrack)',
      }),
    ).toEqual({ artist: 'Kavinsky', title: 'Nightcall', album: 'Drive Original Movie Soundtrack' });
    expect(
      localProposal({
        sourceName: 'Mason vs Princess Superstar - Perfect (Exceeder) [Saltburn Soundtrack].mp3',
        artist: '',
        title: '',
      }),
    ).toEqual({ artist: 'Mason vs Princess Superstar', title: 'Perfect (Exceeder)', album: 'Saltburn Soundtrack' });
    expect(
      localProposal({
        sourceName: 'SIDEPIECE - Acrobatic [Insomniac Records].mp3',
        artist: '',
        title: '',
      }),
    ).toEqual({ artist: 'SIDEPIECE', title: 'Acrobatic' });
    expect(
      localProposal({
        sourceName: 'Robin S - Show Me Love [1993].mp3',
        artist: 'Robin S',
        title: 'Show Me Love [1993]',
      }),
    ).toEqual({ artist: 'Robin S', title: 'Show Me Love' });
    expect(
      localProposal({
        sourceName: 'Noir & Haze - Around [Solomun Vox Mix] - NMB037.mp3',
        artist: '',
        title: '',
      }),
    ).toEqual({ artist: 'Noir & Haze', title: 'Around [Solomun Vox Mix]' });
    expect(
      localProposal({
        sourceName: 'RÜFÜS DU SOL - On My Knees (Adriatique Remix).mp3',
        artist: '',
        title: '',
      }),
    ).toEqual({ artist: 'RÜFÜS DU SOL', title: 'On My Knees (Adriatique Remix)' });
    expect(
      localProposal({
        sourceName: 'Chris Lake & Aluna - Beggin\' [Official Visualizer].mp3',
        artist: '',
        title: '',
      }),
    ).toEqual({ artist: 'Chris Lake & Aluna', title: "Beggin'" });
  });

  it('keeps a title that already contains a dash', () => {
    expect(localProposal({ sourceName: 'night.mp3', artist: 'Bicep', title: 'Night - Drive' })).toBeNull();
  });

  it('drops a repeated artist from the title', () => {
    expect(
      localProposal({
        sourceName: "Dombresky - Dombresky - It's a Party [Official Audio].mp3",
        artist: '',
        title: '',
      }),
    ).toEqual({ artist: 'Dombresky', title: "It's a Party" });
    expect(
      localProposal({
        sourceName: 'audio.mp3',
        artist: 'Dombresky',
        title: "Dombresky - Dombresky - It's a Party [Official Audio]",
      }),
    ).toEqual({ artist: 'Dombresky', title: "It's a Party" });
  });

  it('strips free download without inventing a new artist', () => {
    expect(
      localProposal({
        sourceName: 'kian blake - harbour line (free download).mp3',
        artist: 'kian blake',
        title: 'harbour line (free download)',
      }),
    ).toEqual({ artist: 'kian blake', title: 'harbour line' });
  });

  it('does not propose a change when the tags already match the filename', () => {
    expect(
      localProposal({
        sourceName: 'kian blake - harbour line (free download).mp3',
        artist: 'Kian Blake',
        title: 'Harbour Line',
      }),
    ).toEqual({ artist: 'kian blake', title: 'harbour line' });
  });
});

describe('recording confirmation', () => {
  beforeEach(() => {
    resetArtworkSearchForTests();
  });

  it('writes the MusicBrainz credit and keeps a mix the catalog does not list', () => {
    expect(adoptRecording({ artist: 'BICEP', title: 'Glue' }, [recording('Bicep', 'Glue')])).toEqual({
      artist: 'Bicep',
      title: 'Glue',
    });
    expect(
      adoptRecording({ artist: 'Bicep', title: 'Glue (Extended Mix)' }, [recording('Bicep', 'Glue', ['Bicep'], 90)]),
    ).toEqual({ artist: 'Bicep', title: 'Glue (Extended Mix)' });
    expect(
      adoptRecording({ artist: 'Bicep', title: 'Glue' }, [recording('Bicep feat. Clara', 'Glue', ['Bicep', 'Clara'])]),
    ).toEqual({ artist: 'Bicep feat. Clara', title: 'Glue' });
    expect(
      adoptRecording({ artist: 'Bicep', title: 'Glue' }, [
        recording('Other', 'Glue', ['Other'], 100),
        recording('Bicep', 'Glue', ['Bicep'], 40),
      ]),
    ).toEqual({ artist: 'Bicep', title: 'Glue' });
    expect(adoptRecording({ artist: 'Bicep', title: 'Glue' }, [recording('Bicep', 'Opus')])).toBeNull();
  });

  it('looks up every titled track and keeps the tags when MusicBrainz has no recording', async () => {
    let calls = 0;
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      fetch: () => {
        calls += 1;
        return Promise.resolve(jsonResponse({ recordings: [] }));
      },
    };
    const same = await resolveTrackName(
      {
        sourceName: 'kian blake - harbour line (free download).mp3',
        artist: 'Kian Blake',
        title: 'Harbour Line',
      },
      deps,
    );
    expect(same).toMatchObject({ outcome: 'unchanged', artist: 'Kian Blake', title: 'Harbour Line' });
    expect(calls).toBe(2);

    const parsed = await resolveTrackName(
      { sourceName: 'BICEP - Glue (Official Video).mp3', artist: '', title: '' },
      deps,
    );
    expect(parsed).toMatchObject({ outcome: 'matched', artist: 'BICEP', title: 'Glue', lookupFailed: false });
    expect(calls).toBe(4);
  });

  it('writes the artist named in the title and the MusicBrainz recording title', async () => {
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      fetch: (input) => {
        const text = decodeURIComponent(input);
        const hit = text.includes('artist:"Duke"') && text.includes('recording:"So In Love With You"');
        return Promise.resolve(
          jsonResponse({
            recordings: hit
              ? [{ id: RECORDING, title: 'So in Love With You', score: 100, 'artist-credit': [{ name: 'Duke' }] }]
              : [],
          }),
        );
      },
    };
    const decision = await resolveTrackName(
      {
        sourceName: '007 - Duke - So In Love With You.mp3',
        artist: 'Lucas Ellis',
        title: 'Duke - So In Love With You',
      },
      deps,
    );
    expect(decision).toMatchObject({ outcome: 'confirmed', artist: 'Duke', title: 'So in Love With You' });
  });

  it('does not replace the artist with a different recording that shares the title', async () => {
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      fetch: () =>
        Promise.resolve(
          jsonResponse({
            recordings: [{ id: RECORDING, title: 'Glue', score: 100, 'artist-credit': [{ name: 'Jen Gloeckner' }] }],
          }),
        ),
    };
    const decision = await resolveTrackName(
      { sourceName: 'glue.mp3', artist: 'Some Channel', title: 'Glue' },
      deps,
    );
    expect(decision).toMatchObject({ outcome: 'unchanged', artist: 'Some Channel', title: 'Glue' });
  });

  it('uses the filename artist when the tag artist is someone else', async () => {
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      fetch: (input) => {
        const text = decodeURIComponent(input);
        const hit = text.includes('artist:"Bicep"') && text.includes('recording:"Glue"');
        return Promise.resolve(
          jsonResponse({
            recordings: hit
              ? [{ id: RECORDING, title: 'Glue', score: 100, 'artist-credit': [{ name: 'Bicep' }] }]
              : [],
          }),
        );
      },
    };
    const decision = await resolveTrackName(
      {
        sourceName: 'Bicep - Glue (Official Video).mp3',
        artist: 'Some Channel',
        title: 'Glue',
      },
      deps,
    );
    expect(decision).toMatchObject({ outcome: 'confirmed', artist: 'Bicep', title: 'Glue' });
  });

  it('drops the album from the title and stores it when the filename names the artist', async () => {
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      fetch: (input) => {
        const text = decodeURIComponent(input);
        const hit = text.includes('artist:"Kavinsky"') && text.includes('recording:"Nightcall"');
        return Promise.resolve(
          jsonResponse({
            recordings: hit
              ? [{ id: RECORDING, title: 'Nightcall', score: 100, 'artist-credit': [{ name: 'Kavinsky' }] }]
              : [],
          }),
        );
      },
    };
    const decision = await resolveTrackName(
      {
        sourceName: 'Kavinsky - Nightcall (Drive Original Movie Soundtrack).mp3',
        artist: 'Some Channel',
        title: 'Nightcall (Drive Original Movie Soundtrack)',
      },
      deps,
    );
    expect(decision).toMatchObject({
      outcome: 'confirmed',
      artist: 'Kavinsky',
      title: 'Nightcall',
      album: 'Drive Original Movie Soundtrack',
    });
  });

  it('uses a swapped artist and title when that is the recording', async () => {
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      fetch: (input) => {
        const text = decodeURIComponent(input);
        const swapped = text.includes('artist:"Calvin Harris"');
        return Promise.resolve(
          jsonResponse({
            recordings: swapped
              ? [
                  {
                    id: RECORDING,
                    title: 'Summer',
                    score: 100,
                    'artist-credit': [{ name: 'Calvin Harris', joinphrase: '' }],
                  },
                ]
              : [],
          }),
        );
      },
    };
    const decision = await resolveTrackName(
      { sourceName: 'Summer - Calvin Harris (Official Video).mp3', artist: '', title: '' },
      deps,
    );
    expect(decision).toMatchObject({ outcome: 'confirmed', artist: 'Calvin Harris', title: 'Summer' });
  });

  it('keeps the parsed name when MusicBrainz does not answer', async () => {
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      fetch: () => Promise.resolve(jsonResponse({}, 503)),
    };
    const decision = await resolveTrackName(
      { sourceName: 'BICEP - Glue (Official Video).mp3', artist: '', title: '' },
      deps,
    );
    expect(decision).toMatchObject({ outcome: 'matched', artist: 'BICEP', title: 'Glue', lookupFailed: true });
  });

  it('drops a trailing album when the recording title is the song', async () => {
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      fetch: (input) => {
        const text = decodeURIComponent(input);
        const song = text.includes('recording:"Nightcall"');
        return Promise.resolve(
          jsonResponse({
            recordings: song
              ? [{ id: RECORDING, title: 'Nightcall', score: 100, 'artist-credit': [{ name: 'Kavinsky' }] }]
              : [],
          }),
        );
      },
    };
    const decision = await resolveTrackName(
      {
        sourceName: 'Kavinsky - Nightcall (Drive Original Movie Soundtrack).mp3',
        artist: 'Kavinsky',
        title: 'Nightcall (Drive Original Movie Soundtrack)',
      },
      deps,
    );
    expect(decision).toMatchObject({
      outcome: 'confirmed',
      artist: 'Kavinsky',
      title: 'Nightcall',
      album: 'Drive Original Movie Soundtrack',
    });
  });

  it('keeps a version when that longer recording is the one MusicBrainz returns', async () => {
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      fetch: () =>
        Promise.resolve(
          jsonResponse({
            recordings: [
              {
                id: RECORDING,
                title: 'Perfect (Exceeder)',
                score: 90,
                'artist-credit': [{ name: 'Mason vs Princess Superstar' }],
              },
            ],
          }),
        ),
    };
    const decision = await resolveTrackName(
      {
        sourceName: 'Mason vs Princess Superstar - Perfect (Exceeder).mp3',
        artist: '',
        title: '',
      },
      deps,
    );
    expect(decision).toMatchObject({ title: 'Perfect (Exceeder)' });
    expect(decision.album).toBeUndefined();
  });

  it('writes the studio album and replaces a single title sitting in the album field', async () => {
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      fetch: (input) => {
        const text = String(input);
        if (text.includes('/recording/01234567')) {
          return Promise.resolve(
            jsonResponse({
              releases: [
                {
                  title: 'Nightcall',
                  status: 'Official',
                  date: '2010',
                  'release-group': { 'primary-type': 'Single', 'secondary-types': [] },
                },
                {
                  title: 'OutRun',
                  status: 'Official',
                  date: '2013-02-22',
                  'release-group': { 'primary-type': 'Album', 'secondary-types': [] },
                },
              ],
            }),
          );
        }
        return Promise.resolve(
          jsonResponse({
            recordings: [{ id: RECORDING, title: 'Nightcall', score: 100, 'artist-credit': [{ name: 'Kavinsky' }] }],
          }),
        );
      },
    };
    const decision = await resolveTrackName(
      { sourceName: 'Kavinsky - Nightcall.mp3', artist: 'Kavinsky', title: 'Nightcall', album: 'Nightcall' },
      deps,
    );
    expect(decision).toMatchObject({ outcome: 'confirmed', artist: 'Kavinsky', title: 'Nightcall', album: 'OutRun' });
  });

  it('writes the dropdown genre that fits the recording', async () => {
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      discogs: async () => ({ styles: ['Electro House', 'Synth-pop'], lookupFailed: false }),
      fetch: (input) => {
        const text = String(input);
        if (text.includes('/recording/01234567')) {
          return Promise.resolve(
            jsonResponse({
              genres: [
                { name: 'electronic', count: 12 },
                { name: 'French House', count: 4 },
              ],
              releases: [
                {
                  title: 'OutRun',
                  status: 'Official',
                  date: '2013-02-22',
                  'release-group': { 'primary-type': 'Album', 'secondary-types': [] },
                },
              ],
            }),
          );
        }
        return Promise.resolve(
          jsonResponse({
            recordings: [{ id: RECORDING, title: 'Nightcall', score: 100, 'artist-credit': [{ name: 'Kavinsky' }] }],
          }),
        );
      },
    };
    const decision = await resolveTrackName(
      { sourceName: 'Kavinsky - Nightcall.mp3', artist: 'Kavinsky', title: 'Nightcall' },
      deps,
    );
    expect(decision.genre).toBe('House');
  });

  it('writes the Discogs style and still keeps the album', async () => {
    const group = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    const urls: string[] = [];
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      discogs: async () => ({ styles: ['Tech House'], lookupFailed: false }),
      fetch: (input) => {
        const text = String(input);
        urls.push(text);
        if (text.includes(`/release-group/${group}`)) {
          return Promise.resolve(jsonResponse({ genres: [{ name: 'tech house', count: 6 }] }));
        }
        if (text.includes('/recording/01234567')) {
          return Promise.resolve(
            jsonResponse({
              genres: [],
              releases: [
                {
                  title: 'OutRun',
                  status: 'Official',
                  date: '2013-02-22',
                  'release-group': { id: group, 'primary-type': 'Album', 'secondary-types': [] },
                },
              ],
            }),
          );
        }
        return Promise.resolve(
          jsonResponse({
            recordings: [{ id: RECORDING, title: 'Nightcall', score: 100, 'artist-credit': [{ name: 'Kavinsky' }] }],
          }),
        );
      },
    };
    const decision = await resolveTrackName(
      { sourceName: 'Kavinsky - Nightcall.mp3', artist: 'Kavinsky', title: 'Nightcall' },
      deps,
    );
    expect(decision.genre).toBe('Tech House');
    expect(urls.some((url) => url.includes('/release-group/'))).toBe(false);
  });

  it('fits the genre already on the file when MusicBrainz has no genre', async () => {
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      fetch: (input) => {
        const text = String(input);
        if (text.includes('/recording/01234567')) {
          return Promise.resolve(
            jsonResponse({
              genres: [{ name: 'electronic', count: 9 }],
              releases: [
                {
                  title: 'OutRun',
                  status: 'Official',
                  date: '2013-02-22',
                  'release-group': { 'primary-type': 'Album', 'secondary-types': [] },
                },
              ],
            }),
          );
        }
        return Promise.resolve(
          jsonResponse({
            recordings: [{ id: RECORDING, title: 'Nightcall', score: 100, 'artist-credit': [{ name: 'Kavinsky' }] }],
          }),
        );
      },
    };
    const decision = await resolveTrackName(
      {
        sourceName: 'Kavinsky - Nightcall.mp3',
        artist: 'Kavinsky',
        title: 'Nightcall',
        genre: 'French House',
      },
      deps,
    );
    expect(decision.genre).toBe('House');
  });

  it('reads a tag when the recording genre list is empty and still keeps the album', async () => {
    const urls: string[] = [];
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      discogs: async () => ({ styles: ['Tech House'], lookupFailed: false }),
      fetch: (input) => {
        const text = String(input);
        urls.push(text);
        if (text.includes('/recording/01234567')) {
          return Promise.resolve(
            jsonResponse({
              genres: [],
              tags: [
                { name: 'electronic', count: 9 },
                { name: 'tech house', count: 4 },
              ],
              releases: [
                {
                  title: 'OutRun',
                  status: 'Official',
                  date: '2013-02-22',
                  'release-group': {
                    id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
                    'primary-type': 'Album',
                    'secondary-types': [],
                  },
                },
              ],
            }),
          );
        }
        return Promise.resolve(
          jsonResponse({
            recordings: [{ id: RECORDING, title: 'Nightcall', score: 100, 'artist-credit': [{ name: 'Kavinsky' }] }],
          }),
        );
      },
    };
    const decision = await resolveTrackName(
      { sourceName: 'Kavinsky - Nightcall.mp3', artist: 'Kavinsky', title: 'Nightcall' },
      deps,
    );
    expect(decision).toMatchObject({ outcome: 'confirmed', album: 'OutRun', genre: 'Tech House' });
    expect(urls.some((url) => url.includes('/release-group/'))).toBe(false);
  });

  it('keeps the matched album when the album genre request fails', async () => {
    const group = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      fetch: (input) => {
        const text = String(input);
        if (text.includes(`/release-group/${group}`)) return Promise.resolve(jsonResponse({ error: 'busy' }, 503));
        if (text.includes('/recording/01234567')) {
          return Promise.resolve(
            jsonResponse({
              genres: [],
              tags: [{ name: 'electronic', count: 3 }],
              releases: [
                {
                  title: 'OutRun',
                  status: 'Official',
                  date: '2013-02-22',
                  'release-group': { id: group, 'primary-type': 'Album', 'secondary-types': [] },
                },
              ],
            }),
          );
        }
        return Promise.resolve(
          jsonResponse({
            recordings: [{ id: RECORDING, title: 'Nightcall', score: 100, 'artist-credit': [{ name: 'Kavinsky' }] }],
          }),
        );
      },
    };
    const decision = await resolveTrackName(
      {
        sourceName: 'Kavinsky - Nightcall.mp3',
        artist: 'Kavinsky',
        title: 'Nightcall',
        genre: 'French House',
      },
      deps,
    );
    expect(decision).toMatchObject({ album: 'OutRun', genre: 'House', lookupFailed: false });
    expect(decision.albumLookupFailed).toBeUndefined();
  });

  it('replaces a download folder with the studio album on the earliest recording', async () => {
    const early = '3a2f5805-565f-433f-a92d-d1ac7aee6575';
    const late = '0595fc38-b82b-4686-8dca-e32814102562';
    const urls: string[] = [];
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      fetch: (input) => {
        const text = String(input);
        urls.push(decodeURIComponent(text));
        if (text.includes(`/recording/${early}`)) {
          return Promise.resolve(
            jsonResponse({
              releases: [
                {
                  title: 'Nightcall',
                  status: 'Official',
                  date: '2010',
                  'release-group': { 'primary-type': 'Single', 'secondary-types': [] },
                },
                {
                  title: 'OutRun',
                  status: 'Official',
                  date: '2013-02-22',
                  'release-group': { 'primary-type': 'Album', 'secondary-types': [] },
                },
              ],
            }),
          );
        }
        if (text.includes(`/recording/${late}`)) {
          return Promise.resolve(
            jsonResponse({
              releases: [
                {
                  title: 'Electronic Music Anthology',
                  status: 'Official',
                  date: '2020',
                  'release-group': { 'primary-type': 'Album', 'secondary-types': ['Compilation'] },
                },
              ],
            }),
          );
        }
        return Promise.resolve(
          jsonResponse({
            recordings: [
              {
                id: '11111111-2222-4333-8444-555555555555',
                title: 'Nightcall',
                score: 40,
                'first-release-date': '1999-01-01',
                'artist-credit': [{ name: 'Kavinsky' }],
              },
              {
                id: late,
                title: 'Nightcall',
                score: 100,
                'first-release-date': '2013-01-01',
                'artist-credit': [{ name: 'Kavinsky' }],
              },
              {
                id: early,
                title: 'Nightcall',
                score: 86,
                'first-release-date': '2010-03-26',
                'artist-credit': [{ name: 'Kavinsky', joinphrase: ' & ' }, { name: 'Lovefoxxx' }],
              },
            ],
          }),
        );
      },
    };
    const decision = await resolveTrackName(
      {
        sourceName: 'Kavinsky - Nightcall.mp3',
        artist: 'Kavinsky',
        title: 'Nightcall',
        album: 'Techno Downloads',
        folderAlbum: true,
      },
      deps,
    );
    expect(decision).toMatchObject({
      outcome: 'confirmed',
      artist: 'Kavinsky & Lovefoxxx',
      title: 'Nightcall',
      album: 'OutRun',
    });
    expect(urls.some((url) => url.includes('limit=100'))).toBe(true);
    expect(urls.some((url) => url.includes(`/recording/${early}`))).toBe(true);
    expect(urls.some((url) => url.includes(`/recording/${late}`))).toBe(false);
  });

  it('skips a soundtrack-only recording and uses the studio album on the next one', async () => {
    const soundtrack = '6cfc7f12-00d7-4b01-a3f3-513372243aaa';
    const studio = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      fetch: (input) => {
        const text = String(input);
        if (text.includes(`/recording/${soundtrack}`)) {
          return Promise.resolve(
            jsonResponse({
              releases: [
                {
                  title: 'FIFA 2005 Soundtrack',
                  status: 'Official',
                  date: '2004',
                  'release-group': { 'primary-type': 'Album', 'secondary-types': ['Soundtrack'] },
                },
              ],
            }),
          );
        }
        if (text.includes(`/recording/${studio}`)) {
          return Promise.resolve(
            jsonResponse({
              releases: [
                {
                  title: 'Blue Monday',
                  status: 'Official',
                  date: '1983-03-07',
                  'release-group': { 'primary-type': 'Single', 'secondary-types': [] },
                },
                {
                  title: 'Power, Corruption & Lies',
                  status: 'Official',
                  date: '1983-05-02',
                  'release-group': { 'primary-type': 'Album', 'secondary-types': [] },
                },
              ],
            }),
          );
        }
        return Promise.resolve(
          jsonResponse({
            recordings: [
              {
                id: soundtrack,
                title: 'Blue Monday',
                score: 100,
                'first-release-date': '1983-01-01',
                'artist-credit': [{ name: 'New Order' }],
              },
              {
                id: studio,
                title: 'Blue Monday',
                score: 100,
                'first-release-date': '1983-03-07',
                'artist-credit': [{ name: 'New Order' }],
              },
            ],
          }),
        );
      },
    };
    const decision = await resolveTrackName(
      {
        sourceName: 'New Order - Blue Monday.mp3',
        artist: 'New Order',
        title: 'Blue Monday',
        album: 'Techno Downloads',
        folderAlbum: true,
      },
      deps,
    );
    expect(decision).toMatchObject({
      outcome: 'confirmed',
      artist: 'New Order',
      title: 'Blue Monday',
      album: 'Power, Corruption & Lies',
    });
  });

  it('replaces a download folder when the catalog title has no mix or featured artist', async () => {
    const urls: string[] = [];
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      fetch: (input) => {
        const text = decodeURIComponent(String(input));
        urls.push(text);
        if (text.includes(`/recording/${RECORDING}`)) {
          return Promise.resolve(
            jsonResponse({
              releases: [
                {
                  title: 'My House',
                  status: 'Official',
                  date: '2018-06-29',
                  'release-group': { 'primary-type': 'Single', 'secondary-types': [] },
                },
              ],
            }),
          );
        }
        if (text.includes('Original Mix')) return Promise.resolve(jsonResponse({ recordings: [] }));
        return Promise.resolve(
          jsonResponse({
            recordings: [
              {
                id: RECORDING,
                title: 'My House',
                score: 100,
                'first-release-date': '2018-06-29',
                'artist-credit': [{ name: 'Purple Disco Machine' }],
              },
            ],
          }),
        );
      },
    };
    const decision = await resolveTrackName(
      {
        sourceName: '025 - Purple Disco Machine - My House (Original Mix).mp3',
        artist: 'D1gitalSound',
        title: 'Purple Disco Machine - My House (Original Mix)',
        album: 'Warm up',
        folderAlbum: true,
      },
      deps,
    );
    expect(decision).toMatchObject({
      outcome: 'confirmed',
      artist: 'Purple Disco Machine',
      title: 'My House (Original Mix)',
      album: 'My House',
    });
    expect(urls.some((url) => url.includes('Original Mix'))).toBe(true);
    expect(urls.some((url) => url.includes('recording:"My House"'))).toBe(true);
    expect(decision.album).not.toBe('Warm up');
  });

  it('keeps the name and leaves the album open when the release lookup is busy', async () => {
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      fetch: (input) => {
        const text = String(input);
        if (text.includes(`/recording/${RECORDING}`)) return Promise.resolve(new Response('', { status: 503 }));
        return Promise.resolve(
          jsonResponse({
            recordings: [{ id: RECORDING, title: 'Nightcall', score: 100, 'artist-credit': [{ name: 'Kavinsky' }] }],
          }),
        );
      },
    };
    const decision = await resolveTrackName(
      {
        sourceName: 'Kavinsky - Nightcall.mp3',
        artist: 'Kavinsky',
        title: 'Nightcall',
        album: 'Techno Downloads',
        folderAlbum: true,
      },
      deps,
    );
    expect(decision).toMatchObject({
      outcome: 'unchanged',
      artist: 'Kavinsky',
      title: 'Nightcall',
      lookupFailed: false,
      albumLookupFailed: true,
    });
    expect(decision.album).toBeUndefined();
  });

  it('retries a busy recording lookup once and reads the genre from that response', async () => {
    let heavy = 0;
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      discogs: async () => ({ styles: ['Electro House', 'House', 'Synth-pop'], lookupFailed: false }),
      fetch: (input) => {
        const text = String(input);
        if (text.includes('inc=releases')) {
          heavy += 1;
          if (heavy === 1) return Promise.resolve(new Response('', { status: 503 }));
          return Promise.resolve(
            jsonResponse({
              genres: [
                { name: 'electro house', count: 1 },
                { name: 'house', count: 1 },
                { name: 'synth-pop', count: 1 },
              ],
              releases: [
                {
                  title: 'OutRun',
                  status: 'Official',
                  date: '2013-02-22',
                  'release-group': {
                    id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
                    'primary-type': 'Album',
                    'secondary-types': [],
                  },
                },
              ],
            }),
          );
        }
        return Promise.resolve(
          jsonResponse({
            recordings: [{ id: RECORDING, title: 'Nightcall', score: 100, 'artist-credit': [{ name: 'Kavinsky' }] }],
          }),
        );
      },
    };
    const decision = await resolveTrackName(
      { sourceName: 'Kavinsky - Nightcall.mp3', artist: 'Kavinsky', title: 'Nightcall' },
      deps,
    );
    expect(heavy).toBe(2);
    expect(decision).toMatchObject({ album: 'OutRun', genre: 'House', lookupFailed: false });
    expect(decision.albumLookupFailed).toBeUndefined();
  });

  it('writes the Discogs style when the album lookup is busy', async () => {
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      discogs: async () => ({ styles: ['Tech House'], lookupFailed: false }),
      fetch: (input) => {
        const text = String(input);
        if (text.includes('inc=releases')) return Promise.resolve(new Response('', { status: 503 }));
        return Promise.resolve(
          jsonResponse({
            recordings: [{ id: RECORDING, title: 'Nightcall', score: 100, 'artist-credit': [{ name: 'Kavinsky' }] }],
          }),
        );
      },
    };
    const decision = await resolveTrackName(
      {
        sourceName: 'Kavinsky - Nightcall.mp3',
        artist: 'Kavinsky',
        title: 'Nightcall',
        album: 'Techno Downloads',
        folderAlbum: true,
      },
      deps,
    );
    expect(decision).toMatchObject({
      outcome: 'unchanged',
      artist: 'Kavinsky',
      title: 'Nightcall',
      lookupFailed: false,
      albumLookupFailed: true,
      genre: 'Tech House',
    });
    expect(decision.album).toBeUndefined();
  });

  it('starts Discogs immediately and does not return the name until the style list is in', async () => {
    let releaseCatalog: () => void = () => undefined;
    const catalogGate = new Promise<void>((resolve) => {
      releaseCatalog = resolve;
    });
    let discogsStarted = false;
    let returned = false;
    const pending = resolveTrackName(
      {
        sourceName: 'Kavinsky - Nightcall.mp3',
        artist: 'Kavinsky',
        title: 'Nightcall',
      },
      {
        sleep: async () => undefined,
        now: () => 0,
        discogs: async () => {
          discogsStarted = true;
          return { styles: ['Tech House'], lookupFailed: false };
        },
        fetch: async () => {
          await catalogGate;
          return new Response('', { status: 503 });
        },
      },
    ).then((decision) => {
      returned = true;
      return decision;
    });
    await Promise.resolve();
    expect(discogsStarted).toBe(true);
    expect(returned).toBe(false);
    releaseCatalog();
    const decision = await pending;
    expect(returned).toBe(true);
    expect(decision.genre).toBe('Tech House');
    expect(decision.lookupFailed).toBe(true);
  });

  it('fills a dropdown genre from Discogs without looking up the album', async () => {
    const found = await resolveTrackGenre(
      {
        sourceName: 'Kavinsky - Nightcall.mp3',
        artist: 'Kavinsky',
        title: 'Nightcall',
        genre: '',
      },
      { discogs: async () => ({ styles: ['Tech House'], lookupFailed: false }) },
    );
    expect(found).toEqual({ genre: 'Tech House', lookupFailed: false });
    const missed = await resolveTrackGenre(
      {
        sourceName: 'Kavinsky - Nightcall.mp3',
        artist: 'Kavinsky',
        title: 'Nightcall',
        genre: 'French House',
      },
      { discogs: async () => ({ styles: [], lookupFailed: true }) },
    );
    expect(missed).toEqual({ genre: 'House', lookupFailed: true });
  });

  it('keeps a soundtrack named in the filename when the album tag is a different folder', async () => {
    const deps: ArtworkDeps = {
      sleep: async () => undefined,
      now: () => 0,
      fetch: (input) => {
        const text = String(input);
        if (text.includes('/recording/01234567')) {
          return Promise.resolve(
            jsonResponse({
              releases: [
                {
                  title: 'Techno Downloads',
                  status: 'Official',
                  date: '2024',
                  'release-group': { 'primary-type': 'Album', 'secondary-types': ['Compilation'] },
                },
                {
                  title: 'Drive Original Movie Soundtrack',
                  status: 'Official',
                  date: '2011',
                  'release-group': { 'primary-type': 'Album', 'secondary-types': ['Soundtrack'] },
                },
                {
                  title: 'OutRun',
                  status: 'Official',
                  date: '2013-02-22',
                  'release-group': { 'primary-type': 'Album', 'secondary-types': [] },
                },
              ],
            }),
          );
        }
        return Promise.resolve(
          jsonResponse({
            recordings: [{ id: RECORDING, title: 'Nightcall', score: 100, 'artist-credit': [{ name: 'Kavinsky' }] }],
          }),
        );
      },
    };
    const decision = await resolveTrackName(
      {
        sourceName: 'Kavinsky - Nightcall (Drive Original Movie Soundtrack).mp3',
        artist: 'Kavinsky',
        title: 'Nightcall (Drive Original Movie Soundtrack)',
        album: 'Techno Downloads',
        folderAlbum: true,
      },
      deps,
    );
    expect(decision).toMatchObject({
      outcome: 'confirmed',
      artist: 'Kavinsky',
      title: 'Nightcall',
      album: 'Drive Original Movie Soundtrack',
    });
  });

  it('leaves a file with no artist and title split untouched', async () => {
    const decision = await resolveTrackName({ sourceName: 'track_04_final.mp3', artist: '', title: '' });
    expect(decision.outcome).toBe('unsplit');
  });
});

describe('Discogs catalog', () => {
  it('writes the studio album and genre without calling MusicBrainz', async () => {
    let fetched = false;
    const decision = await resolveDiscogsTrack(
      { sourceName: 'Kavinsky - Nightcall.mp3', artist: 'Kavinsky', title: 'Nightcall', album: 'Downloads' },
      {
        fetch: async () => {
          fetched = true;
          return new Response('', { status: 503 });
        },
        discogs: async () => ({
          styles: ['House', 'Electro'],
          album: 'Outrun',
          cover: 'https://i.discogs.com/outrun.jpg',
          lookupFailed: false,
        }),
      },
    );
    expect(fetched).toBe(false);
    expect(decision.artist).toBe('Kavinsky');
    expect(decision.title).toBe('Nightcall');
    expect(decision.album).toBe('Outrun');
    expect(decision.genre).toBe('House');
    expect(decision.cover).toBe('https://i.discogs.com/outrun.jpg');
    expect(decision.lookupFailed).toBe(false);
  });

  it('fills the song from a filename when the tags are empty', async () => {
    const held = await resolveDiscogsTrack(
      { sourceName: '005 - Romanthony -Hold On VOCAL HOUSE CLASSIC.mp3', artist: '', title: '' },
      { discogs: async () => ({ styles: ['House', 'Deep House'], album: '', cover: '', lookupFailed: false }) },
    );
    expect(held.artist).toBe('Romanthony');
    expect(held.title).toBe('Hold On');
    expect(held.genre).toBe('Deep House');
    const loose = await resolveDiscogsTrack(
      { sourceName: '008 - Romanthony Bring U Up (PBR Streetgang Remix).mp3', artist: '', title: '' },
      {
        fetch: async () => new Response('', { status: 503 }),
        discogsFile: async () => ({
          styles: ['House'],
          album: 'R.Hide In Plain Site',
          cover: '',
          artist: 'Romanthony',
          title: 'Bring U Up (PBR Streetgang Remix)',
          lookupFailed: false,
        }),
      },
    );
    expect(loose).toMatchObject({
      artist: 'Romanthony',
      title: 'Bring U Up (PBR Streetgang Remix)',
      album: 'R.Hide In Plain Site',
      genre: 'House',
    });
  });

  it('marks an empty Discogs style list so the audio model can fill the genre', async () => {
    const empty = await resolveDiscogsTrack(
      { sourceName: 'Chiodan - Late.mp3', artist: 'Chiodan', title: 'Late' },
      { discogs: async () => ({ styles: [], album: '', cover: '', lookupFailed: false }) },
    );
    expect(empty.discogsEmpty).toBe(true);
    expect(empty.genre).toBeUndefined();
    expect(empty.lookupFailed).toBe(false);

    const listed = await resolveDiscogsTrack(
      { sourceName: 'Kavinsky - Nightcall.mp3', artist: 'Kavinsky', title: 'Nightcall' },
      { discogs: async () => ({ styles: ['House'], album: 'Outrun', cover: '', lookupFailed: false }) },
    );
    expect(listed.discogsEmpty).toBe(false);
    expect(listed.genre).toBe('House');

    const busy = await resolveDiscogsTrack(
      { sourceName: 'Larry Latenight - After Hours.mp3', artist: 'Larry Latenight', title: 'After Hours' },
      { discogs: async () => ({ styles: [], lookupFailed: true }) },
    );
    expect(busy.discogsEmpty).toBeUndefined();
    expect(busy.lookupFailed).toBe(true);
  });

  it('fills the spelling, album, cover, and genre from the other catalogs when Discogs is empty', async () => {
    const decision = await resolveDiscogsTrack(
      { sourceName: 'Chiodan - personana.mp3', artist: 'Chiodan', title: 'personana' },
      {
        discogs: async () => ({ styles: [], album: '', cover: '', lookupFailed: false }),
        catalog: async () => ({
          artist: 'Chiodan',
          title: 'Persoana',
          album: 'Persoana',
          cover: '/api/discogs-cover?src=deezer',
          tags: ['house', 'Electronic'],
          lookupFailed: false,
        }),
      },
    );
    expect(decision).toMatchObject({
      artist: 'Chiodan',
      title: 'Persoana',
      album: 'Persoana',
      genre: 'House',
      cover: '/api/discogs-cover?src=deezer',
      discogsEmpty: false,
      lookupFailed: false,
      outcome: 'confirmed',
    });
  });

  it('keeps the Discogs genre when the other catalogs disagree', async () => {
    const decision = await resolveDiscogsTrack(
      { sourceName: 'Kavinsky - Nightcall.mp3', artist: 'Kavinsky', title: 'Nightcall' },
      {
        discogs: async () => ({ styles: ['House'], album: 'Outrun', cover: 'https://i.discogs.com/outrun.jpg', lookupFailed: false }),
        catalog: async () => ({
          artist: 'Kavinsky',
          title: 'Nightcall',
          album: 'Nightcall - Single',
          cover: '/api/discogs-cover?src=itunes',
          tags: ['Trance'],
          lookupFailed: false,
        }),
      },
    );
    expect(decision.genre).toBe('House');
    expect(decision.album).toBe('Outrun');
    expect(decision.cover).toBe('https://i.discogs.com/outrun.jpg');
    expect(decision.title).toBe('Nightcall');
  });

  it('pauses the crate only when Discogs returns busy', async () => {
    const down = await resolveDiscogsTrack(
      { sourceName: 'Unknown - White Label.mp3', artist: 'Unknown', title: 'White Label' },
      {
        discogs: async () => ({ styles: [], lookupFailed: true }),
        catalog: async () => ({ artist: '', title: '', album: '', cover: '', tags: [], lookupFailed: true }),
      },
    );
    expect(down.lookupFailed).toBe(true);
    expect(down.discogsBusy).toBeUndefined();

    const busy = await resolveDiscogsTrack(
      { sourceName: 'Unknown - White Label.mp3', artist: 'Unknown', title: 'White Label' },
      {
        discogs: async () => ({ styles: [], lookupFailed: true, busy: true }),
        catalog: async () => ({ artist: '', title: '', album: '', cover: '', tags: [], lookupFailed: true }),
      },
    );
    expect(busy.lookupFailed).toBe(true);
    expect(busy.discogsBusy).toBe(true);

    const rescued = await resolveDiscogsTrack(
      { sourceName: 'Chiodan - personana.mp3', artist: 'Chiodan', title: 'personana' },
      {
        discogs: async () => ({ styles: [], lookupFailed: true, busy: true }),
        catalog: async () => ({
          artist: 'Chiodan',
          title: 'Persoana',
          album: 'Persoana',
          cover: '/api/discogs-cover?src=deezer',
          tags: ['house'],
          lookupFailed: false,
        }),
      },
    );
    expect(rescued.lookupFailed).toBe(false);
    expect(rescued.genre).toBe('House');
    expect(rescued.discogsBusy).toBe(true);
  });

  it('asks Discogs once when production is busy, then fills the playlist from the other catalogs', async () => {
    const tracks = [
      ['Daft Punk', 'One More Time'],
      ['Disclosure', 'Latch'],
      ['Fred again..', 'Delilah'],
      ['Kavinsky', 'Nightcall'],
    ] as const;
    let discogsCalls = 0;
    let catalogCalls = 0;
    let quietUntil = 0;
    const genres: string[] = [];
    for (const [artist, title] of tracks) {
      const decision = await resolveDiscogsTrack(
        { sourceName: `${artist} - ${title}.mp3`, artist, title },
        {
          skipDiscogs: Date.now() < quietUntil,
          discogs: async () => {
            discogsCalls += 1;
            return { styles: [], album: '', cover: '', lookupFailed: true, busy: true };
          },
          catalog: async () => {
            catalogCalls += 1;
            return {
              artist,
              title,
              album: 'Discovery',
              cover: '/api/discogs-cover?src=itunes',
              tags: ['House'],
              lookupFailed: false,
            };
          },
        },
      );
      if (decision.discogsBusy) quietUntil = Date.now() + 60000;
      genres.push(decision.genre ?? '');
    }
    expect(discogsCalls).toBe(1);
    expect(catalogCalls).toBe(4);
    expect(genres).toEqual(['House', 'House', 'House', 'House']);
    expect(quietUntil).toBeGreaterThan(Date.now());
  });

  it('keeps the other catalogs when Discogs is left alone for the rest of the playlist', async () => {
    let discogsCalls = 0;
    const decision = await resolveDiscogsTrack(
      { sourceName: 'Chiodan - personana.mp3', artist: 'Chiodan', title: 'personana' },
      {
        skipDiscogs: true,
        discogs: async () => {
          discogsCalls += 1;
          return { styles: ['Trance'], album: 'Wrong', cover: '', lookupFailed: false };
        },
        catalog: async () => ({
          artist: 'Chiodan',
          title: 'Persoana',
          album: 'Persoana',
          cover: '/api/discogs-cover?src=deezer',
          tags: ['house'],
          lookupFailed: false,
        }),
      },
    );
    expect(discogsCalls).toBe(0);
    expect(decision.discogsBusy).toBeUndefined();
    expect(decision.genre).toBe('House');
    expect(decision.album).toBe('Persoana');
    expect(decision.title).toBe('Persoana');
  });

  it('uses the other catalogs when Discogs is busy', async () => {
    const decision = await resolveDiscogsTrack(
      { sourceName: 'Chiodan - personana.mp3', artist: 'Chiodan', title: 'personana' },
      {
        discogs: async () => ({ styles: [], lookupFailed: true }),
        catalog: async () => ({
          artist: 'Chiodan',
          title: 'Persoana',
          album: 'Persoana',
          cover: '/api/discogs-cover?src=deezer',
          tags: ['house'],
          lookupFailed: false,
        }),
      },
    );
    expect(decision.lookupFailed).toBe(false);
    expect(decision.title).toBe('Persoana');
    expect(decision.album).toBe('Persoana');
    expect(decision.genre).toBe('House');
  });
});

describe('match summary', () => {
  it('describes what the crate pass did', () => {
    expect(matchSummary({ matched: 0, confirmed: 0, unsplit: 0, unchanged: 4, lookupFailed: false })).toBe(
      'These tracks already have an artist and a title.',
    );
    expect(matchSummary({ matched: 8, confirmed: 5, unsplit: 2, unchanged: 1, lookupFailed: false })).toBe(
      'Discogs set the album on 5 tracks. 3 tracks keep the name parsed from the file. 2 tracks had no artist and title to split.',
    );
    expect(matchSummary({ matched: 1, confirmed: 0, unsplit: 0, unchanged: 0, lookupFailed: true })).toBe(
      '1 track keeps the name parsed from the file. Discogs did not answer, so the names stay as parsed.',
    );
  });
});
