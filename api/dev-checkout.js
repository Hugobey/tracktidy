import { usableStripeKey } from './stripe-paid.js';

const LINKS = 'https://api.stripe.com/v1/payment_links';
const SESSIONS = 'https://api.stripe.com/v1/checkout/sessions';

/** Local demo only. Production checkout keeps the Payment Link configured in Stripe. */
export function localCheckoutOrigin(value) {
  try {
    const url = new URL(String(value ?? '').trim());
    if (url.protocol !== 'http:') return null;
    if (url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function proSuccessUrl(origin) {
  const base = localCheckoutOrigin(origin);
  if (!base) return null;
  return `${base}/pro?session_id={CHECKOUT_SESSION_ID}`;
}

/** Stripe replaces the placeholder only when the braces stay literal. */
export function stripeFormBody(fields) {
  return fields
    .map(([key, value]) => {
      const encoded = encodeURIComponent(value);
      if (key !== 'success_url' || !value.includes('{CHECKOUT_SESSION_ID}')) {
        return `${encodeURIComponent(key)}=${encoded}`;
      }
      const [head, tail = ''] = value.split('{CHECKOUT_SESSION_ID}');
      return `${encodeURIComponent(key)}=${encodeURIComponent(head)}{CHECKOUT_SESSION_ID}${encodeURIComponent(tail)}`;
    })
    .join('&');
}

function paymentLinkHint(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.hostname !== 'buy.stripe.com') return '';
    return `${url.origin}${url.pathname}`;
  } catch {
    return '';
  }
}

async function stripeRequest(secret, url, body, fetchImpl) {
  const response = await fetchImpl(url, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${secret}`,
      ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
    },
    body: body ? (typeof body === 'string' ? body : body.toString()) : undefined,
  });
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    const message = json && typeof json === 'object' && json.error && typeof json.error.message === 'string'
      ? json.error.message
      : 'Stripe could not start checkout.';
    throw new Error(message);
  }
  return json;
}

/**
 * Opens a one-off Checkout Session for the same price as the test Payment Link.
 * The session returns to this machine's crate. It does not change the Payment Link.
 */
export async function createLocalCheckout({ secret, origin, email, paymentLinkUrl, reference, fetchImpl = fetch }) {
  const key = usableStripeKey(secret);
  if (!key) {
    return { status: 503, body: { error: 'Checkout is not connected on this build yet.' } };
  }
  const success = proSuccessUrl(origin);
  const base = localCheckoutOrigin(origin);
  if (!success || !base) return { status: 400, body: { error: 'Local checkout only returns to localhost.' } };
  try {
    const links = await stripeRequest(key, `${LINKS}?active=true&limit=20`, null, fetchImpl);
    const hint = paymentLinkHint(paymentLinkUrl);
    const list = Array.isArray(links?.data) ? links.data : [];
    const match = list.find((link) => hint && link?.url === hint) ?? list[0];
    if (!match?.id) return { status: 503, body: { error: 'No Stripe payment link is available.' } };
    const items = await stripeRequest(key, `${LINKS}/${match.id}/line_items?limit=5`, null, fetchImpl);
    const price = items?.data?.[0]?.price?.id;
    if (typeof price !== 'string' || !price) return { status: 503, body: { error: 'The Stripe payment link has no price.' } };
    const fields = [
      ['mode', 'payment'],
      ['line_items[0][price]', price],
      ['line_items[0][quantity]', '1'],
      ['success_url', success],
      ['cancel_url', `${base}/pro`],
      ['allow_promotion_codes', 'true'],
    ];
    const trimmed = typeof email === 'string' ? email.trim() : '';
    if (trimmed) fields.push(['customer_email', trimmed]);
    const ref = typeof reference === 'string' ? reference.trim() : '';
    if (/^tt_[a-z0-9]{16,64}$/.test(ref)) fields.push(['client_reference_id', ref]);
    const session = await stripeRequest(key, SESSIONS, stripeFormBody(fields), fetchImpl);
    if (typeof session?.url !== 'string' || !session.url.startsWith('https://')) {
      return { status: 502, body: { error: 'Stripe did not return a checkout link.' } };
    }
    return { status: 200, body: { url: session.url } };
  } catch (error) {
    const message = error instanceof Error && error.message.trim() ? error.message.trim() : 'Stripe could not be reached. Try again.';
    return { status: 502, body: { error: message } };
  }
}
