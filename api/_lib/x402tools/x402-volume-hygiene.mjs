// x402-volume-hygiene: before anyone quotes x402 volume, separate raw from
// adjusted. The Artemis methodology filters wash and test activity out of
// raw totals - market-wide precedent: $135.7M raw vs $15.0M adjusted on x402
// as of Apr 2026, roughly 89% identified wash/test. One call answers "how
// much of this volume is real": clean / inflated / wash_heavy. Pure math,
// no network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function volumeVerdict(share_pct) {
  if (share_pct <= 10) return "clean";
  if (share_pct <= 40) return "inflated";
  return "wash_heavy";
}

export function volumeHygiene({ raw_volume_usd, raw_tx_count, wash_test_share_pct } = {}) {
  const volume = Number(raw_volume_usd);
  const tx = Number(raw_tx_count);
  const share = Number(wash_test_share_pct);

  const adjusted_volume = r2(volume * (1 - share / 100));
  const adjusted_tx = Math.round(tx * (1 - share / 100));
  const verdict = volumeVerdict(share);

  // share=100 rounds adjusted to 0 -> ratio would divide by zero; report
  // ratio as the raw volume itself ("uncountable") so the schema stays numeric
  const ratio = adjusted_volume > 0 ? r2(volume / adjusted_volume) : volume;

  const ratioLabel = adjusted_volume > 0 ? `${ratio}x` : "uncountable (adjusted rounds to 0)";
  const copy = {
    clean: {
      money_note: "volume hygiene: wash/test share is small, so the raw quote is close to real activity - quote it with the adjusted figure attached and move on",
      headline: `clean: ${share}% wash/test leaves ${adjusted_volume.toFixed(2)} USD adjusted from ${volume.toFixed(2)} USD raw (${ratioLabel}) - the raw quote is honest`,
      action: "quote both raw and adjusted in any x402 volume claim; keep citing the Artemis-style adjusted figure so buyers see the filtered number",
    },
    inflated: {
      money_note: "volume hygiene: a material slice of the raw total is wash/test activity - the raw quote oversells the market, so lead with adjusted and say so",
      headline: `inflated: ${share}% wash/test cuts ${volume.toFixed(2)} USD raw to ${adjusted_volume.toFixed(2)} USD adjusted (${ratioLabel}) - quote adjusted, not raw`,
      action: "publish the adjusted figure as the headline number with raw as the denominator note; never let a raw-only quote stand uncorrected",
    },
    wash_heavy: {
      money_note: "volume hygiene: the raw total is mostly wash/test activity - market precedent (Artemis methodology, Apr 2026) filtered $135.7M raw down to $15.0M adjusted, and this quote is worse - adjusted is the only honest number",
      headline: `wash_heavy: ${share}% wash/test collapses ${volume.toFixed(2)} USD raw to ${adjusted_volume.toFixed(2)} USD adjusted (${ratioLabel}) - the raw quote is not a real market`,
      action: "do not quote the raw number at all - report adjusted only, flag the wash/test share, and treat any raw-only claim as inflated",
    },
  };

  return {
    raw_volume_usd: r2(volume),
    raw_tx_count: tx,
    wash_test_share_pct: share,
    adjusted_volume,
    adjusted_tx,
    inflation_ratio: ratio,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const volumeHygieneTool = {
  slug: "x402-volume-hygiene",
  path: "/api/x402/x402-volume-hygiene",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Volume Hygiene Check",
  tags: ["agent-tools", "x402"],
  description:
    "x402 volume hygiene check: Before quoting x402 volume, x402-volume-hygiene separates raw from adjusted per the Artemis methodology that filters wash/test activity - market precedent: $135.7M raw vs $15.0M adjusted on x402 as of Apr 2026 (~89% wash/test). Returns adjusted_volume, inflation_ratio, clean / inflated / wash_heavy. Pure math, no network. $0.002 on Base. Params: raw_volume_usd= (required), raw_tx_count= (required), wash_test_share_pct= (required).",
  params: {
    raw_volume_usd: { description: "raw quoted volume in USD, required, number > 0" },
    raw_tx_count: { description: "raw transaction count, required, integer >= 1" },
    wash_test_share_pct: { description: "wash/test share of the raw total in percent, required, 0-100" },
  },
  required: ["raw_volume_usd", "raw_tx_count", "wash_test_share_pct"],
  exampleQuery: {
    raw_volume_usd: "135700000",
    raw_tx_count: "178300000",
    wash_test_share_pct: "89",
  },
  outputSchema: {
    type: "object",
    properties: {
      raw_volume_usd: { type: "number" },
      raw_tx_count: { type: "number" },
      wash_test_share_pct: { type: "number" },
      adjusted_volume: { type: "number" },
      adjusted_tx: { type: "number" },
      inflation_ratio: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["raw_volume_usd", "raw_tx_count", "wash_test_share_pct", "adjusted_volume", "adjusted_tx", "inflation_ratio", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "raw_volume_usd": 135700000,
      "raw_tx_count": 178300000,
      "wash_test_share_pct": 89,
      "adjusted_volume": 14927000,
      "adjusted_tx": 19613000,
      "inflation_ratio": 9.09,
      "verdict": "wash_heavy",
      "money_note": "volume hygiene: the raw total is mostly wash/test activity - market precedent (Artemis methodology, Apr 2026) filtered $135.7M raw down to $15.0M adjusted, and this quote is worse - adjusted is the only honest number",
      "headline": "wash_heavy: 89% wash/test collapses 135700000.00 USD raw to 14927000.00 USD adjusted (9.09x) - the raw quote is not a real market",
      "action": "do not quote the raw number at all - report adjusted only, flag the wash/test share, and treat any raw-only claim as inflated"
    },
  validate(q) {
    if (q?.raw_volume_usd === undefined || String(q.raw_volume_usd).trim() === "") return { ok: false, error: "RAW_VOLUME_USD_REQUIRED" };
    const volume = Number(q.raw_volume_usd);
    if (!Number.isFinite(volume) || volume <= 0) return { ok: false, error: "RAW_VOLUME_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.raw_tx_count === undefined || String(q.raw_tx_count).trim() === "") return { ok: false, error: "RAW_TX_COUNT_REQUIRED" };
    const tx = Number(q.raw_tx_count);
    if (!Number.isInteger(tx) || tx < 1) return { ok: false, error: "RAW_TX_COUNT_INVALID (INTEGER >= 1)" };
    if (q?.wash_test_share_pct === undefined || String(q.wash_test_share_pct).trim() === "") return { ok: false, error: "WASH_TEST_SHARE_PCT_REQUIRED" };
    const share = Number(q.wash_test_share_pct);
    if (!Number.isFinite(share) || share < 0 || share > 100) return { ok: false, error: "WASH_TEST_SHARE_PCT_INVALID (NUMBER 0-100)" };
    return { ok: true, value: {
      raw_volume_usd: volume,
      raw_tx_count: tx,
      wash_test_share_pct: share,
    } };
  },
  async run(v) {
    return volumeHygiene(v);
  },
};

export default volumeHygieneTool;
