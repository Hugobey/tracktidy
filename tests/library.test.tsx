import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ConsentProvider } from '../src/components/Consent.tsx';
import { ArtworkPanel } from '../src/components/ArtworkPanel.tsx';
import { CrateRow } from '../src/components/CrateRow.tsx';
import { CrateLibrary } from '../src/components/CrateLibrary.tsx';
import { WorkspaceProvider } from '../src/context/WorkspaceContext.tsx';
import type { CrateLibraryRow } from '../src/types/track.ts';
import LibraryPage from '../src/pages/LibraryPage.tsx';

function skeletonRow(id: string): CrateLibraryRow {
  const fields = { artist: '', title: '', remix: '', album: '', genre: '', bpm: '', key: '' };
  return {
    id,
    sourceName: `${id}.mp3`,
    filename: `${id}.mp3`,
    fields,
    cleaned: fields,
    original: fields,
    file: null,
    bands: null,
    analysing: false,
    coverUrl: null,
    skeleton: true,
    scanning: false,
    failed: false,
    enterDelay: 0,
    remixFrame: 'TIT3',
    fallback: null,
  };
}

describe('pro library page', () => {
  it('shows a skeleton and the crate actions while the saved crate is loading', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/pro']}>
        <ConsentProvider>
          <WorkspaceProvider>
            <LibraryPage />
          </WorkspaceProvider>
        </ConsentProvider>
      </MemoryRouter>,
    );
    expect(html).toContain('Your crate.');
    expect(html).toContain('Library');
    expect(html).not.toContain('Demo Pro');
    expect(html).toContain('Loading your crate');
    expect(html).toContain('lib-loading');
    expect(html).not.toContain('01_nora_voss_night_circuit_MASTER.mp3');
    expect(html).not.toContain('Nora Voss - Night Circuit [124 BPM] [8A].mp3');
    expect(html).not.toContain('kian blake - harbour line (free download).mp3');
    expect(html).not.toContain('Harbour Line');
    expect(html).toContain('Load demo tracks');
    expect(html).toContain('Add MP3s');
    expect(html).toContain('Add a folder');
    expect(html).toContain('Clear crate');
    expect(html).toContain('Download Crate ZIP');
    expect(html.indexOf('Clear crate')).toBeLessThan(html.indexOf('lib-loading'));
    expect(html).not.toContain('class="lib-edit"');
    expect(html).not.toContain('>Remove<');
    expect(html).not.toContain('data-testid="crate-lock"');
  });

  it('keeps the first five tracks clear and clips the rest behind a blur', () => {
    const rows = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].map(skeletonRow);
    const locked = new Set(rows.slice(5).map((row) => row.id));
    const html = renderToStaticMarkup(
      <CrateLibrary
        rows={rows}
        selected={new Set()}
        onToggleRow={() => undefined}
        onToggleAll={() => undefined}
        onField={() => undefined}
        onRemove={() => undefined}
        onReset={() => undefined}
        onEdit={() => undefined}
        onStop={() => undefined}
        selectedCount={0}
        genreDraft=""
        bpmDraft=""
        deleteArmed={false}
        onGenre={() => undefined}
        onBpmDraft={() => undefined}
        onApplyBpm={() => undefined}
        onClean={() => undefined}
        onCase={() => undefined}
        onDelete={() => undefined}
        lockedIds={locked}
        onUnlock={() => undefined}
      />,
    );
    expect(html).toContain('data-testid="crate-lock"');
    expect(html).toContain('4 more tracks are waiting in this crate.');
    expect(html.indexOf('e.mp3')).toBeLessThan(html.indexOf('data-testid="crate-lock"'));
    expect(html.indexOf('data-testid="crate-lock"')).toBeLessThan(html.indexOf('f.mp3'));
    expect(html).toContain('Upgrade to Pro');
    expect(html).not.toContain('i.mp3');
  });

  it('counts tracks still waiting behind the free lock', () => {
    const rows = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].map(skeletonRow);
    const locked = new Set(rows.slice(5).map((row) => row.id));
    const html = renderToStaticMarkup(
      <CrateLibrary
        rows={rows}
        selected={new Set()}
        onToggleRow={() => undefined}
        onToggleAll={() => undefined}
        onField={() => undefined}
        onRemove={() => undefined}
        onReset={() => undefined}
        onEdit={() => undefined}
        onStop={() => undefined}
        selectedCount={0}
        genreDraft=""
        bpmDraft=""
        deleteArmed={false}
        onGenre={() => undefined}
        onBpmDraft={() => undefined}
        onApplyBpm={() => undefined}
        onClean={() => undefined}
        onCase={() => undefined}
        onDelete={() => undefined}
        lockedIds={locked}
        onUnlock={() => undefined}
        queued={10}
      />,
    );
    expect(html).toContain('14 more tracks are waiting in this crate.');
  });

  it('draws the first page of a long crate and a loader for the rest', () => {
    const rows = Array.from({ length: 60 }, (_, index) => skeletonRow(`row-${index}`));
    const html = renderToStaticMarkup(
      <CrateLibrary
        rows={rows}
        selected={new Set()}
        onToggleRow={() => undefined}
        onToggleAll={() => undefined}
        onField={() => undefined}
        onRemove={() => undefined}
        onReset={() => undefined}
        onEdit={() => undefined}
        onStop={() => undefined}
        selectedCount={0}
        genreDraft=""
        bpmDraft=""
        deleteArmed={false}
        onGenre={() => undefined}
        onBpmDraft={() => undefined}
        onApplyBpm={() => undefined}
        onClean={() => undefined}
        onCase={() => undefined}
        onDelete={() => undefined}
        lockedIds={new Set()}
        onUnlock={() => undefined}
        hasMore
      />,
    );
    expect(html).toContain('data-shown-start="0"');
    expect(html).toContain('data-shown-end="40"');
    expect(html).toContain('row-0.mp3');
    expect(html).toContain('row-39.mp3');
    expect(html).not.toContain('row-40.mp3');
    expect(html).not.toContain('row-59.mp3');
    expect(html).toContain('data-testid="crate-more"');
    expect(html).toContain('Loading more tracks');
  });

  it('shows artist and album in their own columns', () => {
    const fields = {
      artist: 'Daft Punk',
      title: 'One More Time',
      remix: '',
      album: 'Discovery',
      genre: 'French House',
      bpm: '123',
      key: '10B',
    };
    const row = liveRow({ fields, cleaned: fields, original: fields });
    const html = renderToStaticMarkup(
      <CrateLibrary
        rows={[row]}
        selected={new Set()}
        onToggleRow={() => undefined}
        onToggleAll={() => undefined}
        onField={() => undefined}
        onRemove={() => undefined}
        onReset={() => undefined}
        onEdit={() => undefined}
        onStop={() => undefined}
        selectedCount={0}
        genreDraft=""
        bpmDraft=""
        deleteArmed={false}
        onGenre={() => undefined}
        onBpmDraft={() => undefined}
        onApplyBpm={() => undefined}
        onClean={() => undefined}
        onCase={() => undefined}
        onDelete={() => undefined}
        lockedIds={new Set()}
        onUnlock={() => undefined}
      />,
    );
    expect(html.indexOf('>Track<')).toBeLessThan(html.indexOf('>Artist<'));
    expect(html.indexOf('>Artist<')).toBeLessThan(html.indexOf('>Album<'));
    expect(html.indexOf('>Album<')).toBeLessThan(html.indexOf('>BPM<'));
    expect(html).toContain('aria-label="Artist for night.mp3"');
    expect(html).toContain('aria-label="Album for night.mp3"');
    expect(html).toContain('>Daft Punk<');
    expect(html).toContain('>Discovery<');

    const empty = renderToStaticMarkup(
      <CrateRow
        row={liveRow()}
        selected={false}
        onToggle={() => undefined}
        onField={() => undefined}
        onRemove={() => undefined}
        onReset={() => undefined}
        onEdit={() => undefined}
        onStop={() => undefined}
      />,
    );
    expect(empty).toContain('Add album');
  });

  it('offers a preview button once a track has audio', () => {
    const props = {
      selected: false,
      onToggle: () => undefined,
      onField: () => undefined,
      onRemove: () => undefined,
      onReset: () => undefined,
      onEdit: () => undefined,
      onStop: () => undefined,
    };
    const ready = renderToStaticMarkup(
      <CrateRow row={liveRow({ file: new File([new Uint8Array(8)], 'night.mp3', { type: 'audio/mpeg' }) })} {...props} />,
    );
    const button = ready.match(/<button[^>]*aria-label="Play preview, Night Circuit"[^>]*>/)?.[0] ?? '';
    expect(button).toContain('aria-pressed="false"');
    expect(button).not.toContain('disabled');
    expect(ready).toContain('>Cleaned<');
    expect(ready).toContain('Unchanged since this file was cleaned.');

    const namesOnly = ['artist', 'title'] as const;
    const quietBpm = liveRow({
      fields: { artist: 'Nora Voss', title: 'Night Circuit', remix: '', album: '', genre: 'House', bpm: '', key: '' },
      cleaned: { artist: 'Nora Voss', title: 'Night Circuit', remix: '', album: '', genre: 'House', bpm: '', key: '' },
    });
    const quiet = renderToStaticMarkup(<CrateRow row={quietBpm} reviewFields={namesOnly} {...props} />);
    expect(quiet).toContain('data-status="cleaned"');
    expect(quiet).not.toContain('lib-row-review');

    const loud = renderToStaticMarkup(<CrateRow row={quietBpm} reviewFields={[...namesOnly, 'bpm', 'key']} {...props} />);
    expect(loud).toContain('data-status="review"');
    expect(loud).toContain('>Review<');

    const waiting = renderToStaticMarkup(
      <CrateRow row={liveRow({ file: new File([], 'empty.mp3', { type: 'audio/mpeg' }) })} {...props} />,
    );
    expect(waiting).toContain('Preview is not ready');
    expect(waiting).toContain('disabled=""');

    const skeleton = renderToStaticMarkup(<CrateRow row={liveRow({ skeleton: true })} {...props} />);
    expect(skeleton).not.toContain('Play preview');
    expect(skeleton).toContain('data-testid="cover-placeholder"');
  });

  it('paints a review row when a core field is missing and leaves analysing rows unmarked', () => {
    const fields = { artist: 'Nora Voss', title: '', remix: '', album: '', genre: 'House', bpm: '124', key: '8A' };
    const review = renderToStaticMarkup(
      <CrateRow
        row={liveRow({ fields, cleaned: { ...fields, title: 'Night Circuit' } })}
        selected={false}
        onToggle={() => undefined}
        onField={() => undefined}
        onRemove={() => undefined}
        onReset={() => undefined}
        onEdit={() => undefined}
        onStop={() => undefined}
      />,
    );
    expect(review).toContain('lib-row-review');
    expect(review).toContain('lib-review-tag');
    expect(review).toContain('>Review<');
    expect(review).toContain('data-status="review"');
    expect(review).toContain('Add title');
    expect(review).toContain('aria-label="Edit Details"');
    expect(review).toContain('data-testid="cover-placeholder"');

    const pictured = renderToStaticMarkup(
      <CrateRow
        row={liveRow({ coverUrl: 'blob:file-cover' })}
        selected={false}
        onToggle={() => undefined}
        onField={() => undefined}
        onRemove={() => undefined}
        onReset={() => undefined}
        onEdit={() => undefined}
        onStop={() => undefined}
      />,
    );
    expect(pictured).toContain('src="blob:file-cover"');
    expect(pictured).toContain('data-testid="cover-placeholder"');
    expect(pictured).toContain('is-wait');

    const emptyArt = renderToStaticMarkup(
      <ArtworkPanel
        previewUrl={null}
        source={null}
        artist="Nora"
        title="Night"
        album=""
        remix=""
        busy={false}
        note={null}
        onApply={() => undefined}
        onRemove={() => undefined}
        onInteract={() => undefined}
      />,
    );
    expect(emptyArt).toContain('data-testid="cover-placeholder"');
    expect(emptyArt).toContain('No artwork in this MP3.');
    expect(emptyArt).not.toContain('>None<');

    const busy = renderToStaticMarkup(
      <CrateRow
        row={liveRow({ analysing: true, fields, cleaned: fields })}
        selected={false}
        onToggle={() => undefined}
        onField={() => undefined}
        onRemove={() => undefined}
        onReset={() => undefined}
        onEdit={() => undefined}
        onStop={() => undefined}
      />,
    );
    expect(busy).toContain('data-status="pending"');
    expect(busy).toContain('>Checking<');
    expect(busy).not.toContain('lib-row-review');
    expect(busy).not.toContain('lib-review-tag');

    const failed = renderToStaticMarkup(
      <CrateRow
        row={liveRow({ failed: true, fields, cleaned: fields })}
        selected={false}
        onToggle={() => undefined}
        onField={() => undefined}
        onRemove={() => undefined}
        onReset={() => undefined}
        onEdit={() => undefined}
        onStop={() => undefined}
      />,
    );
    expect(failed).toContain('lib-row-failed');
    expect(failed).not.toContain('lib-row-review');
    expect(failed).not.toContain('lib-review-tag');

    const retrying = renderToStaticMarkup(
      <CrateRow
        row={liveRow()}
        attention="retrying"
        selected={false}
        onToggle={() => undefined}
        onField={() => undefined}
        onRemove={() => undefined}
        onReset={() => undefined}
        onEdit={() => undefined}
        onStop={() => undefined}
      />,
    );
    expect(retrying).toContain('>Retrying<');
    expect(retrying).toContain('lib-spin');
    expect(retrying).not.toContain('>Cleaned<');

    const paused = renderToStaticMarkup(
      <CrateRow
        row={liveRow()}
        attention="paused"
        selected={false}
        onToggle={() => undefined}
        onField={() => undefined}
        onRemove={() => undefined}
        onReset={() => undefined}
        onEdit={() => undefined}
        onStop={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(paused).toContain('>Retry<');
    expect(paused).toContain('lib-action-retry');
    expect(paused).not.toContain('>Cleaned<');
  });

});

function liveRow(overrides: Partial<CrateLibraryRow>): CrateLibraryRow {
  const fields = { artist: 'Nora Voss', title: 'Night Circuit', remix: '', album: '', genre: 'House', bpm: '124', key: '8A' };
  return {
    id: 'row-1',
    sourceName: 'night.mp3',
    filename: 'Nora Voss - Night Circuit.mp3',
    fields,
    cleaned: fields,
    original: fields,
    file: new File([], 'night.mp3', { type: 'audio/mpeg' }),
    bands: [{ low: 0.2, mid: 0.2, high: 0.2 }],
    analysing: false,
    coverUrl: null,
    skeleton: false,
    scanning: false,
    failed: false,
    enterDelay: 0,
    remixFrame: 'TIT3',
    fallback: null,
    ...overrides,
  };
}
