export function localCheckoutOrigin(value: unknown): string | null;

export function proSuccessUrl(origin: unknown): string | null;

export function createLocalCheckout(input: {
  secret: string | undefined;
  origin: unknown;
  email?: unknown;
  paymentLinkUrl?: unknown;
  fetchImpl?: typeof fetch;
}): Promise<{ status: number; body: { url?: string; error?: string } }>;
