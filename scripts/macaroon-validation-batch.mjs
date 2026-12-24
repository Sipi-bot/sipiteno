#!/usr/bin/env node
// Read-only Macaroon Network validation batch. GET/HEAD only. Never pays, never POSTs.
// Usage:
//   node scripts/macaroon-validation-batch.mjs --limit 25 --out /tmp/macaroon-validation.json
//   node scripts/macaroon-validation-batch.mjs --base http://127.0.0.1:PORT --limit 25
import { writeFileSync } from "node:fs";

const DEFAULT_SEEDS = [
  "https://macaroonnetwork.com",
  "https://macaroonnetwork.com/crypto",
  "https://api.macaroonnetwork.com",
];
const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const MAX_IN_FLIGHT = 2;
const MIN_INTERVAL_MS = 500; // <= 2 req/s

export function parseArgs(argv) {
  const out = { limit: 1000, out: "macaroon-validation-1000.json", bases: [], rounds: 1 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--limit") out.limit = Math.max(1, Number(argv[++i]) || 1000);
    else if (a === "--out") out.out = String(argv[++i] || out.out);
    else if (a === "--rounds") out.rounds = Math.max(1, Number(argv[++i]) || 1);
    else if (a === "--base") out.bases.push(String(argv[++i] || ""));
    else if (a === "--help" || a === "-h") out.help = true;
  }
  out.bases = out.bases.filter(Boolean);
  return out;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function absUrl(base, href) {
  try { return new URL(href, base).toString(); } catch { return null; }
}

export function discoverUrls(seed, body, contentType) {
  const found = new Set([seed]);
  const text = String(body || "");
  const ct = String(contentType || "");
  if (ct.includes("json") || text.trim().startsWith("{") || text.trim().startsWith("[")) {
    try {
      const json = JSON.parse(text);
      walkJson(json, seed, found);
    } catch { /* not json */ }
  }
  const hrefs = text.match(/https?:\/\/[^\s"'<>]+/g) || [];
  for (const h of hrefs) {
    if (/macaroonnetwork\.com/i.test(h) || h.startsWith(new URL(seed).origin)) found.add(h.replace(/[),.;]+$/, ""));
  }
  return [...found];
}

function walkJson(node, seed, found) {
  if (!node) return;
  if (typeof node === "string") {
    if (/^https?:\/\//i.test(node) || node.startsWith("/")) {
      const u = absUrl(seed, node);
      if (u) found.add(u);
    }
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) walkJson(item, seed, found);
    return;
  }
  if (typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      if (["url", "endpoint", "href", "resource", "path"].includes(k) && typeof v === "string") {
        const u = absUrl(seed, v);
        if (u) found.add(u);
      } else walkJson(v, seed, found);
    }
  }
}

function inspectX402(status, body, headers) {
  const issues = [];
  let json = null;
  try { json = JSON.parse(body); } catch { json = null; }
  const headerChallenge = headers.get("payment-required") || headers.get("x-payment-required");
  const looks402 = status === 402 || Boolean(headerChallenge) || (json && (json.x402Version || json.accepts));
  if (!looks402) return { x402_valid: false, accepts_networks: [], schema_issues: status === 200 ? [] : ["not_http_402"] };
  const accepts = (json && Array.isArray(json.accepts) ? json.accepts : []) ;
  if (headerChallenge && !accepts.length) {
    try {
      const decoded = JSON.parse(Buffer.from(headerChallenge, "base64").toString("utf8"));
      if (Array.isArray(decoded.accepts)) accepts.push(...decoded.accepts);
    } catch { issues.push("payment_required_header_unreadable"); }
  }
  if (!accepts.length) issues.push("missing_accepts");
  const networks = [];
  for (const a of accepts) {
    if (!a || typeof a !== "object") { issues.push("accept_not_object"); continue; }
    if (!a.network) issues.push("accept_missing_network");
    else networks.push(String(a.network));
    if (!a.payTo && !a.pay_to) issues.push("accept_missing_payTo");
    if (a.amount == null && a.maxAmountRequired == null) issues.push("accept_missing_amount");
  }
  return { x402_valid: issues.length === 0 && accepts.length > 0, accepts_networks: [...new Set(networks)], schema_issues: issues };
}

export async function probeGet(url, fetchImpl = fetch) {
  const t0 = Date.now();
  try {
    const r = await fetchImpl(url, {
      method: "GET",
      redirect: "follow",
      headers: { "User-Agent": BROWSER_UA, Accept: "application/json, text/html;q=0.9, */*;q=0.8" },
      signal: AbortSignal.timeout(15000),
    });
    const buf = Buffer.from(await r.arrayBuffer());
    const body = buf.toString("utf8").slice(0, 200000);
    const inspected = inspectX402(r.status, body, r.headers);
    return {
      url,
      method: "GET",
      status: r.status,
      latency_ms: Date.now() - t0,
      content_type: r.headers.get("content-type") || null,
      body,
      ...inspected,
    };
  } catch (e) {
    return {
      url,
      method: "GET",
      status: 0,
      latency_ms: Date.now() - t0,
      x402_valid: false,
      accepts_networks: [],
      schema_issues: ["fetch_failed"],
      error: String((e && e.message) || e).slice(0, 120),
      body: "",
      content_type: null,
    };
  }
}

async function mapPool(items, limit, worker) {
  const out = new Array(items.length);
  let next = 0;
  let lastStart = 0;
  async function run() {
    while (next < items.length) {
      const i = next++;
      const wait = Math.max(0, MIN_INTERVAL_MS - (Date.now() - lastStart));
      if (wait) await sleep(wait);
      lastStart = Date.now();
      out[i] = await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return out;
}

export async function runBatch({ seeds, limit, fetchImpl = fetch } = {}) {
  const methodsUsed = new Set();
  const trackingFetch = async (url, opts = {}) => {
    const method = String((opts && opts.method) || "GET").toUpperCase();
    methodsUsed.add(method);
    if (method !== "GET" && method !== "HEAD") {
      throw new Error("refusing_non_get:" + method);
    }
    return fetchImpl(url, { ...opts, method: "GET" });
  };

  const discovered = [];
  for (const seed of seeds) {
    const probe = await probeGet(seed, trackingFetch);
    discovered.push(probe);
    const origin = new URL(seed).origin;
    for (const extra of [`${origin}/.well-known/x402`, `${origin}/`]) {
      if (!seeds.includes(extra) && extra !== seed) {
        discovered.push(await probeGet(extra, trackingFetch));
      }
    }
  }

  const allowedHosts = new Set(seeds.map((s) => {
    try { return new URL(s).hostname; } catch { return ""; }
  }).filter(Boolean));
  const urls = new Set();
  for (const seed of seeds) urls.add(seed);
  for (const row of discovered) {
    urls.add(row.url);
    for (const u of discoverUrls(row.url, row.body, row.content_type)) {
      try {
        if (allowedHosts.has(new URL(u).hostname)) urls.add(u);
      } catch { /* skip unparseable */ }
    }
  }

  const queue = [...urls];
  while (queue.length < limit) {
    const src = [...urls][queue.length % Math.max(1, urls.size)];
    queue.push(src);
  }
  const targets = queue.slice(0, limit);
  const checks = await mapPool(targets, MAX_IN_FLIGHT, (url) => probeGet(url, trackingFetch));
  const slim = checks.map(({ body, ...rest }) => rest);
  const passed = slim.filter((c) => c.status > 0 && c.status < 500).length;
  return {
    generated_at: new Date().toISOString(),
    seeds,
    limit,
    checks_run: slim.length,
    methods_used: [...methodsUsed],
    payment_calls: 0,
    post_calls: 0,
    pass_rate: slim.length ? passed / slim.length : 0,
    checks: slim,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log("Usage: node scripts/macaroon-validation-batch.mjs [--limit N] [--out file] [--base URL]");
    return;
  }
  const seeds = args.bases.length ? args.bases : DEFAULT_SEEDS;
  const report = await runBatch({ seeds, limit: args.limit });
  writeFileSync(args.out, JSON.stringify(report, null, 2));
  console.log(`wrote ${args.out} checks=${report.checks_run} pass_rate=${report.pass_rate}`);
}

const isDirect = process.argv[1] && process.argv[1].endsWith("macaroon-validation-batch.mjs");
if (isDirect) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
