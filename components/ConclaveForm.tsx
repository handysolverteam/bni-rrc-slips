"use client";

import { useEffect, useMemo, useState } from "react";
import { canCreatePair, pendingMembers, type ConclaveMember, type CreatedPair } from "@/lib/conclave";

const STORAGE_KEY = "bni-conclave-pairs-v1";

/**
 * Public pairing form for `/121-conclave`. Two member dropdowns + "Create pair".
 * Created pairs are kept in component state (no login / no server write):
 *  - rule 1: blocks a pair that already met inside the window (metPairs);
 *  - rule 2: a member in a created pair is removed from every dropdown.
 * Shows aligned 121s and members pending with 121s mapping.
 */
export default function ConclaveForm({
  members,
  metPairs,
  metWithNames,
  since,
  today,
}: {
  members: ConclaveMember[];
  /** Existing-121 pair keys (from lib/conclave pairKey) inside the window. */
  metPairs: string[];
  /** member id -> names they already did a 121 with inside the window. */
  metWithNames: Record<string, string[]>;
  since: string;
  today: string;
}) {
  const metSet = useMemo(() => new Set(metPairs), [metPairs]);
  const [selA, setSelA] = useState("");
  const [selB, setSelB] = useState("");
  const [created, setCreated] = useState<CreatedPair[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Persist created pairs in this browser (public, no-login screen); restores on reload.
  useEffect(() => {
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
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(created));
    } catch {
      // storage unavailable — no persistence
    }
  }, [created]);

  // Rule 2: members already in a created pair are not visible in any dropdown.
  const available = useMemo(() => pendingMembers(members, created), [members, created]);
  const pairedIds = useMemo(() => new Set(created.flatMap((p) => [p.a, p.b])), [created]);
  const pending = available; // not in any created pair

  // A member picked in one box is not offered in the other; both always exclude paired members,
  // and a member for whom no valid pair is possible with the selected member is removed from the list.
  const optionsA = available.filter((m) => m.id !== selB && (selB === "" || canCreatePair(m.id, selB, metSet, created).ok));
  const optionsB = available.filter((m) => m.id !== selA && (selA === "" || canCreatePair(selA, m.id, metSet, created).ok));

  // Rule 1 preview for the currently selected pair.
  const alreadyMet = selA !== "" && selB !== "" && selA !== selB && canCreatePair(selA, selB, metSet, created).ok === false;

  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? id;

  function createPair() {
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
    setCreated((c) => [...c, { a: selA, aName, b: selB, bName }]);
    setMessage(`Created pair: ${aName} ↔ ${bName}.`);
    setSelA("");
    setSelB("");
  }

  return (
    <div className="conclave">
      <div className="card conclave-form">
        <div className="conclave-fields">
          <label className="conclave-field">
            <span className="th-label">Team member</span>
            <select value={selA} onChange={(e) => setSelA(e.target.value)} aria-label="Team member 1">
              <option value="">Select member…</option>
              {optionsA.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </label>
          <label className="conclave-field">
            <span className="th-label">Team member</span>
            <select value={selB} onChange={(e) => setSelB(e.target.value)} aria-label="Team member 2">
              <option value="">Select member…</option>
              {optionsB.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </label>
        </div>
        <button type="button" onClick={createPair} disabled={!selA || !selB || selA === selB || alreadyMet}>
          Create pair
        </button>
        {alreadyMet ? <p className="conclave-error">Can&apos;t pair: these two already had a 121 between {since} and {today}.</p> : null}
        {error ? <p className="conclave-error" role="alert">{error}</p> : null}
        {message ? <p className="conclave-ok" role="status">{message}</p> : null}
        <p className="sub muted">
          {available.length} member{available.length === 1 ? "" : "s"} available · {pairedIds.size} in a created pair
        </p>
      </div>

      <div className="card">
        <h2>Aligned 121s</h2>
        {created.length === 0 ? (
          <p className="muted">No pairs created yet.</p>
        ) : (
          <ol className="conclave-pairs">
            {created.map((p, i) => (
              <li key={`${p.a}-${p.b}`}>
                <span>{p.aName}</span> ↔ <span>{p.bName}</span>
                <span className="num"> #{i + 1}</span>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="card">
        <h2>Members pending with 121s mapping</h2>
        {pending.length === 0 ? (
          <p className="muted">No pending members.</p>
        ) : (
          <div className="table-scroll">
            <table className="grid">
              <thead>
                <tr><th>Member</th><th>121s already in window (since {since})</th></tr>
              </thead>
              <tbody>
                {pending.map((m) => {
                  const met = metWithNames[m.id] ?? [];
                  return (
                    <tr key={m.id}>
                      <td>{m.name}</td>
                      <td>{met.length ? met.join(", ") : <span className="muted">none yet</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
