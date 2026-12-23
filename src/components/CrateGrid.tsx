import { useCallback, useEffect, useRef, useState } from 'react';
import { applyTextCleanup, CRATE_LIMIT, crateTemplate, fieldChanged, tokensFromTemplate, type CrateToken } from '../lib/crate.ts';
import { onCrateFiles, takeCrateFiles } from '../lib/crate-files.ts';
import { openCrateZip, storedBlob } from '../lib/crate-zip.ts';
import { renderFilename } from '../lib/filename.ts';
import { writeTrack, type ArtworkWrite } from '../lib/id3.ts';
import { readTrack, rejectionForFile } from '../lib/metadata.ts';
import { maxFileBytes } from '../lib/mp3.ts';
import { CRATE_OPEN_KEY, PRO_COPY } from '../lib/pro.ts';
import type { FallbackPayload, TrackFields } from '../lib/types.ts';
import { usePro } from './pro-context.ts';

export type CrateLead = {
  name: string;
  file: File;
  original: TrackFields;
  fields: TrackFields;
  remixFrame: 'TIT3' | 'TPE4';
  fallback: FallbackPayload | null;
  artwork: 'keep' | 'remove' | ArtworkWrite;
};

type ExtraRow = {
  id: string;
  sourceName: string;
  file: File;
  original: TrackFields;
  fields: TrackFields;
  remixFrame: 'TIT3' | 'TPE4';
  fallback: FallbackPayload | null;
};

type Props = {
  lead: CrateLead;
  template: string;
  onLeadField: (key: keyof TrackFields, value: string) => void;
  onTemplate: (value: string) => void;
};

const COLUMNS = [
  ['title', 'Title'],
  ['artist', 'Artist'],
  ['bpm', 'BPM'],
  ['key', 'Key'],
  ['genre', 'Genre'],
] as const;

const TOKEN_LABEL: Record<CrateToken, string> = {
  artist: 'Artist',
  title: 'Title',
  bpm: 'BPM',
  key: 'Key',
};

async function rowsFromFiles(files: File[], room: number, report: (message: string) => void): Promise<ExtraRow[]> {
  const accepted = files.slice(0, Math.max(0, room));
  if (files.length > accepted.length) {
    report(`The crate holds ${CRATE_LIMIT} extra MP3s in this tab. The rest were not added.`);
  }
  const next: ExtraRow[] = [];
  for (const file of accepted) {
    if (file.size > maxFileBytes()) {
      report(`${file.name} is over 100 MB, so it was not added.`);
      continue;
    }
    try {
      const rejected = await rejectionForFile(file);
      if (rejected) {
        report(rejected);
        continue;
      }
      const parsed = await readTrack(file, { filename: file.name });
      if (parsed.coverUrl) URL.revokeObjectURL(parsed.coverUrl);
      next.push({
        id: crypto.randomUUID(),
        sourceName: file.name,
        file,
        original: parsed.fields,
        fields: { ...parsed.fields },
        remixFrame: parsed.remixFrame,
        fallback: parsed.fallback,
      });
    } catch {
      report(`${file.name} could not be read.`);
    }
  }
  return next;
}

export function CrateGrid({ lead, template, onLeadField, onTemplate }: Props) {
  const pro = usePro();
  const [open, setOpen] = useState(() => {
    try {
      return sessionStorage.getItem(CRATE_OPEN_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [rows, setRows] = useState<ExtraRow[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [bulkField, setBulkField] = useState<'genre' | 'album'>('genre');
  const [bulkValue, setBulkValue] = useState('');
  const [zipping, setZipping] = useState(false);
  const countRef = useRef(0);
  const addRef = useRef<(files: File[]) => Promise<void>>(async () => undefined);
  const tokens = tokensFromTemplate(template);

  const commitRows = useCallback((update: (current: ExtraRow[]) => ExtraRow[]) => {
    setRows((current) => {
      const next = update(current).slice(0, CRATE_LIMIT);
      countRef.current = next.length;
      return next;
    });
  }, []);
  const unlocked = pro.pro;

  useEffect(() => {
    if (!unlocked) return undefined;
    let cancelled = false;
    async function addFiles(files: File[]) {
      if (cancelled || files.length === 0) return;
      const next = await rowsFromFiles(files, CRATE_LIMIT - countRef.current, setNote);
      if (cancelled || next.length === 0) return;
      commitRows((current) => [...current, ...next]);
      setOpen(true);
    }
    addRef.current = addFiles;
    void addFiles(takeCrateFiles());
    const stop = onCrateFiles(() => {
      void addFiles(takeCrateFiles());
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [commitRows, unlocked]);

  function toggleToken(token: CrateToken) {
    onTemplate(crateTemplate({ ...tokens, [token]: !tokens[token] }));
  }

  function applyBulk() {
    onLeadField(bulkField, bulkValue);
    commitRows((current) => current.map((row) => ({ ...row, fields: { ...row.fields, [bulkField]: bulkValue } })));
  }

  function cleanup(mode: 'strip' | 'case') {
    const nextLead = applyTextCleanup(lead.fields, mode);
    for (const key of ['artist', 'title', 'album', 'genre'] as const) onLeadField(key, nextLead[key]);
    commitRows((current) => current.map((row) => ({ ...row, fields: applyTextCleanup(row.fields, mode) })));
  }

  async function downloadZip() {
    const leadName = renderFilename(template, lead.fields).file;
    const entries: { name: string; file: File; fields: TrackFields; original: TrackFields; remixFrame: ExtraRow['remixFrame']; fallback: ExtraRow['fallback']; artwork: CrateLead['artwork'] }[] = [];
    if (leadName && lead.file.size > 0) {
      entries.push({
        name: leadName,
        file: lead.file,
        fields: lead.fields,
        original: lead.original,
        remixFrame: lead.remixFrame,
        fallback: lead.fallback,
        artwork: lead.artwork,
      });
    }
    for (const row of rows) {
      const name = renderFilename(template, row.fields).file;
      if (!name || row.file.size === 0) continue;
      entries.push({
        name,
        file: row.file,
        fields: row.fields,
        original: row.original,
        remixFrame: row.remixFrame,
        fallback: row.fallback,
        artwork: 'keep',
      });
    }
    if (entries.length === 0) {
      setNote('Add a filename token before downloading.');
      return;
    }
    setZipping(true);
    try {
      const zip = openCrateZip();
      for (const entry of entries) {
        const written = writeTrack(await entry.file.arrayBuffer(), {
          fields: entry.fields,
          original: entry.original,
          remixFrame: entry.remixFrame,
          fallback: entry.fallback,
          artwork: entry.artwork,
        });
        await zip.add(entry.name, storedBlob(written.bytes));
      }
      const url = URL.createObjectURL(await zip.close());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'tracktidy-crate.zip';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } finally {
      setZipping(false);
    }
  }

  return (
    <section className="crate-band" aria-label="Crate view">
      <div className="crate-bar">
        <button
          className="btn btn-secondary"
          type="button"
          onClick={() => {
            if (!unlocked) {
              pro.openUpgrade();
              return;
            }
            if (open) {
              try {
                sessionStorage.removeItem(CRATE_OPEN_KEY);
              } catch {
                /* Hiding the grid still works for this view. */
              }
            }
            setOpen((value) => !value);
          }}
        >
          {open && unlocked ? PRO_COPY.hideCrate : PRO_COPY.crate}
        </button>
        <p>Edit tags across the open track and any extra MP3s, then download one ZIP.</p>
      </div>
      {open && unlocked ? (
        <div className="crate-panel">
          <div className="crate-tools">
            <label className="crate-bulk">
              <span>Set for all tracks</span>
              <select value={bulkField} onChange={(event) => setBulkField(event.target.value as 'genre' | 'album')}>
                <option value="genre">Genre</option>
                <option value="album">Album</option>
              </select>
              <input
                value={bulkValue}
                placeholder={bulkField === 'genre' ? 'House' : 'Album name'}
                onChange={(event) => setBulkValue(event.target.value)}
              />
              <button className="btn btn-secondary" type="button" onClick={applyBulk}>
                Apply
              </button>
            </label>
            <div className="crate-pills">
              <button className="crate-pill" type="button" onClick={() => cleanup('strip')}>
                {PRO_COPY.strip}
              </button>
              <button className="crate-pill" type="button" onClick={() => cleanup('case')}>
                {PRO_COPY.titleCase}
              </button>
            </div>
            <div className="crate-pills" aria-label="Filename tokens">
              {(['artist', 'title', 'bpm', 'key'] as const).map((token) => (
                <button
                  key={token}
                  className="crate-pill"
                  type="button"
                  aria-pressed={tokens[token]}
                  onClick={() => toggleToken(token)}
                >
                  {TOKEN_LABEL[token]}
                </button>
              ))}
            </div>
          </div>
          <div className="crate-scroll">
            <table className="crate-grid">
              <thead>
                <tr>
                  <th>Filename preview</th>
                  {COLUMNS.map(([, label]) => (
                    <th key={label}>{label}</th>
                  ))}
                  <th>
                    <span className="sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <CrateRowView
                  sourceName={lead.name}
                  preview={renderFilename(template, lead.fields).file || 'Filename needs a token'}
                  fields={lead.fields}
                  original={lead.original}
                  template={template}
                  onField={onLeadField}
                />
                {rows.map((row) => (
                  <CrateRowView
                    key={row.id}
                    sourceName={row.sourceName}
                    preview={renderFilename(template, row.fields).file || 'Filename needs a token'}
                    fields={row.fields}
                    original={row.original}
                    template={template}
                    onField={(key, value) =>
                      commitRows((current) =>
                        current.map((item) =>
                          item.id === row.id ? { ...item, fields: { ...item.fields, [key]: value } } : item,
                        ),
                      )
                    }
                    onRemove={() => commitRows((current) => current.filter((item) => item.id !== row.id))}
                  />
                ))}
              </tbody>
            </table>
          </div>
          <div className="crate-foot">
            <label className="btn btn-secondary crate-add">
              Add MP3s
              <input
                type="file"
                accept=".mp3,audio/mpeg"
                multiple
                onChange={(event) => {
                  const list = event.target.files;
                  if (!list || list.length === 0) return;
                  const files = [...list];
                  event.target.value = '';
                  void addRef.current(files);
                }}
              />
            </label>
            <button className="btn btn-primary" type="button" disabled={zipping} onClick={() => void downloadZip()}>
              {zipping ? 'Preparing…' : PRO_COPY.downloadZip}
            </button>
          </div>
          {note ? <p className="pro-note">{note}</p> : null}
          <p className="hint">Files stay in this browser. Nothing is uploaded.</p>
        </div>
      ) : null}
    </section>
  );
}

function CrateRowView({
  sourceName,
  preview,
  fields,
  original,
  template,
  onField,
  onRemove,
}: {
  sourceName: string;
  preview: string;
  fields: TrackFields;
  original: TrackFields;
  template: string;
  onField: (key: keyof TrackFields, value: string) => void;
  onRemove?: () => void;
}) {
  const nameChanged = preview !== (renderFilename(template, original).file || 'Filename needs a token');
  return (
    <tr>
      <td className={nameChanged ? 'crate-dirty' : undefined}>
        <span className="crate-file">{preview}</span>
        <span className="crate-source">{sourceName}</span>
      </td>
      {COLUMNS.map(([key]) => (
        <td key={key} className={fieldChanged(fields, original, key) ? 'crate-dirty' : undefined}>
          <input aria-label={`${key} for ${sourceName}`} value={fields[key]} onChange={(event) => onField(key, event.target.value)} />
        </td>
      ))}
      <td>
        {onRemove ? (
          <button className="btn btn-quiet" type="button" onClick={onRemove}>
            Remove
          </button>
        ) : null}
      </td>
    </tr>
  );
}
