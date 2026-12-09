// Unit: pure 121 Conclave pairing logic (lib/conclave.ts) — compiled standalone with tsc.
//
// Run:  node tests/unit-conclave.mjs   (from the repo root)
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const tsc = join(ROOT, "..", "node_modules", "typescript", "bin", "tsc");
const out = mkdtempSync(join(tmpdir(), "bni-conclave-"));

const results = [];
const check = (name, ok, detail = "") =>
  results.push(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  :: " + detail : ""}`);

let c = null;
try {
  execFileSync(
    process.execPath,
    [tsc, join(ROOT, "..", "lib", "conclave.ts"), "--outDir", out, "--module", "commonjs", "--target", "es2020", "--skipLibCheck"],
    { stdio: "pipe" },
  );
  c = require(join(out, "conclave.js"));
  check("compiles lib/conclave.ts standalone", true);
} catch (e) {
  check("compiles lib/conclave.ts standalone", false, `${e.message}\n${e.stdout ?? ""}`);
}

if (c) {
  const { CONCLAVE_WINDOW_START, conclaveWindow, pairKey, nameKey, buildMetInfo, pairAlreadyMet, memberIsPaired, canCreatePair, pendingMembers } = c;

  check("window starts at 17th June 2026 (user-specified)", CONCLAVE_WINDOW_START === "2026-06-17", CONCLAVE_WINDOW_START);
  {
    const w = conclaveWindow("2026-12-01");
    check("window today 2026-12-01 -> from=2026-06-17, to=today", w.from === "2026-06-17" && w.to === "2026-12-01", JSON.stringify(w));
  }
  check("pairKey is order-independent", pairKey("a", "b") === pairKey("b", "a"), pairKey("a", "b"));
  check("nameKey collapses spaces + lowercases", nameKey("  Alice   Bob ") === "alice bob");

  const members = [{ id: "1", name: "Alice" }, { id: "2", name: "Bob" }, { id: "3", name: "Carol" }];
  const memberIds = new Set(members.map((m) => m.id));
  const idByName = new Map(members.map((m) => [nameKey(m.name), m.id]));
  const win = conclaveWindow("2026-12-01");
  const weekDate = new Map([["w-in", "2026-09-30"], ["w-old", "2026-01-07"]]);

  // existing 121 inside window between Alice(1) & Bob(2); old 121 between Bob & Carol outside window
  const slips = [
    { bni_week_id: "w-in", initiated_by_name: "Alice", met_with_name: "Bob", initiated_by_member_id: "1", met_with_member_id: "2" },
    { bni_week_id: "w-old", initiated_by_name: "Bob", met_with_name: "Carol", initiated_by_member_id: "2", met_with_member_id: "3" },
    { bni_week_id: "w-in", initiated_by_name: "Someone Else", met_with_name: "Nobody", initiated_by_member_id: null, met_with_member_id: null },
  ];
  const met = buildMetInfo(slips, weekDate, win, memberIds, idByName);

  check("rule1: pair that met inside window is blocked", pairAlreadyMet("1", "2", met.pairs));
  check("rule1: pair key order-independent", pairAlreadyMet("2", "1", met.pairs));
  check("old 121 outside window does NOT block", !pairAlreadyMet("2", "3", met.pairs));
  check("pair with no 121 not blocked", !pairAlreadyMet("1", "3", met.pairs));
  check("non-member 121 ignored", met.pairs.size === 1, `pairs=${met.pairs.size}`);
  check("met-with mapping both directions", met.metWith.get("1")?.has("2") && met.metWith.get("2")?.has("1"));
  check("old 121 not in met-with", !met.metWith.get("3")?.has("2"));

  // name-based matching when member_id missing
  {
    const m2 = buildMetInfo(
      [{ bni_week_id: "w-in", initiated_by_name: "alice", met_with_name: "Bob", initiated_by_member_id: null, met_with_member_id: null }],
      weekDate, win, memberIds, idByName,
    );
    check("matches participants by normalised name when id missing", pairAlreadyMet("1", "2", m2.pairs));
  }

  // rule 2 + canCreatePair
  const created = [{ a: "1", aName: "Alice", b: "2", bName: "Bob" }];
  check("rule2: paired member is 'paired'", memberIsPaired("1", created) && !memberIsPaired("3", created));
  check("canCreatePair blocks same member", canCreatePair("1", "1", new Set(), []).ok === false);
  check("canCreatePair blocks already-met pair (rule1)", canCreatePair("1", "2", met.pairs, []).ok === false && canCreatePair("1", "2", met.pairs, []).reason === "already-met");
  check("canCreatePair blocks member already in a created pair (rule2)", canCreatePair("1", "3", new Set(), created).ok === false && canCreatePair("1", "3", new Set(), created).reason === "already-paired");
  check("canCreatePair allows fresh pair", canCreatePair("1", "3", met.pairs, []).ok === true);
  check("pendingMembers removes paired members", pendingMembers(members, created).map((m) => m.id).join(",") === "3", pendingMembers(members, created).map((m) => m.id).join(","));
}

if (c) {
  const pairs = [{ a: "1", aName: "Amit Bahl", b: "2", bName: "Monica Singh" }, { a: "3", aName: "Vaini Mehra", b: "4", bName: "Ritu Chauhan" }];
  const txt = c.conclaveShareText(pairs, "2026-12-08");
  check("share text lists numbered pairs with a count", txt.includes("(2)") && txt.includes("1. Amit Bahl <-> Monica Singh") && txt.includes("2. Vaini Mehra <-> Ritu Chauhan"), txt);
  check("share text is empty without pairs", c.conclaveShareText([], "2026-12-08") === "");
}
rmSync(out, { recursive: true, force: true });
console.log(results.join("\n"));
const failed = results.filter((x) => x.startsWith("FAIL")).length;
console.log(`TOTAL: ${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
