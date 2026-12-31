// Deterministic typosquat / lookalike scan for brand-protection pre-checks.
import { doh, fetchJson, cleanDomain } from "./common.mjs";
import { rdapSummary } from "./domain-trust.mjs";

const KEYBOARD = {
  q: "wa", w: "qeas", e: "wrsd", r: "etdf", t: "ryfg", y: "tugh", u: "yihj", i: "uojk", o: "ipkl", p: "ol",
  a: "qwsz", s: "awedxz", d: "serfcx", f: "drtgvc", g: "ftyhbv", h: "gyujnb", j: "huikmn", k: "jiolm", l: "kop",
  z: "asx", x: "zsdc", c: "xdfv", v: "cfgb", b: "vghn", n: "bhjm", m: "njk",
};
const HOMOGLYPH = { o: ["0"], "0": ["o"], l: ["1", "i"], i: ["1", "l"], e: ["3"], a: ["4"], s: ["5"], b: ["8"], g: ["9"] };
const TLDS = ["com", "net", "org", "info", "co", "io", "app", "dev", "xyz", "online", "site", "shop"];

function splitDomain(domain) {
  const parts = domain.split(".");
  const tld = parts.pop();
  const sld = parts.join(".");
  return { sld, tld, host: sld.replace(/\./g, "") };
}

function add(map, name, fuzzer) {
  if (!name || map.has(name)) return;
  map.set(name, fuzzer);
}

export function generateLookalikes(domain, limit = 50) {
  const { sld, tld } = splitDomain(domain);
  const label = sld;
  const map = new Map();
  for (let i = 0; i < label.length; i++) {
    add(map, label.slice(0, i) + label.slice(i + 1) + "." + tld, "omission");
    add(map, label.slice(0, i) + label[i] + label.slice(i) + "." + tld, "repetition");
    if (i < label.length - 1) {
      add(map, label.slice(0, i) + label[i + 1] + label[i] + label.slice(i + 2) + "." + tld, "transposition");
    }
    for (const k of KEYBOARD[label[i]] || "") {
      add(map, label.slice(0, i) + k + label.slice(i + 1) + "." + tld, "keyboard");
    }
    if (i > 0 && i < label.length) add(map, label.slice(0, i) + "-" + label.slice(i) + "." + tld, "hyphenation");
    for (const h of HOMOGLYPH[label[i]] || []) {
      add(map, label.slice(0, i) + h + label.slice(i + 1) + "." + tld, "homoglyph");
    }
    add(map, label.slice(0, i) + "x" + label.slice(i) + "." + tld, "insertion");
  }
  for (const t of TLDS) if (t !== tld) add(map, label + "." + t, "tld_swap");
  const out = [];
  for (const [name, fuzzer] of map) {
    if (name === domain) continue;
    if (!cleanDomain(name)) continue;
    out.push({ domain: name, fuzzer });
    if (out.length >= limit) break;
  }
  return out;
}

const LOOKUP_TIMEOUT_MS = 2500;
const OVERALL_DEADLINE_MS = 8000;

function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(label || "lookup_timeout")), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

async function registered(fetchImpl, name) {
  const [a, ns] = await withTimeout(
    Promise.all([doh(fetchImpl, name, "A"), doh(fetchImpl, name, "NS")]),
    LOOKUP_TIMEOUT_MS,
    "dns_lookup_timeout",
  );
  const nx = a.status === 3 && ns.status === 3;
  const hit = !nx && ((a.answers && a.answers.length) || (ns.answers && ns.answers.length) || a.status === 0 || ns.status === 0);
  return {
    registered: Boolean(hit && !nx),
    nameservers: (ns.answers || []).map((r) => String(r.data).replace(/\.$/, "").toLowerCase()).slice(0, 6),
  };
}

export const lookalikeDomainScanTool = {
  slug: "lookalike-domain-scan",
  path: "/api/x402/lookalike-domain-scan",
  priceAtomic: 250000,
  priceLabel: "0.25",
  serviceName: "Sipiteno Lookalike Domain Scan",
  tags: ["domain", "typosquat", "lookalike", "brand-protection", "dns", "rdap"],
  description:
    "Generate deterministic typosquat and lookalike permutations of a domain (omission, repetition, transposition, keyboard replacement, hyphenation, homoglyph, insertion, TLD swap), resolve them via DNS-over-HTTPS, and enrich registered hits via RDAP. Returns registered lookalikes with fuzzer type, nameservers, registration date, counts by fuzzer, and low/medium/high risk. $0.25 USDC. Not charged if DNS lookups fail.",
  params: {
    domain: { description: "Domain to scan, e.g. example.com" },
    limit: { description: "How many permutations to resolve, 10-120 (default 40)" },
  },
  required: ["domain"],
  exampleQuery: { domain: "example.com", limit: "20" },
  outputSchema: {
    type: "object",
    properties: {
      domain: { type: "string" },
      risk: { type: "string", enum: ["low", "medium", "high"] },
      registered: { type: "array" },
      counts_by_fuzzer: { type: "object" },
    },
    required: ["domain", "risk", "registered"],
  },
  outputExample: {
    domain: "example.com",
    limit: 20,
    permutations_checked: 20,
    registered_count: 1,
    risk: "medium",
    registered: [{ domain: "example.net", fuzzer: "tld_swap", nameservers: ["a.iana-servers.net"], registered: "1995-08-14T04:00:00Z" }],
    counts_by_fuzzer: { tld_swap: 1 },
  },
  validate(q) {
    const d = cleanDomain(q.domain);
    if (!d) return { ok: false, error: "invalid_domain", hint: "domain=example.com" };
    let limit = q.limit === undefined || q.limit === "" ? 40 : Number(q.limit);
    if (!Number.isInteger(limit) || limit < 10 || limit > 120) {
      return { ok: false, error: "invalid_limit", hint: "limit must be an integer from 10 to 120" };
    }
    return { ok: true, value: { domain: d, limit } };
  },
  async run({ domain, limit }, { fetch: fetchImpl, lookup }) {
    const candidates = generateLookalikes(domain, limit);
    const registeredHits = [];
    const started = Date.now();
    let checked = 0;
    let lookupErrors = 0;
    let timedOut = false;
    try {
      const queue = [...candidates];
      const workers = Array.from({ length: Math.min(16, queue.length) }, async () => {
        while (queue.length) {
          if (Date.now() - started >= OVERALL_DEADLINE_MS) { timedOut = true; return; }
          const item = queue.shift();
          if (!item) return;
          try {
            const dns = await registered(fetchImpl, item.domain);
            checked++;
            if (dns.registered) registeredHits.push({ ...item, nameservers: dns.nameservers, registered_at: null });
          } catch {
            lookupErrors++;
          }
        }
      });
      await Promise.all(workers);
      if (queue.length) timedOut = true;
    } catch (e) {
      return { ok: false, status: 424, error: "dns_lookup_failed", note: "DNS lookups failed, so no payment was taken", details: String(e.message || e).slice(0, 100) };
    }
    if (!checked) {
      return { ok: false, status: 424, error: "dns_lookup_failed", note: "DNS lookups failed, so no payment was taken", details: lookupErrors ? `${lookupErrors} lookups failed` : undefined };
    }
    registeredHits.sort((a, b) => a.domain.localeCompare(b.domain));
    const remaining = Math.max(0, OVERALL_DEADLINE_MS - (Date.now() - started));
    if (remaining > 400) {
      await Promise.all(registeredHits.slice(0, 25).map(async (hit) => {
        try {
          const r = await withTimeout(
            fetchJson(fetchImpl, "https://rdap.org/domain/" + encodeURIComponent(hit.domain), { timeout: Math.min(2500, remaining), headers: { Accept: "application/rdap+json, application/json" }, lookup }),
            Math.min(2500, remaining),
            "rdap_timeout",
          );
          if (r.status === 200) {
            const s = rdapSummary(r.json);
            if (s) {
              hit.registered_at = s.registered;
              if (s.nameservers && s.nameservers.length) hit.nameservers = s.nameservers;
            }
          }
        } catch { /* RDAP is optional enrichment */ }
      }));
    }
    const counts = {};
    for (const h of registeredHits) counts[h.fuzzer] = (counts[h.fuzzer] || 0) + 1;
    const n = registeredHits.length;
    const risk = n >= 5 ? "high" : n >= 1 ? "medium" : "low";
    return {
      ok: true,
      result: {
        domain,
        limit,
        permutations_checked: checked,
        permutations_generated: candidates.length,
        partial: timedOut,
        registered_count: n,
        risk,
        registered: registeredHits.map((h) => ({
          domain: h.domain,
          fuzzer: h.fuzzer,
          nameservers: h.nameservers,
          registration_date: h.registered_at,
        })),
        counts_by_fuzzer: counts,
        checked_at: new Date().toISOString(),
        note: timedOut
          ? "Partial result: DNS checks hit the 8s deadline. Registered lookalikes are a brand-protection signal, not proof of abuse."
          : "Registered lookalikes are a brand-protection signal, not proof of abuse.",
      },
    };
  },
};
