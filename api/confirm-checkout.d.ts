export function handleConfirmCheckout(input: {
  sessionId?: unknown;
  reference?: unknown;
  secret?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ status: number; body: { pro: boolean; email?: string; error?: string } }>;
