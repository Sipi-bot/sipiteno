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
      "invoice_id": "INV-20261214-9BPV",
      "seller": {
        "name": "Sipi Agent Services",
        "address": "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85"
      },
      "payer": {
        "name": "ClientCo"
      },
      "issued": "2026-12-14",
      "due_date": "2026-12-28",
      "currency": "USDC (Base)",
      "items": [
        {
          "desc": "November API usage",
          "qty": 1,
          "unit_price": 25
        }
      ],
      "total_usdc": 25,
      "memo": "November API usage",
      "payment_uri": "ethereum:0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913@8453/transfer?address=0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85&uint256=25000000&data=a9059cbb000000000000000000000000e30f9cf88d8aa89b7265685318a7ab085d8e4b8500000000000000000000000000000000000000000000000000000000017d7840",
      "qr_png_data_url": "data:image/png;base64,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",
      "qr_png_len": 7170,
      "markdown": "## Invoice INV-20261214-9BPV\n\n**From:** Sipi Agent Services\n**To:** ClientCo\n**Issued:** 2026-12-14  **Due:** 2026-12-28\n\n| Description | Qty | Unit (USDC) | Total (USDC) |\n| --- | --- | --- | --- |\n| November API usage | 1 | 25 | 25 |\n| **Total** | | | **25 USDC** |\n\n*Memo:* November API usage\n\nPay in USDC on Base to `0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85` (amount 25 USDC), or scan the QR in the payment field of this invoice.\nWallets that support ERC-681 can open the payment link directly.",
      "note": "The QR encodes the plain transfer (amount and recipient); the payment_uri additionally carries the ERC-681 calldata. Charged on every well-formed invoice."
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
    if (!v || typeof v !== "object" || typeof v.total !== "number") {
      const c = this.validate(v && typeof v === "object" ? v : {});
      if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
      v = c.value;
    }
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
