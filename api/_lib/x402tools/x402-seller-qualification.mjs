// x402-seller-qualification: the Artemis adjusted-seller TEST for x402 wallets.
// On x402 (Apr 2026) Artemis counts ~422,000 adjusted buyers but only ~5,300
// adjusted sellers - scarcity is the seller's edge. A wallet qualifies as a
// SELLER when it received >= 3 ADJUSTED transactions from >= 2 UNIQUE buyers;
// adjusted = raw received minus self-paid and developer-test transactions.
// Binary qualification from transaction counts - reputation scoring lives in
// the sibling x402-seller-standing tool. Pure math, no network. $0.002 on
// Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

export function sellerVerdict({ unique_buyers, adjusted_tx }) {
  if (adjusted_tx >= 3 && unique_buyers >= 2) return "qualified_seller";
  if (adjusted_tx >= 3 && unique_buyers < 2) return "unqualified_self_dealing";
  return "unqualified_low_demand";
}

export function sellerQualification({ unique_buyers, total_received_tx, self_paid_tx = 0, test_tx = 0 } = {}) {
  const buyers = Math.max(0, Math.floor(Number(unique_buyers) || 0));
  const received = Math.max(0, Math.floor(Number(total_received_tx) || 0));
  const selfPaid = Math.max(0, Math.floor(Number(self_paid_tx) || 0));
  const test = Math.max(0, Math.floor(Number(test_tx) || 0));

  const adjusted_tx = Math.max(0, received - selfPaid - test);
  const qualified = buyers >= 2 && adjusted_tx >= 3;
  const verdict = sellerVerdict({ unique_buyers: buyers, adjusted_tx });

  const copy = {
    qualified_seller: {
      money_note: "seller qualification: this wallet clears the Artemis adjusted-seller bar - at least 3 adjusted transactions from at least 2 unique buyers, self-paid and test payments stripped out - and joins the ~5,300 adjusted sellers serving ~422,000 adjusted buyers, so the scarcity edge is yours to price",
      headline: `qualified_seller: ${buyers} unique buyers and ${adjusted_tx} adjusted transactions clear the Artemis bar - count this wallet as a real x402 seller`,
      action: "treat this wallet as a qualified seller - rank it above unqualified peers, weight its listings, and re-run after each settlement wave to keep the count adjusted",
    },
    unqualified_self_dealing: {
      money_note: "seller qualification: the transaction volume is there but the buyers are not - at least 3 adjusted transactions yet fewer than 2 unique buyers after stripping self-paid and test payments, which is self-dealing, not demand",
      headline: `unqualified_self_dealing: ${adjusted_tx} adjusted transactions but only ${buyers} unique buyer(s) - volume without real counterparties`,
      action: "do not count this wallet as a seller yet - get at least one more distinct paying buyer before treating the flow as genuine demand",
    },
    unqualified_low_demand: {
      money_note: "seller qualification: after stripping self-paid and developer-test payments, fewer than 3 adjusted transactions remain - no genuine inbound demand to sell against",
      headline: `unqualified_low_demand: ${adjusted_tx} adjusted transactions from ${buyers} unique buyer(s) - below the 3-transaction Artemis bar`,
      action: "do not count this wallet as a seller - grow real inbound purchases from distinct buyers before re-running the test",
    },
  };

  return {
    unique_buyers: buyers,
    total_received_tx: received,
    self_paid_tx: selfPaid,
    test_tx: test,
    adjusted_tx,
    qualified,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const sellerQualificationTool = {
  slug: "x402-seller-qualification",
  path: "/api/x402/x402-seller-qualification",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Adjusted Seller Qualification",
  tags: ["agent-tools", "x402"],
  description:
    "x402-seller-qualification is the Artemis adjusted-seller TEST: a wallet qualifies as an x402 SELLER only with >= 3 ADJUSTED transactions from >= 2 UNIQUE buyers (adjusted = received minus self-paid and developer-test payments). Verdicts: qualified_seller, unqualified_self_dealing, unqualified_low_demand. Binary qualification from counts, not reputation. Pure math, no network. $0.002 on Base. Params: unique_buyers= (required), total_received_tx= (required), self_paid_tx=, test_tx=.",
  params: {
    unique_buyers: { description: "count of unique buyer addresses that paid this wallet, required, integer >= 0" },
    total_received_tx: { description: "total received transactions on the wallet, required, integer >= 0" },
    self_paid_tx: { description: "self-paid transactions to subtract, integer >= 0, default 0" },
    test_tx: { description: "developer-test transactions to subtract, integer >= 0, default 0" },
  },
  required: ["unique_buyers", "total_received_tx"],
  exampleQuery: {
    unique_buyers: "7",
    total_received_tx: "40",
    self_paid_tx: "5",
    test_tx: "3",
  },
  outputSchema: {
    type: "object",
    properties: {
      unique_buyers: { type: "integer" },
      total_received_tx: { type: "integer" },
      self_paid_tx: { type: "integer" },
      test_tx: { type: "integer" },
      adjusted_tx: { type: "integer" },
      qualified: { type: "boolean" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["unique_buyers", "total_received_tx", "self_paid_tx", "test_tx", "adjusted_tx", "qualified", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "unique_buyers": 7,
      "total_received_tx": 40,
      "self_paid_tx": 5,
      "test_tx": 3,
      "adjusted_tx": 32,
      "qualified": true,
      "verdict": "qualified_seller",
      "money_note": "seller qualification: this wallet clears the Artemis adjusted-seller bar - at least 3 adjusted transactions from at least 2 unique buyers, self-paid and test payments stripped out - and joins the ~5,300 adjusted sellers serving ~422,000 adjusted buyers, so the scarcity edge is yours to price",
      "headline": "qualified_seller: 7 unique buyers and 32 adjusted transactions clear the Artemis bar - count this wallet as a real x402 seller",
      "action": "treat this wallet as a qualified seller - rank it above unqualified peers, weight its listings, and re-run after each settlement wave to keep the count adjusted"
    },
  validate(q) {
    if (q?.unique_buyers === undefined || String(q.unique_buyers).trim() === "") return { ok: false, error: "UNIQUE_BUYERS_REQUIRED" };
    const buyers = Number(q.unique_buyers);
    if (!Number.isInteger(buyers) || buyers < 0) return { ok: false, error: "UNIQUE_BUYERS_INVALID (INTEGER >= 0)" };
    if (q?.total_received_tx === undefined || String(q.total_received_tx).trim() === "") return { ok: false, error: "TOTAL_RECEIVED_TX_REQUIRED" };
    const received = Number(q.total_received_tx);
    if (!Number.isInteger(received) || received < 0) return { ok: false, error: "TOTAL_RECEIVED_TX_INVALID (INTEGER >= 0)" };
    const selfRaw = q.self_paid_tx;
    if (selfRaw !== undefined && String(selfRaw).trim() !== "") {
      const selfPaid = Number(selfRaw);
      if (!Number.isInteger(selfPaid) || selfPaid < 0) return { ok: false, error: "SELF_PAID_TX_INVALID (INTEGER >= 0)" };
    }
    const testRaw = q.test_tx;
    if (testRaw !== undefined && String(testRaw).trim() !== "") {
      const test = Number(testRaw);
      if (!Number.isInteger(test) || test < 0) return { ok: false, error: "TEST_TX_INVALID (INTEGER >= 0)" };
    }
    return { ok: true, value: {
      unique_buyers: buyers,
      total_received_tx: received,
      self_paid_tx: selfRaw === undefined || String(selfRaw).trim() === "" ? 0 : Number(selfRaw),
      test_tx: testRaw === undefined || String(testRaw).trim() === "" ? 0 : Number(testRaw),
    } };
  },
  async run(v) {
    return sellerQualification(v);
  },
};

export default sellerQualificationTool;
