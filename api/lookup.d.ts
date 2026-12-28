export function bindLookupGate(gate: unknown): void;

export function resetLookupForTests(): void;

export function handleLookup(
  artistRaw: unknown,
  titleRaw: unknown,
  options?: {
    skipDiscogs?: boolean;
    genre?: string;
    token?: string;
    fetchImpl?: typeof fetch;
  },
): Promise<{ status: number; body: Record<string, unknown> }>;

export function handleLookupStats(): Promise<{ status: number; body: Record<string, unknown> }>;

export function lookupGateForTests(): {
  acquire(provider: string): Promise<{ ok: boolean; waitMs: number; held: boolean }>;
  hold(provider: string, waitMs: number): Promise<void>;
  note(event: string, amount?: number): Promise<void>;
  stats(): Promise<Record<string, number>>;
  reset(): void;
};

export function lookupStatsHandler(req: { method?: string }, res: {
  status(code: number): { json(body: unknown): void };
  setHeader(name: string, value: string): void;
}): Promise<void>;
