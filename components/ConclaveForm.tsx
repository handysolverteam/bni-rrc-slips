"use client";

import { useEffect, useMemo, useState } from "react";
import ConfirmDialog from "@/components/ConfirmDialog";
import CopyButton from "@/components/CopyButton";
import { mailtoUrl } from "@/components/EmailShare";
import SearchSelect from "@/components/SearchSelect";
import { canCreatePair, conclaveShareText, pendingMembers, type ConclaveMember, type CreatedPair } from "@/lib/conclave";

const STORAGE_KEY = "bni-conclave-pairs-v1";
/** How often the shared list is re-read while the tab is open and visible. */
const REFRESH_MS = 20_000;

/** A created pair; `id` is the server row id (absent while pairs are only kept in this browser). */
type Pair = CreatedPair & { id?: string };

/** "2026-06-17" -> "17 Jun 2026" */
const dayLabel = (iso: string): string =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/**
 * Public pairing form for `/121-conclave`. Two searchable member boxes + "Create pair".
 * Created pairs are saved on the server (`/api/conclave/pairs`, migration 012) so every visitor sees the same list;
 * until that migration is run (`serverReady` false) they stay in this browser's localStorage only. Rules:
 *  - rule 1: blocks a pair that already met inside the window (metPairs);
 *  - rule 2: a member in a created pair is removed from every box;
 *  - a pair created by mistake can be deleted (its members come back);
 * and the aligned list can be shared (WhatsApp / copy / email).
 */
export default function ConclaveForm({
  members,
  metPairs,
  metWithNames,
  since,
  today,
  serverReady,
  initialPairs,
}: {
  members: ConclaveMember[];
  /** Existing-121 pair keys (from lib/conclave pairKey) inside the window. */
  metPairs: string[];
  /** member id -> names they already did a 121 with inside the window. */
  metWithNames: Record<string, string[]>;
  since: string;
  today: string;
  /** Pairs are saved on the server (migration 012 has been run). */
  serverReady: boolean;
  /** The server's saved pairs at page load. */
  initialPairs: Pair[];
}) {
  const metSet = useMemo(() => new Set(metPairs), [metPairs]);
  const [selA, setSelA] = useState("");
  const [selB, setSelB] = useState("");
  const [created, setCreated] = useState<Pair[]>(serverReady ? initialPairs : []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  // Index (in `created`) of the pair waiting for the delete confirmation.
  const [toDelete, setToDelete] = useState<number | null>(null);
  const [find, setFind] = useState("");
  const [pairFind, setPairFind] = useState("");

  // Fallback only (migration 012 not run yet): keep the pairs in this browser; restores on reload.
  useEffect(() => {
    if (serverReady) return;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const arr = JSON.parse(saved) as CreatedPair[];
        if (Array.isArray(arr)) {
          const ids = new Set(members.map((m) => m.id));
          setCreated(arr.filter((p) => ids.has(p.a) && ids.has(p.b) && p.a !== p.b));
        }
      }
    } catch {
      // storage unavailable / corrupt — start empty
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (serverReady) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(created));
    } catch {
      // storage unavailable — no persistence
    }
  }, [created]);

  // Shared list: re-read the server's pairs every few seconds so a pair made by someone else shows up here too.
  useEffect(() => {
    if (!serverReady) return;
    const tick = async () => {
      if (document.visibilityState !== "visible" || busy) return;
      try {
        const res = await fetch("/api/conclave/pairs", { cache: "no-store" });
        if (!res.ok) return;
        const j = (await res.json()) as { ready: boolean; pairs: Pair[] };
        if (j.ready) setCreated(j.pairs);
      } catch {
        // offline — try again next time
      }
    };
    const timer = setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [serverReady, busy]);

  // A member picked in a box who has just been paired (here or by someone else) is cleared from the box.
  useEffect(() => {
    const paired = new Set(created.flatMap((p) => [p.a, p.b]));
    if (selA && paired.has(selA)) setSelA("");
    if (selB && paired.has(selB)) setSelB("");
  }, [created, selA, selB]);

  // Rule 2: members already in a created pair are not visible in any dropdown.
  const available = useMemo(() => pendingMembers(members, created), [members, created]);
  const pending = available; // not in any created pair

  // A member picked in one box is not offered in the other; both always exclude paired members,
  // and a member for whom no valid pair is possible with the selected member is removed from the list.
  const optionsA = available.filter((m) => m.id !== selB && (selB === "" || canCreatePair(m.id, selB, metSet, created).ok));
  const optionsB = available.filter((m) => m.id !== selA && (selA === "" || canCreatePair(selA, m.id, metSet, created).ok));

  // Rule 1 preview for the currently selected pair.
  const alreadyMet = selA !== "" && selB !== "" && selA !== selB && canCreatePair(selA, selB, metSet, created).ok === false;

  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? id;
  const shareText = conclaveShareText(created, today);

  async function createPair() {
    setMessage("");
    setError("");
    const verdict = canCreatePair(selA, selB, metSet, created);
    if (!verdict.ok) {
      if (verdict.reason === "same") setError("Pick two different members.");
      else if (verdict.reason === "already-paired") setError("One of these members is already in a created pair.");
      else if (verdict.reason === "already-met")
        setError(`Can't pair: these two already had a 121 between ${since} and ${today}.`);
      return;
    }
    const aName = nameOf(selA);
    const bName = nameOf(selB);
    if (serverReady) {
      setBusy(true);
      try {
        const res = await fetch("/api/conclave/pairs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ a: selA, b: selB }),
        });
        const j = (await res.json()) as { pair?: Pair; pairs?: Pair[]; error?: string };
        if (!res.ok || !j.pair) {
          if (j.pairs) setCreated(j.pairs);
          setError(j.error ?? "Could not save the pair. Please try again.");
          return;
        }
        setCreated((c) => [...c, j.pair as Pair]);
      } catch {
        setError("Could not save the pair (no connection). Please try again.");
        return;
      } finally {
        setBusy(false);
      }
    } else {
      setCreated((c) => [...c, { a: selA, aName, b: selB, bName }]);
    }
    setMessage(`Created pair: ${aName} ↔ ${bName}.`);
    setSelA("");
    setSelB("");
  }

  async function deletePair(index: number) {
    const gone = created[index];
    if (!gone) return;
    setToDelete(null);
    setError("");
    if (serverReady && gone.id) {
      setBusy(true);
      try {
        const res = await fetch("/api/conclave/pairs", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: gone.id }),
        });
        if (!res.ok) {
          const j = (await res.json().catch(() => ({}))) as { error?: string };
          setError(j.error ?? "Could not delete the pair. Please try again.");
          return;
        }
      } catch {
        setError("Could not delete the pair (no connection). Please try again.");
        return;
      } finally {
        setBusy(false);
      }
    }
    setCreated((c) => c.filter((_, k) => k !== index));
    setMessage(`Deleted pair: ${gone.aName} ↔ ${gone.bName}.`);
  }

  const needle = find.trim().toLowerCase();
  const pairNeedle = pairFind.trim().toLowerCase();
  // Keep each pair's real index: the number badge and Delete must still point at the right pair while filtering.
  const shownPairs = created
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => !pairNeedle || `${p.aName} ${p.bName}`.toLowerCase().includes(pairNeedle));
  const shownPending = pending.filter((m) => !needle || m.name.toLowerCase().includes(needle));

  return (
    <div className="conclave">
      <div className="conclave-stats">
        <div className="conclave-stat">
          <b>{members.length}</b>
          <span>Active members</span>
        </div>
        <div className="conclave-stat">
          <b>{created.length}</b>
          <span>Pairs created</span>
        </div>
        <div className="conclave-stat">
          <b>{pending.length}</b>
          <span>Still unpaired</span>
        </div>
        <div className="conclave-stat wide">
          <b>
            {dayLabel(since)} – {dayLabel(today)}
          </b>
          <span>121s counted from this window</span>
        </div>
      </div>

      <section className="card conclave-card">
        <header className="conclave-card-head">
          <h2>
            Create a pair
          </h2>
        </header>
        <p className="muted conclave-hint">
          Search and pick two members. Two members who already had a 121 in the window can&apos;t be paired, and a member in a pair
          is hidden from both lists until that pair is deleted.
        </p>
        {!serverReady ? (
          <p className="conclave-banner conclave-warn">
            Pairs are saved only in this browser for now — shared saving is not switched on yet, so other people won&apos;t see them.
          </p>
        ) : null}
        <div className="conclave-fields">
          <div className="conclave-field">
            <span className="th-label">Team member 1</span>
            <SearchSelect
              value={selA}
              options={optionsA.map((m) => ({ value: m.id, label: m.name }))}
              placeholder="Search member…"
              label="Team member 1"
              onChange={setSelA}
            />
          </div>
          <span className="conclave-link" aria-hidden="true">
            ↔
          </span>
          <div className="conclave-field">
            <span className="th-label">Team member 2</span>
            <SearchSelect
              value={selB}
              options={optionsB.map((m) => ({ value: m.id, label: m.name }))}
              placeholder="Search member…"
              label="Team member 2"
              onChange={setSelB}
            />
          </div>
        </div>
        <div className="conclave-actions">
          <button type="button" className="primary" onClick={() => void createPair()} disabled={busy || !selA || !selB || selA === selB || alreadyMet}>
            {busy ? "Saving…" : "Create pair"}
          </button>
          <span className="muted">
            {available.length} member{available.length === 1 ? "" : "s"} available
          </span>
        </div>
        {alreadyMet ? (
          <p className="conclave-banner conclave-error">
            Can&apos;t pair: these two already had a 121 between {since} and {today}.
          </p>
        ) : null}
        {error ? (
          <p className="conclave-banner conclave-error" role="alert">
            {error}
          </p>
        ) : null}
        {message ? (
          <p className="conclave-banner conclave-ok" role="status">
            {message}
          </p>
        ) : null}
      </section>

      <section className="card conclave-card">
        <header className="conclave-card-head">
          <h2>
            Aligned 121s <span className="count-badge">{created.length}</span>
          </h2>
          {created.length > 0 ? (
            <span className="share-actions">
              <button
                type="button"
                className="wa-btn"
                onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank", "noopener,noreferrer")}
              >
                Share on WhatsApp
              </button>
              <CopyButton text={shareText} />
              <button
                type="button"
                className="copy-btn"
                title="Open your mail app with this list (add the recipients there)"
                onClick={() => {
                  window.location.href = mailtoUrl([], "121 Conclave – aligned 121s", shareText);
                }}
              >
                Email
              </button>
            </span>
          ) : null}
        </header>
        {created.length === 0 ? (
          <div className="conclave-empty">
            <span aria-hidden="true">🤝</span>
            <p>No pairs created yet. Pick two members above and press “Create pair”.</p>
          </div>
        ) : (
          <>
          <input
            type="search"
            className="conclave-find"
            placeholder="Find a pair (type a member name)…"
            aria-label="Find a pair"
            value={pairFind}
            onChange={(e) => setPairFind(e.target.value)}
            style={{ margin: "0 0 12px" }}
          />
          {shownPairs.length === 0 ? (
            <p className="muted">No pair matches “{pairFind}”.</p>
          ) : (
          <ol className="conclave-pairs">
            {shownPairs.map(({ p, i }) => (
              <li key={`${p.a}-${p.b}`} className="conclave-pair">
                <span className="conclave-num">{i + 1}</span>
                <span className="conclave-names">
                  <b>{p.aName}</b>
                  <span className="conclave-arrow" aria-hidden="true">
                    ↔
                  </span>
                  <b>{p.bName}</b>
                </span>
                <button
                  type="button"
                  className="conclave-del"
                  aria-label={`Delete pair ${p.aName} and ${p.bName}`}
                  title="Delete this pair (created by mistake)"
                  onClick={() => setToDelete(i)}
                >
                  Delete
                </button>
              </li>
            ))}
          </ol>
          )}
          </>
        )}
      </section>
      {toDelete !== null && created[toDelete] ? (
        <ConfirmDialog
          title="Delete this pair?"
          message={`${created[toDelete].aName} ↔ ${created[toDelete].bName} will be removed from the aligned 121s and both members can be paired again.`}
          confirmLabel="Delete"
          danger
          onCancel={() => setToDelete(null)}
          busy={busy}
          onConfirm={() => void deletePair(toDelete)}
        />
      ) : null}

      <section className="card conclave-card">
        <header className="conclave-card-head">
          <h2>
            Members not paired yet <span className="count-badge">{pending.length}</span>
          </h2>
          <input
            type="search"
            className="conclave-find"
            placeholder="Find a member…"
            aria-label="Find an unpaired member"
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
        </header>
        <p className="muted conclave-hint">
          Everyone who is not in a pair above yet. The right column shows who each member has <b>already met</b> since {dayLabel(since)} — pick a
          new partner from outside that list.
        </p>
        {pending.length === 0 ? (
          <p className="muted">Everyone is paired.</p>
        ) : shownPending.length === 0 ? (
          <p className="muted">No unpaired member matches “{find}”.</p>
        ) : (
          <div className="table-scroll conclave-table">
            <table className="grid">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Already met since {dayLabel(since)}</th>
                </tr>
              </thead>
              <tbody>
                {shownPending.map((m) => {
                  const met = metWithNames[m.id] ?? [];
                  return (
                    <tr key={m.id}>
                      <td className="conclave-member">{m.name}</td>
                      <td>
                        {met.length ? (
                          <>
                            <span className="conclave-met-count">{met.length}</span> {met.join(", ")}
                          </>
                        ) : (
                          <span className="muted">none yet</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
