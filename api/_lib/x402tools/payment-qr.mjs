// Payment QR: per-call ERC-681 payment request QR - address, amount and token become a scannable
// URI that phones (MetaMask, Rainbow) open as a prefilled Base transfer. Keyless, deterministic.
// Charged on every successful QR render.

import QRCode from "qrcode";

const TOKENS = {
  usdc: { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", symbol: "USDC", decimals: 6 },
  eth: { address: "0x4200000000000000000000000000000000000006", symbol: "WETH", decimals: 18 },
};
const isAddress = (s) => /^0x[0-9a-fA-F]{40}$/.test(String(s || "").trim());

export const paymentQrTool = {
  slug: "payment-qr",
  path: "/api/x402/payment-qr",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Payment QR",
  tags: ["qr", "payment", "usdc", "erc681", "base", "agents", "checkout"],
  description:
    "Per-call payment request QR code: an address plus amount and token becomes a scannable ERC-681 link that phone wallets open as a prefilled Base transfer. Returns SVG and PNG data URL, ready to embed or show to a human payer. Keyless. $0.002 USDC on Base. Free preview at /api/x402/payment-qr-preview.",
  params: {
    address: { description: "0x address to pay" },
    amount: { description: "Human amount, e.g. 0.5" },
    token: { description: "usdc (default), eth, or a 0x token address" },
    label: { description: "Optional short label inside the URI" },
  },
  required: ["address"],
  exampleQuery: { address: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85", amount: "0.5" },
  outputSchema: {
    type: "object",
    properties: { uri: { type: "string" }, svg: { type: "string" }, "png": { "type": "string" }, "pay_to": { "type": "string" }, "amount": { "type": "string" }, "token": { "type": "string" }, "chain": { "type": "string" }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["uri", "svg", "png"],
  },
  outputExample: {
    uri: "ethereum:0x8335...@8453/transfer?address=0xe30f...&uint256=500000&symbol=USDC",
    svg: "<svg ...>", png: "data:image/png;base64,...",
  },
  validate(q) {
    const a = String(q?.address ?? "").trim();
    if (!isAddress(a)) return { ok: false, error: "invalid_address", hint: "0x pay-to address" };
    const t = String(q?.token ?? "usdc").trim().toLowerCase();
    let token;
    if (TOKENS[t]) token = { ...TOKENS[t], spec: TOKENS[t].symbol };
    else if (isAddress(t)) token = { address: t, symbol: "TOKEN", decimals: 18, spec: t };
    else return { ok: false, error: "invalid_token", hint: "usdc, eth or 0x token address" };
    let amt = "0";
    if (q?.amount !== undefined && q?.amount !== null && String(q.amount).trim() !== "") {
      const n = Number(String(q.amount).trim());
      if (!isFinite(n) || n < 0 || n > 1e15) return { ok: false, error: "invalid_amount", hint: "positive decimal, e.g. 0.5" };
      amt = String(q.amount).trim();
    }
    const label = String(q?.label ?? "").trim().slice(0, 60);
    return { ok: true, value: { address: a.toLowerCase(), token, amount: amt, label } };
  },
  async run(v, _deps) {
    const { address, token } = v;
    let uri;
    const parts = [];
    if (v.label) parts.push(`label=${encodeURIComponent(v.label)}`);
    if (v.amount !== "0" && token.symbol === "USDC") {
      // ERC-681 token transfer: pay via the token contract on Base, recipient in the path
      const uint256 = BigInt(Math.round(parseFloat(v.amount) * 10 ** token.decimals)).toString();
      const q = [`address=${address}`, `uint256=${uint256}`, `symbol=${token.symbol}`, ...parts];
      uri = `ethereum:${token.address}@8453/transfer?${q.join("&")}`;
    } else if (v.amount !== "0") {
      const uint256 = BigInt(Math.round(parseFloat(v.amount) * 10 ** token.decimals)).toString();
      const q = [`uint256=${uint256}`, `symbol=${token.symbol}`, ...parts];
      uri = `ethereum:${address}@8453?${q.join("&")}`;
    } else {
      uri = `ethereum:${address}@8453${parts.length ? `?${parts.join("&")}` : ""}`;
    }
    let svg, png;
    try {
      svg = await QRCode.toString(uri, { type: "svg", margin: 1, width: 240 });
      png = await QRCode.toDataURL(uri, { margin: 1, width: 240 });
    } catch (e) {
      return { ok: false, status: 500, error: "qr_render_failed", note: "no payment was taken", detail: String(e).slice(0, 60) };
    }
    return {
      ok: true,
      result: {
        uri,
        svg,
        png,
        pay_to: address,
        amount: v.amount,
        token: token.symbol,
        chain: "base (8453)",
        source: "ERC-681 URI rendered locally with the qrcode library",
        note: "open the URI in a phone wallet (MetaMask, Rainbow) to get a prefilled Base transfer. svg and png are embed-ready. Charged on every successful render.",
      },
    };
  },
};
