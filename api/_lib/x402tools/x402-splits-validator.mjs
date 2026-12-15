// x402-splits-validator: validate a Solana x402 payment splits config before it
// hits the chain. Per the merged x402 splits spec (@x402/svm 2.33.0, PR 3968):
// distinct wallets, positive integer atomic amounts, <=8 splits, optional memo.
// Pure deterministic check - no network. Charged $0.003 when the verdict resolves.

const MAX_SPLITS = 8; // transaction size cap
const MAX_MEMO = 64; // memo is optional and never lands on-chain

function isPositiveInteger(n) {
  return typeof n === "number" && Number.isInteger(n) && n > 0;
}

function toPositiveInteger(raw) {
  if (typeof raw === "number") return isPositiveInteger(raw) ? raw : null;
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    const n = Number(raw.trim());
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  return null;
}

function parseSplits(raw) {
  if (Array.isArray(raw)) return { ok: true, splits: raw };
  if (typeof raw !== "string" || !raw.trim()) return { ok: false };
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { ok: false };
    return { ok: true, splits: parsed };
  } catch {
    return { ok: false };
  }
}

export const splitsValidatorTool = {
  slug: "x402-splits-validator",
  path: "/api/x402/x402-splits-validator",
  method: "GET",
  priceAtomic: 3000,
  priceLabel: "0.003",
  serviceName: "Sipiteno x402 Splits Validator",
  tags: ["x402", "splits", "solana", "sellers"],
  description:
    "x402-splits-validator: Check a Solana x402 splits config before you ship it. Send pay_to plus a JSON array of splits (wallet, amount_atomic, optional memo <=64 chars) and get a verdict: duplicate wallets, pay_to overlap, zero or non-integer amounts, missing wallets, over 8 splits (tx size cap) and long memos are caught. Reports sum_splits so your merchant remainder stays positive. Deterministic, no network. Charged $0.003 USDC on Base. Free preview at /api/x402/x402-splits-validator-preview.",
  params: {
    pay_to: { description: "Merchant wallet that receives the remainder (base58 or 0x-style string)" },
    splits: {
      description:
        'JSON array of 1-8 split objects: {"wallet": "...", "amount_atomic": 1000, "memo": "optional <=64 chars"}',
    },
    chain: { description: 'Optional chain, default "solana"' },
  },
  required: ["pay_to", "splits"],
  exampleQuery: {
    pay_to: "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM",
    splits: '[{"wallet":"4Nd1mBQtrMJVYVfKf2PJy9NZ8Z1ogpKz9T6y6VjKxWcP","amount_atomic":1000,"memo":"royalty"}]',
    chain: "solana",
  },
  outputSchema: {
    type: "object",
    properties: {
      valid: { type: "boolean" },
      errors: { type: "array", items: { type: "string" } },
      warnings: { type: "array", items: { type: "string" } },
      summary: { type: "string" },
      checked_at: { type: "string" },
    },
    required: ["valid", "errors", "warnings", "summary", "checked_at"],
  },
  outputExample: {
    valid: true,
    errors: [],
    warnings: [],
    summary: "valid: 1 split(s), sum_splits 1000 atomic; merchant remainder is pay_to minus 1000",
    checked_at: "2026-12-15T10:00:00.000Z",
  },
  validate(q) {
    const payTo = String(q?.pay_to ?? "").trim();
    if (!payTo) return { ok: false, error: "missing_pay_to", hint: "pay_to is required (base58 or 0x-style wallet string)" };
    const parsed = parseSplits(q?.splits);
    if (!parsed.ok) {
      return { ok: false, error: "invalid_splits", hint: "splits must be a JSON array of 1-8 objects {wallet, amount_atomic, memo?}" };
    }
    const splits = parsed.splits;
    if (splits.length < 1) return { ok: false, error: "empty_splits", hint: "at least one split is required" };
    if (splits.length > MAX_SPLITS) return { ok: false, error: "too_many_splits", hint: "at most " + MAX_SPLITS + " splits fit in one transaction" };
    for (let i = 0; i < splits.length; i++) {
      const s = splits[i] || {};
      if (!String(s.wallet ?? "").trim()) return { ok: false, error: "invalid_split_" + i, hint: "each split needs a non-empty wallet" };
      if (!toPositiveInteger(s.amount_atomic)) return { ok: false, error: "invalid_split_" + i, hint: "amount_atomic must be a positive integer (atomic units)" };
    }
    const chain = String(q?.chain ?? "solana").trim().toLowerCase() || "solana";
    return { ok: true, value: { pay_to: payTo, splits, chain } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    void fetchImpl; // deterministic check: injected fetch accepted but never used
    const errors = [];
    const warnings = [];

    const parsed = parseSplits(v.splits);
    const splits = parsed.ok ? parsed.splits : null;

    if (!String(v.pay_to ?? "").trim()) errors.push("missing_pay_to: pay_to is required");
    if (!splits || splits.length === 0) {
      errors.push("empty_splits: at least one split is required");
    } else {
      if (splits.length > MAX_SPLITS) {
        errors.push("too_many_splits: " + splits.length + " splits exceed the " + MAX_SPLITS + "-split transaction size cap");
      }
      const seen = new Map();
      let sum = 0;
      splits.forEach((s, i) => {
        const wallet = String(s?.wallet ?? "").trim();
        if (!wallet) {
          errors.push("split_" + i + ": wallet is missing or empty");
        } else if (seen.has(wallet)) {
          errors.push("split_" + i + ": duplicate wallet " + wallet + " (first used in split_" + seen.get(wallet) + ") - wallets must be distinct");
        } else {
          seen.set(wallet, i);
        }
        if (wallet && wallet === String(v.pay_to).trim()) {
          errors.push("split_" + i + ": wallet equals pay_to - splits must not pay the merchant wallet twice");
        }
        const amount = toPositiveInteger(s?.amount_atomic);
        if (!amount) {
          errors.push("split_" + i + ": amount_atomic must be a positive integer (got " + JSON.stringify(s?.amount_atomic ?? null) + ")");
        } else {
          sum += amount;
        }
        if (s?.memo != null) {
          if (typeof s.memo !== "string") {
            errors.push("split_" + i + ": memo must be a string");
          } else if (s.memo.length > MAX_MEMO) {
            warnings.push("split_" + i + ": memo is " + s.memo.length + " chars, over the " + MAX_MEMO + "-char limit - shorten it");
          } else if (s.memo.length > 0) {
            warnings.push("split_" + i + ": info - memo is carried off-chain only, it never lands on-chain");
          }
        }
      });
      if (sum === 0 && !errors.some((e) => e.includes("amount_atomic"))) {
        warnings.push("sum_splits is 0 atomic - every split is worth nothing, check your amounts");
      }
      if (errors.length === 0) {
        warnings.push("merchant remainder is not validated here: confirm pay_to amount minus sum_splits (" + sum + ") stays positive");
      }
      var sumSplits = sum;
    }

    const valid = errors.length === 0;
    const checkedAt = new Date().toISOString();
    const summary = valid
      ? "valid: " + splits.length + " split(s), sum_splits " + sumSplits + " atomic; wallets distinct and disjoint from pay_to"
      : "invalid: " + errors.length + " error(s) - " + errors[0];

    return {
      ok: true,
      result: {
        valid,
        errors,
        warnings,
        summary,
        checked_at: checkedAt,
      },
    };
  },
};
