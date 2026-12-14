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
  return `${base}/pro?pro_success=true`;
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
    body: body ? body.toString() : undefined,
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
export async function createLocalCheckout({ secret, origin, email, paymentLinkUrl, fetchImpl = fetch }) {
  if (typeof secret !== 'string' || !secret.startsWith('sk_')) {
    return { status: 503, body: { error: 'Checkout is not connected on this build yet.' } };
  }
  const success = proSuccessUrl(origin);
  const base = localCheckoutOrigin(origin);
  if (!success || !base) return { status: 400, body: { error: 'Local checkout only returns to localhost.' } };
  try {
    const links = await stripeRequest(secret, `${LINKS}?active=true&limit=20`, null, fetchImpl);
    const hint = paymentLinkHint(paymentLinkUrl);
    const list = Array.isArray(links?.data) ? links.data : [];
    const match = list.find((link) => hint && link?.url === hint) ?? list[0];
    if (!match?.id) return { status: 503, body: { error: 'No Stripe payment link is available.' } };
    const items = await stripeRequest(secret, `${LINKS}/${match.id}/line_items?limit=5`, null, fetchImpl);
    const price = items?.data?.[0]?.price?.id;
    if (typeof price !== 'string' || !price) return { status: 503, body: { error: 'The Stripe payment link has no price.' } };
    const form = new URLSearchParams();
    form.set('mode', 'payment');
    form.set('line_items[0][price]', price);
    form.set('line_items[0][quantity]', '1');
    form.set('success_url', success);
    form.set('cancel_url', `${base}/pro`);
    const trimmed = typeof email === 'string' ? email.trim() : '';
    if (trimmed) form.set('customer_email', trimmed);
    const session = await stripeRequest(secret, SESSIONS, form, fetchImpl);
    if (typeof session?.url !== 'string' || !session.url.startsWith('https://')) {
      return { status: 502, body: { error: 'Stripe did not return a checkout link.' } };
    }
    return { status: 200, body: { url: session.url } };
  } catch (error) {
    const message = error instanceof Error && error.message.trim() ? error.message.trim() : 'Stripe could not be reached. Try again.';
    return { status: 502, body: { error: message } };
  }
}
