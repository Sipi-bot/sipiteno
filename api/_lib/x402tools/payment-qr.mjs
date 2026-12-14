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
      "uri": "ethereum:0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913@8453/transfer?address=0xe30f9cf88d8aa89b7265685318a7ab085d8e4b85&uint256=500000&symbol=USDC",
      "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"240\" height=\"240\" viewBox=\"0 0 51 51\" shape-rendering=\"crispEdges\"><path fill=\"#ffffff\" d=\"M0 0h51v51H0z\"/><path stroke=\"#000000\" d=\"M1 1.5h7m3 0h2m2 0h5m1 0h1m2 0h1m1 0h5m1 0h3m1 0h1m4 0h1m1 0h7M1 2.5h1m5 0h1m3 0h1m1 0h1m3 0h2m3 0h1m1 0h2m3 0h3m3 0h3m1 0h3m1 0h1m5 0h1M1 3.5h1m1 0h3m1 0h1m1 0h3m2 0h1m3 0h1m1 0h1m1 0h1m2 0h1m1 0h9m4 0h2m1 0h1m1 0h3m1 0h1M1 4.5h1m1 0h3m1 0h1m1 0h4m2 0h2m1 0h2m2 0h3m3 0h1m1 0h2m2 0h1m1 0h3m1 0h1m2 0h1m1 0h3m1 0h1M1 5.5h1m1 0h3m1 0h1m1 0h1m5 0h4m1 0h13m1 0h1m1 0h3m4 0h1m1 0h3m1 0h1M1 6.5h1m5 0h1m1 0h1m1 0h1m4 0h2m3 0h1m1 0h1m3 0h1m3 0h1m3 0h1m2 0h2m3 0h1m5 0h1M1 7.5h7m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h7M9 8.5h2m5 0h6m1 0h1m3 0h1m1 0h1m1 0h1m1 0h1m2 0h1m3 0h1M1 9.5h1m1 0h5m2 0h1m1 0h2m3 0h2m1 0h1m1 0h7m1 0h3m1 0h1m2 0h1m1 0h2m2 0h5M2 10.5h3m4 0h1m3 0h1m1 0h1m1 0h2m1 0h1m1 0h1m3 0h1m1 0h4m1 0h2m2 0h1m2 0h1m1 0h4m2 0h1M1 11.5h1m1 0h1m3 0h5m1 0h1m2 0h1m1 0h1m1 0h2m1 0h2m2 0h2m6 0h1m2 0h2m1 0h3m5 0h1M1 12.5h1m6 0h1m3 0h1m1 0h1m3 0h1m3 0h2m1 0h3m1 0h1m3 0h2m1 0h1m1 0h1m1 0h1m1 0h2m1 0h2m1 0h1M1 13.5h2m1 0h5m2 0h1m5 0h2m1 0h1m1 0h1m1 0h5m2 0h2m1 0h2m1 0h1m2 0h5m2 0h3M2 14.5h2m1 0h1m3 0h3m1 0h1m1 0h3m4 0h1m3 0h1m1 0h1m1 0h2m1 0h2m1 0h2m4 0h3m3 0h1M2 15.5h2m1 0h1m1 0h2m2 0h2m2 0h2m3 0h1m3 0h2m1 0h2m2 0h2m3 0h5m1 0h1m2 0h5M10 16.5h1m3 0h1m2 0h1m1 0h1m2 0h1m1 0h1m3 0h1m1 0h2m8 0h2m1 0h1m1 0h5M1 17.5h1m4 0h2m3 0h3m1 0h2m1 0h1m5 0h5m1 0h4m1 0h5m1 0h1m2 0h1m3 0h2M1 18.5h1m1 0h1m1 0h2m5 0h2m1 0h1m5 0h2m2 0h1m2 0h1m1 0h2m1 0h3m4 0h1m1 0h2m4 0h2M2 19.5h9m1 0h2m4 0h1m1 0h2m1 0h3m2 0h1m1 0h3m4 0h1m2 0h1m3 0h1m1 0h1m1 0h2M2 20.5h3m1 0h1m2 0h1m1 0h4m1 0h1m5 0h1m1 0h1m5 0h2m1 0h4m2 0h2m2 0h1m1 0h1m2 0h1M1 21.5h3m1 0h1m1 0h1m1 0h2m1 0h1m1 0h1m1 0h6m1 0h1m1 0h2m1 0h1m2 0h1m5 0h1m3 0h2m1 0h1m1 0h4M2 22.5h1m1 0h3m1 0h3m2 0h2m4 0h1m4 0h1m3 0h4m1 0h1m3 0h1m2 0h1m1 0h2m1 0h2M3 23.5h10m1 0h1m5 0h1m1 0h6m4 0h4m2 0h8m2 0h2M1 24.5h1m2 0h2m3 0h2m2 0h1m1 0h2m1 0h4m1 0h1m3 0h1m1 0h2m1 0h2m2 0h1m2 0h1m1 0h1m3 0h1m3 0h1M1 25.5h2m1 0h2m1 0h1m1 0h4m4 0h1m1 0h5m1 0h1m1 0h1m4 0h1m4 0h2m1 0h2m1 0h1m1 0h3M2 26.5h1m2 0h1m3 0h2m1 0h1m1 0h1m2 0h3m3 0h1m3 0h1m2 0h2m2 0h1m2 0h1m3 0h1m3 0h2m1 0h1M1 27.5h3m1 0h5m2 0h2m3 0h1m5 0h5m2 0h1m1 0h1m2 0h1m1 0h3m1 0h5m1 0h1m1 0h1M4 28.5h2m5 0h1m1 0h2m1 0h3m1 0h1m1 0h2m1 0h2m2 0h1m1 0h4m1 0h1m2 0h3m4 0h1M2 29.5h2m1 0h6m1 0h1m3 0h1m2 0h1m3 0h4m1 0h1m5 0h1m2 0h1m2 0h2m1 0h1m1 0h1m1 0h3M2 30.5h1m5 0h1m2 0h3m1 0h1m4 0h3m2 0h1m1 0h1m6 0h1m1 0h1m1 0h1m3 0h1M1 31.5h2m2 0h4m2 0h2m2 0h3m1 0h1m1 0h5m4 0h3m1 0h2m1 0h1m1 0h11M2 32.5h1m6 0h3m1 0h4m2 0h3m1 0h1m1 0h3m1 0h5m3 0h1m9 0h1m1 0h1M1 33.5h1m2 0h2m1 0h2m5 0h5m2 0h1m1 0h3m2 0h1m1 0h6m1 0h4m1 0h7M2 34.5h3m5 0h1m2 0h1m1 0h1m2 0h2m4 0h3m1 0h1m2 0h1m1 0h1m1 0h2m3 0h1m1 0h2m2 0h2M1 35.5h1m1 0h5m1 0h1m1 0h1m1 0h1m1 0h5m1 0h4m1 0h1m3 0h1m1 0h1m4 0h1m3 0h3m1 0h2m1 0h2M1 36.5h4m1 0h1m1 0h1m1 0h2m2 0h1m2 0h2m1 0h1m1 0h1m2 0h1m1 0h1m1 0h1m1 0h1m4 0h1m2 0h1m4 0h1M2 37.5h2m3 0h1m10 0h1m1 0h2m11 0h3m1 0h1m2 0h8m1 0h1M1 38.5h1m2 0h3m1 0h3m1 0h3m1 0h2m1 0h1m2 0h6m1 0h1m1 0h1m1 0h1m2 0h2m2 0h1m2 0h1m2 0h1m1 0h1M2 39.5h1m3 0h2m1 0h2m1 0h1m4 0h1m2 0h2m3 0h1m1 0h2m1 0h1m1 0h1m1 0h1m2 0h8m1 0h4M2 40.5h3m3 0h2m1 0h2m1 0h1m2 0h1m4 0h4m2 0h2m1 0h4m2 0h1m5 0h2m1 0h1m2 0h1M1 41.5h3m3 0h3m4 0h1m2 0h1m4 0h6m2 0h1m1 0h1m2 0h4m1 0h6m1 0h1m1 0h1M9 42.5h4m3 0h2m2 0h1m2 0h1m3 0h8m1 0h1m4 0h1m3 0h2M1 43.5h7m2 0h1m1 0h1m2 0h5m1 0h1m1 0h1m1 0h1m1 0h1m4 0h4m1 0h5m1 0h1m1 0h2m1 0h2M1 44.5h1m5 0h1m1 0h2m2 0h3m6 0h2m3 0h2m1 0h2m2 0h3m4 0h1m3 0h1m3 0h1M1 45.5h1m1 0h3m1 0h1m1 0h1m3 0h1m1 0h2m3 0h1m2 0h5m4 0h1m1 0h2m1 0h2m2 0h9M1 46.5h1m1 0h3m1 0h1m1 0h1m2 0h1m1 0h1m1 0h3m4 0h1m2 0h4m1 0h3m1 0h2m1 0h1m3 0h4m2 0h2M1 47.5h1m1 0h3m1 0h1m1 0h1m3 0h1m1 0h4m1 0h1m1 0h1m1 0h2m1 0h1m2 0h2m5 0h1m1 0h1m1 0h1m2 0h1m2 0h3M1 48.5h1m5 0h1m5 0h4m1 0h2m3 0h1m1 0h4m1 0h2m1 0h1m3 0h1m3 0h1m1 0h2m4 0h1M1 49.5h7m1 0h1m1 0h1m3 0h1m3 0h1m4 0h2m5 0h1m2 0h2m1 0h4m1 0h1m1 0h1m1 0h1m1 0h2\"/></svg>\n",
      "png": "data:image/png;base64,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",
      "pay_to": "0xe30f9cf88d8aa89b7265685318a7ab085d8e4b85",
      "amount": "0.5",
      "token": "USDC",
      "chain": "base (8453)",
      "source": "ERC-681 URI rendered locally with the qrcode library",
      "note": "open the URI in a phone wallet (MetaMask, Rainbow) to get a prefilled Base transfer. svg and png are embed-ready. Charged on every successful render."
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
    if (!v || typeof v !== "object" || typeof v.token !== "object" || v.token === null) {
      const c = this.validate(v && typeof v === "object" ? v : {});
      if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
      v = c.value;
    }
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
