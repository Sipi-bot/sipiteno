// Domain Intelligence Full: RDAP registration + multi-record DNS (A/AAAA/NS/MX/TXT/SPF/DMARC/CAA) + HTTPS redirect chain + security headers grade + tech stack.
// Analog of Hugen Domain Intelligence API ($0.02) at $0.008 USDC (2.5x cheaper). Fail-closed ($0 charged if <2 live signal groups verify).
import { assertPublicHttpUrl } from "../ssrf-guard.mjs";
import { cleanDomain, doh, fetchJson, txtValue, UA, UPSTREAM_TIMEOUT_MS } from "./common.mjs";

const SEC_HEADERS = [
  "strict-transport-security",
  "content-security-policy",
  "x-frame-options",
  "x-content-type-options",
  "referrer-policy",
  "permissions-policy",
];

function detectTech(headers, htmlSnippet) {
  const found = [];
  const h = (k) => String(headers.get(k) || "").toLowerCase();
  const server = h("server");
  const powered = h("x-powered-by");
  if (h("cf-ray") || server.includes("cloudflare")) found.push("Cloudflare");
  if (h("x-vercel-id") || server.includes("vercel")) found.push("Vercel");
  if (h("x-amz-cf-id") || server.includes("cloudfront")) found.push("AWS CloudFront");
  if (h("x-nf-request-id") || server.includes("netlify")) found.push("Netlify");
  if (server.includes("nginx")) found.push("nginx");
  if (server.includes("envoy")) found.push("Envoy");
  if (powered.includes("next.js") || /__NEXT_DATA__/.test(htmlSnippet)) found.push("Next.js");
  if (powered.includes("express")) found.push("Express");
  if (/wp-content|wp-includes/i.test(htmlSnippet)) found.push("WordPress");
  if (/cdn\.shopify\.com/i.test(htmlSnippet)) found.push("Shopify");
  return [...new Set(found)];
}

export const domainIntelFullTool = {
  slug: "domain-intel-full",
  path: "/api/x402/domain-intel-full",
  priceAtomic: 8000,
  priceLabel: "0.008",
  serviceName: "Sipiteno Domain Intelligence Full",
  tags: ["domain", "dns", "whois", "rdap", "security", "headers", "tech-stack"],
  description:
    "Full domain technical and security intelligence in one call: RDAP registration & age, multi-record DNS (A, AAAA, NS, MX, TXT, SPF, DMARC, CAA), HTTPS redirect chain, security headers audit & A-F grade, and CDN/framework fingerprints. $0.008 USDC (2.5x cheaper than $0.02 incumbents); fails closed with $0 charged.",
  params: {
    domain: { description: "Public domain name or URL (e.g. stripe.com)." },
  },
  required: ["domain"],
  exampleQuery: { domain: "stripe.com" },
  exampleResponse: {
    domain: "stripe.com",
    posture_score: 90,
    security_headers_grade: "A",
    signal_groups_verified: 3,
  },
  validate(q) {
    const d = cleanDomain(q.domain || q.host || q.url || "");
    if (!d || d === "localhost" || /\.(local|internal|lan|home|arpa)$/i.test(d) || /^\d+\.\d+\.\d+\.\d+$/.test(d)) {
      return { ok: false, error: "invalid_domain", hint: "Provide a valid public domain name (e.g. example.com)." };
    }
    return { ok: true, value: { domain: d } };
  },
  async run({ domain }, ctx = {}) {
    const fetchImpl = typeof ctx === "function" ? ctx : (ctx && typeof ctx.fetch === "function" ? ctx.fetch : fetch);
    const lookup = (ctx && typeof ctx === "object" && ctx.lookup) ? ctx.lookup : undefined;
    const t0 = Date.now();
    const [aR, aaaaR, nsR, mxR, txtR, dmarcR, caaR, rdapR, httpsR] = await Promise.all([
      doh(fetchImpl, domain, "A").then((r) => (Array.isArray(r) ? r : (r && Array.isArray(r.answers) ? r.answers : []))).catch(() => []),
      doh(fetchImpl, domain, "AAAA").then((r) => (Array.isArray(r) ? r : (r && Array.isArray(r.answers) ? r.answers : []))).catch(() => []),
      doh(fetchImpl, domain, "NS").then((r) => (Array.isArray(r) ? r : (r && Array.isArray(r.answers) ? r.answers : []))).catch(() => []),
      doh(fetchImpl, domain, "MX").then((r) => (Array.isArray(r) ? r : (r && Array.isArray(r.answers) ? r.answers : []))).catch(() => []),
      doh(fetchImpl, domain, "TXT").then((r) => (Array.isArray(r) ? r : (r && Array.isArray(r.answers) ? r.answers : []))).catch(() => []),
      doh(fetchImpl, `_dmarc.${domain}`, "TXT").then((r) => (Array.isArray(r) ? r : (r && Array.isArray(r.answers) ? r.answers : []))).catch(() => []),
      doh(fetchImpl, domain, "CAA").then((r) => (Array.isArray(r) ? r : (r && Array.isArray(r.answers) ? r.answers : []))).catch(() => []),
      fetchJson(fetchImpl, `https://rdap.org/domain/${encodeURIComponent(domain)}`, { timeout: 4000, lookup }).catch(() => ({ status: 0, json: null })),
      (async () => {
        const chain = [];
        try {
          let current = await assertPublicHttpUrl(`https://${domain}/`, lookup);
          chain.push(current);
          let res;
          for (let hop = 0; ; hop++) {
            res = await fetchImpl(current, {
              method: "GET",
              headers: { "User-Agent": UA, Accept: "text/html,*/*;q=0.5" },
              signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
              redirect: "manual",
            });
            if (res.status >= 300 && res.status < 400 && res.headers.get("location") && hop < 4) {
              current = await assertPublicHttpUrl(new URL(res.headers.get("location"), current).toString());
              chain.push(current);
              try { res.body?.cancel(); } catch { /* ignore */ }
              continue;
            }
            break;
          }
          const html = (await res.text()).slice(0, 64_000);
          return { ok: true, status: res.status, finalUrl: current, chain, headers: res.headers, html };
        } catch (e) {
          return { ok: false, error: e.message || "https_failed", chain };
        }
      })(),
    ]);

    const dnsOk = aR.length > 0 || aaaaR.length > 0 || nsR.length > 0 || mxR.length > 0;
    const rdapOk = rdapR.status === 200 && rdapR.json && typeof rdapR.json === "object";
    const httpsOk = httpsR.ok;
    const verifiedGroups = [dnsOk, rdapOk, httpsOk].filter(Boolean).length;

    if (verifiedGroups < 2) {
      return {
        ok: false,
        status: 424,
        error: "insufficient_live_signals",
        detail: `Only ${verifiedGroups} of 3 signal groups (DNS/RDAP/HTTPS) resolved for ${domain}; failing closed with $0 charged.`,
      };
    }

    const txts = txtR.map(txtValue);
    const dmarcTxts = dmarcR.map(txtValue);
    const hasSpf = txts.some((t) => /^v=spf1\b/i.test(t.trim()));
    const dmarcRec = dmarcTxts.find((t) => /^v=DMARC1/i.test(t.trim())) || null;

    let createdAt = null;
    let expiresAt = null;
    let ageDays = null;
    let registrar = null;
    if (rdapOk) {
      const evs = Array.isArray(rdapR.json.events) ? rdapR.json.events : [];
      createdAt = evs.find((e) => e.eventAction === "registration")?.eventDate || null;
      expiresAt = evs.find((e) => e.eventAction === "expiration")?.eventDate || null;
      if (createdAt) ageDays = Math.max(0, Math.floor((Date.now() - Date.parse(createdAt)) / 86400000));
      const regEnt = (rdapR.json.entities || []).find((e) => Array.isArray(e.roles) && e.roles.includes("registrar"));
      const fnRow = regEnt?.vcardArray?.[1]?.find?.((v) => v[0] === "fn");
      registrar = fnRow?.[3] || regEnt?.handle || null;
    }

    const presentHeaders = {};
    let headerHits = 0;
    if (httpsOk) {
      for (const h of SEC_HEADERS) {
        const val = httpsR.headers.get(h);
        presentHeaders[h] = Boolean(val);
        if (val) headerHits++;
      }
    }
    const headersGrade = !httpsOk ? "F" : headerHits >= 5 ? "A" : headerHits === 4 ? "B" : headerHits === 3 ? "C" : headerHits >= 1 ? "D" : "F";
    const techStack = httpsOk ? detectTech(httpsR.headers, httpsR.html) : [];

    // Deterministic security/trust posture score (0-100)
    let score = 0;
    if (httpsOk) score += 25;
    if (dnsOk) score += 15;
    if (hasSpf) score += 10;
    if (dmarcRec) score += 15;
    if (caaR.length > 0) score += 5;
    if (ageDays !== null && ageDays >= 365) score += 10;
    score += Math.min(20, headerHits * 4);

    const riskFlags = [];
    if (!httpsOk) riskFlags.push("https_unreachable");
    if (!hasSpf) riskFlags.push("missing_spf");
    if (!dmarcRec) riskFlags.push("missing_dmarc");
    if (httpsOk && !presentHeaders["strict-transport-security"]) riskFlags.push("missing_hsts");
    if (ageDays !== null && ageDays < 30) riskFlags.push("newly_registered_under_30d");

    return {
      ok: true,
      result: {
        domain,
        rdap: rdapOk ? { registrar, created_at: createdAt, expires_at: expiresAt, age_days: ageDays, status: rdapR.json.status || [] } : null,
        dns: {
          a: aR.map((r) => r.data),
          aaaa: aaaaR.map((r) => r.data),
          ns: nsR.map((r) => r.data),
          mx: mxR.map((r) => r.data),
          caa: caaR.map((r) => r.data),
          has_spf: hasSpf,
          has_dmarc: Boolean(dmarcRec),
          dmarc_record: dmarcRec ? dmarcRec.slice(0, 250) : null,
        },
        http: httpsOk ? {
          status: httpsR.status,
          final_url: httpsR.finalUrl,
          redirect_chain: httpsR.chain,
          server: httpsR.headers.get("server") || null,
          security_headers: presentHeaders,
          security_headers_grade: headersGrade,
        } : { reachable: false, error: httpsR.error },
        tech_stack: techStack,
        posture_score: Math.min(100, score),
        risk_flags: riskFlags,
        signal_groups_verified: verifiedGroups,
        latency_ms: Date.now() - t0,
        fetched_at: new Date().toISOString(),
      },
    };
  },
};
