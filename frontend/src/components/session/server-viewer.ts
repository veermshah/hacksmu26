import { getSession } from "@/lib/server/session";
import { normalizeIdentity, type ViewerIdentity } from "./normalize";

/** Server-side viewer from the signed session cookie (spec: getSession() in src/lib/server/session.ts). */
export async function getViewer(): Promise<ViewerIdentity | null> {
    try {
        const session = (await (getSession as unknown as () => Promise<unknown>)()) ?? null;
        if (!session) return null;
        const identity = normalizeIdentity(session);
        return identity.wallet ? identity : null;
    } catch {
        return null;
    }
}
