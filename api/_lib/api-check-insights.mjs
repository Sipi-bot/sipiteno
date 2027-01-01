// Free checker add-ons: payment networks from the already-read 402 terms, and
// the public Coinbase Bazaar index for the seller's payTo. No payments.

// Fixed comparison list, checked 2027-01-01.
// USDC: https://developers.circle.com/stablecoins/usdc-contract-addresses
// BSC USDC is Binance-Peg USDC, the contract sipiteno's own 402 terms use.
// USDT: https://tether.to/supported-protocols/
export const COMMON_FUNDS = Object.freeze([
  { network: "base", name: "Base", symbol: "USDC", contract: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" },
  { network: "ethereum", name: "Ethereum", symbol: "USDC", contract: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" },
  { network: "polygon", name: "Polygon", symbol: "USDC", contract: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359" },
  { network: "arbitrum", name: "Arbitrum", symbol: "USDC", contract: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831" },
  { network: "optimism", name: "Optimism", symbol: "USDC", contract: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85" },
  { network: "solana", name: "Solana", symbol: "USDC", contract: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" },
  { network: "bsc", name: "BSC", symbol: "USDC", contract: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d" },
  { network: "celo", name: "Celo", symbol: "USDC", contract: "0xcebA9300f2b948710d2653dD7B07f33A8B32118C" },
  { network: "ethereum", name: "Ethereum", symbol: "USDT", contract: "0xdAC17F958D2ee523a2206206994597C13D831ec7" },
  { network: "tron", name: "Tron", symbol: "USDT", contract: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t" },
]);

const ALIASES = new Map(Object.entries({
  base: "base", "eip155:8453": "base",
  ethereum: "ethereum", "eip155:1": "ethereum",
  polygon: "polygon", "eip155:137": "polygon",
  arbitrum: "arbitrum", "eip155:42161": "arbitrum",
  optimism: "optimism", "eip155:10": "optimism",
  solana: "solana", "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp": "solana",
  bsc: "bsc", bnb: "bsc", "eip155:56": "bsc",
  celo: "celo", "eip155:42220": "celo",
  tron: "tron", "tron:728126428": "tron",
}));

const NEAR_NOTE = "Agents holding funds on these networks can't pay you directly today. The x402 NEAR Intents spec (merged 16 Dec 2026) will route such payments, but no SDK has shipped yet.";
const NEAR_SOURCE = "https://github.com/x402-foundation/x402/blob/main/specs/schemes/exact/scheme_exact_nearintents.md";
const DISCOVERY = "https://api.cdp.coinbase.com/platform/v2/x402/discovery/merchant";
export const BAZAAR_PAGE_SIZE = 100;
export const BAZAAR_MAX_PAGES = 20;
export const BAZAAR_TIMEOUT_MS = 5000;
const MAX_BAZAAR_BYTES = 2_000_000;

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const str = (v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

function canonicalNetwork(network) {
  const n = network.trim();
  if (n.toLowerCase().startsWith("solana:")) return ALIASES.get(n) || n;
  return ALIASES.get(n.toLowerCase()) || n.toLowerCase();
}

function decode(value) {
  try {
    const v = value.trim();
    if (!v || v.length > 60000 || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(v)) return null;
    const parsed = JSON.parse(Buffer.from(v, "base64").toString("utf8"));
    return isObj(parsed) && Array.isArray(parsed.accepts) ? parsed.accepts : null;
  } catch {
    return null;
  }
}

// The existing checker gives the WWW-Authenticate X-402 header priority.
function readAccepts(probe) {
  if (probe?.status !== 402) return null;
  const h = probe.headers;
  const www = (h?.get("www-authenticate") || "").trim();
  let list = null;
  if (/^x-402\b/i.test(www)) {
    const params = {};
    const re = /([A-Za-z0-9_]+)\s*=\s*(?:"([^"]*)"|([^,\s]+))/g;
    let m;
    while ((m = re.exec(www))) params[m[1].toLowerCase()] = m[2] ?? m[3];
    list = [{ network: params.network, asset: params.asset, payTo: params.payto ?? params.pay_to }];
  } else {
    try {
      const body = JSON.parse(probe.text);
      if (isObj(body) && body.accepts !== undefined) list = body.accepts;
    } catch { /* v2 may carry the terms only in headers */ }
    if (list === null && h?.get("payment-required")) list = decode(h.get("payment-required"));
    if (list === null && /^payment\s+/i.test(www)) list = decode(www.replace(/^payment\s+/i, ""));
  }
  if (!Array.isArray(list) || list.length === 0 || list.length > 100) return null;
  const out = [];
  for (const a of list) {
    if (!isObj(a)) return null;
    const network = str(a.network);
    const asset = str(a.asset);
    const payTo = str(a.payTo ?? a.pay_to);
    if (!network || !asset || !payTo) return null;
    out.push({ network, asset, payTo });
  }
  return out;
}

function sameToken(a, b) {
  if (/^0x[0-9a-fA-F]+$/.test(a) && /^0x[0-9a-fA-F]+$/.test(b)) return a.toLowerCase() === b.toLowerCase();
  return a === b;
}

function networkReport(accepts) {
  if (!accepts) return { status: "unknown", message: "Unknown - the payment terms could not be read." };
  const payable = [];
  const seen = new Set();
  const covered = new Set();
  for (const a of accepts) {
    const network = canonicalNetwork(a.network);
    const fund = COMMON_FUNDS.find((f) => f.network === network &&
      (sameToken(f.contract, a.asset) || f.symbol.toUpperCase() === a.asset.toUpperCase()));
    if (fund) covered.add(fund);
    const key = network + "|" + (/^0x/i.test(a.asset) ? a.asset.toLowerCase() : a.asset);
    if (seen.has(key)) continue;
    seen.add(key);
    const known = COMMON_FUNDS.find((f) => f.network === network);
    const name = known ? known.name : a.network;
    payable.push({
      network: a.network.slice(0, 120),
      asset: a.asset.slice(0, 160),
      label: name.slice(0, 120) + " - " + (fund ? fund.symbol : a.asset.slice(0, 160)),
    });
  }
  const missing = COMMON_FUNDS.filter((f) => !covered.has(f)).map((f) => f.symbol + " on " + f.name);
  return {
    status: "known",
    payable,
    cannot_pay: missing,
    note: missing.length ? NEAR_NOTE : null,
    note_source: missing.length ? NEAR_SOURCE : null,
  };
}

function normalizeRoute(value) {
  if (typeof value !== "string") return null;
  try {
    const u = new URL(value);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    u.pathname = u.pathname.replace(/\/+$/, "") || "/";
    return u.toString();
  } catch {
    return null;
  }
}

const unknownBazaar = (reason) => ({
  status: "unknown",
  reason,
  message: "We couldn't check Coinbase Bazaar for this endpoint.",
});

async function readJson(response) {
  const reader = response.body?.getReader();
  if (!reader) return JSON.parse(await response.text());
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BAZAAR_BYTES) {
      try { await reader.cancel(); } catch {}
      throw new Error("response_too_large");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export async function lookupBazaar(target, payTo, { timeoutMs = BAZAAR_TIMEOUT_MS } = {}) {
  if (typeof payTo !== "string" || !/^[A-Za-z0-9:_-]{1,128}$/.test(payTo)) return unknownBazaar("no_readable_pay_to");
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(unknownBazaar("timeout"));
    }, timeoutMs);
  });

  const page = async (offset) => {
    const u = new URL(DISCOVERY);
    u.searchParams.set("payTo", payTo);
    u.searchParams.set("limit", String(BAZAAR_PAGE_SIZE));
    if (offset > 0) u.searchParams.set("offset", String(offset));
    const response = await fetch(u.toString(), {
      method: "GET",
      redirect: "error",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error("api_error");
    const data = await readJson(response);
    const total = data?.pagination?.total;
    if (!isObj(data) || !Array.isArray(data.resources) || !Number.isSafeInteger(total) || total < 0) throw new Error("invalid_response");
    if (data.pagination.offset !== undefined && data.pagination.offset !== offset) throw new Error("invalid_pagination");
    if (data.payTo !== undefined && (typeof data.payTo !== "string" || !sameToken(data.payTo, payTo))) throw new Error("pay_to_mismatch");
    for (const r of data.resources) {
      if (!isObj(r) || typeof r.resource !== "string") throw new Error("invalid_response");
    }
    const expected = Math.min(BAZAAR_PAGE_SIZE, Math.max(0, total - offset));
    if (data.resources.length !== expected) throw new Error("incomplete_page");
    return { resources: data.resources, total };
  };

  const run = async () => {
    try {
      const first = await page(0);
      const total = first.total;
      const resources = [...first.resources];
      const pages = Math.min(BAZAAR_MAX_PAGES, Math.ceil(total / BAZAAR_PAGE_SIZE));
      for (let p = 1; p < pages; p += 4) {
        const offsets = [];
        for (let q = p; q < Math.min(p + 4, pages); q++) offsets.push(q * BAZAAR_PAGE_SIZE);
        const batch = await Promise.all(offsets.map(page));
        for (const item of batch) {
          if (item.total !== total) throw new Error("index_changed");
          resources.push(...item.resources);
        }
      }
      const wanted = normalizeRoute(target);
      const matches = resources.filter((r) => wanted !== null && normalizeRoute(r.resource) === wanted);
      if (!matches.length && resources.length < total) return unknownBazaar("page_limit");
      const result = { status: "known", total, indexed: matches.length > 0 };
      for (const hit of matches) {
        const calls = hit.quality?.l30DaysTotalCalls ?? hit.l30DaysTotalCalls;
        if (typeof calls === "number" && Number.isFinite(calls) && calls >= 0) {
          result.l30DaysTotalCalls = calls;
          break;
        }
      }
      return result;
    } catch {
      controller.abort();
      return unknownBazaar("unavailable");
    }
  };

  try {
    return await Promise.race([run(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function checkerInsights(probe, target) {
  try {
    const accepts = readAccepts(probe);
    const networks = networkReport(accepts);
    const wallets = accepts ? [...new Set(accepts.map((a) => /^0x/i.test(a.payTo) ? a.payTo.toLowerCase() : a.payTo))] : [];
    let bazaar;
    if (!accepts) {
      bazaar = unknownBazaar("terms_unreadable");
    } else {
      bazaar = await lookupBazaar(target, accepts[0].payTo);
      if (wallets.length > 1 && bazaar.status === "known") bazaar.multiple_wallets = true;
    }
    return { payment_networks: networks, coinbase_bazaar: bazaar };
  } catch {
    return {
      payment_networks: { status: "unknown", message: "Unknown - the payment terms could not be read." },
      coinbase_bazaar: unknownBazaar("unavailable"),
    };
  }
}
