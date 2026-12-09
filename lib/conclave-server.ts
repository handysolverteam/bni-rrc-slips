import { homeChapterNameOf } from "@/lib/new-members";
import { DEFAULT_TENANT_ID } from "@/lib/server-auth";
import { getSupabaseServer } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/paged";
import {
  buildMetInfo,
  canCreatePair,
  conclaveWindow,
  nameKey,
  type ConclaveMember,
  type ConclaveWindow,
  type CreatedPair,
  type OneToOneSlip,
} from "@/lib/conclave";

/** The 121 Conclave works on the Home Chapter's tenant (the screen is public, there is no signed-in tenant). */
export const CONCLAVE_TENANT_ID = DEFAULT_TENANT_ID;

/** Everything the screen and the API rules need: eligible members, who already met inside the window. */
export type ConclaveData = {
  homeChapter: string;
  members: ConclaveMember[];
  metPairs: string[];
  metWithNames: Record<string, string[]>;
  win: ConclaveWindow;
};

export async function loadConclaveData(tenantId: string = CONCLAVE_TENANT_ID): Promise<ConclaveData> {
  const sb = getSupabaseServer();
  const win = conclaveWindow(new Date().toISOString().slice(0, 10));

  const [homeChapter, memberRows, slipRows] = await Promise.all([
    homeChapterNameOf(tenantId),
    fetchAllRows<{ id: string; name: string; is_inactive: boolean | null; chapters: { name?: string } | { name?: string }[] | null }>(
      "members",
      "id,name,is_inactive,chapters(name)",
      { eq: [["tenant_id", tenantId]] },
    ),
    fetchAllRows<OneToOneSlip>(
      "slip_one_to_ones",
      "bni_week_id,initiated_by_name,met_with_name,initiated_by_member_id,met_with_member_id,initiated_by_is_other_chapter,met_with_is_other_chapter",
      { eq: [["tenant_id", tenantId]] },
    ),
  ]);

  // Active members of the Home Chapter only.
  const home = homeChapter.trim().toLowerCase();
  const members: ConclaveMember[] = memberRows
    .filter((m) => m.is_inactive !== true)
    .filter((m) => {
      const ch = Array.isArray(m.chapters) ? m.chapters[0] : m.chapters;
      return (ch?.name ?? "").trim().toLowerCase() === home;
    })
    .map((m) => ({ id: m.id, name: m.name.replace(/\s+/g, " ").trim() }))
    .sort((a, b) => a.name.localeCompare(b.name));

  // Week -> meeting date for the in-window check.
  const weekIds = [...new Set(slipRows.map((r) => r.bni_week_id).filter((x): x is string => !!x))];
  const { data: weekRows } = weekIds.length
    ? await sb.from("bni_weeks").select("id,meeting_date").in("id", weekIds)
    : { data: [] as { id: string; meeting_date: string | null }[] };
  const weekDate = new Map<string, string>(
    (weekRows ?? []).map((w) => [w.id as string, String((w as { meeting_date?: string | null }).meeting_date ?? "").slice(0, 10)]),
  );

  const memberIds = new Set(members.map((m) => m.id));
  const idByName = new Map<string, string>(members.map((m) => [nameKey(m.name), m.id]));
  const met = buildMetInfo(slipRows, weekDate, win, memberIds, idByName);
  const idToName = new Map(members.map((m) => [m.id, m.name]));
  const metWithNames: Record<string, string[]> = {};
  for (const m of members) {
    metWithNames[m.id] = [...(met.metWith.get(m.id) ?? new Set<string>())]
      .map((id) => idToName.get(id) ?? "")
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
  }
  return { homeChapter, members, metPairs: [...met.pairs], metWithNames, win };
}

/** A saved pair as the screen uses it: the CreatedPair fields plus the row id. */
export type SavedPair = CreatedPair & { id: string };

/**
 * The saved pairs, oldest first. `ready: false` when migration 012 has not been run yet (the table is missing) —
 * the screen then keeps the old per-browser saving. Pairs whose members are no longer eligible (inactive / left)
 * are dropped from the list but stay in the table.
 */
export async function listSavedPairs(
  members: ConclaveMember[],
  tenantId: string = CONCLAVE_TENANT_ID,
): Promise<{ ready: boolean; pairs: SavedPair[] }> {
  const { data, error } = await getSupabaseServer()
    .from("conclave_pairs")
    .select("id,member_a,member_b,created_at")
    .eq("tenant_id", tenantId)
    .order("created_at", { ascending: true });
  if (error) {
    // Only a MISSING table means "migration 012 not run yet"; any other failure must not look like that.
    if (/does not exist|schema cache|could not find the table/i.test(error.message)) return { ready: false, pairs: [] };
    throw new Error(error.message);
  }
  const name = new Map(members.map((m) => [m.id, m.name]));
  const pairs: SavedPair[] = [];
  for (const r of data ?? []) {
    const a = r.member_a as string;
    const b = r.member_b as string;
    if (name.has(a) && name.has(b)) pairs.push({ id: r.id as string, a, aName: name.get(a)!, b, bName: name.get(b)! });
  }
  return { ready: true, pairs };
}

/** Server-side rule check for a new pair (members eligible, not already met, neither already paired). */
export function checkNewPair(
  a: string,
  b: string,
  data: ConclaveData,
  existing: CreatedPair[],
): { ok: true } | { ok: false; status: number; error: string } {
  const ids = new Set(data.members.map((m) => m.id));
  if (!ids.has(a) || !ids.has(b)) return { ok: false, status: 400, error: "Both members must be active members of the chapter." };
  const verdict = canCreatePair(a, b, new Set(data.metPairs), existing);
  if (verdict.ok) return { ok: true };
  if (verdict.reason === "same") return { ok: false, status: 400, error: "Pick two different members." };
  if (verdict.reason === "already-paired") return { ok: false, status: 409, error: "One of these members is already in a created pair." };
  return { ok: false, status: 409, error: `Can't pair: these two already had a 121 between ${data.win.from} and ${data.win.to}.` };
}
