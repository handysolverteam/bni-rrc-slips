import { getSupabaseServer } from "@/lib/supabase/server";
import { CONCLAVE_TENANT_ID, checkNewPair, listSavedPairs, loadConclaveData } from "@/lib/conclave-server";

export const dynamic = "force-dynamic";

/**
 * 121 Conclave pairs (PUBLIC like the /121-conclave screen: no login, Home Chapter tenant).
 *   GET    -> { ready, pairs: [{ id, a, aName, b, bName }] }   (ready=false until migration 012 is run)
 *   POST   { a, b } -> the new pair, after the same rules the screen shows (409 + reason when refused)
 *   DELETE { id }   -> removes that pair
 */
export async function GET() {
  try {
    const data = await loadConclaveData();
    const saved = await listSavedPairs(data.members);
    return Response.json(saved);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { a?: unknown; b?: unknown };
    const a = typeof body.a === "string" ? body.a : "";
    const b = typeof body.b === "string" ? body.b : "";
    const data = await loadConclaveData();
    const saved = await listSavedPairs(data.members);
    if (!saved.ready) return Response.json({ error: "Saving pairs needs migration 012 (conclave_pairs)." }, { status: 503 });
    const verdict = checkNewPair(a, b, data, saved.pairs);
    if (!verdict.ok) return Response.json({ error: verdict.error, pairs: saved.pairs }, { status: verdict.status });
    const { data: row, error } = await getSupabaseServer()
      .from("conclave_pairs")
      .insert({ tenant_id: CONCLAVE_TENANT_ID, member_a: a, member_b: b })
      .select("id")
      .single();
    if (error) {
      // The unique indexes catch two people creating the same / overlapping pair at the same moment.
      const clash = /duplicate|unique/i.test(error.message);
      return Response.json({ error: clash ? "One of these members was just paired by someone else." : error.message }, { status: clash ? 409 : 500 });
    }
    const name = new Map(data.members.map((m) => [m.id, m.name]));
    return Response.json({ pair: { id: row.id as string, a, aName: name.get(a) ?? a, b, bName: name.get(b) ?? b } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { id?: unknown };
    const id = typeof body.id === "string" ? body.id : "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "Missing pair id." }, { status: 400 });
    const { error } = await getSupabaseServer().from("conclave_pairs").delete().eq("tenant_id", CONCLAVE_TENANT_ID).eq("id", id);
    if (error) return Response.json({ error: error.message }, { status: 500 });
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
