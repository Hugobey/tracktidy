import { describe, expect, it } from 'vitest';
import { posthogBuildPair, productionPostHogReady } from '../src/lib/posthog-build.ts';

const KEY = `phc_${'a'.repeat(44)}`;
const HOST = 'https://eu.i.posthog.com';

describe('production PostHog build', () => {
  it('accepts a real project key and an https host', () => {
    expect(productionPostHogReady(KEY, HOST)).toBe(true);
    expect(productionPostHogReady(`  ${KEY}  `, `${HOST}  `)).toBe(true);
  });

  it('uses the process environment when the env file has no PostHog values', () => {
    expect(posthogBuildPair({}, { VITE_POSTHOG_KEY: KEY, VITE_POSTHOG_HOST: HOST })).toEqual({
      key: KEY,
      host: HOST,
    });
    expect(posthogBuildPair({ VITE_POSTHOG_KEY: KEY, VITE_POSTHOG_HOST: HOST }, {})).toEqual({
      key: KEY,
      host: HOST,
    });
    expect(posthogBuildPair({}, {}, { VITE_POSTHOG_HOST: HOST })).toEqual({ key: '', host: HOST });
  });

  it('rejects a missing key, the placeholder, and a missing host', () => {
    expect(productionPostHogReady(undefined, HOST)).toBe(false);
    expect(productionPostHogReady('', HOST)).toBe(false);
    expect(productionPostHogReady('phc_your_project_token', HOST)).toBe(false);
    expect(productionPostHogReady('phc_short', HOST)).toBe(false);
    expect(productionPostHogReady(KEY, undefined)).toBe(false);
    expect(productionPostHogReady(KEY, '')).toBe(false);
    expect(productionPostHogReady(KEY, 'https://your-posthog-host')).toBe(false);
    expect(productionPostHogReady(KEY, 'http://eu.i.posthog.com')).toBe(false);
  });
});
