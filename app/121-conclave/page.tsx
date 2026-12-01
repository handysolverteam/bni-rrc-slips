import ConclaveForm from "@/components/ConclaveForm";
import { homeChapterNameOf } from "@/lib/new-members";
import { getSupabaseServer } from "@/lib/supabase/server";
import { DEFAULT_TENANT_ID } from "@/lib/server-auth";
import { fetchAllRows } from "@/lib/supabase/paged";
import {
  buildMetInfo,
  conclaveWindow,
  nameKey,
  CONCLAVE_WINDOW_START,
  type ConclaveMember,
  type OneToOneSlip,
} from "@/lib/conclave";

export const dynamic = "force-dynamic";

/**
 * 121 Conclave — PUBLIC screen (no login; see PUBLIC_PATHS in AppShell).
 *
 * Reads active members of the Home Chapter for `DEFAULT_TENANT_ID`, finds
 * one-to-ones already met inside the window [CONCLAVE_WINDOW_START .. today]
 * ("past 6 months"), and lets a visitor create pairs in the browser:
 *  - a pair can't be created if the two already met inside the window;
 *  - a member already in a created pair disappears from every dropdown;
 *  - created ("aligned") pairs and members pending with 121s mapping are listed.
 */
export default async function ConclavePage() {
  const tenantId = DEFAULT_TENANT_ID;
  const sb = getSupabaseServer();
  const today = new Date().toISOString().slice(0, 10);
  const win = conclaveWindow(today);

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
  const metPairs = [...met.pairs];
  // Per-member "already did 121 with" names (for the pending mapping display).
  const idToName = new Map(members.map((m) => [m.id, m.name]));
  const metWithNames: Record<string, string[]> = {};
  for (const m of members) {
    metWithNames[m.id] = [...(met.metWith.get(m.id) ?? new Set<string>())]
      .map((id) => idToName.get(id) ?? "")
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
  }

  return (
    <div className="conclave-page">
      <div className="page-head">
        <h1>121 Conclave</h1>
        <p className="sub muted">
          {homeChapter} · active members · pair two members for a 121. A pair can&apos;t be made if they already met inside the window
          (since {win.from} to {win.to}); a member already in a pair disappears from every dropdown.
        </p>
        <p className="sub muted">Pairing window: {CONCLAVE_WINDOW_START} → till now (past 6 months).</p>
      </div>
      <ConclaveForm members={members} metPairs={metPairs} metWithNames={metWithNames} since={win.from} today={win.to} />
    </div>
  );
}
