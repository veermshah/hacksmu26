import { timingSafeEqual } from "node:crypto";
import { syncAll } from "@/lib/server/indexer";
import { jsonError } from "@/lib/server/request";

/**
 * Cache refresh, run by the Vercel Schedule "indexer-sync" in vercel.json (path target,
 * GET). Requires `Authorization: Bearer ${CRON_SECRET}`, which Vercel sends for path
 * schedules / cron jobs.
 */
export const maxDuration = 60;

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function handle(request: Request) {
  if (!authorized(request)) return jsonError(401, "Unauthorized");
  try {
    const result = await syncAll();
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[indexer/sync]", error);
    return jsonError(500, "Sync failed.");
  }
}

export const GET = handle;
export const POST = handle;
