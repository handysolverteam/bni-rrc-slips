/**
 * 121 Conclave — pure pairing logic for the public `/121-conclave` screen.
 *
 * Pairing rules (applied on top of "active home-chapter members only"):
 *  1. A pair cannot be created if the two members already had a 121 (one-to-one)
 *     meeting inside the window [CONCLAVE_WINDOW_START .. today] ("from past 6
 *     months"). The user names 17th June 2026 as the start; the window rolls
 *     forward but never starts before that date.
 *  2. Once a member is in an already-created pair, they are not visible in any
 *     dropdown and cannot be paired with anyone.
 *
 * Matching is by member id where available, else by normalised name (a 121 can
 * reference a person who is not a linked member). A member is only ever paired
 * with another home member here.
 */

import { inWindow, rollingWindow } from "./period";

/** Earliest 121 date counted against pairing (user-specified). */
export const CONCLAVE_WINDOW_START = "2026-06-17";

export type ConclaveWindow = { from: string; to: string; months: number };

/** Same normalisation as the rest of the app: collapse spaces, lower-case. */
export const nameKey = (v: unknown): string => String(v ?? "").replace(/\s+/g, " ").trim().toLowerCase();

/** Window for the "already met" check: rolling 6 months ending today, but never starting before CONCLAVE_WINDOW_START. */
export function conclaveWindow(todayISO: string): ConclaveWindow {
  const today = todayISO.slice(0, 10);
  const rollFrom = rollingWindow(today, 6)?.from ?? CONCLAVE_WINDOW_START;
  const from = rollFrom > CONCLAVE_WINDOW_START ? rollFrom : CONCLAVE_WINDOW_START;
  return { from, to: today, months: 6 };
}

/** Canonical, order-independent key for a pair of member ids. */
export function pairKey(a: string, b: string): string {
  const [x, y] = [a, b].sort();
  return `${x}\u001f${y}`;
}

export type ConclaveMember = { id: string; name: string };

/** A one-to-one slip as stored, reduced to what pairing needs. */
export type OneToOneSlip = {
  bni_week_id: string | null;
  initiated_by_name: string;
  met_with_name: string;
  initiated_by_member_id: string | null;
  met_with_member_id: string | null;
  initiated_by_is_other_chapter?: boolean;
  met_with_is_other_chapter?: boolean;
};

/** A member in an already-created conclave pair (rule 2). */
export type CreatedPair = { a: string; aName: string; b: string; bName: string };

/** met-pair key + per-member map for display ("already did 121 with …"). */
export type MetInfo = { pairs: Set<string>; metWith: Map<string, Set<string>> };

/**
 * Reduce in-window 121 slips to pairs between the given members.
 * `memberIds` = ids of the conclave-eligible members; `idByName` = nameKey -> id
 * for those members. A 121 counts when both sides resolve to two members.
 */
export function buildMetInfo(
  slips: OneToOneSlip[],
  weekDate: Map<string, string>,
  win: ConclaveWindow,
  memberIds: Set<string>,
  idByName: Map<string, string>,
): MetInfo {
  const pairs = new Set<string>();
  const metWith = new Map<string, Set<string>>();
  const resolve = (name: string, memberId: string | null): string | null => {
    if (memberId && memberIds.has(memberId)) return memberId;
    const k = nameKey(name);
    return idByName.get(k) ?? null;
  };
  const link = (a: string, b: string) => {
    if (!metWith.has(a)) metWith.set(a, new Set());
    metWith.get(a)!.add(b);
  };
  for (const s of slips) {
    const date = s.bni_week_id ? weekDate.get(s.bni_week_id) ?? null : null;
    if (!inWindow(date, win)) continue;
    const a = resolve(s.initiated_by_name, s.initiated_by_member_id);
    const b = resolve(s.met_with_name, s.met_with_member_id);
    if (!a || !b || a === b) continue;
    pairs.add(pairKey(a, b));
    link(a, b);
    link(b, a);
  }
  return { pairs, metWith };
}

/** Rule 1: this exact pair already met inside the window. */
export function pairAlreadyMet(a: string, b: string, metPairs: Set<string>): boolean {
  return metPairs.has(pairKey(a, b));
}

/** Rule 2: member already in a created pair. */
export function memberIsPaired(id: string, createdPairs: CreatedPair[]): boolean {
  return createdPairs.some((p) => p.a === id || p.b === id);
}

/**
 * Validate creating a pair. `metPairs` = existing 121s in window (rule 1);
 * `createdPairs` = pairs already created on this screen (rule 2).
 */
export function canCreatePair(
  a: string,
  b: string,
  metPairs: Set<string>,
  createdPairs: CreatedPair[],
): { ok: true } | { ok: false; reason: "same" | "already-paired" | "already-met" } {
  if (!a || !b || a === b) return { ok: false, reason: "same" };
  if (memberIsPaired(a, createdPairs) || memberIsPaired(b, createdPairs)) return { ok: false, reason: "already-paired" };
  if (pairAlreadyMet(a, b, metPairs)) return { ok: false, reason: "already-met" };
  return { ok: true };
}

/** Members not yet in any created pair (not hidden by rule 2). */
export function pendingMembers(members: ConclaveMember[], createdPairs: CreatedPair[]): ConclaveMember[] {
  return members.filter((m) => !memberIsPaired(m.id, createdPairs));
}

/** Plain text of the aligned pairs for Copy / WhatsApp / Email (numbered `A <-> B` lines - a plain-text arrow: WhatsApp draws the unicode ↔ as a replacement character, "" when there are none). */
export function conclaveShareText(pairs: CreatedPair[], todayISO: string): string {
  if (pairs.length === 0) return "";
  const lines = pairs.map((p, i) => `${i + 1}. ${p.aName} <-> ${p.bName}`);
  return `121 Conclave – aligned 121s (${pairs.length}) · ${todayISO}\n\n${lines.join("\n")}`;
}
