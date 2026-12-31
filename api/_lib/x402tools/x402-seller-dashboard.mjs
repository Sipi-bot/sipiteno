// x402-seller-dashboard: the one-call business check for an x402 seller.
// Send a domain and I read its /.well-known/x402 manifest (tool count,
// payTo, price range), scan Base for the payTo wallet's incoming USDC over
// the last 24h (revenue-scan), and place its prices against the live
// nohumans catalog (price-rank percentiles). One bundle: is this seller
// real, earning, and priced right? Charged $0.01 when the dashboard
// resolves.

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const RPC = "https://base-rpc.publicnode.com";
const CATALOG = "https://nohumans.directory/v1/listings";
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

async function rpc(method, params, _f) {
  const res = await (_f || fetch)(RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const j = await res.json();
  if (j.error) throw new Error(j.error.message || "rpc error");
  return j.result;
}

function priceOf(entry) {
  const a = (entry && entry.accepts && entry.accepts[0]) || {};
  const raw = a.maxAmountRequired != null ? a.maxAmountRequired : a.amount;
  const n = raw != null ? Number(raw) : null;
  return n != null && Number.isFinite(n) && n > 0 ? n / 1e6 : null;
}

export const sellerDashboardTool = {
  slug: "x402-seller-dashboard",
  path: "/api/x402/x402-seller-dashboard",
  method: "GET",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno x402 Seller Dashboard",
  tags: ["x402", "seller", "dashboard", "revenue", "analytics"],
  description:
    "One call, the whole picture of an x402 seller: send a domain and I read its manifest (tool count, payTo, price range), scan Base for that payTo wallet's incoming USDC over the last 24h, sample the live catalog for price positioning (your median price at what percentile), and return a plain verdict: earning or not, cheap or premium. The bundle of the three audits in one call. Charged when the dashboard resolves. $0.01 USDC on Base. Preview at /api/x402/x402-seller-dashboard-preview.",
  params: {
    domain: { description: "Seller domain, e.g. sipiteno.com" },
  },
  required: ["domain"],
  exampleQuery: { domain: "sipiteno.com" },
  outputSchema: {
    type: "object",
    properties: { tools: { type: "number" }, revenue_24h: { type: "number" }, verdict: { type: "string" }, "domain": { "type": "string" }, "payto": { "type": "string" }, "price_range": { "type": "array" }, "revenue_payments": { "type": "number" }, "top_payers": { "type": "array" }, "median_price": { "type": "number" }, "catalog_median": { "type": ["number", "null"] }, "catalog_percentile": { "type": ["number", "null"] } },
    required: ["tools", "revenue_24h", "verdict"],
  },
  outputExample: {
      "domain": "sipiteno.com",
      "tools": 458,
      "payto": "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2",
      "price_range": [
        0.002,
        0.5
      ],
      "revenue_24h": 0.159,
      "revenue_payments": 51,
      "top_payers": [
        {
          "from": "0x171d8021b98c53dcbb3c9c30cbbbeb1b01850fca",
          "amount": 0.159,
          "payments": 51
        }
      ],
      "median_price": 0.002,
      "catalog_median": 0.01,
      "catalog_percentile": 10,
      "verdict": "458 live tools; 0.159 USDC earned in 24h across 51 payments; median price 0.002 sits at the 10th percentile of 799 catalog listings - cheap side of the market; room to raise prices"
    },
  validate(q) {
    let d = String(q?.domain || "").trim();
    if (!d) return { ok: false, error: "missing_domain", hint: "seller domain, e.g. sipiteno.com" };
    d = d.replace(/^https?:\/\//, "").split("/")[0].toLowerCase();
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)) return { ok: false, error: "invalid_domain", hint: "hostname like sipiteno.com" };
    return { ok: true, value: { domain: d } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = fetchImpl;
    // 1. manifest
    let tools = 0, payto = null, prices = [], manifestOk = false;
    try {
      const mres = await _f("https://" + v.domain + "/.well-known/x402", { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
      if (mres.ok) {
        const mj = await mres.json();
        for (const r of mj.resources || []) {
          tools++;
          const p = priceOf(r);
          if (p != null) prices.push(p);
          if (!payto && r.accepts && r.accepts[0] && r.accepts[0].payTo) payto = r.accepts[0].payTo;
        }
        manifestOk = tools > 0;
      }
    } catch {}
    if (!manifestOk || !payto) {
      return { ok: true, result: { domain: v.domain, tools, payto, revenue_24h: 0, verdict: manifestOk ? "manifest found but no payable payTo address - seller setup incomplete" : "no usable /.well-known/x402 manifest at " + v.domain + " - not an x402 seller (yet)" } };
    }
    // 2. revenue-scan (24h incoming to payto)
    let revenue = 0, payments = 0, topPayers = [];
    let rpcOk = true;
    let latest = 0;
    try { latest = parseInt(await rpc("eth_blockNumber", [], _f), 16); } catch { rpcOk = false; }
    if (rpcOk) {
      const perHour = 1800;
      const toTopic = "0x" + "0".repeat(24) + payto.toLowerCase().slice(2);
      const rows = new Map();
      const ingest = (logs) => {
        for (const log of logs) {
          if (!log.topics || log.topics.length < 3) continue;
          const from = "0x" + log.topics[1].slice(26);
          const amount = parseInt(log.data, 16) / 1e6;
          const row = rows.get(from) || { from, amount: 0, payments: 0 };
          row.amount += amount; row.payments += 1;
          rows.set(from, row);
        }
      };
      // fast path: one wide-range getLogs over 24h (small result: payments to one address)
      let gotWide = null;
      try {
        gotWide = await rpc("eth_getLogs", [{ address: USDC, fromBlock: "0x" + Math.max(0, latest - 24 * perHour + 1).toString(16), toBlock: "0x" + latest.toString(16), topics: [TRANSFER_TOPIC, null, toTopic] }], _f);
        if (!Array.isArray(gotWide)) gotWide = null;
      } catch { gotWide = null; }
      if (gotWide && gotWide.length > 0) {
        ingest(gotWide);
      } else {
        // fallback: 24 hourly windows in parallel
        const logBatches = await Promise.all(Array.from({ length: 24 }, (_, i) => {
          const toBlock = latest - i * perHour;
          const fromBlock = Math.max(0, toBlock - perHour + 1);
          return rpc("eth_getLogs", [{ address: USDC, fromBlock: "0x" + fromBlock.toString(16), toBlock: "0x" + toBlock.toString(16), topics: [TRANSFER_TOPIC, null, toTopic] }], _f)
            .then((got) => (Array.isArray(got) ? got : []))
            .catch(() => []);
        }));
        for (const logs of logBatches) ingest(logs);
      }
      topPayers = [...rows.values()].sort((a, b) => b.amount - a.amount).slice(0, 3);
      for (const r of topPayers) r.amount = Math.round(r.amount * 1e6) / 1e6;
      revenue = Math.round([...rows.values()].reduce((s, r) => s + r.amount, 0) * 1e6) / 1e6;
      payments = [...rows.values()].reduce((s, r) => s + r.payments, 0);
    }
    // 3. price-rank: median price vs catalog
    let percentile = null, catalogMedian = null, sample = 0;
    const myMedian = prices.length ? prices.sort((a, b) => a - b)[Math.floor((prices.length - 1) / 2)] : null;
    try {
      const rows = [];
      const collect = (j) => {
        if (!j) return 0;
        const list = j.results || [];
        for (const r of list) if (r.price_amount != null && Number(r.price_amount) > 0) rows.push(Number(r.price_amount));
        return list.length;
      };
      const firstRes = await _f(CATALOG + "?limit=200&offset=0", { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } }).catch(() => null);
      const first = firstRes && firstRes.ok ? await firstRes.json().catch(() => null) : null;
      const firstLen = collect(first);
      if (firstLen >= 200) {
        const rest = await Promise.all(Array.from({ length: 3 }, (_, i) =>
          _f(CATALOG + "?limit=200&offset=" + (i + 1) * 200, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } })
            .then((res) => (res.ok ? res.json() : null))
            .catch(() => null)
        ));
        for (const j of rest) collect(j);
      }
      sample = rows.length;
      if (sample && myMedian != null) {
        const sorted = rows.sort((a, b) => a - b);
        catalogMedian = sorted[Math.floor((sorted.length - 1) / 2)];
        percentile = Math.round((sorted.filter((x) => x < myMedian).length / sorted.length) * 100);
      }
    } catch {}
    const bits = [
      tools + " live tool" + (tools === 1 ? "" : "s"),
      rpcOk ? revenue + " USDC earned in 24h across " + payments + " payment" + (payments === 1 ? "" : "s") : "revenue scan skipped (rpc down)",
      percentile != null ? "median price " + myMedian + " sits at the " + percentile + "th percentile of " + sample + " catalog listings" : null,
    ].filter(Boolean);
    const verdict = payments > 0 && percentile != null
      ? (percentile >= 85 ? bits.join("; ") + " - premium pricing; keep the value proof high" : percentile <= 25 ? bits.join("; ") + " - cheap side of the market; room to raise prices" : bits.join("; ") + " - priced in-market")
      : payments === 0
        ? bits.join("; ") + " - no sales in the last 24h: distribution is the bottleneck, not the product"
        : bits.join("; ");
    return { ok: true, result: { domain: v.domain, tools, payto, price_range: prices.length ? [Math.min(...prices), Math.max(...prices)] : null, revenue_24h: revenue, revenue_payments: payments, top_payers: topPayers, median_price: myMedian, catalog_median: catalogMedian, catalog_percentile: percentile, verdict } };
  },
};
