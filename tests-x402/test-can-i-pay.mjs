import assert from "node:assert/strict";
import { canIPayTool as t, gradeCanIPay } from "../api/_lib/x402tools/x402-can-i-pay.mjs";

let pass = 0;
let fail = 0;
function check(name, fn) {
  try {
    fn();
    pass++;
  } catch (e) {
    fail++;
    console.error("FAIL", name, "-", e.message);
  }
}

const clean = {
  name: "X", payto_changes_90d: 0, price_moves_30d: 0, distinct_price_count: 1,
  uptime_30d: 100, risk_level: "low", compliance_grade: "A",
};
const okChallenge = { accepts: [{ scheme: "exact", network: "eip155:8453", amount: "2000", payTo: "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2" }] };

// ---- module shape
check("shape: slug", () => assert.equal(t.slug, "x402-can-i-pay"));
check("shape: price 50000", () => assert.equal(t.priceAtomic, 50000));
check("shape: description has slug <=500", () => {
  assert.ok(t.description.includes("x402-can-i-pay"));
  assert.ok(t.description.length <= 500, `len ${t.description.length}`);
});
check("shape: required url", () => assert.deepEqual(t.required, ["url"]));
check("shape: verdicts in schema", () => assert.ok(t.outputSchema.properties.verdict));

// ---- validate
check("validate: missing", () => assert.equal(t.validate({}).error, "url_required"));
check("validate: garbage", () => assert.equal(t.validate({ url: "no dots here" }).error, "url_must_be_endpoint_or_domain"));
check("validate: ok domain", () => {
  const r = t.validate({ url: "seller.example.com" });
  assert.equal(r.ok, true);
});
check("validate: ok full url", () => {
  const r = t.validate({ url: "https://s.example/api/x?q=1" });
  assert.equal(r.ok, true);
});

// ---- verdict branches
check("grade: clean + corroborated = pay", () => {
  const g = gradeCanIPay(clean, { is402: true, challenge: okChallenge, mpp: false }, { x402_list: true, ontario: true, agent_tools_cloud: true });
  assert.equal(g.verdict, "pay");
  assert.equal(g.conditions.length, 0);
});
check("grade: clean + zero corroboration = pay_with_limits", () => {
  const g = gradeCanIPay(clean, { is402: true, challenge: okChallenge, mpp: false }, { x402_list: true, ontario: false, agent_tools_cloud: false });
  assert.equal(g.verdict, "pay_with_limits");
  assert.ok(g.conditions.some((c) => c.includes("zero third-party")));
});
check("grade: high risk = do_not_pay", () => {
  const g = gradeCanIPay({ ...clean, risk_level: "high" }, { is402: true, challenge: okChallenge }, {});
  assert.equal(g.verdict, "do_not_pay");
  assert.ok(g.headline.includes("risk_level"));
});
check("grade: 2+ payto changes = do_not_pay rug", () => {
  const g = gradeCanIPay({ ...clean, payto_changes_90d: 2 }, null, {});
  assert.equal(g.verdict, "do_not_pay");
  assert.ok(g.headline.includes("rug"));
});
check("grade: 1 payto change = pay_with_limits", () => {
  const g = gradeCanIPay({ ...clean, payto_changes_90d: 1 }, { is402: true, challenge: okChallenge }, { x402_list: true });
  assert.equal(g.verdict, "pay_with_limits");
  assert.ok(g.conditions.some((c) => c.includes("never prepay")));
});
check("grade: malformed challenge = do_not_pay", () => {
  const g = gradeCanIPay(clean, { is402: true, challenge: { accepts: [{ scheme: "exact", payTo: "not-a-hash", network: "x", amount: "1" }] } }, {});
  assert.equal(g.verdict, "do_not_pay");
  assert.ok(g.headline.includes("malformed"));
});
check("grade: unmeasured + live gate = pay_with_limits", () => {
  const g = gradeCanIPay(null, { is402: true, challenge: okChallenge }, {});
  assert.equal(g.verdict, "pay_with_limits");
  assert.ok(g.conditions.some((c) => c.includes("unmeasured")));
});
check("grade: no rec + no 402 = no_market", () => {
  const g = gradeCanIPay(null, { is402: false, challenge: null, mpp: false }, {});
  assert.equal(g.verdict, "no_market");
});
check("grade: both sources dead = uncertain", () => {
  const g = gradeCanIPay(null, null, {});
  assert.equal(g.verdict, "uncertain");
});
check("grade: price above micro cap = limit condition", () => {
  const g = gradeCanIPay(clean, { is402: true, challenge: { accepts: [{ scheme: "exact", network: "e", amount: "90000", payTo: "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2" }] } }, { x402_list: true });
  assert.equal(g.verdict, "pay_with_limits");
  assert.ok(g.conditions.some((c) => c.includes("not micro-payment")));
});
check("grade: uptime 97 = limit", () => {
  const g = gradeCanIPay({ ...clean, uptime_30d: 97 }, { is402: true, challenge: okChallenge }, { x402_list: true });
  assert.equal(g.verdict, "pay_with_limits");
  assert.ok(g.conditions.some((c) => c.includes("97%")));
});
check("grade: grade B = limit", () => {
  const g = gradeCanIPay({ ...clean, compliance_grade: "B" }, { is402: true, challenge: okChallenge }, { x402_list: true });
  assert.ok(g.conditions.some((c) => c.includes("grade B")));
});
check("grade: 3 distinct prices = limit", () => {
  const g = gradeCanIPay({ ...clean, distinct_price_count: 3 }, { is402: true, challenge: okChallenge }, { x402_list: true });
  assert.ok(g.conditions.some((c) => c.includes("3 distinct prices")));
});
check("grade: evidence carries catalogs", () => {
  const g = gradeCanIPay(clean, { is402: true, challenge: okChallenge }, { x402_list: true, ontario: true, the402_dev: null });
  assert.equal(g.evidence.catalogs.ontario, true);
  assert.equal(g.evidence.catalogs.the402_dev, null);
  assert.equal(g.evidence.payto_changes_90d, 0);
});

// ---- run() offline: invalid url value -> network fails -> uncertain (no throw)
check("run: dead value -> ok envelope", async () => {
  const r = await t.run({ url: "https://nonexistent-xyz.example" });
  assert.equal(r.ok, true);
  assert.ok(["uncertain", "no_market", "pay", "pay_with_limits", "do_not_pay"].includes(r.result.verdict));
});

console.log(`pass ${pass}, fail ${fail}`);
process.exit(fail ? 1 : 0);
