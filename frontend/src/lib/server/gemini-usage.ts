import { createAdminSupabaseClient } from "../../supabase/server";

/** Daily cap on Gemini drafts across the whole app (GEMINI_DAILY_LIMIT, default 200). */
export function geminiDailyLimit(): number {
  const raw = Number(process.env.GEMINI_DAILY_LIMIT);
  return Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : 200;
}

const memoryCounts = new Map<string, number>();

function today(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Reserves one draft for today. Returns false once the cap is reached. */
export async function reserveGeminiDraft(now = new Date()): Promise<{ allowed: boolean; used: number; limit: number }> {
  const limit = geminiDailyLimit();
  const day = today(now);
  const admin = createAdminSupabaseClient();
  if (admin) {
    const { data, error } = await admin.rpc("increment_gemini_usage", { p_day: day, p_limit: limit });
    if (!error && data) {
      const row = (Array.isArray(data) ? data[0] : data) as { allowed: boolean; used: number };
      return { allowed: Boolean(row.allowed), used: Number(row.used), limit };
    }
    console.warn("[gemini] usage counter unavailable, using memory:", error?.message);
  }
  for (const key of memoryCounts.keys()) if (key !== day) memoryCounts.delete(key);
  const used = memoryCounts.get(day) ?? 0;
  if (used >= limit) return { allowed: false, used, limit };
  memoryCounts.set(day, used + 1);
  return { allowed: true, used: used + 1, limit };
}
