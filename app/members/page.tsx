import ListShell from "@/components/ListShell";
import MergeMembers from "@/components/MergeMembers";
import UrlSync from "@/components/UrlSync";
import { homeChapterNameOf } from "@/lib/new-members";
import NoAccess from "@/components/NoAccess";
import { getSupabaseServer } from "@/lib/supabase/server";
import { distinctValues } from "@/lib/distinct";
import { applyColumnFilter, CROSS_CHAPTER_VALUE, crossChapterOption, HOME_CHAPTER_VALUE, homeChapterOption, multiParts } from "@/lib/list-filters";
import { requirePageTenant } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const guard = await requirePageTenant();
  if ("noAccess" in guard) return <NoAccess uid={guard.uid} />;
  const tenantId = guard.tenantId;
  let sp = await searchParams;
  // Nav entry (?home=1): active members of THIS chapter's home chapter. Rendered
  // directly with those filters; <UrlSync/> rewrites the address bar afterwards
  // (no redirect: it blanked the page between the skeleton and the real UI).
  let homeSync: string | null = null;
  if (sp.home === "1") {
    homeSync = await homeChapterNameOf(tenantId);
    const { home: _home, ...rest } = sp;
    sp = { ...rest, active: rest.active ?? "1", c_chapter: rest.c_chapter ?? homeSync };
  }
  const page = Math.max(1, Number(sp.page || 1));
  const pageSize = 100;
  const q = sp.q || "";
  const activeOnly = sp.active === "1";
  const inactiveOnly = sp.active === "0";
  const sb = getSupabaseServer();
  let query = sb
    .from("members")
    .select("*, chapters(name), power_teams(name)", { count: "exact" })
    .eq("tenant_id", tenantId)
    .order("name");
  if (q) query = query.ilike("name", `%${q}%`);
  if (activeOnly) query = query.eq("is_inactive", false);
  if (inactiveOnly) query = query.eq("is_inactive", true);
  const columnFilters: Record<string, string> = {};
  for (const k of ["name", "email", "category", "company", "phone"]) {
    const v = (sp[`c_${k}`] || "").trim();
    if (v) columnFilters[k] = v;
  }
  const chapterV = (sp.c_chapter || "").trim();
  const homeName = await homeChapterNameOf(tenantId);
  let chapterIds: string[] = [];
  if (chapterV) {
    const { data: chapters } = await sb
      .from("chapters")
      .select("id, name")
      .eq("tenant_id", tenantId);
    // "Home Chapter (<name>)" in the dropdown = the home chapter's own name.
    const picks = multiParts(chapterV);
    const names = picks.map((s) => (s === HOME_CHAPTER_VALUE ? homeName : s).trim().toLowerCase());
    const homeKey = homeName.trim().toLowerCase();
    // "Cross Chapter" = every chapter except the home chapter; with Home Chapter too it is everyone (no restriction).
    const cross = picks.includes(CROSS_CHAPTER_VALUE);
    chapterIds = (chapters ?? [])
      .filter((c) => {
        const n = String(c.name ?? "").trim().toLowerCase();
        return cross ? picks.includes(HOME_CHAPTER_VALUE) || n !== homeKey : names.includes(n);
      })
      .map((c) => c.id);
    columnFilters.chapter = chapterV;
  }
  // Power Team filter (dropdown; several teams with Multi-select): resolve the picked team names to ids.
  const teamV = (sp.c_power_team || "").trim();
  let teamIds: string[] = [];
  if (teamV) {
    const { data: teams } = await sb.from("power_teams").select("id, name").eq("tenant_id", tenantId);
    const want = multiParts(teamV).map((t) => t.trim().toLowerCase());
    teamIds = (teams ?? []).filter((t) => want.includes(String(t.name ?? "").trim().toLowerCase())).map((t) => t.id);
    columnFilters.power_team = teamV;
  }
  // Rows AND the header counts below must reflect the same filters, so the
  // chain lives here once: q, then the column filters (chapter resolves to
  // ids, the rest pass through applyColumnFilter).
  const applyFilters = (b: any): any => {
    let out = b;
    if (q) out = out.ilike("name", `%${q}%`);
    for (const [k, v] of Object.entries(columnFilters)) {
      if (k === "chapter" || k === "power_team") continue;
      out = applyColumnFilter(out, k, v);
    }
    if (teamV) out = out.in("power_team_id", teamIds.length > 0 ? teamIds : ["00000000-0000-0000-0000-000000000000"]);
    if (chapterV) out = out.in("chapter_id", chapterIds.length > 0 ? chapterIds : ["00000000-0000-0000-0000-000000000000"]);
    return out;
  };
  query = applyFilters(query);
  if (activeOnly) query = query.eq("is_inactive", false);
  if (inactiveOnly) query = query.eq("is_inactive", true);
// Everyone sees active and inactive members, so dropdowns list both.
const memberEq: [string, unknown][] = [];
  const [{ data, count }, filterOptions, counts] = await Promise.all([
    query.range((page - 1) * pageSize, page * pageSize - 1),
    Promise.all([
      distinctValues(tenantId, "chapters", "name"),
      distinctValues(tenantId, "members", "name", memberEq),
      distinctValues(tenantId, "members", "category", memberEq),
      distinctValues(tenantId, "members", "company", memberEq),
      distinctValues(tenantId, "members", "phone", memberEq),
      distinctValues(tenantId, "power_teams", "name"),
    ]).then(([chapter, name, category, company, phone, powerTeam]) => ({
      chapter: [homeChapterOption(homeName), crossChapterOption(), ...chapter],
      name,
      category,
      company,
      phone,
      power_team: powerTeam,
    })),
    // Header counts follow the current filters; the Active toggle only
    // swaps the wording to "N active".
    Promise.all([
      applyFilters(sb.from("members").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId)),
      applyFilters(sb.from("members").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId)).eq("is_inactive", false),
    ]).then(([all, act]) => ({ all: all.count ?? 0, active: act.count ?? 0 })),
  ]);
  const rows = ((data ?? []) as Record<string, unknown>[]).map((m) => {
    const rel = m.chapters as { name?: string } | { name?: string }[] | null;
    const team = m.power_teams as { name?: string } | { name?: string }[] | null;
    return {
      ...m,
      active: m.is_inactive !== true,
      chapter: (Array.isArray(rel) ? rel[0]?.name : rel?.name) ?? "",
      power_team: (Array.isArray(team) ? team[0]?.name : team?.name) ?? "",
    };
  });

  return (
    <>
      {homeSync ? <UrlSync set={{ active: "1", c_chapter: homeSync }} remove={["home"]} /> : null}
      <MergeMembers names={filterOptions.name} />
    <ListShell
      title="Bni Member"
      total={count ?? 0}
      page={page}
      pageSize={pageSize}
      basePath="/members"
      q={q}
      weekId=""
      weeks={[]}
      // Both counts always show — the Active checkbox only narrows the rows.
      sub={`${counts.active.toLocaleString("en-IN")} active · ${(counts.all - counts.active).toLocaleString("en-IN")} inactive`}
      activeToggle={{ param: "active", label: "Active", checked: activeOnly, inactiveChecked: inactiveOnly }}
      columns={[
        ...[{ key: "active", label: "Active" }],
        { key: "name", label: "Name" },
        { key: "chapter", label: "Chapter" },
        { key: "email", label: "Email" },
        { key: "power_team", label: "Power team" },
        { key: "category", label: "Category" },
        { key: "company", label: "Company" },
        { key: "phone", label: "Phone" },
      ]}
      rows={rows}
      filterable={["name", "chapter", "power_team", "category", "company", "phone", "email"]}
      textFilters={["category", "company", "phone", "email"]}
      columnFilters={columnFilters}
      filterOptions={filterOptions}
    />
    </>
  );
}
