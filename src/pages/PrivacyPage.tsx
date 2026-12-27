import { Link } from 'react-router-dom';
import { LegalLayout } from '../components/LegalLayout.tsx';
import { PUBLISHER } from '../legal/publisher.ts';
import { routeMeta } from '../lib/site.ts';

const page = routeMeta('/privacy-policy');

export default function PrivacyPage() {
  return (
    <LegalLayout
      title={page.title}
      description={page.description}
      path={page.path}
      kicker="Privacy"
      heading="Privacy policy"
    >
      <p>Last updated: 16 November 2026.</p>
      <p>
        This policy describes the TrackTidy website as it works today. It is not a certificate of legal compliance.
        The controller is the {PUBLISHER.status} who publishes the {PUBLISHER.brand} brand. Privacy requests:{' '}
        <a href={`mailto:${PUBLISHER.privacy}`}>{PUBLISHER.privacy}</a>. The{' '}
        <Link to="/legal-notice">legal notice</Link> gives the host and the contact emails.
      </p>

      <h2>Audio files stay in the browser</h2>
      <p>
        Choosing an MP3 reads that file on your device. The page uses the Web Audio API, a local metadata parser, and
        a local tempo detector. Tag edits are written into a new download on your device. The audio is not
        re-encoded. TrackTidy does not upload the file or its filename to a TrackTidy server, and it does not put
        them in analytics events. An artist and title leave this device for a catalog lookup that goes through
        TrackTidy. TrackTidy asks Discogs, iTunes, Deezer, and Last.fm together and does not keep the query. That
        lookup runs when a track is added to the crate, when you click Match names, and when you click Find artwork.
        A cover that comes back replaces the picture already in the file. If none comes back, that picture stays.
        The audio is not sent.
      </p>
      <p>
        WAV, AIFF, FLAC, M4A, and other unsupported files are refused in the browser and are not sent anywhere. There
        is no password account and no contact form. A message you send to {PUBLISHER.hello}, {PUBLISHER.support}, or{' '}
        {PUBLISHER.privacy} is handled by your email provider. Those three addresses are aliases to one inbox.
      </p>

      <h2>TrackTidy Pro</h2>
      <p>
        Pro is optional. The free editor still handles one MP3 at a time in this browser. Checkout, when it is
        connected, opens a Stripe Payment Link with the email you type so the receipt can be filled in. The audio
        file is not part of that request. Stripe is the seller of record for the payment. TrackTidy does not store a
        card number.
      </p>
      <p>
        Restore sends that email to this site, which asks Stripe whether a paid Checkout Session or Charge exists.
        The Stripe secret stays on the server. A successful check stores <code>tt_user_pro</code> and{' '}
        <code>tt_user_email</code> in local storage on this browser. <code>tt_process_count</code> counts completed
        opens on this browser and is used only to show a note about Pro. The library reads extra MP3s in this tab so
        the names can be edited
        together. Those files are not uploaded. Clearing site data removes Pro from this browser. The host can still log
        the restore request, including the email in the address.
      </p>

      <h2>What is processed, and why</h2>
      <h3>Files and tags</h3>
      <p>
        The MP3, its embedded tags, artwork, and audio samples are used only to show the editor, estimate tempo and
        key, and build your download. The legal basis is that you asked for this processing by choosing the file
        (GDPR Article 6(1)(b), the service you requested). It happens in your browser. An analyzed MP3 is saved in this
        browser's crate library so you can open it again. It is not uploaded. Clearing site data removes that copy.
      </p>
      <h3>Artwork search</h3>
      <p>
        When the artist and title are filled in, the browser asks TrackTidy for a cover. The crate does the same
        lookup for each loaded track. Find artwork does the same lookup when you click it. TrackTidy asks Discogs,
        iTunes, Deezer, and Last.fm and does not keep the query. A picture that comes back replaces the one in the
        file. If none comes back, the picture already in the file stays. The image is loaded through TrackTidy so it
        can be saved in the file. The audio file is not sent. You can remove the cover or replace it before you
        download. The legal basis is that you asked for the lookup by opening a file, or by clicking Find artwork
        (GDPR Article 6(1)(b)). Those catalogs are separate services with their own policies. If nothing reliable
        matches, you can upload a JPEG or PNG from this computer instead. That upload stays in the browser.
      </p>
      <h3>Match names</h3>
      <p>
        Match names reads the filename and the artist and title tags and removes common YouTube wording. The artist
        and title written on the track come from that filename and those tags. A close spelling from iTunes, Deezer,
        or Last.fm can correct the title. The album is the Discogs studio album when one is listed, and otherwise the
        album named by those catalogs. A Discogs compilation is skipped. A folder or playlist name in the album tag
        is replaced with that album. The genre written on the track is the Discogs style that matches the genre list,
        or a genre from iTunes, Deezer, or Last.fm when Discogs has none. The browser sends the artist and title to
        TrackTidy, which asks those catalogs and does not keep the query. The legal basis is that you asked for the
        lookup by adding the file to the crate, or by clicking Match names (GDPR Article 6(1)(b)). If none of them
        answer, the parsed name is kept.
      </p>
      <h3>Filename template</h3>
      <p>
        The filename pattern is saved in local storage under <code>tracktidy.template</code> so the same pattern is
        there next time. It stays on this device. It is not sent to TrackTidy. You can remove it by clearing site
        data for this site.
      </p>
      <h3>Consent choice</h3>
      <p>
        Your analytics choice is saved in local storage under <code>tracktidy.consent</code>. Remembering that choice
        is necessary so the site does not ask on every page and does not load the optional Analytics 4 script after a
        refusal. It is kept
        until you change it in Cookie settings or clear site data.
      </p>
      <p>
        A browser the publisher marks for exclusion stores <code>tracktidy.device</code> with the value{' '}
        <code>owner</code> in local storage and in a first-party cookie of the same name. That marker is what keeps
        the browser out of analytics when the network address changes. The site does not read the network address to
        decide this. The marker is not set on an ordinary visit. Clearing site data removes it.
      </p>
      <h3>Optional analytics</h3>
      <p>
        If you accept, and only if a Google Analytics 4 measurement ID is configured for the site, the browser loads
        Google’s analytics script and may store Google’s analytics cookies. The legal basis is consent (GDPR Article
        6(1)(a) and the ePrivacy rules on storage). If you reject, or if you have not chosen, that script is not
        loaded. If you withdraw consent later, collection is stopped and the analytics cookies this site can see are
        cleared.
      </p>
      <p>Events contain no audio, filename, track title, artist, or tag value. They are limited to:</p>
      <ul>
        <li>tool_opened</li>
        <li>file_upload_started and file_upload_completed</li>
        <li>metadata_analysis_completed, with only whether a BPM or key tag was already present</li>
        <li>metadata_edit_completed, with only the field name, such as artist or bpm</li>
        <li>filename_generated and file_downloaded</li>
        <li>processing_failed, with only a stage such as type, tags, or export</li>
        <li>a page view with the path and page title</li>
        <li>
          hero_primary_cta_clicked, hero_secondary_cta_clicked, how_it_works_viewed, before_after_viewed,
          features_viewed, faq_question_opened, pricing_section_viewed, final_cta_clicked, and product_entry_clicked
        </li>
      </ul>
      <p>
        Google may also receive technical data such as browser type and a coarse location derived from the IP
        address. Google Analytics 4 is provided by Google. Data may be processed in the European Economic Area and
        the United States. Google describes its own transfer tools in its privacy terms. TrackTidy does not use
        advertising cookies from the optional Analytics 4 script.
      </p>
      <p>
        On a normal visit, when a PostHog project key is configured for the build, the same page views and product
        actions are also sent to PostHog. The default host is eu.i.posthog.com. PostHog may store a cookie and local storage
        entries whose names start with <code>ph_</code>. PostHog records the screen. Text typed into a field stays
        masked. A filename or label that is already visible on the page can appear in the recording. No name or email
        is attached. The legal basis is the same consent.
        If you reject, PostHog is not loaded. If it was already loaded, further events stop.
      </p>
      <p>
        Each page also loads the Google Tag Manager container GTM-TWVDH6V3 from googletagmanager.com. That request
        happens when the page loads, before an analytics choice. Tags inside the container are configured in Google
        Tag Manager. The optional Google Analytics 4 script above is separate: it still loads only after Accept, and
        only when a measurement ID is configured.
      </p>
      <p>
        Each page also loads Vercel Web Analytics. It does not set a cookie and it does not wait for Accept or Reject.
        The request sends the page path, the referrer, the browser, the device, and a coarse location. It does not
        send audio, a filename, or tag values. Query strings are removed first. Vercel identifies a visit with a hash
        that is discarded after 24 hours. Vercel Inc. is the provider, and it is also the host named on the legal
        notice. The legal basis is the legitimate interest in understanding which pages are used (GDPR Article
        6(1)(f)). This is separate from the optional Analytics 4 and PostHog cookies.
      </p>
      <p>
        A browser that stores the device marker, and any visit opened on localhost, is not sent to Google Analytics 4,
        Google Tag Manager, Vercel Web Analytics, or PostHog. That does not delete measurements those providers already
        stored. The host can still keep a connection log, described below.
      </p>
      <h3>Hosting logs</h3>
      <p>
        The site files are static and are hosted by Vercel Inc. Serving a page can create a connection log, such as
        an IP address, a user agent, a time, and the URL of the page or script. Those logs are not this application’s
        database, and they do not contain your audio. They may be processed in the United States. The legal basis is
        the legitimate interest in operating and securing the site (GDPR Article 6(1)(f)). TrackTidy does not set the
        host’s retention period. The host’s address and telephone number are on the{' '}
        <Link to="/legal-notice">legal notice</Link>.
      </p>
      <p>
        The domain name is registered with Namecheap. This site does not send audio, filenames, tags, or analytics
        events to the registrar.
      </p>

      <h2>How long data is kept</h2>
      <p>
        Audio and tags are not stored by TrackTidy. The template, the consent choice, the device marker, and the Pro
        flag saved in this browser remain until you change or delete them. Analytics retention is the period set in the Google Analytics
        property. This website does not set that period. It should be configured in Google Analytics before launch.
        PostHog commonly keeps its cookie for up to one year. Vercel discards the Web Analytics visitor hash after 24
        hours. Any longer retention of those page views is set by Vercel or PostHog, not by this website.
      </p>

      <h2>Your rights</h2>
      <p>
        You can ask for access, correction, deletion, restriction, or a copy of personal data the controller holds,
        and you can object where the law allows. You can withdraw analytics consent at any time with Cookie settings
        in the footer. Withdrawal does not affect processing that took place before it. You can also complain to the
        CNIL, the French data protection authority, at{' '}
        <a href="https://www.cnil.fr" rel="noreferrer">
          cnil.fr
        </a>
        .
      </p>
      <p>
        Send requests to <a href={`mailto:${PUBLISHER.privacy}`}>{PUBLISHER.privacy}</a>. Because files are not
        uploaded, TrackTidy usually has no copy of a track to provide or delete. No data protection officer has been
        appointed.
      </p>
      <p>The site is not directed at children.</p>
    </LegalLayout>
  );
}
