type PostHogBuildEnv = {
  VITE_POSTHOG_KEY?: string;
  VITE_POSTHOG_HOST?: string;
};

/**
 * The .env file wins when it has a value. Otherwise use the process environment.
 * Cloudflare Workers Builds injects Settings, Build, Build variables into process.env.
 * A Worker runtime secret is not in that environment.
 */
export function posthogBuildPair(
  fileEnv: PostHogBuildEnv,
  processEnv: PostHogBuildEnv,
  wranglerEnv: PostHogBuildEnv = {},
): { key: string; host: string } {
  return {
    key: fileEnv.VITE_POSTHOG_KEY || processEnv.VITE_POSTHOG_KEY || wranglerEnv.VITE_POSTHOG_KEY || '',
    host: fileEnv.VITE_POSTHOG_HOST || processEnv.VITE_POSTHOG_HOST || wranglerEnv.VITE_POSTHOG_HOST || '',
  };
}

/** A production build must inline a real project key. A Worker secret never reaches the browser. */
export function productionPostHogReady(key: string | undefined, host: string | undefined): boolean {
  const token = typeof key === 'string' ? key.trim() : '';
  const ingest = typeof host === 'string' ? host.trim() : '';
  const keyOk =
    token.startsWith('phc_') &&
    token !== 'phc_your_project_token' &&
    token.length >= 40 &&
    /^[A-Za-z0-9_]+$/.test(token);
  const hostOk = ingest.startsWith('https://') && !ingest.includes('your-posthog-host') && !/\s/.test(ingest);
  return keyOk && hostOk;
}
