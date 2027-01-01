// x402-receipt-verdict: merchant-side dispute-defense verdict. settle-verify and
// payment-proof are BUYER-side checks (min_amount). This one asserts the MERCHANT's
// exact terms: tx settled, went to my payTo, in the exact USDC amount I charged, in
// USDC (not a lookalike token), and inside my dispute window. Returns a filing-ready
// exhibit + dispute note a support or chargeback team can paste into a case. Charged
// $0.05 only when the receipt resolves (unknown tx hash costs nothing).

import { readBaseChainReceipt, usdcDecimalBounds } from "../settlement-transfer-proof.mjs";

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"; // native USDC on Base
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const RPCS = ["https://base-rpc.publicnode.com", "https://base.drpc.org", "https://mainnet.base.org"];
const UA = { "User-Agent": "sipiteno-x402/2.2", Accept: "application/json" };

async function rpc(method, params, fetchImpl) {
  let lastErr = "no_rpc";
  for (const url of RPCS) {
    try {
      const res = await (fetchImpl || fetch)(url, {
        method: "POST",
        headers: { ...UA, "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) { lastErr = `http_${res.status}`; continue; }
      const j = await res.json();
      if (j.error) { lastErr = String(j.error.message || "rpc_error").slice(0, 80); continue; }
      return j.result;
    } catch (e) { lastErr = String(e?.message || e).slice(0, 80); }
  }
  throw new Error(lastErr);
}

function padAddr(addr) { return "0x" + String(addr).toLowerCase().replace(/^0x/, "").padStart(64, "0"); }

export function receiptVerdict({ tx, pay_to, amount, max_age_hours }, live) {
  const r2 = (x) => Math.round(x * 100) / 100;
  const r4 = (x) => Math.round(x * 10000) / 10000;
  const payToLc = String(pay_to).toLowerCase();
  const expectedAtomic = usdcDecimalBounds(amount, "exact");
  const windowHours = Number.isFinite(Number(max_age_hours)) && Number(max_age_hours) > 0 ? Number(max_age_hours) : 720;

  if (!live.status) {
    // status 0x0 = reverted; caller routes this as receipt_reverted with zero payment claim
  }
  const settled = live.status === "0x1";
  const transfers = (Array.isArray(live.logs) ? live.logs : []).filter(
    (lg) => lg && lg.removed !== true && String(lg.address || "").toLowerCase() === USDC.toLowerCase() && Array.isArray(lg.topics) && lg.topics.length === 3 &&
      String(lg.topics[0] || "").toLowerCase() === TRANSFER_TOPIC && /^0x0{24}[0-9a-fA-F]{40}$/.test(String(lg.topics[1] || "")) &&
      String(lg.topics[2] || "").toLowerCase() === padAddr(payToLc) && typeof lg.data === "string" && /^0x[0-9a-fA-F]{64}$/.test(lg.data)
  );
  const atomicToPayTo = transfers.reduce((s, lg) => s + BigInt(lg.data), 0n);
  const usdcToPayTo = Number(atomicToPayTo) / 1e6;
  const tokenOk = transfers.length > 0;
  const recipientOk = tokenOk;
  const amountExact = expectedAtomic !== null && transfers.filter((lg) => BigInt(lg.data) === expectedAtomic).length === 1 && transfers.length === 1;
  const blockTime = live.block_time ? new Date(live.block_time) : null;
  const ageHours = blockTime ? (Date.now() - blockTime.getTime()) / 3.6e6 : null;
  const withinWindow = ageHours === null ? false : ageHours <= windowHours;

  let verdict, reason, action;
  if (!settled) {
    verdict = "receipt_reverted";
    reason = `tx ${tx} reached the chain but reverted (status 0x0) - no settlement happened, so no service was owed`;
    action = "do not deliver against this hash; treat the claim as unpaid and ask the buyer for a settled tx";
  } else if (!tokenOk) {
    verdict = "receipt_mismatch";
    reason = `tx settled but no USDC Transfer to ${pay_to} is in its logs - either the recipient address differs or the payment used another token`;
    action = "reject the receipt: the settlement does not name your payTo in USDC; request the correct tx before delivering";
  } else if (!amountExact) {
    verdict = "receipt_mismatch";
    reason = `settled to your payTo but for ${r4(usdcToPayTo)} USDC, not the ${r4(Number(amount))} USDC you charged (${atomicToPayTo} vs ${expectedAtomic} atomic units)`;
    action = usdcToPayTo > Number(amount)
      ? "settlement overpays your terms: deliver, and reconcile the surplus in your ledger"
      : "settlement underpays your terms: do not deliver full value until the difference settles or you accept partial";
  } else if (!withinWindow) {
    verdict = "receipt_stale";
    reason = `settlement is exact (${r4(usdcToPayTo)} USDC to ${pay_to}) but the tx is ${r2(ageHours)}h old, outside your ${windowHours}h dispute window`;
    action = "valid as payment evidence but late for a dispute filing; flag the claim as out-of-window for your PSP";
  } else {
    verdict = "receipt_valid";
    reason = `tx settled: exactly ${r4(usdcToPayTo)} USDC to ${pay_to}, ${r2(ageHours)}h old, inside your ${windowHours}h dispute window`;
    action = "accept: file the exhibit below as proof of settlement for this purchase";
  }

  const exhibit = {
    network: "base",
    tx,
    block_number: live.block_number,
    block_time: live.block_time || null,
    payer: transfers[0] ? "0x" + transfers[0].topics[1].slice(26).toLowerCase() : null,
    payee: payToLc,
    amount_usdc: r4(usdcToPayTo),
    token: USDC,
    token_symbol: "USDC",
    expected_amount_usdc: r4(Number(amount)),
    verdict,
  };
  const disputeNote = `Agent-payment receipt check (Sipiteno x402-receipt-verdict). Base tx ${tx} (block ${live.block_number}, ${live.block_time || "time unavailable"}) carries a USDC (0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913) Transfer of ${r4(usdcToPayTo)} USDC to ${payToLc}. Expected charge: ${r4(Number(amount))} USDC. Verdict: ${verdict}. ${reason}`;

  return {
    verdict,
    reason,
    action,
    checks: {
      settled,
      recipient_is_pay_to: recipientOk,
      token_is_usdc_base: tokenOk,
      amount_exact: amountExact,
      within_dispute_window: withinWindow,
    },
    amount_usdc: r4(usdcToPayTo),
    expected_amount_usdc: r4(Number(amount)),
    age_hours: ageHours === null ? null : r2(ageHours),
    dispute_window_hours: windowHours,
    exhibit,
    dispute_note: disputeNote,
    checked_at: new Date().toISOString(),
    headline: `receipt verdict: ${verdict} - ${r4(usdcToPayTo)} USDC vs ${r4(Number(amount))} USDC expected on tx ${tx.slice(0, 14)}...`,
    source: "Base JSON-RPC receipts (PublicNode, drpc, mainnet.base.org); native USDC contract",
    formula_note: `verdicts: receipt_valid (settled AND exact USDC amount to pay_to AND within window), receipt_mismatch (settled but token, recipient or amount differs), receipt_reverted (status 0x0), receipt_stale (exact but older than max_age_hours, default ${720}h). Amounts compare in atomic units (6 decimals). Charged only when the receipt resolves.`,
  };
}

export const receiptVerdictTool = {
  slug: "x402-receipt-verdict",
  path: "/api/x402/x402-receipt-verdict",
  method: "GET",
  priceAtomic: 50000,
  priceLabel: "0.05",
  serviceName: "Sipiteno Receipt Verdict",
  tags: ["x402", "receipt", "dispute", "chargeback", "merchant", "usdc", "verdict", "evidence"],
  description:
    "x402-receipt-verdict: merchant-side dispute-defense verdict for agent payments. Send a Base tx hash plus your terms (payTo, exact USDC amount, dispute window); get receipt_valid / receipt_mismatch / receipt_reverted / receipt_stale with a filing-ready exhibit and dispute note for your PSP. $0.05 USDC on Base. Charged only when the receipt resolves; unknown tx hashes cost nothing. Free preview at /api/x402/x402-receipt-verdict-preview.",
  params: {
    tx: { type: "string", description: "Base transaction hash (0x, 64 hex) of the agent payment" },
    pay_to: { type: "string", description: "Your payTo address the payment should name" },
    amount: { type: "number", description: "Exact USDC amount you charged, e.g. 0.05" },
    max_age_hours: { type: "number", description: "Optional dispute window in hours (default 720 = 30 days)" },
  },
  required: ["tx", "pay_to", "amount"],
  exampleQuery: {
    // Real settled canary payment to Sipiteno, 2026-12-27. The old all-zero
    // example always returned tx_not_found in preview.
    tx: "0xee10954c029da48ed669a684fe450acbc7fd802bbc8be11a12402de6da5c6d93",
    pay_to: "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2",
    amount: "0.02",
    max_age_hours: "720",
  },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string" },
      reason: { type: "string" },
      action: { type: "string" },
      checks: {
        type: "object",
        properties: {
          settled: { type: "boolean" },
          recipient_is_pay_to: { type: "boolean" },
          token_is_usdc_base: { type: "boolean" },
          amount_exact: { type: "boolean" },
          within_dispute_window: { type: "boolean" },
        },
      },
      amount_usdc: { type: "number" },
      expected_amount_usdc: { type: "number" },
      age_hours: { type: ["number", "null"] },
      dispute_window_hours: { type: "number" },
      exhibit: {
        type: "object",
        properties: {
          network: { type: "string" }, tx: { type: "string" }, block_number: { type: "number" },
          block_time: { type: ["string", "null"] }, payer: { type: ["string", "null"] },
          payee: { type: "string" }, amount_usdc: { type: "number" }, token: { type: "string" },
          token_symbol: { type: "string" }, expected_amount_usdc: { type: "number" }, verdict: { type: "string" },
        },
        required: ["network", "tx", "payee", "amount_usdc", "token", "token_symbol", "expected_amount_usdc", "verdict"],
      },
      dispute_note: { type: "string" },
      checked_at: { type: "string" },
      headline: { type: "string" },
      source: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "checks", "amount_usdc", "expected_amount_usdc", "dispute_window_hours", "exhibit", "dispute_note", "checked_at", "headline"],
  },
  outputExample: {
    verdict: "receipt_valid",
    checks: { settled: true, recipient_is_pay_to: true, token_is_usdc_base: true, amount_exact: true, within_dispute_window: true },
    amount_usdc: 0.05,
    expected_amount_usdc: 0.05,
    age_hours: 2.1,
    dispute_window_hours: 720,
    exhibit: {
      network: "base", tx: "0xabc...", block_number: 65500000, block_time: "2026-12-19T08:00:00Z",
      payer: "0x54f1da66584ecafe93ae0b8eb9f780cdc39773f4", payee: "0xd9f5d6c343cd83e1b35d5ae4039a1213cb9c3ef2",
      amount_usdc: 0.05, token: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", token_symbol: "USDC",
      expected_amount_usdc: 0.05, verdict: "receipt_valid",
    },
    dispute_note: "Agent-payment receipt check (Sipiteno x402-receipt-verdict). Base tx 0xabc... carries a USDC Transfer of 0.05 USDC to 0xD9F5...f2. Expected charge: 0.05 USDC. Verdict: receipt_valid.",
    checked_at: "2026-12-19T10:30:00.000Z",
    headline: "receipt verdict: receipt_valid - 0.05 USDC vs 0.05 USDC expected on tx 0xabc...)",
    source: "Base JSON-RPC receipts (PublicNode, drpc, mainnet.base.org); native USDC contract",
    formula_note: "verdicts: receipt_valid (settled AND exact USDC amount to pay_to AND within window), receipt_mismatch (settled but token, recipient or amount differs), receipt_reverted (status 0x0), receipt_stale (exact but older than max_age_hours, default 720h).",
  },
  validate(v) {
    const errors = [];
    const tx = String(v?.tx || "").trim();
    if (!/^0x[0-9a-fA-F]{64}$/.test(tx)) errors.push("TX_INVALID (64-hex 0x transaction hash)");
    const payTo = String(v?.pay_to || "").trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(payTo)) errors.push("PAY_TO_INVALID (40-hex 0x address)");
    const amt = Number(v?.amount);
    if (!Number.isFinite(amt) || amt <= 0) errors.push("AMOUNT_INVALID (POSITIVE NUMBER)");
    const win = v?.max_age_hours;
    if (win !== undefined && win !== "" && (!Number.isFinite(Number(win)) || Number(win) <= 0)) errors.push("MAX_AGE_HOURS_INVALID (POSITIVE NUMBER)");
    if (errors.length) return { ok: false, error: errors.join("; ") };
    const value = { tx, pay_to: payTo, amount: amt };
    if (win !== undefined && win !== "") value.max_age_hours = Number(win);
    return { ok: true, value };
  },
  async run(_q, { fetch: fetchImpl } = {}) {
    const f = fetchImpl || fetch;
    const q = _q || {};
    let receipt, block;
    try {
      const chainRead = await readBaseChainReceipt(RPCS, q.tx, f, UA);
      if (chainRead.wrongChain) return { ok: false, status: 502, error: "wrong_chain", note: "no payment was taken" };
      receipt = chainRead.receipt;
    } catch {
      return { ok: false, status: 502, error: "chain_unresolved", note: "no payment was taken" };
    }
    if (!receipt) {
      return { ok: false, status: 502, error: "tx_not_found", note: "no such tx on Base (checked 3 RPCs); no payment was taken" };
    }
    let blockTime = null;
    try {
      block = await rpc("eth_getBlockByNumber", [receipt.blockNumber, false], f);
      if (block?.timestamp) blockTime = new Date(Number(BigInt(block.timestamp)) * 1000).toISOString();
    } catch { blockTime = null; }
    const live = {
      status: receipt.status,
      logs: receipt.logs || [],
      block_number: Number(BigInt(receipt.blockNumber)),
      block_time: blockTime,
    };
    return { ok: true, result: receiptVerdict(q, live) };
  },
};
