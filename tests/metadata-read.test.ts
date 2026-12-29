import { ID3Writer } from 'browser-id3-writer';
import { describe, expect, it } from 'vitest';
import { readTrack } from '../src/lib/metadata.ts';

function taggedAudio(): ArrayBuffer {
  const audio = new Uint8Array(256);
  audio[0] = 0xff;
  audio[1] = 0xfb;
  const writer = new ID3Writer(audio.buffer);
  writer.setFrame('TIT2', 'Night');
  writer.setFrame('TPE1', ['Ada']);
  return writer.addTag();
}

function lyingTag(): Uint8Array {
  const bytes = new Uint8Array(64);
  bytes.set([0x49, 0x44, 0x33, 3, 0, 0, 0x7f, 0x7f, 0x7f, 0x7f]);
  bytes[32] = 0xff;
  bytes[33] = 0xfb;
  return bytes;
}

describe('readTrack', () => {
  it('keeps a normal artist and title', async () => {
    const parsed = await readTrack(taggedAudio(), { filename: 'Ada - Night.mp3', duration: false });
    expect(parsed.fields.artist).toBe('Ada');
    expect(parsed.fields.title).toBe('Night');
  });

  it('keeps the file when the tag claims to be larger than the audio', async () => {
    const parsed = await readTrack(lyingTag().buffer, { filename: '003 - Victory Lap Five.mp3', duration: false });
    expect(parsed.fields.artist).toBe('');
    expect(parsed.fields.title).toBe('');
    expect(parsed.plan.canPatch).toBe(false);
  });
});
