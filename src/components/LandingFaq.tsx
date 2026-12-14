import { useState } from 'react';
import { trackEvent } from '../lib/analytics.ts';
import { LANDING_FAQ } from '../lib/landing-faq.ts';

export function LandingFaq() {
  const [open, setOpen] = useState<number | null>(null);

  return (
    <div className="faq-list">
      {LANDING_FAQ.map((item, index) => {
        const expanded = open === index;
        const panelId = `faq-panel-${index}`;
        return (
          <div className={expanded ? 'faq-item open' : 'faq-item'} key={item.q}>
            <h3>
              <button
                type="button"
                id={`faq-q-${index}`}
                aria-expanded={expanded}
                aria-controls={panelId}
                onClick={() => {
                  if (!expanded) trackEvent('faq_question_opened');
                  setOpen(expanded ? null : index);
                }}
              >
                <span>{item.q}</span>
                <span className="faq-mark" aria-hidden="true" />
              </button>
            </h3>
            <div className="faq-panel" id={panelId} role="region" aria-labelledby={`faq-q-${index}`} aria-hidden={expanded ? undefined : true}>
              <div className="faq-panel-inner">
                <p>{item.a}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
