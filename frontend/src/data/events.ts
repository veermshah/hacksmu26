import { cache } from "react";
import { getSession } from "@/lib/server/session";
import { createAdminSupabaseClient } from "@/supabase/server";
import type { EventDetail, EventSummary } from "@/types/app";
import { readDb } from "./_shared";

/**
 * Events are off-chain groupings stored in Supabase only. Without Supabase there are none.
 * invite_code is never readable by the anon role; getEvent reveals it only to the event's
 * organizer or the admin (via the service role), and getEventByInvite to someone who
 * already has it.
 */

interface EventRow {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  organizer_wallet: string;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
  markets?: { count: number }[];
}

const EVENT_COLUMNS = "id, slug, name, description, organizer_wallet, starts_at, ends_at, created_at, markets(count)";

function summary(row: EventRow): EventSummary {
  return {
    slug: row.slug,
    name: row.name,
    startsAt: row.starts_at ?? row.created_at,
    endsAt: row.ends_at ?? row.starts_at ?? row.created_at,
    marketCount: row.markets?.[0]?.count ?? 0,
  };
}

function detail(row: EventRow, inviteCode: string | null): EventDetail {
  return { ...summary(row), organizerWallet: row.organizer_wallet, inviteCode };
}

export const listEvents = cache(async function listEvents(): Promise<EventSummary[]> {
  const db = readDb();
  if (!db) return [];
  const { data, error } = await db.from("events").select(EVENT_COLUMNS).order("starts_at", { ascending: false }).limit(200);
  if (error) throw new Error(`listEvents: ${error.message}`);
  return ((data ?? []) as EventRow[]).map(summary);
});

async function inviteCodeFor(row: EventRow): Promise<string | null> {
  const session = await getSession();
  if (!session || (session.wallet !== row.organizer_wallet && session.role !== "admin")) return null;
  const admin = createAdminSupabaseClient();
  if (!admin) return null;
  const { data } = await admin.from("events").select("invite_code").eq("id", row.id).maybeSingle();
  return (data as { invite_code: string } | null)?.invite_code ?? null;
}

export const getEvent = cache(async function getEvent(slug: string): Promise<EventDetail | null> {
  const db = readDb();
  if (!db || !slug) return null;
  const { data } = await db.from("events").select(EVENT_COLUMNS).eq("slug", slug).maybeSingle();
  if (!data) return null;
  const row = data as EventRow;
  return detail(row, await inviteCodeFor(row));
});

export const getEventByInvite = cache(async function getEventByInvite(code: string): Promise<EventDetail | null> {
  const admin = createAdminSupabaseClient();
  const trimmed = code?.trim();
  if (!admin || !trimmed || trimmed.length > 64) return null;
  const { data } = await admin
    .from("events")
    .select("id, slug, name, description, organizer_wallet, starts_at, ends_at, created_at, invite_code")
    .eq("invite_code", trimmed)
    .maybeSingle();
  if (!data) return null;
  const row = data as EventRow & { invite_code: string };
  const db = readDb();
  const count = db
    ? (await db.from("markets").select("id", { count: "exact", head: true }).eq("event_id", row.id).neq("status", "pending")).count ?? 0
    : 0;
  return detail({ ...row, markets: [{ count }] }, row.invite_code);
});
