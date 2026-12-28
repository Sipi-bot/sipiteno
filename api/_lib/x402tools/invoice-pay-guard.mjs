// Invoice Pay Guard: pre-sign verdict for an agent about to settle a dynamic
// upto x402 invoice, where the authorization cap can be far above the real
// invoice (for example a gift-card or top-up checkout). Cross-field check of
// cap vs expected vs quoted amount, price-lock expiry, payee binding, scheme
// and already-paid state, in one deterministic call. Seller door.
// Checks supplied fields only. It does not fetch the invoice, does not pay,
// and does not verify delivery. invoice_id is echoed only, never stored.

export const DISCLAIMER =
  "Checks supplied fields only; does not fetch the invoice, does not pay, and does not verify delivery. A pay verdict means the supplied fields are consistent, not that the invoice itself is genuine.";

const round6 = (n) => Math.round(n * 1e6) / 1e6;

function parseAmount(raw) {
  if (raw === undefined || raw === null || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(String(raw).trim());
  return Number.isFinite(n) ? n : NaN;
}

function parseBool(raw) {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw === "boolean") return raw;
  const s = String(raw).trim().toLowerCase();
  if (["true", "1", "yes"].includes(s)) return true;
  if (["false", "0", "no"].includes(s)) return false;
  return NaN;
}

function cleanString(raw, max) {
  if (raw === undefined || raw === null) return null;
  const s = String(raw).trim();
  return s ? s.slice(0, max) : null;
}

export function validateInvoicePay(q = {}) {
  const expected = parseAmount(q.expected_amount_usd);
  const quoted = parseAmount(q.quoted_amount_usd);
  if (expected === null || Number.isNaN(expected) || expected <= 0) {
    return { ok: false, error: "invalid_expected_amount_usd", hint: "expected_amount_usd=25 (positive number, required)" };
  }
  if (quoted === null || Number.isNaN(quoted) || quoted <= 0) {
    return { ok: false, error: "invalid_quoted_amount_usd", hint: "quoted_amount_usd=25 (positive number, required)" };
  }
  const maxAuthorized = parseAmount(q.max_authorized_usd);
  if (Number.isNaN(maxAuthorized) || (maxAuthorized !== null && maxAuthorized < 0)) {
    return { ok: false, error: "invalid_max_authorized_usd", hint: "max_authorized_usd=25 (number, optional)" };
  }
  let scheme = cleanString(q.scheme, 16);
  if (scheme !== null) {
    scheme = scheme.toLowerCase();
    if (scheme !== "exact" && scheme !== "upto") {
      return { ok: false, error: "invalid_scheme", hint: "scheme=exact or scheme=upto" };
    }
  }
  const alreadyPaid = parseBool(q.already_paid);
  if (Number.isNaN(alreadyPaid)) {
    return { ok: false, error: "invalid_already_paid", hint: "already_paid=true or already_paid=false" };
  }
  let expiresAt = cleanString(q.expires_at, 64);
  if (expiresAt !== null && Number.isNaN(Date.parse(expiresAt))) {
    return { ok: false, error: "invalid_expires_at", hint: "expires_at=2027-01-01T00:00:00Z (ISO timestamp)" };
  }
  return {
    ok: true,
    value: {
      expected_amount_usd: expected,
      quoted_amount_usd: quoted,
      max_authorized_usd: maxAuthorized,
      scheme,
      payee: cleanString(q.payee, 256),
      expected_payee: cleanString(q.expected_payee, 256),
      network: cleanString(q.network, 64),
      expires_at: expiresAt,
      already_paid: alreadyPaid,
      invoice_id: cleanString(q.invoice_id, 128),
    },
  };
}

export function auditInvoicePay(input, now = new Date()) {
  const expected = input.expected_amount_usd;
  const quoted = input.quoted_amount_usd;
  const maxAuthorized = input.max_authorized_usd;
  const delta = round6(quoted - expected);
  const issues = [];
  const critical = (code, detail) => issues.push({ code, severity: "critical", detail });
  const review = (code, detail) => issues.push({ code, severity: "review", detail });

  if (input.already_paid === true) {
    critical("already_paid", "invoice is marked already paid; signing again would double-pay");
  }
  if (maxAuthorized !== null && maxAuthorized !== undefined && quoted > maxAuthorized) {
    critical("quoted_above_max_authorized", `quoted ${quoted} USD exceeds the authorized cap ${maxAuthorized} USD; do not sign above the cap`);
  }
  const aboveExpectedCritical = delta > 0.5 && delta > expected * 0.02;
  if (aboveExpectedCritical) {
    critical("amount_above_expected", `quoted ${quoted} USD is ${delta} USD above the expected ${expected} USD (more than 2% and more than $0.50)`);
  } else if (delta !== 0) {
    review("amount_drift_within_tolerance", `quoted ${quoted} USD differs from expected ${expected} USD by ${delta} USD, within the 2% / $0.50 tolerance; confirm the drift is intended`);
  }
  if (input.expires_at) {
    const expiresMs = Date.parse(input.expires_at);
    const nowMs = now.getTime();
    if (expiresMs <= nowMs) {
      critical("price_lock_expired", `price lock expired at ${input.expires_at}; request a fresh quote before signing`);
    } else if (expiresMs - nowMs <= 60_000) {
      review("expires_within_60s", `price lock expires at ${input.expires_at}, within 60 seconds; signing may race the expiry`);
    }
  } else {
    review("expires_at_missing", "no expires_at supplied, so the price-lock expiry cannot be checked");
  }
  if (input.payee && input.expected_payee && input.payee.trim().toLowerCase() !== input.expected_payee.trim().toLowerCase()) {
    critical("payee_mismatch", "payee does not match expected_payee; do not sign a payment to a different payee");
  }
  if (input.scheme === "upto") {
    if (maxAuthorized === null || maxAuthorized === undefined) {
      review("max_authorized_missing", "scheme is upto but no max_authorized_usd supplied, so the cap you would sign cannot be checked against the invoice");
    } else if (maxAuthorized > quoted * 2) {
      review("cap_far_above_invoice", `upto cap ${maxAuthorized} USD is more than twice the quoted invoice ${quoted} USD; sign a cap of ${quoted} USD instead`);
    }
  }
  if (!input.network) {
    review("network_missing", "no network supplied, so the settlement network cannot be checked against the invoice");
  }

  let score = 100;
  for (const i of issues) score -= i.severity === "critical" ? 40 : 10;
  score = Math.max(0, score);
  const verdict = issues.some((i) => i.severity === "critical") ? "do_not_pay" : issues.length ? "review" : "pay";
  return { verdict, score, issues, safe_authorization_cap_usd: quoted, amount_delta_usd: delta };
}

export const invoicePayGuardTool = {
  slug: "invoice-pay-guard",
  path: "/api/x402/invoice-pay-guard",
  priceAtomic: 30000,
  priceLabel: "0.03",
  serviceName: "Sipiteno Invoice Pay Guard",
  tags: ["payments", "x402", "invoice", "agent-wallet", "seller"],
  description:
    "Before your agent signs an upto invoice authorization, check the cap against the real invoice: amount drift, expired price lock, wrong payee, double-pay. One verdict: pay, do_not_pay, or review, with the safe cap to sign. Inputs: expected_amount_usd and quoted_amount_usd required; optional max_authorized_usd, scheme exact|upto, payee, expected_payee, network, expires_at, already_paid, invoice_id. For agent wallet operators and shopping agents about to settle a dynamic upto invoice. Checks supplied fields only; does not fetch the invoice, pay, or verify delivery. $0.03 USDC. Free preview at /api/x402/invoice-pay-guard-preview.",
  params: {
    expected_amount_usd: { description: "Amount the agent expected to pay for this invoice, in USD (required)", pattern: "^[0-9]+(\\.[0-9]+)?$" },
    quoted_amount_usd: { description: "Amount on the invoice or quote about to be signed, in USD (required)", pattern: "^[0-9]+(\\.[0-9]+)?$" },
    max_authorized_usd: { description: "Authorization cap the agent would sign, in USD (optional, checked on upto)", pattern: "^[0-9]+(\\.[0-9]+)?$" },
    scheme: { description: "Payment scheme: exact or upto (optional)", pattern: "^(exact|upto)$" },
    payee: { description: "Payee on the invoice or authorization (optional)" },
    expected_payee: { description: "Payee the agent expected; mismatch with payee is do_not_pay (optional)" },
    network: { description: "Settlement network, for example eip155:8453 (optional)" },
    expires_at: { description: "Price-lock expiry as an ISO timestamp (optional)" },
    already_paid: { description: "true if this invoice was already paid; true is do_not_pay (optional)", pattern: "^(true|false)$" },
    invoice_id: { description: "Invoice identifier, echoed only and never stored (optional)" },
  },
  required: ["expected_amount_usd", "quoted_amount_usd"],
  exampleQuery: {
    expected_amount_usd: "25",
    quoted_amount_usd: "25",
    max_authorized_usd: "25",
    scheme: "upto",
    payee: "0x1111111111111111111111111111111111111111",
    expected_payee: "0x1111111111111111111111111111111111111111",
    network: "eip155:8453",
    expires_at: "2099-01-01T00:00:00Z",
    already_paid: "false",
    invoice_id: "example-invoice-1",
  },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["pay", "do_not_pay", "review"] },
      score: { type: "integer" },
      issues: { type: "array" },
      safe_authorization_cap_usd: { type: "number" },
      amount_delta_usd: { type: "number" },
      checked_at: { type: "string" },
    },
    required: ["verdict", "score", "issues", "safe_authorization_cap_usd", "amount_delta_usd", "checked_at"],
  },
  outputExample: {
    verdict: "pay",
    score: 100,
    issues: [],
    safe_authorization_cap_usd: 25,
    amount_delta_usd: 0,
    checked_at: "2026-12-29T00:00:00.000Z",
    invoice_id: "example-invoice-1",
    disclaimer: DISCLAIMER,
  },
  validate: validateInvoicePay,
  async run(input = {}) {
    const v = validateInvoicePay(input);
    if (!v.ok) return v;
    const audit = auditInvoicePay(v.value);
    return {
      ok: true,
      result: {
        ...audit,
        expected_amount_usd: v.value.expected_amount_usd,
        quoted_amount_usd: v.value.quoted_amount_usd,
        max_authorized_usd: v.value.max_authorized_usd,
        scheme: v.value.scheme,
        network: v.value.network,
        invoice_id: v.value.invoice_id,
        checked_at: new Date().toISOString(),
        disclaimer: DISCLAIMER,
      },
    };
  },
};
