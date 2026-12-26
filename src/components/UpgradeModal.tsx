import { useEffect, useId, useState } from 'react';
import { armCheckoutReturn, PRO_COPY } from '../lib/pro.ts';
import { withClientReference } from '../lib/stripe.ts';
import { usePro } from './pro-context.ts';

const PAYMENT_LINK = 'https://buy.stripe.com/3cIeVe5qMcvU0xG0yJ1RC02';

function validEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

const PERKS = [
  PRO_COPY.perkUploads,
  PRO_COPY.perkZip,
  PRO_COPY.perkDetect,
  PRO_COPY.perkSort,
  PRO_COPY.perkDj,
] as const;

function CheckIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M3.5 8.4 6.4 11.3 12.5 4.7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function UpgradeModal() {
  const pro = usePro();
  const titleId = useId();
  const reasonId = useId();
  const [restoreEmail, setRestoreEmail] = useState(pro.email);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const closeUpgrade = pro.closeUpgrade;
  const savedEmail = pro.email;
  const [seenOpen, setSeenOpen] = useState(false);

  if (pro.modalOpen && !seenOpen) {
    setSeenOpen(true);
    setRestoreEmail(savedEmail);
    setNote(null);
    setBusy(false);
  } else if (!pro.modalOpen && seenOpen) {
    setSeenOpen(false);
  }

  useEffect(() => {
    if (!pro.modalOpen) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      closeUpgrade();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeUpgrade, pro.modalOpen]);

  if (!pro.modalOpen) return null;

  function pay() {
    window.location.assign(withClientReference(PAYMENT_LINK, armCheckoutReturn()));
  }

  return (
    <div className="pro-layer" role="presentation" onMouseDown={pro.closeUpgrade}>
      <div
        className="pro-modal pro-upgrade"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={pro.upgradeNote ? reasonId : undefined}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <p className="pro-kicker" id={titleId}>Track Tidy Pro</p>
        {pro.upgradeNote ? (
          <p className="pro-reason" id={reasonId}>
            {pro.upgradeNote}
          </p>
        ) : null}

        <div className="pro-price" aria-label={`${PRO_COPY.price} ${PRO_COPY.priceTerm}`}>
          <span className="pro-price-amount">{PRO_COPY.price}</span>
          <span className="pro-price-term">{PRO_COPY.priceTerm}</span>
        </div>

        <ul className="pro-perks">
          {PERKS.map((perk) => (
            <li key={perk}>
              <CheckIcon />
              <span>{perk}</span>
            </li>
          ))}
        </ul>

        <button className="btn pro-signup" type="button" onClick={pay}>
          {PRO_COPY.signup}
        </button>

        <form
          className="pro-form pro-restore"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy) return;
            setBusy(true);
            setNote(null);
            const next = restoreEmail.trim();
            if (!validEmail(next)) {
              setNote('Enter a valid email address.');
              setBusy(false);
              return;
            }
            void pro.restore(next).then((error) => {
              setBusy(false);
              setNote(error);
              if (!error) pro.closeUpgrade();
            });
          }}
        >
          <label className="pro-field">
            <span>{PRO_COPY.restoreLabel}</span>
            <input
              type="email"
              name="restore-email"
              autoComplete="email"
              placeholder={PRO_COPY.emailPlaceholder}
              value={restoreEmail}
              onChange={(event) => setRestoreEmail(event.target.value)}
            />
          </label>
          <button
            className="btn btn-secondary"
            type="submit"
            disabled={busy || !validEmail(restoreEmail)}
          >
            {busy ? 'Checking…' : PRO_COPY.restoreAction}
          </button>
        </form>

        {note ? <p className="pro-note">{note}</p> : null}

        {/* {!pro.checkoutReady ? (
          <p className="pro-note">Checkout is not connected on this build yet.</p>
        ) : null} */}

        <div className="pro-footer-actions">
          <button className="btn btn-quiet pro-close" type="button" onClick={pro.closeUpgrade}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}