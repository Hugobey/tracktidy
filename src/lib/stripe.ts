/** Hosted Stripe Payment Link. The secret key never belongs in this file. */
export function stripePaymentUrl(email: string, raw = process.env.NEXT_PUBLIC_STRIPE_PAYMENT_LINK): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:') return null;
    url.searchParams.set('prefilled_email', email.trim());
    return url.toString();
  } catch {
    return null;
  }
}

export function stripeCheckoutConfigured(raw = process.env.NEXT_PUBLIC_STRIPE_PAYMENT_LINK): boolean {
  return stripePaymentUrl('dj@example.com', raw) !== null;
}

/** Adds this browser's stamp to a Payment Link. Checkout Sessions keep their own return URL. */
export function withClientReference(raw: string, reference: string): string {
  if (!/^tt_[a-z0-9]{16,64}$/.test(reference)) return raw;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.hostname !== 'buy.stripe.com') return raw;
    url.searchParams.set('client_reference_id', reference);
    return url.toString();
  } catch {
    return raw;
  }
}

/** A Stripe-hosted checkout URL. Anything else is ignored. */
export function stripeHostedUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:') return null;
    if (url.hostname !== 'checkout.stripe.com' && url.hostname !== 'buy.stripe.com') return null;
    return url.toString();
  } catch {
    return null;
  }
}
