import type { CrateLibraryRow } from '../types/track.ts';

const FACTS = [
  ['Artist', 'artist'],
  ['Album', 'album'],
  ['Remix', 'remix'],
  ['Genre', 'genre'],
  ['BPM', 'bpm'],
  ['Key', 'key'],
] as const;

export function TrackDetail({ row, onClose }: { row: CrateLibraryRow; onClose: () => void }) {
  const title = row.fields.title.trim() || row.sourceName;
  const facts = FACTS.flatMap(([label, key]) => {
    const value = row.fields[key].trim();
    return value ? [{ label, value }] : [];
  });

  return (
    <aside className="lib-detail" aria-label={`Details for ${title}`}>
      <div className="lib-detail-bar">
        <p className="kicker">Track</p>
        <button type="button" className="lib-detail-close" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="lib-detail-cover">
        {row.coverUrl ? <img src={row.coverUrl} alt="" /> : <span className="lib-cover lib-cover-empty" aria-hidden="true" />}
      </div>
      <h2>{title}</h2>
      {facts.length > 0 ? (
        <dl className="lib-detail-facts">
          {facts.map((fact) => (
            <div key={fact.label}>
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="lib-detail-empty">No album, genre, or tempo on this track yet.</p>
      )}
      <p className="lib-detail-file">{row.filename || row.sourceName}</p>
    </aside>
  );
}
