// x402-first-tx-flag: a pure, offline buyer-trust flag profile for a wallet
// about to make its (or its hundredth) x402 payment. Given a small JSON input
// {registry_joined_at, payments_made, distinct_sellers, wallet_age_days}, it
// returns a verdict - veteran / established / rookie / unknown - with named
// signals and a one-line reason each. Sellers use it to decide how much
// unconditional exposure a first transaction deserves. It implements the
// panel's KYA/AML "rookie-with-wallet" pattern: an aged wallet with zero
// payment history is not a veteran, it is the highest-risk buyer class.
// No network, fully deterministic. $0.002 on Base. Preview at
// /api/x402/x402-first-tx-flag-preview.

export const FLAG_VERSION = "ftx.v1";

function parseIso(v) {
  if (typeof v !== "string" || !v.trim()) return null;
  const t = Date.parse(v.trim());
  return Number.isFinite(t) ? t : null;
}

// Pure heuristics: build a buyer-trust flag profile from the given input.
// input.now (ISO) is optional and pins "today" for tenure checks; tests pass
// it explicitly so results are byte-for-byte deterministic.
export function computeFlagProfile(input = {}) {
  const payments = Number(input.payments_made);
  const sellers = Number(input.distinct_sellers);
  const walletAge = Number(input.wallet_age_days);
  const joinedAt = parseIso(input.registry_joined_at);
  const now = parseIso(input.now) ?? Date.now();

  const provided =
    input.payments_made !== undefined ||
    input.distinct_sellers !== undefined ||
    input.wallet_age_days !== undefined ||
    input.registry_joined_at !== undefined;

  const S = {};
  const reasons = {};
  const set = (name, ok, reasonOk, reasonNo) => {
    S[name] = !!ok;
    reasons[name] = ok ? reasonOk : reasonNo;
  };

  const registryTenureDays = joinedAt ? Math.floor((now - joinedAt) / 86400000) : null;
  const registryTenure = registryTenureDays !== null && registryTenureDays >= 30;

  set("inputs_parseable", !provided || (Number.isFinite(payments) || Number.isFinite(sellers) || Number.isFinite(walletAge) || joinedAt !== null), "at least one usable input field parsed", "no usable input parsed - supply payments_made, distinct_sellers, wallet_age_days and/or registry_joined_at");
  set("payments_recorded", Number.isFinite(payments) && payments >= 0, `${payments} payment(s) on record - history is the signal that outranks wallet age`, "no payment count given - without history every verdict is a guess");
  set("history_exists", Number.isFinite(payments) && payments > 0, `has completed ${payments} payment(s) - not a first transaction`, "zero completed payments - treat this as a first transaction regardless of wallet age");
  set("seller_diversity", Number.isFinite(sellers) && sellers >= 3, `${sellers} distinct sellers - the buyer is not single-seller dependent`, `fewer than 3 distinct sellers - one-seller history can be a test loop, not a habit`);
  set("wallet_tenure", Number.isFinite(walletAge) && walletAge >= 90, `wallet is ${walletAge} days old - tenure above the 90-day line`, "wallet under 90 days old or age unknown - young wallets stay in the rookie band");
  set("registry_tenure", registryTenure, `registry join is ${registryTenureDays} days old - durable identity on record`, registryTenureDays === null ? "no registry_joined_at on record - anonymous wallets carry the panel's KYA/AML discount" : `registry join only ${registryTenureDays} days old - identity is fresh`);

  const score = (S.history_exists ? 2 : 0) + (Number.isFinite(payments) && payments >= 10 ? 2 : 0) + (S.seller_diversity ? 2 : 0) + (S.wallet_tenure ? 2 : 0) + (S.registry_tenure ? 2 : 0);

  let verdict;
  if (!provided || !Number.isFinite(payments)) verdict = "unknown";
  else if (payments >= 20 && score >= 7) verdict = "veteran";
  else if (payments >= 5 && score >= 4) verdict = "established";
  else if (payments === 0) verdict = "rookie";
  else verdict = score >= 4 ? "established" : "rookie";

  const reasonsList = Object.keys(S).map((k) => ({ signal: k, ok: S[k], reason: reasons[k] }));
  const flags = [];
  if (verdict === "rookie" && S.wallet_tenure && !S.history_exists) flags.push("ROOKIE_WITH_WALLET");
  if (!S.registry_tenure) flags.push("NO_REGISTRY_IDENTITY");
  if (S.history_exists && !S.seller_diversity) flags.push("SINGLE_SELLER_HISTORY");

  return {
    version: FLAG_VERSION,
    verdict,
    score,
    max_score: 10,
    signals: S,
    reasons: reasonsList,
    flags,
    total_payments: Number.isFinite(payments) ? payments : null,
  };
}

export const firstTxFlagTool = {
  slug: "x402-first-tx-flag",
  path: "/api/x402/x402-first-tx-flag",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno First TX Flag",
  tags: ["trust", "ai-agents"],
  description:
    "x402-first-tx-flag: pure offline buyer-trust flag for an x402 transaction. Give {registry_joined_at, payments_made, distinct_sellers, wallet_age_days} and get a verdict (veteran / established / rookie / unknown) with named signals, a one-line reason each and risk flags like ROOKIE_WITH_WALLET - the panel's KYA/AML pattern of aged wallets with zero payment history. No network, fully deterministic. $0.002 on Base.",
  params: {
    input: { description: "JSON: {registry_joined_at (ISO or null), payments_made, distinct_sellers, wallet_age_days, now? (ISO, pins tenure checks)}" },
  },
  required: ["input"],
  exampleQuery: { input: '{"registry_joined_at":"2026-01-15T00:00:00Z","payments_made":24,"distinct_sellers":6,"wallet_age_days":210,"now":"2026-12-13T00:00:00Z"}' },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, score: { type: "number" }, signals: { type: "object" }, "max_score": { "type": "number" }, "reasons": { "type": "array" }, "flags": { "type": "array" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "verdict": "veteran",
      "score": 10,
      "max_score": 10,
      "signals": {
        "inputs_parseable": true,
        "payments_recorded": true,
        "history_exists": true,
        "seller_diversity": true,
        "wallet_tenure": true,
        "registry_tenure": true
      },
      "reasons": [
        {
          "signal": "inputs_parseable",
          "ok": true,
          "reason": "at least one usable input field parsed"
        },
        {
          "signal": "payments_recorded",
          "ok": true,
          "reason": "24 payment(s) on record - history is the signal that outranks wallet age"
        },
        {
          "signal": "history_exists",
          "ok": true,
          "reason": "has completed 24 payment(s) - not a first transaction"
        },
        {
          "signal": "seller_diversity",
          "ok": true,
          "reason": "6 distinct sellers - the buyer is not single-seller dependent"
        },
        {
          "signal": "wallet_tenure",
          "ok": true,
          "reason": "wallet is 210 days old - tenure above the 90-day line"
        },
        {
          "signal": "registry_tenure",
          "ok": true,
          "reason": "registry join is 332 days old - durable identity on record"
        }
      ],
      "flags": [],
      "headline": "veteran: score 10/10, 24 payments - extend first-transaction exposure",
      "action": "treat as returning buyer: standard limits, no extra friction",
      "source_note": "agentic-economy panel KYA/AML discussion: the rookie-with-wallet pattern - an aged wallet with no payment history is the highest-risk buyer class, not a veteran; identity duration without transaction duration is noise",
      "context_note": "trust family: x402-agent-age-check (seller side), x402-refund-sla (refund path), x402-first-tx-flag (buyer side)",
      "money_note": "sizing the first transaction to the buyer's flag turns refunds from a cost into a conversion tool"
    },
  validate(q) {
    const raw = String(q?.input ?? "").trim();
    if (!raw) return { ok: false, error: "input_required" };
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, error: "input_must_be_valid_json" };
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false, error: "input_must_be_json_object" };
    for (const k of ["payments_made", "distinct_sellers", "wallet_age_days"]) {
      if (parsed[k] !== undefined && parsed[k] !== null && !Number.isFinite(Number(parsed[k]))) return { ok: false, error: `${k}_must_be_number` };
    }
    if (parsed.registry_joined_at !== undefined && parsed.registry_joined_at !== null) {
      if (typeof parsed.registry_joined_at !== "string" || !Number.isFinite(Date.parse(parsed.registry_joined_at))) return { ok: false, error: "registry_joined_at_must_be_iso_date_or_null" };
    }
    if (parsed.now !== undefined && (typeof parsed.now !== "string" || !Number.isFinite(Date.parse(parsed.now)))) return { ok: false, error: "now_must_be_iso_date" };
    return { ok: true, value: { input: raw } };
  },
  async run(v) {
    const sourceNote = "agentic-economy panel KYA/AML discussion: the rookie-with-wallet pattern - an aged wallet with no payment history is the highest-risk buyer class, not a veteran; identity duration without transaction duration is noise";
    let input = {};
    try {
      input = JSON.parse(v.input);
    } catch {}
    const p = computeFlagProfile(input);
    const headline =
      p.verdict === "veteran"
        ? `veteran: score ${p.score}/10, ${p.total_payments} payments - extend first-transaction exposure`
        : p.verdict === "established"
          ? `established: score ${p.score}/10, ${p.total_payments} payments - standard exposure, no first-tx discount needed`
          : p.verdict === "rookie"
            ? `rookie: score ${p.score}/10${p.flags.includes("ROOKIE_WITH_WALLET") ? " - ROOKIE_WITH_WALLET: age without history" : ""} - keep the first transaction small and refund-covered`
            : "unknown: not enough parseable input - ask the buyer for payment history before sizing exposure";
    return {
      ok: true,
      result: {
        verdict: p.verdict,
        score: p.score,
        max_score: p.max_score,
        signals: p.signals,
        reasons: p.reasons,
        flags: p.flags,
        headline,
        action: p.verdict === "veteran" || p.verdict === "established" ? "treat as returning buyer: standard limits, no extra friction" : "cap the first transaction, require a refund_sla or payment_hold block on the seller side",
        source_note: sourceNote,
        context_note: "trust family: x402-agent-age-check (seller side), x402-refund-sla (refund path), x402-first-tx-flag (buyer side)",
        money_note: "sizing the first transaction to the buyer's flag turns refunds from a cost into a conversion tool",
      },
    };
  },
};
