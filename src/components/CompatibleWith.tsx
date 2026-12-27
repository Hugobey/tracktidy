function Disc() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8.25" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="2.1" fill="currentColor" />
    </svg>
  );
}

function Bars() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 15.5v-3M9 17V8M14 17V6.5M19 15.5v-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function Deck() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3.5" y="6.5" width="17" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M7 12h4M14.5 10.5v3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function PlayMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10 8.8v6.4L16 12Z" fill="currentColor" />
    </svg>
  );
}

const MARKS = [
  { name: 'Rekordbox', className: 'mark-rekordbox', icon: Disc, word: 'rekordbox' },
  { name: 'Serato', className: 'mark-serato', icon: Bars, word: 'Serato' },
  { name: 'Traktor', className: 'mark-traktor', icon: Deck, word: 'TRAKTOR' },
  { name: 'VirtualDJ', className: 'mark-vdj', icon: PlayMark, word: 'VirtualDJ' },
] as const;

export function CompatibleWith() {
  return (
    <div className="compat">
      <p>Compatible with</p>
      <ul>
        {MARKS.map((mark) => (
          <li key={mark.name}>
            <mark.icon />
            <span className={mark.className}>{mark.word}</span>
          </li>
        ))}
      </ul>
      <p className="compat-note">Import the cleaned MP3 the same way you import any other track.</p>
    </div>
  );
}
