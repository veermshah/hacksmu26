/**
 * Claiming the one-time signup grant (register_user) right after sign-in, so a new player
 * sees real credits before their first trade. The first buy still prepends register_user
 * when a wallet is somehow unregistered (src/actions/tx-actions.ts), so this is the main
 * path, not the only one.
 */

export type RegisterBuildResult =
  | { ok: true; transaction: string; sponsored: boolean }
  | { ok: false; error: string; reason?: "already-registered" | "not-configured" };

export type GrantClaimResult =
  | { status: "registered"; signature: string }
  | { status: "already-registered" }
  /** requireSponsored was set and the server has no fee payer: nothing was sent. */
  | { status: "not-sponsored" };

export interface ClaimSignupGrantDeps {
  /** buildRegisterTransaction (server action). */
  build: () => Promise<RegisterBuildResult>;
  /** Signs with the session wallet and sends (gasless through /api/tx/sponsor when sponsored). */
  send: (built: { transaction: string; sponsored: boolean }) => Promise<string>;
  /** Background claims must not ask the wallet to pay fees. */
  requireSponsored?: boolean;
  /** Recognizes a send that failed because the user account already exists (another tab won). */
  isAlreadyRegisteredError?: (error: unknown) => boolean;
}

export async function claimSignupGrant(deps: ClaimSignupGrantDeps): Promise<GrantClaimResult> {
  const built = await deps.build();
  if (!built.ok) {
    if (built.reason === "already-registered") return { status: "already-registered" };
    throw new Error(built.error);
  }
  if (deps.requireSponsored && !built.sponsored) return { status: "not-sponsored" };
  try {
    return { status: "registered", signature: await deps.send(built) };
  } catch (error) {
    if (deps.isAlreadyRegisteredError?.(error)) return { status: "already-registered" };
    throw error;
  }
}

/** Simulation logs of a register_user whose UserAccount PDA already exists. */
export function looksAlreadyRegistered(error: unknown): boolean {
  const details = (error as { details?: { logs?: unknown } } | null)?.details;
  const logs = Array.isArray(details?.logs) ? details.logs : [];
  return logs.some((line) => typeof line === "string" && /already in use/i.test(line));
}

/** At most one in-flight run per key (a wallet): concurrent callers share it. */
export function onePerKey<T>() {
  const inFlight = new Map<string, Promise<T>>();
  return (key: string, fn: () => Promise<T>): Promise<T> => {
    const existing = inFlight.get(key);
    if (existing) return existing;
    const run = fn().finally(() => inFlight.delete(key));
    inFlight.set(key, run);
    return run;
  };
}
