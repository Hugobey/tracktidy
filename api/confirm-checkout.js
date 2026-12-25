import { sessionGrantsPro, stripeKeyIsPublishable, usableStripeKey } from './stripe-paid.js';

const SESSIONS = 'https://api.stripe.com/v1/checkout/sessions';
const SESSION_ID = /^cs_[A-Za-z0-9_]{8,}$/;
const REFERENCE = /^tt_[a-z0-9]{16,64}$/;

function sessionEmail(session) {
  const details = session?.customer_details?.email;
  if (typeof details === 'string' && details.trim()) return details.trim();
  if (typeof session?.customer_email === 'string' && session.customer_email.trim()) return session.customer_email.trim();
  return '';
}

async function stripeGet(url, secret, fetchImpl) {
  const response = await fetchImpl(url, { headers: { Authorization: `Bearer ${secret}` } });
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error('stripe');
    error.status = response.status;
    throw error;
  }
  return json;
}

function paidBody(session) {
  return {
    pro: sessionGrantsPro(session),
    email: sessionEmail(session),
  };
}

/**
 * Confirms one Checkout Session, or the session stamped with this browser's reference.
 * A 100% promo code is complete and grants Pro. An open session does not.
 */
export async function handleConfirmCheckout({ sessionId, reference, secret, fetchImpl = fetch }) {
  const id = String(sessionId ?? '').trim().replace(/\.+$/, '');
  const ref = String(reference ?? '').trim();
  if (!id && !ref) return { status: 400, body: { pro: false, error: 'Missing checkout session.' } };
  if (id && !SESSION_ID.test(id)) return { status: 400, body: { pro: false, error: 'Missing checkout session.' } };
  if (ref && !REFERENCE.test(ref)) return { status: 400, body: { pro: false, error: 'Missing checkout session.' } };
  const key = usableStripeKey(secret);
  if (!key) {
    const error = stripeKeyIsPublishable(secret)
      ? 'The publishable key cannot confirm a payment. Use the secret key.'
      : 'Checkout is not connected on this build yet.';
    return { status: 503, body: { pro: false, error } };
  }
  try {
    if (id) {
      const session = await stripeGet(`${SESSIONS}/${encodeURIComponent(id)}`, key, fetchImpl);
      return { status: 200, body: paidBody(session) };
    }
    const listed = await stripeGet(`${SESSIONS}?limit=30`, key, fetchImpl);
    const rows = listed && Array.isArray(listed.data) ? listed.data : [];
    const match = rows.find((session) => session?.client_reference_id === ref && sessionGrantsPro(session));
    return { status: 200, body: match ? paidBody(match) : { pro: false, email: '' } };
  } catch {
    return { status: 502, body: { pro: false, error: 'Stripe could not be reached. Try again.' } };
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ pro: false, error: 'Use a GET request.' });
    return;
  }
  const result = await handleConfirmCheckout({
    sessionId: req.query?.session_id,
    reference: req.query?.reference,
    secret: process.env.STRIPE_SECRET_KEY,
  });
  res.setHeader('Cache-Control', 'no-store');
  res.status(result.status).json(result.body);
}
