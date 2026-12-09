import ConclaveForm from "@/components/ConclaveForm";
import { listSavedPairs, loadConclaveData } from "@/lib/conclave-server";

export const dynamic = "force-dynamic";

/**
 * 121 Conclave — PUBLIC screen (no login; see PUBLIC_PATHS in AppShell).
 *
 * Eligible members = active members of the Home Chapter; the rules use the one-to-ones already met inside the window
 * (lib/conclave.ts). Created pairs are saved on the server (migration 012) so every visitor sees the same list;
 * `serverReady` is false until that migration is run (the form then keeps pairs in the browser only).
 */
export default async function ConclavePage() {
  const { homeChapter, members, metPairs, metWithNames, win } = await loadConclaveData();
  const saved = await listSavedPairs(members);

  return (
    <main className="wrap conclave-page">
      <div className="page-head conclave-head">
        <h1>121 Conclave</h1>
        <p className="sub muted">
          {homeChapter} · active members · pair two members for a 121 meeting
        </p>
      </div>
      <ConclaveForm
        members={members}
        metPairs={metPairs}
        metWithNames={metWithNames}
        since={win.from}
        today={win.to}
        serverReady={saved.ready}
        initialPairs={saved.pairs}
      />
    </main>
  );
}
