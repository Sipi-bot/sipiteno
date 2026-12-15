// Tests for x402-delivery-proof: pure helpers, receipt builder, validate (offline).
import { evidenceLevel, evidenceScore, missingGaps, expiryIso, verdictCopy, buildReceipt } from "../api/_lib/x402tools/x402-delivery-proof.mjs";

let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) pass++; else { fail++; console.log("FAIL", label); } };

const TX = "0x543e5356f1c388975edc81e045cffdcf656461593feab";
const SHA = "a".repeat(64);

// evidenceLevel ladder
ok(evidenceLevel({}) === "no_evidence", "level: nothing -> no_evidence");
ok(evidenceLevel({ payment_tx: TX }) === "settlement_only", "level: tx only -> settlement_only");
ok(evidenceLevel({ payment_tx: TX, response_sha256: SHA }) === "delivery_linked", "level: tx+hash -> delivery_linked");
ok(evidenceLevel({ payment_tx: TX, response_sha256: SHA, endpoint_version: "v2", ttl_hours: 720 }) === "full_evidence", "level: all four -> full_evidence");
ok(evidenceLevel({ payment_tx: TX, response_sha256: SHA, endpoint_version: "v2" }) === "delivery_linked", "level: no ttl -> delivery_linked");
ok(evidenceLevel({ payment_tx: TX, response_sha256: SHA, ttl_hours: 0 }) === "delivery_linked", "level: ttl 0 -> delivery_linked");
ok(evidenceLevel({ payment_tx: TX, response_sha256: SHA, ttl_hours: -5 }) === "delivery_linked", "level: negative ttl -> delivery_linked");
ok(evidenceLevel({ payment_tx: TX, response_sha256: SHA, ttl_hours: NaN }) === "delivery_linked", "level: NaN ttl -> delivery_linked");

// scores
ok(evidenceScore("full_evidence") === 100 && evidenceScore("delivery_linked") === 75 && evidenceScore("settlement_only") === 40 && evidenceScore("no_evidence") === 0, "scores: ladder 0/40/75/100");

// missingGaps
ok(JSON.stringify(missingGaps("settlement_only")) === JSON.stringify(["response_sha256"]), "gaps: settlement wants hash");
ok(JSON.stringify(missingGaps("delivery_linked")) === JSON.stringify(["endpoint_version", "ttl_hours"]), "gaps: delivery wants version+ttl");
ok(missingGaps("full_evidence").length === 0, "gaps: full -> none");
ok(missingGaps("no_evidence")[0] === "payment_tx", "gaps: none -> tx");

// expiryIso
ok(expiryIso("2026-12-12T00:00:00.000Z", 720) === "2027-01-11T00:00:00.000Z", "expiry: 720h from 12 Dec = 11 Jan");
ok(expiryIso("2026-12-12T00:00:00.000Z", 0) === null, "expiry: ttl 0 -> null");
ok(expiryIso("not-a-date", 720) === null, "expiry: bad date -> null");

// verdictCopy completeness
for (const v of ["settlement_only", "delivery_linked", "full_evidence"]) {
  const c = verdictCopy(v, missingGaps(v));
  ok(!!c.money_note && !!c.headline && !!c.action, `copy: ${v} all fields`);
}
ok(verdictCopy("nope", []) === undefined, "copy: unknown -> undefined");

// buildReceipt end to end
const full = buildReceipt({ payment_tx: TX, response_sha256: SHA, endpoint: "https://x.example/api", endpoint_version: "v2.1", ttl_hours: 720 }, "2026-12-12T10:00:00.000Z");
ok(full.result.verdict === "full_evidence", "receipt: full verdict");
ok(full.result.evidence_score === 100, "receipt: score 100");
ok(full.result.receipt.expires_at === "2027-01-11T10:00:00.000Z", "receipt: expiry set");
ok(full.result.receipt.payment_ref === TX, "receipt: payment ref kept");
ok(full.result.missing_gaps.length === 0, "receipt: no gaps");
const sett = buildReceipt({ payment_tx: TX }, "2026-12-12T10:00:00.000Z");
ok(sett.result.verdict === "settlement_only" && sett.result.receipt.expires_at === null, "receipt: settlement has no expiry");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
