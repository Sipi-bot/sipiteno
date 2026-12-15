// Tests for x402-dispute-pack: verdict ladder, letter builder, validate (offline).
import { packVerdict, packVerdictCopy, receiptBlock, buildPack } from "../api/_lib/x402tools/x402-dispute-pack.mjs";

let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) pass++; else { fail++; console.log("FAIL", label); } };

const TX = "0x543e5356f1c388975edc81e045cffdcf656461593feab";
const SHA = "7d1a9f0c2e6b4a8d9c3f1e7b5a2d8c4f6e9b1a3d7c5f2e8b4a6d9c1f3e5b7a9d";

// verdict ladder mirrors delivery-proof
ok(packVerdict({}) === "no_evidence", "verdict: empty -> no_evidence");
ok(packVerdict({ payment_tx: TX }) === "settle_or_refund", "verdict: tx only -> settle_or_refund");
ok(packVerdict({ payment_tx: TX, response_sha256: SHA }) === "partial_defense", "verdict: tx+hash -> partial_defense");
ok(packVerdict({ payment_tx: TX, response_sha256: SHA, endpoint_version: "v2", ttl_hours: 720 }) === "defend_ready", "verdict: all -> defend_ready");
ok(packVerdict({ payment_tx: TX, response_sha256: SHA, ttl_hours: 0 }) === "partial_defense", "verdict: ttl 0 -> partial_defense");
ok(packVerdict({ payment_tx: TX, response_sha256: SHA, ttl_hours: -1 }) === "partial_defense", "verdict: negative ttl -> partial_defense");

// copy completeness for all three real verdicts
for (const v of ["defend_ready", "partial_defense", "settle_or_refund"]) {
  const c = packVerdictCopy(v, []);
  ok(!!c.money_note && !!c.headline && !!c.action, `copy: ${v} all fields`);
}
ok(packVerdictCopy("no_evidence", []) === undefined, "copy: unknown -> undefined");

// receiptBlock
const full = receiptBlock({ endpoint: "https://x.example/api", endpoint_version: "v2.1", payment_tx: TX, response_sha256: SHA, checkable_until: "2027-01-11T00:00:00.000Z" }, null);
ok(full.length === 5 && full[2].includes(TX), "block: five lines, tx present");
const gappy = receiptBlock({ payment_tx: TX }, "response_sha256");
ok(gappy.length === 6 && gappy[5].includes("response_sha256"), "block: gap note appended");

// buildPack end to end
const defend = buildPack({ payment_tx: TX, response_sha256: SHA, endpoint: "https://api.mantosupply.com/v1/fulfil/ord-8841", endpoint_version: "v2.1", ttl_hours: 720, buyer_ref: "TCK-2041" }, "2026-12-12T10:00:00.000Z");
ok(defend.result.verdict === "defend_ready", "pack: defend verdict");
ok(defend.result.subject.includes("TCK-2041") && defend.result.subject.includes("delivery evidence"), "pack: defend subject");
ok(defend.result.letter_markdown.includes("0x543e5356f1c388975edc81e045cffdcf656461593feab"), "pack: letter embeds tx");
ok(defend.result.letter_markdown.includes("2027-01-11T10:00:00.000Z"), "pack: letter embeds expiry");
ok(!defend.result.letter_markdown.includes("refund of the paid amount"), "pack: defend letter does not promise refund");
ok(defend.result.evidence_lines.length === 5, "pack: defend evidence lines");

const settle = buildPack({ payment_tx: TX }, "2026-12-12T10:00:00.000Z");
ok(settle.result.verdict === "settle_or_refund", "pack: settle verdict");
ok(settle.result.letter_markdown.includes("refund of the paid amount"), "pack: settle letter promises refund");
ok(settle.result.letter_markdown.includes("logging gap"), "pack: settle letter owns the gap");
ok(settle.result.evidence_lines[5].includes("response_sha256"), "pack: settle shows gaps");

const partial = buildPack({ payment_tx: TX, response_sha256: SHA }, "2026-12-12T10:00:00.000Z");
ok(partial.result.verdict === "partial_defense", "pack: partial verdict");
ok(partial.result.evidence_lines[5].includes("endpoint_version, ttl_hours"), "pack: partial names both gaps");
ok(partial.result.letter_markdown.includes("(advisory)"), "pack: partial gaps marked advisory");

// descriptor sanity
import { disputePackTool } from "../api/_lib/x402tools/x402-dispute-pack.mjs";
ok(disputePackTool.validate({}) && !disputePackTool.validate({}).ok, "validate: missing tx rejected");
ok(disputePackTool.validate({ payment_tx: TX, ttl_hours: "abc" }).error === "ttl_hours_invalid (positive number)", "validate: bad ttl");
ok(disputePackTool.validate({ payment_tx: TX, response_sha256: "zz" }).error === "response_sha256_invalid (want 64 hex chars)", "validate: bad sha");
const good = disputePackTool.validate({ payment_tx: TX });
ok(good.ok === true, "validate: tx only ok");
ok(disputePackTool.description.length <= 500, "descriptor: description <= 500 chars");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
