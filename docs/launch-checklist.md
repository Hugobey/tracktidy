# TrackTidy launch checklist

This file is configuration that lives outside the website. Do not change DNS or the hosting panel until the provider and the values below are confirmed.

## Status

`index.html` loads the supplied Google Tag Manager snippet for container `GTM-TWVDH6V3` on the public site. It does not load on localhost, 127.0.0.1, or ::1, so a local preview does not send that machine’s address. That container’s Google tag is `G-1DQDF61KJW`. It sends the first page view and does not forward later events. After Accept, the app sends page views and product events directly to that stream. Reject stops those hits. An explicit `VITE_GA_MEASUREMENT_ID` overrides the stream. Vercel Web Analytics loads on the public site and does not set a cookie. The same loopback hosts are dropped before a page view is sent. Turn it on in the Vercel project under Analytics, or the script has nowhere to record visits.

Open `https://www.track-tidy.com/?tt-device=owner` once in each browser that should be ignored. That stores `tracktidy.device=owner` in local storage and a first-party cookie. Later visits from that browser are not sent to Google Tag Manager, Google Analytics 4, Vercel Web Analytics, or PostHog, including after the IP address changes. `?tt-device=clear` removes the marker. Clearing site data removes it too. The marker is in the page source. It is not a password. Hosting logs can still show the connection. PostHog stays off until `VITE_POSTHOG_KEY` is set and the site is rebuilt.

The legal notice is published from `PUBLISHED_NOTICE` in `src/legal/publisher.ts`. It names the brand, the entrepreneur individuel status, the contact emails, and Vercel Inc. as host. It does not print the publisher’s name, personal address, personal telephone, SIREN, or SIRET. No intra-EU VAT number is displayed. Namecheap is the registrar and is named only in the privacy policy, not on the legal notice.

## Environment

Copy `.env.example` to `.env` locally or set the variables in the host’s build settings.

- `VITE_SITE_URL` — `https://www.track-tidy.com`. The apex host redirects there. No path and no trailing slash. Rebuild after changing it. `public/robots.txt` and `public/sitemap.xml` must use the same origin.
- `VITE_GA_MEASUREMENT_ID` — optional override for the GA4 measurement ID. Empty uses `G-1DQDF61KJW`, the stream in the published container.
- `VITE_POSTHOG_KEY` — PostHog project key, starting with `phc_`. On Cloudflare this is a Worker secret. The browser asks `/api/posthog-config` for it when the build did not inline a key. A Worker secret is not visible to Vite during the build. Do not commit a real key.
- `VITE_POSTHOG_HOST` — `https://eu.i.posthog.com`. It is a Worker variable in `wrangler.jsonc`. Empty uses that same host.
- `NEXT_PUBLIC_STRIPE_PAYMENT_LINK`: hosted Stripe Payment Link, https only. Empty leaves checkout disconnected. The app adds the typed email as `prefilled_email`. Set it in the host build settings and rebuild. Point the link's confirmation page at `https://www.track-tidy.com/pro?session_id={CHECKOUT_SESSION_ID}`. Keep the braces. Pro turns on only after Stripe confirms that session. A `pro_success` query does not unlock.
- `STRIPE_SECRET_KEY`: server only. Used by `/api/check-pro` to look up a paid Checkout Session or Charge. Never expose it as a `VITE_` variable. Do not commit a real key.
- `DISCOGS_TOKEN`: server only. Used by `/api/discogs-genre` to read a release style. A personal access token from the Discogs developer settings. Never expose it as a `VITE_` variable. Do not commit a real token. Empty leaves the genre column on the file tag.

## Google Analytics 4

Create one GA4 property and one web stream for the live origin.

Before the measurement ID is added to the build:

- Data retention: set event data to 2 months.
- Turn off Google signals.
- Enhanced measurement: turn off “File downloads” so Google does not collect filenames. Turn off “Page changes based on browser history events”. The site sends page views itself. Leaving the history event on will count each navigation twice.
- Confirm the stream is not linked to Google Ads.

The site sets `send_page_view` to false, keeps ad storage denied, and sends only the events documented in the privacy policy. Parameters do not include filenames, tag values, or audio.

## PostHog

PostHog loads when `VITE_POSTHOG_KEY` is a `phc_` key, unless analytics were rejected. Session recording is on for that visit, including the waveform canvas. Text typed into a field stays masked. A filename visible on the page can appear in the recording. Surveys and heatmaps stay off. Page views are the path only. Product events use the same allow-list as Google Analytics 4. The publisher device and loopback hosts are not sent.

## Email

`hello@`, `support@`, and `privacy@track-tidy.com` should be aliases to the existing inbox. No extra addresses.

Add these DNS records only after the mailbox provider gives you the exact values. The values below are the checks, not records to copy.

- SPF: one TXT record on the root domain that authorizes only the servers that actually send mail. A domain can have only one SPF record.
- DKIM: enable signing in the mailbox provider and publish the selector TXT records it displays.
- DMARC: start with a TXT record on `_dmarc.track-tidy.com`. A monitoring policy such as `p=none` with a report address is the usual first step. Move to `p=quarantine` or `p=reject` after the reports look right.

## Hosting

The legal notice identifies the host as Vercel Inc. The repository still has no deployment project configured. Before launch:

- Serve the site only over HTTPS. Redirect HTTP to HTTPS, and redirect `track-tidy.com` to `https://www.track-tidy.com`.
- Send HSTS once HTTPS is stable.
- The build writes an HTML file for each public route, with that page’s title, description, and canonical URL. `vercel.json` serves those files. Unknown paths stay on `404.html` with HTTP 404 and `noindex`.
- Google Search Console and the sitemap submission are account steps. The sitemap is `https://www.track-tidy.com/sitemap.xml`. Guides live at `/guides`, from `content/guides/*.mdx`, and the build adds each one to the sitemap. Product events reach `G-1DQDF61KJW` after Accept. Mark `file_downloaded` as a conversion in the GA4 property if that is the conversion you want.

## VAT position still to confirm

Do not add `FR14891239428` to the notice unless a later VIES check returns valid, or you confirm a different VAT position in writing. The notice currently says that no intra-EU VAT number is displayed. If the right statement is an exemption, such as franchise en base, replace only the `vatNotice` sentence. Do not invent that exemption here.
