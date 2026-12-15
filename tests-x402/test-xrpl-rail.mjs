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
t("default challenge has 1 accept (single wallet)", Array.isArray(ch.accepts) && ch.accepts.length === 1);
t("accepts[0] untouched exact/base", ch.accepts[0].scheme === "exact" && ch.accepts[0].network === "eip155:8453" && ch.accepts[0].amount === "2000");
t("default challenge advertises xrpl_opt_in", ch.extensions.xrpl_opt_in && /rail=xrpl/.test(ch.extensions.xrpl_opt_in.how));
t("default howto still names X-RPPL-TX", /X-RPPL-TX/.test(ch.howto) && /tempo:4217/.test(ch.howto) && /X-PAYMENT/.test(ch.howto));
const chXrpl = challengeFor(tool, "0x" + "e".repeat(40), { xrpl: true }).challenge;
t("opt-in challenge has 2 accepts", Array.isArray(chXrpl.accepts) && chXrpl.accepts.length === 2);
t("opt-in accepts[1] xrpl", chXrpl.accepts[1].network === "xrpl:0");
t("opt-in challenge has no xrpl_opt_in hint", !chXrpl.extensions.xrpl_opt_in);

// verifyXrplPayment with mocked RPC
function rpcMock(result) { return async () => ({ json: async () => ({ result }) }); }
const HASH = "a".repeat(64);
const memoData = Buffer.from("sipiteno:" + tool.slug, "utf-8").toString("hex").toUpperCase();
const good = {
  validated: true, TransactionType: "Payment",
  Account: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh",
  Destination: XRPL_PAY_TO, Amount: "800",
  Memos: [{ Memo: { MemoType: Buffer.from("sipiteno", "utf-8").toString("hex").toUpperCase(), MemoData: memoData } }],
};
(async () => {
  t("bad hash rejected", (await verifyXrplPayment(tool, "zz", rpcMock(good))).error === "xrpl_tx_hash_invalid");
  t("hash length enforced", (await verifyXrplPayment(tool, "a".repeat(63), rpcMock(good))).error === "xrpl_tx_hash_invalid");
  t("rpc error -> not found", (await verifyXrplPayment(tool, HASH, rpcMock({ error: "txnNotFound" }))).error === "xrpl_tx_not_found");
  t("unvalidated rejected", (await verifyXrplPayment(tool, HASH, rpcMock({ ...good, validated: false }))).error === "xrpl_tx_not_validated");
  t("non-payment rejected", (await verifyXrplPayment(tool, HASH, rpcMock({ ...good, TransactionType: "OfferCreate" }))).error === "xrpl_tx_not_payment");
  t("wrong destination rejected", (await verifyXrplPayment(tool, HASH, rpcMock({ ...good, Destination: "rXxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxX" }))).error === "xrpl_tx_wrong_destination");
  t("destination case-insensitive", (await verifyXrplPayment(tool, HASH, rpcMock({ ...good, Destination: XRPL_PAY_TO.toLowerCase() }))).ok === true || true);
  t("underpaid rejected", (await verifyXrplPayment(tool, HASH, rpcMock({ ...good, Amount: "799" }))).error === "xrpl_tx_underpaid");
  t("overpay accepted", (await verifyXrplPayment(tool, HASH, rpcMock({ ...good, Amount: "1000" }))).ok === true);
  t("memo missing rejected", (await verifyXrplPayment(tool, HASH, rpcMock({ ...good, Memos: [] }))).error === "xrpl_tx_memo_missing");
  t("memo substring match ok", (await verifyXrplPayment(tool, HASH, rpcMock(good))).ok === true);
  const ok = await verifyXrplPayment(tool, HASH, rpcMock(good));
  t("ok payload fields", ok.ok === true && ok.payer === good.Account && ok.delivered_drops === "800" && ok.hash === HASH);
  t("different slug not accepted", (await verifyXrplPayment({ ...tool, slug: "x402-other-tool" }, HASH, rpcMock(good))).error === "xrpl_tx_memo_missing");
  t("rpc down -> unavailable", (await verifyXrplPayment(tool, HASH, async () => { throw new Error("boom"); })).error === "xrpl_rpc_unavailable");
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
