import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { GenreSelector } from './GenreSelector.tsx';
import { CrateRow, SelectBox } from './CrateRow.tsx';
import {
  FREE_LOCK_PEEK,
  LIBRARY_PAGE,
  LIBRARY_ROW_HEIGHT,
  libraryWindow,
  type ReviewField,
  type RowAttention,
} from '../lib/library-clean.ts';
import { libraryLockedNote, PRO_COPY } from '../lib/pro.ts';
import type { CrateLibraryRow } from '../types/track.ts';
import type { TrackFields } from '../lib/types.ts';

export function CrateLibrary({
  rows,
  selected,
  onToggleRow,
  onToggleAll,
  onField,
  onRemove,
  onReset,
  onEdit,
  onStop,
  selectedCount,
  genreDraft,
  bpmDraft,
  deleteArmed,
  onGenre,
  onBpmDraft,
  onApplyBpm,
  onClean,
  onCase,
  onMatch,
  matching = false,
  onDelete,
  lockedIds,
  onUnlock,
  queued = 0,
  hasMore = false,
  onLoadMore,
  onVisibleIds,
  reviewFields,
  duplicateIds,
  rowAttention,
  onRetry,
}: {
  rows: CrateLibraryRow[];
  selected: Set<string>;
  onToggleRow: (id: string) => void;
  onToggleAll: () => void;
  onField: (id: string, key: keyof TrackFields, value: string) => void;
  onRemove: (id: string) => void;
  onReset: (id: string) => void;
  onEdit: (id: string) => void;
  onStop: (id: string) => void;
  selectedCount: number;
  genreDraft: string;
  bpmDraft: string;
  deleteArmed: boolean;
  onGenre: (value: string) => void;
  onBpmDraft: (value: string) => void;
  onApplyBpm: () => void;
  onClean: () => void;
  onCase: () => void;
  onMatch?: () => void;
  matching?: boolean;
  onDelete: () => void;
  lockedIds: Set<string>;
  onUnlock: () => void;
  /** Files accepted but not turned into rows yet. Counted in the free-crate lock note. */
  queued?: number;
  hasMore?: boolean;
  onLoadMore?: () => void;
  onVisibleIds?: (ids: string[]) => void;
  reviewFields?: readonly ReviewField[];
  duplicateIds?: ReadonlySet<string>;
  rowAttention?: ReadonlyMap<string, RowAttention>;
  onRetry?: (id: string) => void;
}) {
  const openRows = rows.filter((row) => !lockedIds.has(row.id));
  const lockedRows = rows.filter((row) => lockedIds.has(row.id));
  const peekRows = lockedRows.slice(0, FREE_LOCK_PEEK);
  const ids = openRows.map((row) => row.id);
  const allChecked = ids.length > 0 && ids.every((id) => selected.has(id));
  const partial = ids.some((id) => selected.has(id));
  const windowed = openRows.length > LIBRARY_PAGE;
  const scrollRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const onLoadMoreRef = useRef(onLoadMore);
  const onVisibleIdsRef = useRef(onVisibleIds);
  const [range, setRange] = useState({ start: 0, end: LIBRARY_PAGE });
  const start = windowed ? Math.min(range.start, openRows.length) : 0;
  const end = windowed ? Math.min(openRows.length, Math.max(range.end, start)) : openRows.length;
  const slice = openRows.slice(start, end);
  const shownKey = slice.map((row) => row.id).join('\n');

  useEffect(() => {
    onLoadMoreRef.current = onLoadMore;
    onVisibleIdsRef.current = onVisibleIds;
  });

  useLayoutEffect(() => {
    if (!windowed) return undefined;
    const measure = () => {
      const node = scrollRef.current;
      if (!node) return;
      const head = node.querySelector('.lib-head');
      const headHeight = head instanceof HTMLElement ? head.getBoundingClientRect().height : 0;
      const listTop = node.getBoundingClientRect().top + window.scrollY;
      const next = libraryWindow(window.scrollY, window.innerHeight, listTop, openRows.length, headHeight);
      setRange((prev) => (prev.start === next.start && prev.end === next.end ? prev : next));
    };
    measure();
    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, [windowed, openRows.length]);

  useEffect(() => {
    onVisibleIdsRef.current?.(shownKey ? shownKey.split('\n') : []);
  }, [shownKey]);

  useEffect(() => {
    const node = moreRef.current;
    if (!node || !hasMore) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onLoadMoreRef.current?.();
      },
      { root: null, rootMargin: '640px 0px', threshold: 0 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, openRows.length]);

  return (
    <>
      {rows.length === 0 ? (
        <p className="lib-empty">{PRO_COPY.libraryFilterEmpty}</p>
      ) : (
        <div className="lib-scroll" ref={scrollRef} data-shown-start={start} data-shown-end={end}>
          <div className="lib-table" role="table" aria-label="Crate" aria-rowcount={openRows.length}>
            <div className="lib-head" role="row">
              <span role="columnheader">
                <SelectBox checked={allChecked} partial={partial} label={PRO_COPY.librarySelect} onChange={onToggleAll} />
              </span>
              <span role="columnheader">Status</span>
              <span role="columnheader">Track</span>
              <span role="columnheader">Artist</span>
              <span role="columnheader">Album</span>
              <span role="columnheader">{PRO_COPY.libraryWave}</span>
              <span role="columnheader">BPM</span>
              <span role="columnheader">Key</span>
              <span role="columnheader">Genre</span>
              <span role="columnheader">{PRO_COPY.libraryOutput}</span>
              <span role="columnheader">
                <span className="sr-only">Actions</span>
              </span>
            </div>
            {start > 0 ? <div className="lib-spacer" style={{ height: start * LIBRARY_ROW_HEIGHT }} /> : null}
            {slice.map((row) => (
              <CrateRow
                key={row.id}
                row={row}
                selected={selected.has(row.id)}
                onToggle={() => onToggleRow(row.id)}
                onField={(key, value) => onField(row.id, key, value)}
                onRemove={() => onRemove(row.id)}
                onReset={() => onReset(row.id)}
                onEdit={() => onEdit(row.id)}
                onStop={() => onStop(row.id)}
                onRetry={onRetry ? () => onRetry(row.id) : undefined}
                attention={rowAttention?.get(row.id)}
                reviewFields={reviewFields}
                duplicate={duplicateIds?.has(row.id) ?? false}
              />
            ))}
            {end < openRows.length ? <div className="lib-spacer" style={{ height: (openRows.length - end) * LIBRARY_ROW_HEIGHT }} /> : null}
          </div>
          {hasMore ? (
            <div className="lib-more" ref={moreRef} data-testid="crate-more" role="status">
              <span className="lib-skel lib-more-bar" />
              <span className="sr-only">Loading more tracks</span>
            </div>
          ) : null}
          {peekRows.length > 0 ? (
            <div className="lib-locked" data-testid="crate-lock">
              <div className="lib-locked-rows" inert aria-hidden="true">
                <div className="lib-table">
                  {peekRows.map((row) => (
                    <CrateRow
                      key={row.id}
                      row={row}
                      selected={false}
                      onToggle={() => undefined}
                      onField={() => undefined}
                      onRemove={() => undefined}
                      onReset={() => undefined}
                      onEdit={() => undefined}
                      onStop={() => undefined}
                      reviewFields={reviewFields}
                      duplicate={duplicateIds?.has(row.id) ?? false}
                    />
                  ))}
                </div>
              </div>
              <div className="lib-locked-veil">
                <p>{libraryLockedNote(lockedRows.length + queued)}</p>
                <button className="btn btn-primary" type="button" onClick={onUnlock}>
                  {PRO_COPY.upgrade}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}
      {selectedCount > 0 ? (
        <div className="lib-selectbar" role="toolbar" aria-label="Selected tracks">
          <span className="lib-select-count">{selectedCount}</span>
          {onMatch ? (
            <button className="crate-pill" type="button" onClick={onMatch} disabled={matching}>
              {matching ? PRO_COPY.libraryMatching : PRO_COPY.libraryMatch}
            </button>
          ) : null}
          <button className="crate-pill" type="button" onClick={onClean}>
            {PRO_COPY.libraryClean}
          </button>
          <button className="crate-pill" type="button" onClick={onCase}>
            {PRO_COPY.libraryCase}
          </button>
          <GenreSelector value={genreDraft} variant="bulk" label={PRO_COPY.librarySetGenre} onChange={onGenre} />
          <label className="lib-bar-field">
            <span className="sr-only">{PRO_COPY.librarySetBpm}</span>
            <input
              className="lib-edit lib-bar-input"
              aria-label={PRO_COPY.librarySetBpm}
              placeholder={PRO_COPY.librarySetBpm}
              value={bpmDraft}
              onChange={(event) => onBpmDraft(event.target.value)}
              onBlur={() => {
                if (bpmDraft.trim()) onApplyBpm();
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  onApplyBpm();
                }
              }}
            />
          </label>
          <button className={deleteArmed ? 'crate-pill lib-danger' : 'crate-pill'} type="button" onClick={onDelete}>
            {deleteArmed
              ? `Delete ${selectedCount} selected ${selectedCount === 1 ? 'track' : 'tracks'}?`
              : PRO_COPY.libraryDelete}
          </button>
        </div>
      ) : null}
    </>
  );
}
