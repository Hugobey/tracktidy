import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CoverImage, CoverPlaceholder } from './CoverPlaceholder.tsx';
import { GenreSelector } from './GenreSelector.tsx';
import {
  libraryFieldsDiffer,
  visibleLibraryStatus,
  type LibraryMark,
  type ReviewField,
  type RowAttention,
  type WaveBand,
} from '../lib/library-clean.ts';
import { isPreviewPlaying, subscribePreview, togglePreview } from '../lib/preview-audio.ts';
import { PRO_COPY } from '../lib/pro.ts';
import type { CrateLibraryRow } from '../types/track.ts';
import type { TrackFields } from '../lib/types.ts';

const MARK_LABEL: Record<LibraryMark, string> = {
  cleaned: PRO_COPY.libraryCleaned,
  review: PRO_COPY.libraryReview,
  edited: PRO_COPY.libraryEdited,
  pending: PRO_COPY.libraryChecking,
};

const WAVE_W = 148;
const WAVE_H = 28;

export function SelectBox({
  checked,
  partial,
  label,
  onChange,
}: {
  checked: boolean;
  partial?: boolean;
  label: string;
  onChange: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = Boolean(partial) && !checked;
  }, [checked, partial]);
  return <input ref={ref} className="lib-check" type="checkbox" aria-label={label} checked={checked} onChange={onChange} />;
}

function StatusMark({
  status,
  analysing,
  failed,
  label,
}: {
  status: LibraryMark;
  analysing: boolean;
  failed?: boolean;
  label?: string;
}) {
  if (failed) {
    return (
      <span className="lib-mark lib-mark-failed" role="img" aria-label={PRO_COPY.libraryFailed} title={PRO_COPY.libraryFailed}>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      </span>
    );
  }
  if (analysing) {
    const name = label || PRO_COPY.libraryChecking;
    return (
      <span className="lib-mark lib-mark-pending" role="img" aria-label={name} title={name}>
        <svg className="lib-spin" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="20 12" strokeLinecap="round" />
        </svg>
      </span>
    );
  }
  return (
    <span
      className={`lib-mark lib-mark-${status} lib-mark-pop`}
      role="img"
      aria-label={MARK_LABEL[status]}
      title={status === 'cleaned' ? PRO_COPY.libraryCleanedHint : status === 'edited' ? PRO_COPY.libraryEditedHint : MARK_LABEL[status]}
    >
      {status === 'cleaned' ? (
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3.5 8.4 6.4 11.3 12.5 4.7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <span className="lib-dot" />
      )}
    </span>
  );
}

function TextCell({
  value,
  empty,
  label,
  className,
  onSave,
}: {
  value: string;
  empty: string;
  label: string;
  className: string;
  onSave: (value: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const skip = useRef(false);
  const draftRef = useRef(draft);
  const editingRef = useRef(editing);
  const onSaveRef = useRef(onSave);
  useEffect(() => {
    draftRef.current = draft;
    editingRef.current = editing;
    onSaveRef.current = onSave;
  });
  useEffect(() => {
    return () => {
      if (!editingRef.current || skip.current) return;
      onSaveRef.current(draftRef.current);
    };
  }, []);
  if (!editing) {
    return (
      <button
        type="button"
        className={value.trim() ? `lib-cell ${className}` : `lib-cell lib-cell-empty ${className}`}
        aria-label={label}
        title={value.trim() || undefined}
        onClick={() => {
          setDraft(value);
          setEditing(true);
        }}
      >
        {value.trim() || empty}
      </button>
    );
  }
  return (
    <input
      className="lib-edit"
      aria-label={label}
      value={draft}
      autoFocus
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (skip.current) {
          skip.current = false;
          setEditing(false);
          return;
        }
        onSave(draft);
        setEditing(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          skip.current = true;
          setDraft(value);
          event.currentTarget.blur();
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
    />
  );
}

function FrequencyWave({ bands }: { bands: WaveBand[] | null }) {
  const ready = Boolean(bands && bands.length > 0);
  const bars = bands && bands.length > 0 ? bands : Array.from({ length: 48 }, () => ({ low: 0.08, mid: 0.05, high: 0.03 }));
  const gap = 1.15;
  const barWidth = (WAVE_W - gap * (bars.length - 1)) / bars.length;
  return (
    <span className={ready ? 'lib-wave' : 'lib-wave lib-wave-wait'} aria-hidden="true">
      <svg viewBox={`0 0 ${WAVE_W} ${WAVE_H}`} width={WAVE_W} height={WAVE_H}>
        {bars.map((band, index) => {
          const sum = band.low + band.mid + band.high;
          const total = Math.max(2, (ready ? sum : 0.22) * (WAVE_H - 2));
          const share = sum > 0 ? sum : 1;
          const lowH = (band.low / share) * total;
          const midH = (band.mid / share) * total;
          const highH = (band.high / share) * total;
          const x = index * (barWidth + gap);
          const y = (WAVE_H - total) / 2;
          return (
            <g key={index}>
              <rect className="lib-wave-low" x={x} y={y} width={barWidth} height={Math.max(lowH, 0.8)} rx="0.5" />
              <rect className="lib-wave-mid" x={x} y={y + lowH} width={barWidth} height={Math.max(midH, 0.6)} rx="0.5" />
              <rect className="lib-wave-high" x={x} y={y + lowH + midH} width={barWidth} height={Math.max(highH, 0.5)} rx="0.5" />
            </g>
          );
        })}
      </svg>
    </span>
  );
}

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  );
}

function usePreviewPlaying(id: string): boolean {
  const [playing, setPlaying] = useState(() => isPreviewPlaying(id));
  useEffect(() => subscribePreview(() => setPlaying(isPreviewPlaying(id))), [id]);
  return playing;
}

function PreviewButton({ id, file, label, playing }: { id: string; file: File | null; label: string; playing: boolean }) {
  const ready = Boolean(file && file.size > 0);
  const name = playing ? PRO_COPY.libraryPause : PRO_COPY.libraryPlay;
  return (
    <button
      type="button"
      className={playing ? 'lib-preview lib-preview-on' : 'lib-preview'}
      aria-label={`${name}, ${label}`}
      aria-pressed={playing}
      title={ready ? name : PRO_COPY.libraryPreviewWait}
      disabled={!ready}
      onClick={() => {
        if (file && file.size > 0) togglePreview(id, file);
      }}
    >
      <svg className={playing ? 'lib-preview-pause' : 'lib-preview-play'} viewBox="0 0 12 12" aria-hidden="true">
        {playing ? <path d="M2.2 1.6h2.4v8.8H2.2zM7.4 1.6h2.4v8.8H7.4z" /> : <path d="M3.1 1.7v8.6L10.2 6 3.1 1.7z" />}
      </svg>
    </button>
  );
}

function CoverThumb({ url }: { url: string | null }) {
  return <CoverImage url={url} className="lib-cover" alt="" />;
}

function RemoveControl({ onRemove }: { onRemove: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);
  if (!confirming) {
    return (
      <button
        className="lib-action"
        type="button"
        aria-label="Remove track"
        onClick={() => {
          setConfirming(true);
          timer.current = window.setTimeout(() => setConfirming(false), 3000);
        }}
      >
        <Icon>
          <path d="M3 6h18" />
          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
          <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
          <path d="M10 11v6" />
          <path d="M14 11v6" />
        </Icon>
      </button>
    );
  }
  return (
    <button
      className="lib-action lib-action-confirm"
      type="button"
      onClick={() => {
        if (timer.current !== null) window.clearTimeout(timer.current);
        onRemove();
      }}
    >
      {PRO_COPY.libraryConfirm}
    </button>
  );
}

function StopControl({ onStop }: { onStop: () => void }) {
  return (
    <button className="lib-action lib-action-stop" type="button" aria-label={PRO_COPY.libraryStop} onClick={onStop}>
      <Icon>
        <rect x="7" y="7" width="10" height="10" rx="1.5" />
      </Icon>
    </button>
  );
}

function rowClass(row: CrateLibraryRow, status?: LibraryMark, duplicate = false): string {
  const names = ['lib-row', row.skeleton ? 'lib-row-skeleton lib-row-enter' : 'lib-row-live'];
  if (row.failed) names.push('lib-row-failed');
  else if (status === 'review') names.push('lib-row-review');
  else if (duplicate) names.push('lib-row-duplicate');
  if (row.scanning) names.push('lib-row-scan');
  return names.join(' ');
}

export function CrateRow({
  row,
  selected,
  onToggle,
  onField,
  onRemove,
  onReset,
  onEdit,
  onStop,
  onRetry,
  attention,
  reviewFields,
  duplicate = false,
}: {
  row: CrateLibraryRow;
  selected: boolean;
  onToggle: () => void;
  onField: (key: keyof TrackFields, value: string) => void;
  onRemove: () => void;
  onReset: () => void;
  onEdit: () => void;
  onStop: () => void;
  onRetry?: () => void;
  attention?: RowAttention;
  reviewFields?: readonly ReviewField[];
  duplicate?: boolean;
}) {
  const playing = usePreviewPlaying(row.id);
  if (row.skeleton) {
    return (
      <div
        className={rowClass(row)}
        role="row"
        data-track={row.id}
        data-scanning={row.scanning ? 'true' : 'false'}
        style={{ animationDelay: `${row.enterDelay}ms` }}
      >
        <span role="cell">
          <SelectBox checked={selected} label={`Select ${row.sourceName}`} onChange={onToggle} />
        </span>
        <span role="cell" className="lib-status">
          <StatusMark status="pending" analysing failed={row.failed} />
          {row.scanning ? <span className="sr-only">{`Reading ${row.sourceName}`}</span> : null}
        </span>
        <span role="cell" className="lib-track">
          <CoverPlaceholder className="lib-cover lib-skel-cover" />
          <span className="lib-skel lib-skel-title" />
          <span className="lib-source">{row.sourceName}</span>
        </span>
        <span role="cell">
          <span className="lib-skel lib-skel-field" />
        </span>
        <span role="cell">
          <span className="lib-skel lib-skel-field" />
        </span>
        <span role="cell">
          <span className="lib-skel lib-skel-wave" />
        </span>
        <span role="cell">
          <span className="lib-skel lib-skel-chip" />
        </span>
        <span role="cell">
          <span className="lib-skel lib-skel-chip" />
        </span>
        <span role="cell">
          <span className="lib-skel lib-skel-chip lib-skel-wide" />
        </span>
        <span role="cell">
          <span className="lib-skel lib-skel-file" />
          <span className="lib-skel lib-skel-file lib-skel-file-short" />
        </span>
        <span role="cell" className="lib-actions">
          <StopControl onStop={onStop} />
        </span>
      </div>
    );
  }

  const status = visibleLibraryStatus(row, reviewFields);
  const dirty = libraryFieldsDiffer(row.fields, row.cleaned);
  const spinning = attention === 'checking' || attention === 'retrying' || (row.analysing && !row.failed);
  const progressWord = attention === 'retrying' ? PRO_COPY.libraryRetrying : spinning ? PRO_COPY.libraryChecking : null;
  const showFailed = row.failed && !spinning;
  return (
    <div
      className={`${rowClass(row, status, duplicate)}${playing ? ' lib-row-playing' : ''}`}
      data-duplicate={duplicate ? 'true' : 'false'}
      role="row"
      data-track={row.id}
      data-status={status}
      data-scanning={row.scanning ? 'true' : 'false'}
      data-failed={showFailed ? 'true' : 'false'}
      data-attention={attention ?? 'idle'}
      title={showFailed ? PRO_COPY.libraryFailed : undefined}
      onClick={(event) => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        if (target.closest('button, input, a, textarea, label')) return;
        onEdit();
      }}
    >
      <span role="cell" className="lib-morph">
        <SelectBox checked={selected} label={`Select ${row.fields.title || row.sourceName}`} onChange={onToggle} />
      </span>
      <span role="cell" className="lib-status">
        <StatusMark
          key={showFailed ? 'failed' : spinning ? 'busy' : status}
          status={status}
          analysing={spinning}
          failed={showFailed}
          label={progressWord ?? undefined}
        />
        {progressWord ? (
          <span className={attention === 'retrying' ? 'lib-status-word lib-status-retry' : 'lib-status-word lib-status-checking'}>
            {progressWord}
          </span>
        ) : null}
        {status === 'review' && !showFailed && !attention ? <span className="lib-review-tag">Review</span> : null}
        {status === 'cleaned' && !showFailed && !attention ? (
          <span className="lib-status-word lib-status-cleaned" title={PRO_COPY.libraryCleanedHint}>
            {PRO_COPY.libraryCleaned}
          </span>
        ) : null}
        {status === 'edited' && !showFailed && !attention ? (
          <span className="lib-status-word lib-status-edited" title={PRO_COPY.libraryEditedHint}>
            {PRO_COPY.libraryEdited}
          </span>
        ) : null}
        {duplicate && !showFailed && !attention ? <span className="lib-duplicate-tag">Duplicate</span> : null}
        {row.scanning ? <span className="sr-only">{`Reading ${row.sourceName}`}</span> : null}
      </span>
      <span role="cell" className="lib-track lib-morph">
        <span className="lib-cover-wrap">
          <CoverThumb url={row.coverUrl} />
          <PreviewButton id={row.id} file={row.file} label={row.fields.title.trim() || row.sourceName} playing={playing} />
        </span>
        <TextCell
          value={row.fields.title}
          empty="Add title"
          label={`Title for ${row.sourceName}`}
          className="lib-title"
          onSave={(value) => onField('title', value)}
        />
        <span className="lib-source">{row.sourceName}</span>
      </span>
      <span role="cell" className="lib-morph">
        <TextCell
          value={row.fields.artist}
          empty="Add artist"
          label={`Artist for ${row.sourceName}`}
          className="lib-artist"
          onSave={(value) => onField('artist', value)}
        />
      </span>
      <span role="cell" className="lib-morph">
        <TextCell
          value={row.fields.album}
          empty="Add album"
          label={`Album for ${row.sourceName}`}
          className="lib-album"
          onSave={(value) => onField('album', value)}
        />
      </span>
      <span role="cell" className="lib-morph">
        <FrequencyWave bands={row.bands} />
      </span>
      <span role="cell" className="lib-morph">
        <TextCell
          value={row.fields.bpm}
          empty="Add"
          label={`BPM for ${row.sourceName}`}
          className="lib-bpm"
          onSave={(value) => onField('bpm', value)}
        />
      </span>
      <span role="cell" className="lib-morph">
        <TextCell
          value={row.fields.key}
          empty="Add"
          label={`Key for ${row.sourceName}`}
          className="lib-key"
          onSave={(value) => onField('key', value)}
        />
      </span>
      <span role="cell" className="lib-genre-cell lib-morph">
        <GenreSelector
          value={row.fields.genre}
          label={`Genre for ${row.sourceName}`}
          variant="cell"
          emptyLabel={PRO_COPY.libraryAddGenre}
          onChange={(value) => onField('genre', value)}
        />
      </span>
      <span role="cell" className="lib-output lib-morph" title={row.filename}>
        {row.filename || 'Filename needs a token'}
      </span>
      <span role="cell" className="lib-actions lib-morph">
        {attention === 'paused' && onRetry ? (
          <button
            className="lib-action lib-action-retry"
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onRetry();
            }}
          >
            {PRO_COPY.libraryRetry}
          </button>
        ) : null}
        {row.scanning || row.analysing ? <StopControl onStop={onStop} /> : null}
        {dirty ? (
          <button className="lib-action lib-action-reset" type="button" aria-label="Reset track" onClick={onReset}>
            <Icon>
              <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
            </Icon>
          </button>
        ) : null}
        <button className="lib-action" type="button" aria-label="Edit Details" onClick={onEdit}>
          <Icon>
            <path d="M21 4h-7" />
            <path d="M10 4H3" />
            <path d="M21 12h-9" />
            <path d="M8 12H3" />
            <path d="M21 20h-5" />
            <path d="M12 20H3" />
            <path d="M14 2v4" />
            <path d="M8 10v4" />
            <path d="M16 18v4" />
          </Icon>
        </button>
        <RemoveControl onRemove={onRemove} />
      </span>
    </div>
  );
}
