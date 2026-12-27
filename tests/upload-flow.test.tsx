import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ConsentProvider } from '../src/components/Consent.tsx';
import { WorkspaceProvider } from '../src/context/WorkspaceContext.tsx';
import LandingPage from '../src/pages/LandingPage.tsx';
import ToolPage from '../src/pages/ToolPage.tsx';
import { TrackSessionProvider } from '../src/session/TrackSession.tsx';

function render(path: string, page: 'home' | 'editor'): string {
  const element = page === 'home' ? <LandingPage /> : <ToolPage />;
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <ConsentProvider>
        <WorkspaceProvider>
          <TrackSessionProvider>{element}</TrackSessionProvider>
        </WorkspaceProvider>
      </ConsentProvider>
    </MemoryRouter>,
  );
}

describe('landing page', () => {
  it('explains the library workflow and sends the main action into the editor', () => {
    const html = render('/', 'home');
    expect(html).toContain('Clean your library in seconds');
    expect(html).toContain('Less time in the folder.');
    expect(html).toContain('Drop a track here to start.');
    expect(html).toContain('Compatible with');
    expect(html).toContain('rekordbox');
    expect(html).toContain('Serato');
    expect(html).toContain('TRAKTOR');
    expect(html).toContain('VirtualDJ');
    expect(html).toContain('Drop MP3s here');
    expect(html.match(/Drop MP3s here/g)).toHaveLength(2);
    expect(html.match(/class="drop-card"/g)).toHaveLength(2);
    expect(html).toContain('Choose tracks');
    expect(html).toContain('Upload a track');
    expect(html.match(/Upload a track/g)).toHaveLength(1);
    expect(html.match(/id="hero-choose"/g)).toHaveLength(1);
    expect(html).not.toContain('Explore TrackTidy');
    expect(html).not.toContain('Discover how it works');
    expect(html).toContain('href="/#upload"');
    expect(html).not.toContain('href="/app"');
    expect(html).toContain('id="upload"');
    expect(html).toContain('type="file"');
    expect(html).toContain('multiple');
    expect(html.match(/type="file"/g)).toHaveLength(1);
    expect(html).not.toContain('role="dialog"');
    expect(html).not.toContain('aria-modal="true"');
    expect(html).toContain('href="#method"');
    expect(html).not.toContain('id="offer"');
    expect(html).not.toContain('Get Lifetime Access');
    expect(html).not.toContain('Not a subscription.');
    expect(html).not.toContain('>Pricing<');
    expect(html).toContain('01. Daft Punk - One More Time (Discovery).mp3');
    expect(html).toContain('Daft Punk - One More Time (123 BPM) [10B].mp3');
    expect(html).toContain('BICEP - Glue (Official Video).mp3');
    expect(html).toContain('Bicep - Glue (130 BPM) [9A].mp3');
    expect(html).toContain('y2mate.com_fred_again_adore_u.mp3');
    expect(html).toContain('Fred again.., Obongjayar - adore u (124 BPM) [8B].mp3');
    expect(html).toContain('FISHER - Losing It (free download).mp3');
    expect(html).toContain('FISHER - Losing It (125 BPM) [10B].mp3');
    expect(html).toContain('Discovery');
    expect(html).not.toContain('Nora Voss');
    expect(html).not.toContain('Kian Blake');
    expect(html).not.toContain('Lena Okada');
    expect(html).not.toContain('Mara Ellison');
    expect(html).toContain('<canvas');
    expect(html).not.toContain('/images/landing/');
    expect(html).not.toContain('rekordbox-booth');
    expect(html).toContain('Give your music the structure it deserves.');
    expect(html).toContain('They are not uploaded.');
    expect(html).toContain('What is TrackTidy?');
    expect(html).toContain('Are my music files uploaded to a server?');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('Artist A');
    expect(html).not.toContain('Illustrative demonstration');
    expect(html).not.toContain('Upload a playlist');
    expect(html).not.toContain('Upload tracks');
    expect(html).not.toContain('Finally clean.');
    expect(html).not.toContain('#6366f1');
    expect(html.indexOf('<h1')).toBe(html.lastIndexOf('<h1'));
  });

  it('keeps the hero drop target when a link opens #upload', () => {
    const html = render('/#upload', 'home');
    expect(html).toContain('Clean your library in seconds');
    expect(html).toContain('Drop MP3s here');
    expect(html).toContain('id="upload"');
    expect(html).toContain('type="file"');
    expect(html).toContain('multiple');
    expect(html.match(/type="file"/g)).toHaveLength(1);
    expect(html).not.toContain('role="dialog"');
    expect(html).not.toContain('aria-modal="true"');
    expect(html).not.toContain('Upload an MP3 to edit it.');
    expect(html).not.toContain('No track in this tab');
  });
});

describe('editor without a file', () => {
  it('leaves the empty upload page and returns to the homepage modal', () => {
    const html = render('/app', 'editor');
    expect(html).not.toContain('No track in this tab');
    expect(html).not.toContain('Upload an MP3 to edit it.');
    expect(html).not.toContain('Drop an MP3 here');
    expect(html).not.toContain('Cleaned result');
  });
});
