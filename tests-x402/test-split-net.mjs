// Tests for x402-split-net: payee parsing, verdict ladder, math, descriptor.
import { parsePayees, splitVerdict, splitVerdictCopy, payeeLines, buildSplit, splitNetTool } from "../api/_lib/x402tools/x402-split-net.mjs";

let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) pass++; else { fail++; console.log("FAIL", label); } };

// parsePayees
ok(parsePayees("") && !parsePayees("").ok, "parse: empty rejected");
ok(parsePayees("40,35,25").ok && parsePayees("40,35,25").total === 100, "parse: bare percents ok");
const named = parsePayees("fee:10,alice:35,bob:20,carol:35");
ok(named.ok && named.payees.length === 4 && named.payees[0].name === "fee" && named.payees[1].name === "alice", "parse: named ok");
ok(parsePayees("10,alice:xx").error === 'payees_invalid (item 2: "alice:xx")', "parse: bad item named in error");
ok(parsePayees(Array(9).fill("10").join(",")).error === "payees_max_8", "parse: >8 rejected");

// verdict ladder
ok(splitVerdict({ distributable: 0.9, feesTotal: 0.1, gross: 1, shareTotal: 100 }) === "split_ok", "verdict: clean -> split_ok");
ok(splitVerdict({ distributable: 0.6, feesTotal: 0.4, gross: 1, shareTotal: 100 }) === "thin_margin", "verdict: fees 40% -> thin_margin");
ok(splitVerdict({ distributable: -0.1, feesTotal: 1.1, gross: 1, shareTotal: 100 }) === "fees_eat_split", "verdict: fees > gross -> fees_eat_split");
ok(splitVerdict({ distributable: 0, feesTotal: 1, gross: 1, shareTotal: 100 }) === "fees_eat_split", "verdict: zero left -> fees_eat_split");
ok(splitVerdict({ distributable: 0.9, feesTotal: 0.1, gross: 1, shareTotal: 99.9 }) === "shares_do_not_sum_100", "verdict: 99.9 -> mismatch");
ok(splitVerdict({ distributable: 0.9, feesTotal: 0.1, gross: 1, shareTotal: 100.005 }) === "split_ok", "verdict: 100.005 tolerance ok");

// copy completeness
for (const v of ["split_ok", "thin_margin", "fees_eat_split"]) {
  const c = splitVerdictCopy(v, ["x"]);
  ok(!!c.money_note && !!c.headline && !!c.action, `copy: ${v}`);
}
ok(splitVerdictCopy("nope", []) === undefined, "copy: unknown -> undefined");

// payeeLines math
const lines = payeeLines([{ name: "alice", share: 35 }, { name: "bob", share: 20 }], 0.9209);
ok(lines[0].net_usdc === 0.322315 && lines[1].net_usdc === 0.18418, "lines: exact math");

// buildSplit end to end (exampleQuery numbers)
const s = buildSplit({ price_usdc: 1.0, protocol_fee_bps: 250, gas_fee_usdc: 0.004, payees: "fee:10,alice:35,bob:20,carol:35" });
ok(s.result.verdict === "split_ok", "split: example verdict split_ok");
ok(s.result.gross_usdc === 1.0, "split: gross passthrough");
ok(Math.abs(s.result.fees_total_usdc - 0.029) < 1e-9, "split: fees 0.025 + 0.004");
ok(Math.abs(s.result.distributable_usdc - 0.971) < 1e-9, "split: distributable 0.971");
ok(s.result.payee_lines.length === 4, "split: four payee lines");
ok(Math.abs(s.result.payee_lines[1].net_usdc - 0.33985) < 1e-9, "split: alice nets 0.33985");
ok(s.result.headline.includes("1.00 USDC") && s.result.headline.includes("10/35/20/35"), "split: headline math");

// gap advisories
const noFees = buildSplit({ price_usdc: 1, payees: "50,50" });
ok(noFees.result.payee_lines[1].net_usdc === 0.5 && noFees.result.verdict === "split_ok", "split: zero fees -> full shares");
ok(noFees.result.headline.includes("50/50"), "split: headline shows bare shares");
const eat = buildSplit({ price_usdc: 0.1, protocol_fee_bps: 5000, gas_fee_usdc: 0.2, payees: "50,50" });
ok(eat.result.verdict === "fees_eat_split", "split: oversized fees -> eat verdict");
ok(eat.result.payee_lines.every((l) => l.net_usdc === 0), "split: eaten split nets zero, not negative");
const thin = buildSplit({ price_usdc: 1, protocol_fee_bps: 3000, payees: "50,50" });
ok(thin.result.verdict === "thin_margin", "split: 30% fee -> thin_margin");

// descriptor validate
ok(splitNetTool.validate({}) && !splitNetTool.validate({}).ok, "validate: empty rejected");
ok(splitNetTool.validate({ price_usdc: "x" }).error === "price_usdc_invalid (positive number)", "validate: bad price");
ok(splitNetTool.validate({ price_usdc: 1 }).error === "payees_required", "validate: missing payees");
ok(splitNetTool.validate({ price_usdc: 1, payees: "60,50" }).ok === true, "validate: mismatched sum still validates (verdict catches it)");
ok(splitNetTool.validate({ price_usdc: 1, payees: "60,50", protocol_fee_bps: "-5" }).error === "protocol_fee_bps_invalid (non-negative number)", "validate: negative bps");
ok(splitNetTool.validate({ price_usdc: 1, payees: "60,50", gas_fee_usdc: "-1" }).error === "gas_fee_usdc_invalid (non-negative number)", "validate: negative gas");
const dv = splitNetTool.validate({ price_usdc: "1.00", payees: "fee:10,alice:35,bob:20,carol:35" });
ok(dv.ok === true && dv.value.protocol_fee_bps === 0 && dv.value.gas_fee_usdc === 0, "validate: defaults 0");
ok(splitNetTool.description.length <= 500, "descriptor: description <= 500 chars");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
