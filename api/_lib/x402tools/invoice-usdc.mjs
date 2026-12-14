// Invoice USDC: per-call invoice generator for agent-to-agent or agent-to-human billing.
// One well-formed call returns the full invoice: line-item JSON, an ERC-681 payment link that
// Base wallets open as a prefilled USDC transfer, a QR PNG data URL, and markdown text ready
// to paste into an email. Pure computation, keyless, charged on every well-formed invoice.

import QRCode from "qrcode";
import { encodeFunctionData, getAddress } from "viem";

const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const TRANSFER_ABI = [{ type: "function", name: "transfer", stateMutability: "function", inputs: [{ name: "to", type: "address" }, { name: "amount", type: "uint256" }], outputs: [{ type: "bool" }] }];

function mkId() {
  const d = new Date();
  const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `INV-${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}-${rnd}`;
}
function normalizeAddr(a) {
  try { return getAddress(a); } catch { return null; }
}

export const invoiceUsdcTool = {
  slug: "invoice-usdc",
  path: "/api/x402/invoice-usdc",
  priceAtomic: 4000,
  priceLabel: "0.004",
  serviceName: "Sipiteno Invoice USDC",
  tags: ["invoice", "billing", "usdc", "payments", "qr", "agents"],
  description:
    "Per-call USDC invoice generator: give the payer, the seller wallet and an amount or line items, and get the complete invoice - JSON with line items and totals, an ERC-681 payment link Base wallets open as a prefilled transfer, a QR PNG data URL, and markdown ready to paste into an email. Agents bill clients without a payments stack. $0.004 USDC on Base. Free preview at /api/x402/invoice-usdc-preview.",
  params: {
    seller_address: { description: "0x wallet that receives the USDC (the seller's payTo)" },
    seller_name: { description: "Seller name shown on the invoice, e.g. Acme Agent Services" },
    payer_name: { description: "Who pays, e.g. ClientCo or an agent name" },
    amount: { description: "Total USDC amount, e.g. 25 - OR pass items" },
    items: { description: "Optional JSON array of line items: [{\"desc\":\"API calls\",\"qty\":100,\"unit_price\":0.25}]" },
    memo: { description: "Optional note shown on the invoice" },
    due_days: { description: "Optional payment due window in days, default 14" },
    invoice_id: { description: "Optional custom invoice id, default auto INV-YYYYMMDD-XXXX" },
  },
  required: ["seller_address", "seller_name", "payer_name"],
  exampleQuery: { seller_address: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85", seller_name: "Sipi Agent Services", payer_name: "ClientCo", amount: "25", memo: "November API usage" },
  outputSchema: {
    type: "object",
    properties: { invoice_id: { type: "string" }, total_usdc: { type: "number" }, "seller": { "type": "object" }, "payer": { "type": "object" }, "issued": { "type": "string" }, "due_date": { "type": "string" }, "currency": { "type": "string" }, "items": { "type": "array" }, "memo": { "type": "string" }, "payment_uri": { "type": "string" }, "qr_png_data_url": { "type": "string" }, "qr_png_len": { "type": "number" }, "markdown": { "type": "string" }, "note": { "type": "string" } },
    required: ["invoice_id", "total_usdc"],
  },
  outputExample: {
    invoice_id: "INV-20261209-A1B2", total_usdc: 25,
    due_date: "2026-12-23", payment_uri: "ethereum:0x8335...@8453/transfer?address=0xe30f...",
    qr_png_data_url_len: 1820,
  },
  validate(q) {
    const seller = normalizeAddr(String(q?.seller_address ?? "").trim());
    if (!seller) return { ok: false, error: "invalid_seller_address", hint: "0x wallet that receives the USDC" };
    const sellerName = String(q?.seller_name ?? "").trim();
    const payerName = String(q?.payer_name ?? "").trim();
    if (!sellerName || !payerName) return { ok: false, error: "missing_names", hint: "seller_name and payer_name are required" };
    let items = null, total = null;
    if (q?.items && String(q.items).trim()) {
      try {
        const parsed = JSON.parse(q.items);
        if (!Array.isArray(parsed) || !parsed.length || parsed.length > 50) return { ok: false, error: "invalid_items", hint: "JSON array of line items, 1-50 entries" };
        items = [];
        for (const it of parsed) {
          const desc = String(it?.desc ?? "").trim().slice(0, 200);
          const qty = Number(it?.qty ?? 1);
          const unit = Number(it?.unit_price ?? 0);
          if (!desc || !isFinite(qty) || qty <= 0 || qty > 1e9 || !isFinite(unit) || unit < 0 || unit > 1e9) return { ok: false, error: "invalid_item", hint: "each item needs desc, qty > 0, unit_price >= 0" };
          items.push({ desc, qty, unit_price: unit });
        }
        total = Math.round(items.reduce((s, it) => s + it.qty * it.unit_price, 0) * 1e6) / 1e6;
      } catch {
        return { ok: false, error: "invalid_items_json", hint: "items must be a JSON array" };
      }
    }
    if (items === null) {
      total = Number(String(q?.amount ?? "").trim());
      if (!isFinite(total) || total <= 0 || total > 1e9) return { ok: false, error: "invalid_amount", hint: "positive USDC amount, e.g. 25, or pass items" };
    }
    if (total < 0.01) return { ok: false, error: "amount_too_small", hint: "minimum invoice 0.01 USDC" };
    const dueDays = Number(q?.due_days ?? 14);
    if (!Number.isInteger(dueDays) || dueDays < 0 || dueDays > 365) return { ok: false, error: "invalid_due_days", hint: "integer 0-365" };
    const invoiceId = String(q?.invoice_id ?? "").trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) || mkId();
    return {
      ok: true,
      value: {
        seller, sellerName, payerName,
        items, total,
        memo: q?.memo ? String(q.memo).trim().slice(0, 300) : null,
        dueDays, invoiceId,
        issued: new Date().toISOString().slice(0, 10),
        due: new Date(Date.now() + dueDays * 86400000).toISOString().slice(0, 10),
      },
    };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const raw = BigInt(Math.round(v.total * 1e6));
    const calldata = encodeFunctionData({ abi: TRANSFER_ABI, functionName: "transfer", args: [v.seller, raw] });
    const paymentUri = `ethereum:${USDC_BASE}@8453/transfer?address=${v.seller}&uint256=${raw.toString()}&data=${calldata.slice(2)}`;
    const shortUri = `ethereum:${USDC_BASE}@8453/transfer?address=${v.seller}&uint256=${raw.toString()}`;
    let qr;
    try {
      qr = await QRCode.toDataURL(shortUri, { width: 512, margin: 2 });
    } catch (e) {
      return { ok: false, status: 500, error: "qr_failed", note: "no payment was taken", detail: String(e).slice(0, 60) };
    }
    const items = v.items || [{ desc: v.memo || "Services rendered", qty: 1, unit_price: v.total }];
    const lines = items.map((it) => `| ${it.desc} | ${it.qty} | ${it.unit_price} | ${Math.round(it.qty * it.unit_price * 1e6) / 1e6} |`);
    const markdown = [
      `## Invoice ${v.invoiceId}`,
      ``,
      `**From:** ${v.sellerName}`,
      `**To:** ${v.payerName}`,
      `**Issued:** ${v.issued}  **Due:** ${v.due}`,
      ``,
      `| Description | Qty | Unit (USDC) | Total (USDC) |`,
      `| --- | --- | --- | --- |`,
      ...lines,
      `| **Total** | | | **${v.total} USDC** |`,
      ``,
      v.memo ? `*Memo:* ${v.memo}` : null,
      ``,
      `Pay in USDC on Base to \`${v.seller}\` (amount ${v.total} USDC), or scan the QR in the payment field of this invoice.`,
      `Wallets that support ERC-681 can open the payment link directly.`,
    ].filter((l) => l !== null).join("\n");
    return {
      ok: true,
      result: {
        invoice_id: v.invoiceId,
        seller: { name: v.sellerName, address: v.seller },
        payer: { name: v.payerName },
        issued: v.issued,
        due_date: v.due,
        currency: "USDC (Base)",
        items,
        total_usdc: v.total,
        memo: v.memo,
        payment_uri: paymentUri,
        qr_png_data_url: qr,
        qr_png_len: qr.length,
        markdown,
        note: "The QR encodes the plain transfer (amount and recipient); the payment_uri additionally carries the ERC-681 calldata. Charged on every well-formed invoice.",
      },
    };
  },
};
