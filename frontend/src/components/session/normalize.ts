/**
 * Normalizes whatever the data layer's session objects look like into the small shape the UI needs.
 * Keeping this in one file means a change in the useSession()/getSession() return shape is a one-file fix.
 */

export type AppRole = "admin" | "organizer" | "player";
export type SessionStatus = "loading" | "authenticated" | "unauthenticated";

export interface ViewerIdentity {
    wallet: string | null;
    displayName: string | null;
    balance: number | null;
    role: AppRole;
}

type Loose = Record<string, unknown> | null | undefined;

export function walletToString(value: unknown): string | null {
    if (!value) return null;
    if (typeof value === "string") return value;
    if (typeof value === "object") {
        const candidate = value as { toBase58?: () => string; address?: unknown };
        if (typeof candidate.toBase58 === "function") return candidate.toBase58();
        if (typeof candidate.address === "string") return candidate.address;
    }
    return null;
}

function asRecord(value: unknown): Loose {
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

export function normalizeRole(...sources: Loose[]): AppRole {
    for (const source of sources) {
        if (!source) continue;
        const role = source.role;
        if (role === "admin" || role === "organizer" || role === "player") return role;
        if (source.isAdmin === true) return "admin";
        if (source.isOrganizer === true || source.organizer === true) return "organizer";
    }
    return "player";
}

export function normalizeIdentity(raw: unknown): ViewerIdentity {
    const session = asRecord(raw);
    const user = asRecord(session?.user);
    const wallet =
        walletToString(session?.wallet) ??
        walletToString(user?.wallet) ??
        walletToString(user?.authority) ??
        walletToString(session?.address);
    const nameCandidate = user?.displayName ?? user?.name ?? session?.displayName;
    const balanceCandidate = user?.balance ?? session?.balance;
    return {
        wallet,
        displayName: typeof nameCandidate === "string" && nameCandidate.trim() ? nameCandidate : null,
        balance: typeof balanceCandidate === "number" && Number.isFinite(balanceCandidate) ? balanceCandidate : null,
        role: normalizeRole(user, session),
    };
}

export function normalizeStatus(rawStatus: unknown, wallet: string | null): SessionStatus {
    if (typeof rawStatus === "string") {
        const s = rawStatus.toLowerCase();
        if (s === "loading" || s === "connecting" || s === "initializing" || s === "pending") return "loading";
        if (s === "authenticated" || s === "signed-in" || s === "signedin" || s === "ready") {
            return wallet ? "authenticated" : "unauthenticated";
        }
        if (s === "unauthenticated" || s === "signed-out" || s === "anonymous") return "unauthenticated";
    }
    return wallet ? "authenticated" : "unauthenticated";
}

export function canOrganize(role: AppRole): boolean {
    return role === "admin" || role === "organizer";
}
