import { analyticsConsentGranted } from './consent.ts';
import { isOwnerDevice } from './device.ts';
import { isLocalAnalyticsHost } from './analytics.ts';
import { posthogKey } from './posthog-config.ts';

/** Owner, loopback, and a rejected cookie. The project key is checked separately. */
export function posthogBrowserBlocked(): boolean {
  if (isOwnerDevice()) return true;
  if (typeof window !== 'undefined' && isLocalAnalyticsHost(window.location.hostname)) return true;
  return !analyticsConsentGranted();
}

/** PostHog sets a cookie. It runs unless this browser rejected analytics. Loopback and the publisher device never send. */
export function posthogCaptureAllowed(): boolean {
  if (!posthogKey()) return false;
  return !posthogBrowserBlocked();
}
