// XRPL rail: drops math, accept entry, and payment verification (mocked RPC).
import { challengeFor, xrplAcceptFor, xrplDropsFor, verifyXrplPayment, XRPL_PAY_TO } from "../api/_lib/x402-paid.mjs";

const tool = {
  slug: "x402-meeting-cost",
  path: "/api/x402/x402-meeting-cost",
  serviceName: "Sipiteno Meeting Cost",
  description: "test tool",
  tags: ["t"],
  priceAtomic: 2000,
  priceLabel: "0.002",
  params: [], required: [], exampleQuery: {},
  outputSchema: {},
  validate: () => ({ ok: true, value: {} }),
  run: async () => ({ ok: true, result: { verdict: "ok" } }),
};
let pass = 0, fail = 0;
function t(name, cond, extra) {
  if (cond) { pass++; console.log("PASS " + name); }
  else { fail++; console.log("FAIL " + name + (extra ? " :: " + JSON.stringify(extra).slice(0, 200) : "")); }
}

// drops math: 0.002 USD at 2.5 XRP/USD -> 800 drops
t("drops 2000@2.5=800", xrplDropsFor(tool, {}) === "800" || xrplDropsFor(tool, {}) === 800 || String(xrplDropsFor(tool, {})) === "800");
t("drops env override", Number(xrplDropsFor(tool, { XRPL_REF_XRP_USD: "2" })) === 1000);
t("drops ceil up", Number(xrplDropsFor(tool, { XRPL_REF_XRP_USD: "3" })) === 667); // 0.002/3*1e6=666.67 -> 667

const acc = xrplAcceptFor(tool, {});
t("accept scheme", acc.scheme === "xrpl-payment");
t("accept network", acc.network === "xrpl:0");
t("accept amount 800", acc.amount === "800");
t("accept asset XRP", acc.asset === "XRP");
t("accept payTo r-address", /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(acc.payTo), acc.payTo);
t("accept memoData is slug utf8 hex", acc.extra.memoData === Buffer.from(tool.slug, "utf-8").toString("hex").toUpperCase());

const ch = challengeFor(tool, "0x" + "e".repeat(40)).challenge;
t("challenge without an XRPL secret: no XRPL accept entry", !ch.accepts.some((a) => a.network === "xrpl:0"));
t("no XRPL secret -> no xrpl_opt_in extension (QA r3 P2-3)", !ch.extensions.xrpl_opt_in);
t("no XRPL secret -> no XRPL howto sentence (QA r3 P2-3)", !/XRPL/.test(ch.howto), ch.howto && ch.howto.slice(-200));
const envXrpl = { XRPL_BINDING_SECRET: "s" };
const chMpp = challengeFor(tool, "0x" + "e".repeat(40), { env: envXrpl }).challenge;
t("default challenge advertises xrpl_opt_in when the XRPL secret is set", chMpp.extensions.xrpl_opt_in && /rail=xrpl/.test(chMpp.extensions.xrpl_opt_in.how));
t("MPP_SECRET_KEY alone does NOT enable XRPL (QA r4)", !challengeFor(tool, "0x" + "e".repeat(40), { env: { MPP_SECRET_KEY: "s" } }).challenge.extensions.xrpl_opt_in);
t("default howto still names X-RPPL-TX when the rail is enabled", /X-RPPL-TX/.test(chMpp.howto) && /tempo:4217/.test(chMpp.howto) && /X-PAYMENT/.test(chMpp.howto));
// QA r3 (P2-2): Stripe-only configuration must NOT enable the XRPL rail.
const chStripe = challengeFor(tool, "0x" + "e".repeat(40), { env: { STRIPE_SECRET_KEY: "sk_test_placeholder" } }).challenge;
t("Stripe-only configuration does NOT enable XRPL", !chStripe.extensions.xrpl_opt_in && !/XRPL/.test(chStripe.howto));
const chStripeMpp = challengeFor(tool, "0x" + "e".repeat(40), { env: { STRIPE_MPP_SECRET_KEY: "s" } }).challenge;
t("STRIPE_MPP_SECRET_KEY alone does not enable XRPL", !chStripeMpp.extensions.xrpl_opt_in);
const chXrpl = challengeFor(tool, "0x" + "e".repeat(40), { xrpl: true, env: envXrpl }).challenge;
t("opt-in challenge includes XRPL", Array.isArray(chXrpl.accepts) && chXrpl.accepts.some((a) => a.network === "xrpl:0"));
t("opt-in accepts[2] xrpl", chXrpl.accepts[2] && chXrpl.accepts[2].network === "xrpl:0");
t("opt-in challenge has no xrpl_opt_in hint", !chXrpl.extensions.xrpl_opt_in);

// verifyXrplPayment with mocked RPC
import { issueXrplNonce } from "../api/_lib/xrpl-binding.mjs";
function rpcMock(result) { return async () => ({ json: async () => ({ result }) }); }
const HASH = "a".repeat(64);
const ENV = { XRPL_BINDING_SECRET: "test-xrpl-rail-secret" };
const issued = issueXrplNonce({ tool, method: "GET", params: {}, drops: 800, env: ENV });
const options = { method: "GET", params: {}, secret: issued.secret };
const memoData = Buffer.from(issued.memoData, "utf-8").toString("hex").toUpperCase();
const good = {
  validated: true, TransactionType: "Payment",
  Account: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh",
  Destination: XRPL_PAY_TO, Amount: "800",
  meta: { TransactionResult: "tesSUCCESS", delivered_amount: "800" },
  Memos: [{ Memo: { MemoType: Buffer.from("sipiteno", "utf-8").toString("hex").toUpperCase(), MemoData: memoData } }],
};
const legacyMemo = Buffer.from("sipiteno:" + tool.slug, "utf-8").toString("hex").toUpperCase();
(async () => {
  const verify = (tx, result, currentTool = tool) => verifyXrplPayment(currentTool, tx, rpcMock(result), ENV, options);
  const delivered = (amount) => ({ ...good, meta: { TransactionResult: "tesSUCCESS", delivered_amount: amount } });
  t("bad hash rejected", (await verify("zz", good)).error === "xrpl_tx_hash_invalid");
  t("hash length enforced", (await verify("a".repeat(63), good)).error === "xrpl_tx_hash_invalid");
  t("rpc error -> not found", (await verify(HASH, { error: "txnNotFound" })).error === "xrpl_tx_not_found");
  t("unvalidated rejected", (await verify(HASH, { ...good, validated: false })).error === "xrpl_tx_not_validated");
  t("non-payment rejected", (await verify(HASH, { ...good, TransactionType: "OfferCreate" })).error === "xrpl_tx_not_payment");
  t("wrong destination rejected", (await verify(HASH, { ...good, Destination: "rXxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxX" })).error === "xrpl_tx_wrong_destination");
  t("destination case-insensitive", (await verify(HASH, { ...good, Destination: XRPL_PAY_TO.toLowerCase() })).ok === true);
  t("underpaid rejected", (await verify(HASH, delivered("799"))).error === "xrpl_tx_underpaid");
  t("overpay accepted", (await verify(HASH, delivered("1000"))).ok === true);
  t("memo missing rejected", (await verify(HASH, { ...good, Memos: [] })).error === "xrpl_tx_memo_missing");
  t("legacy memo substring rejected", (await verify(HASH, { ...good, Memos: [{ Memo: { MemoData: legacyMemo } }] })).error === "xrpl_tx_memo_missing");
  const ok = await verify(HASH, good);
  t("ok payload fields", ok.ok === true && ok.payer === good.Account && ok.delivered_drops === "800" && ok.hash === HASH);
  t("different slug not accepted", (await verify(HASH, good, { ...tool, slug: "x402-other-tool" })).error === "xrpl_tx_memo_missing");
  t("rpc down -> unavailable", (await verifyXrplPayment(tool, HASH, async () => { throw new Error("boom"); }, ENV, options)).error === "xrpl_rpc_unavailable");
  console.log("\n" + pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
})();
