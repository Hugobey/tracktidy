import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isPreviewPlaying, setPreviewAudioForTests, stopPreview, togglePreview } from '../src/lib/preview-audio.ts';

class FakeAudio {
  paused = true;
  onended: (() => void) | null = null;
  plays = 0;
  pauses = 0;
  constructor(readonly url: string) {}
  play(): Promise<void> {
    this.plays += 1;
    if (this.fail) return Promise.reject(new Error('blocked'));
    this.paused = false;
    return Promise.resolve();
  }
  pause(): void {
    this.pauses += 1;
    this.paused = true;
  }
  fail = false;
}

const created: string[] = [];
const revoked: string[] = [];
const made: FakeAudio[] = [];

beforeEach(() => {
  created.length = 0;
  revoked.length = 0;
  made.length = 0;
  Object.assign(URL, {
    createObjectURL: () => {
      const url = `blob:preview-${created.length + 1}`;
      created.push(url);
      return url;
    },
    revokeObjectURL: (url: string) => {
      revoked.push(url);
    },
  });
  setPreviewAudioForTests((url) => {
    const audio = new FakeAudio(url);
    made.push(audio);
    return audio;
  });
});

afterEach(() => {
  stopPreview();
  setPreviewAudioForTests(null);
});

function bytes(): File {
  return new File([new Uint8Array([1, 2, 3, 4])], 'night.mp3', { type: 'audio/mpeg' });
}

describe('preview audio', () => {
  it('plays one track, pauses it, and resumes the same element', async () => {
    togglePreview('night', bytes());
    expect(isPreviewPlaying('night')).toBe(true);
    expect(made).toHaveLength(1);
    expect(made[0]?.plays).toBe(1);

    togglePreview('night', bytes());
    expect(isPreviewPlaying('night')).toBe(false);
    expect(made[0]?.pauses).toBe(1);
    expect(revoked).toEqual([]);

    togglePreview('night', bytes());
    expect(isPreviewPlaying('night')).toBe(true);
    expect(made).toHaveLength(1);
    expect(made[0]?.plays).toBe(2);
    await Promise.resolve();
  });

  it('replaces the playing track and drops the previous object url', () => {
    togglePreview('night', bytes());
    togglePreview('harbour', bytes());
    expect(isPreviewPlaying('night')).toBe(false);
    expect(isPreviewPlaying('harbour')).toBe(true);
    expect(made).toHaveLength(2);
    expect(made[0]?.pauses).toBe(1);
    expect(revoked).toEqual(['blob:preview-1']);
  });

  it('returns to idle when the track ends', () => {
    togglePreview('night', bytes());
    made[0]?.onended?.();
    expect(isPreviewPlaying('night')).toBe(false);
    expect(revoked).toEqual([]);
  });

  it('stops only the requested track', () => {
    togglePreview('night', bytes());
    stopPreview('harbour');
    expect(isPreviewPlaying('night')).toBe(true);
    stopPreview('night');
    expect(isPreviewPlaying('night')).toBe(false);
    expect(revoked).toEqual(['blob:preview-1']);
  });

  it('ignores an empty file and clears itself when playback is blocked', async () => {
    togglePreview('night', new File([], 'empty.mp3', { type: 'audio/mpeg' }));
    expect(made).toHaveLength(0);

    setPreviewAudioForTests((url) => {
      const audio = new FakeAudio(url);
      audio.fail = true;
      made.push(audio);
      return audio;
    });
    togglePreview('night', bytes());
    expect(isPreviewPlaying('night')).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(isPreviewPlaying('night')).toBe(false);
    expect(revoked).toEqual(['blob:preview-1']);
  });
});
