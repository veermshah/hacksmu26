import { getSession } from "@/lib/server/session";
import { getViewerProfile } from "@/lib/server/viewer";

/** Current session for the client hook: wallet, role, display name, balance (whole credits). */
export async function GET() {
  const session = await getSession();
  if (!session) return Response.json({ wallet: null }, { headers: { "Cache-Control": "no-store" } });
  const profile = await getViewerProfile(session.wallet);
  return Response.json(
    { wallet: session.wallet, role: session.role, expiresAt: session.expiresAt.toISOString(), ...profile },
    { headers: { "Cache-Control": "no-store" } },
  );
}
