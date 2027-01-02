// Live Zero-Retainer B2B Company Dossier API (Prompt 1 MVP — Sipiteno Ltd)
// Combines 5 live deterministic corporate sources in 1 GET/POST call ($0.015 USDC):
// 1) Live homepage commercial signals (pricing/careers/docs/social/GDPR-safe role emails)
// 2) DNS/MX/SPF/DMARC email infrastructure via Cloudflare DoH
// 3) Official legal entity lookup via GLEIF LEI public API
// 4) Domain age & registrar via public RDAP
// 5) Tech stack & agentic readiness (/llms.txt, /.well-known/agent-card.json, /.well-known/x402.json)
// GDPR-safe by design: legal-entity data + generic role emails ONLY (zero personal PII).
// Fail-closed: returns { ok: false, status: 424 } BEFORE payment settlement ($0 charged) if <2 signal groups succeed.

const PRIVATE_HOST_RE =
  /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|::1|\[::1\]|169\.254\.|fc00:|fe80:)/i;

const ALLOWED_ROLE_PREFIXES = new Set([
  "sales",
  "hello",
  "hi",
  "info",
  "contact",
  "support",
  "help",
  "press",
  "media",
  "security",
  "privacy",
  "legal",
  "billing",
  "partners",
  "partnerships",
  "enterprise",
  "team",
  "office",
  "careers",
  "jobs",
]);

const TECH_SIGNATURES = [
  { name: "Cloudflare", cat: "cdn", header: ["cf-ray", /./i], header2: ["server", /cloudflare/i] },
  { name: "Vercel", cat: "cdn", header: ["x-vercel-id", /./i], header2: ["server", /vercel/i] },
  { name: "Fastly", cat: "cdn", header: ["x-served-by", /cache-/i] },
  { name: "AWS CloudFront", cat: "cdn", header: ["x-amz-cf-id", /./i] },
  { name: "Next.js", cat: "framework", html: /__NEXT_DATA__|_next\/static/i },
  { name: "Webflow", cat: "framework", html: /assets\.website-files\.com|data-wf-site/i },
  { name: "WordPress", cat: "framework", html: /wp-content\/|wp-includes\//i },
  { name: "Shopify", cat: "ecommerce", header: ["x-shopid", /./i], html: /cdn\.shopify\.com/i },
  { name: "Stripe", cat: "payments", html: /js\.stripe\.com|checkout\.stripe\.com/i },
  { name: "HubSpot", cat: "crm_marketing", html: /js\.hs-scripts\.com|hs-analytics\.net|hubspot/i },
  { name: "Intercom", cat: "support", html: /widget\.intercom\.io|intercomSettings/i },
  { name: "Zendesk", cat: "support", html: /static\.zdassets\.com|zendesk/i },
  { name: "Segment", cat: "analytics", html: /cdn\.segment\.com/i },
  { name: "PostHog", cat: "analytics", html: /posthog\.com|us\.i\.posthog\.com/i },
  { name: "Google Analytics", cat: "analytics", html: /googletagmanager\.com|google-analytics\.com/i },
];

export function normalizeDomain(raw) {
  let s = String(raw ?? "").trim().toLowerCase();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  let u;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^www\./, "");
  if (!host || !host.includes(".") || PRIVATE_HOST_RE.test(host) || /[^a-z0-9.-]/.test(host)) {
    return null;
  }
  const tld = host.split(".").pop() || "";
  if (tld.length < 2 || tld === "local" || tld === "internal" || tld === "localhost") return null;
  return { domain: host, url: `https://${host}` };
}

async function queryDoH(name, type, fetchImpl) {
  try {
    const res = await fetchImpl(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`,
      { headers: { Accept: "application/dns-json" }, signal: AbortSignal.timeout(4000) }
    );
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.Answer) ? data.Answer.map((a) => String(a.data || "")) : [];
  } catch {
    return [];
  }
}

function detectEmailProvider(mxRecords, txtRecords) {
  const blob = [...mxRecords, ...txtRecords].join(" ").toLowerCase();
  if (/google\.com|googlemail\.com|aspmx\.l\.google/i.test(blob)) return "Google Workspace";
  if (/protection\.outlook\.com|mail\.eo\.outlook/i.test(blob)) return "Microsoft 365";
  if (/pphosted\.com|proofpoint/i.test(blob)) return "Proofpoint";
  if (/mimecast\.com/i.test(blob)) return "Mimecast";
  if (/protonmail\.ch/i.test(blob)) return "Proton Mail";
  if (/messagingengine\.com|fastmail/i.test(blob)) return "Fastmail";
  if (/zoho\.com|zoho\.eu/i.test(blob)) return "Zoho Mail";
  if (/improvmx|forwardemail|cloudflare\.net/i.test(blob)) return "Email Forwarding / Cloudflare";
  if (/amazonses\.com/i.test(blob)) return "Amazon SES";
  return mxRecords.length > 0 ? "Custom / Other MX" : null;
}

async function fetchGleifLei(domain, brandHint, fetchImpl) {
  const query = (brandHint || domain.split(".")[0] || "").replace(/[^a-zA-Z0-9 ]/g, " ").trim();
  if (query.length < 3) return null;
  try {
    const res = await fetchImpl(
      `https://api.gleif.org/api/v1/lei-records?filter[fulltext]=${encodeURIComponent(query)}&page[size]=3`,
      { headers: { Accept: "application/vnd.api+json" }, signal: AbortSignal.timeout(4500) }
    );
    if (!res.ok) return null;
    const json = await res.json();
    const items = Array.isArray(json?.data) ? json.data : [];
    const stem = domain.split(".")[0].toLowerCase();
    const matched = items.find((it) => {
      const legalName = String(it?.attributes?.entity?.legalName?.name || "").toLowerCase();
      return legalName.includes(stem);
    });
    if (!matched) return null;
    const ent = matched.attributes?.entity || {};
    const addr = ent.legalAddress || {};
    return {
      lei: matched.id || null,
      legal_name: ent.legalName?.name || null,
      jurisdiction: ent.jurisdiction || addr.country || null,
      status: ent.status || null,
      city: addr.city || null,
      country: addr.country || null,
      source: "gleif.org",
    };
  } catch {
    return null;
  }
}

async function fetchRdap(domain, fetchImpl) {
  try {
    const res = await fetchImpl(`https://rdap.org/domain/${encodeURIComponent(domain)}`, {
      headers: { Accept: "application/rdap+json, application/json" },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const events = Array.isArray(json?.events) ? json.events : [];
    const regEvent = events.find((e) => e.eventAction === "registration");
    const createdAt = regEvent?.eventDate || null;
    let domainAgeYears = null;
    if (createdAt) {
      const ms = Date.now() - Date.parse(createdAt);
      if (Number.isFinite(ms) && ms > 0) domainAgeYears = Math.round((ms / (365.25 * 86400000)) * 10) / 10;
    }
    let registrar = null;
    if (Array.isArray(json?.entities)) {
      const regEnt = json.entities.find((e) => Array.isArray(e.roles) && e.roles.includes("registrar"));
      const vcard = regEnt?.vcardArray?.[1];
      if (Array.isArray(vcard)) {
        const fn = vcard.find((v) => v[0] === "fn");
        if (fn && fn[3]) registrar = String(fn[3]);
      }
    }
    return { created_at: createdAt, domain_age_years: domainAgeYears, registrar, source: "rdap.org" };
  } catch {
    return null;
  }
}

async function probePath(origin, path, fetchImpl) {
  try {
    const res = await fetchImpl(origin + path, {
      method: "GET",
      redirect: "follow",
      headers: { "User-Agent": "SipitenoCompanyDossier/1.0 (+https://sipiteno.com)" },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return false;
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (path.endsWith(".json")) return ct.includes("json");
    const text = (await res.text()).slice(0, 500);
    return text.length > 20 && !/<html/i.test(text);
  } catch {
    return false;
  }
}

function extractHtmlSignals(html, domain) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim().slice(0, 140) : null;
  const descMatch =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i) ||
    html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);
  const description = descMatch ? descMatch[1].replace(/\s+/g, " ").trim().slice(0, 260) : null;
  const ogSiteMatch = html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i);
  const companyName = ogSiteMatch ? ogSiteMatch[1].trim().slice(0, 100) : title ? title.split(/[|\-–—:]/)[0].trim().slice(0, 80) : null;

  // Commercial & GTM signals from links/copy
  const hasPricing = /href=["'][^"']*\/pricing\b|\/plans\b/i.test(html);
  const hasEnterprise = /\benterprise\b|\bcontact sales\b|\bbook a demo\b|\brequest a demo\b/i.test(html);
  const hasDocsOrApi = /href=["'][^"']*(\/docs\b|\/api\b|developers\.|docs\.)/i.test(html);
  const isHiring = /href=["'][^"']*(\/careers\b|\/jobs\b|greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com)/i.test(html);

  // Public company social profiles
  const linkedin = (html.match(/https?:\/\/(?:www\.)?linkedin\.com\/company\/[a-zA-Z0-9_-]+/i) || [null])[0];
  const xHandle = (html.match(/https?:\/\/(?:www\.)?(?:twitter\.com|x\.com)\/[a-zA-Z0-9_]{2,30}/i) || [null])[0];
  const github = (html.match(/https?:\/\/(?:www\.)?github\.com\/[a-zA-Z0-9_-]+/i) || [null])[0];

  // Strictly GDPR-safe generic role-based emails ONLY (no personal names)
  const rawEmails = html.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
  const roleEmails = Array.from(
    new Set(
      rawEmails
        .map((e) => e.toLowerCase())
        .filter((e) => {
          const [local, dom] = e.split("@");
          return ALLOWED_ROLE_PREFIXES.has(local) && (dom === domain || dom.endsWith("." + domain));
        })
    )
  ).slice(0, 6);

  return {
    company_name: companyName,
    title,
    description,
    commercial_signals: {
      has_pricing_page: hasPricing,
      has_enterprise_motion: hasEnterprise,
      has_docs_or_api: hasDocsOrApi,
      is_hiring: isHiring,
    },
    social_profiles: { linkedin, x: xHandle, github },
    role_contact_emails: roleEmails,
  };
}

export const companyDossierTool = {
  slug: "company-dossier",
  path: "/api/x402/company-dossier",
  priceAtomic: 15000,
  priceLabel: "0.015",
  serviceName: "Sipiteno Live B2B Company Dossier API",
  tags: ["b2b", "enrichment", "company-data", "lead-qualification", "gleif", "dns", "tech-stack", "gdpr-safe"],
  description:
    "Use when an AI SDR, GTM, or research agent needs a live, zero-retainer, GDPR-safe B2B company qualification dossier from a single domain in one GET call: live site commercial signals (pricing, hiring, docs, enterprise motion, role emails), official GLEIF LEI legal entity, DNS/MX/SPF/DMARC email provider, RDAP domain age, tech stack, and agentic readiness. $0.015 USDC; fails closed ($0 charged) on unreachable or empty domains. Free preview at /api/x402/company-dossier-preview.",
  params: {
    domain: { description: "Target B2B company domain or URL (e.g. stripe.com or https://cloudflare.com)" },
  },
  required: ["domain"],
  exampleQuery: { domain: "stripe.com" },
  outputExample: {
    domain: "stripe.com",
    company_identity: { name: "Stripe", legal_name: "Stripe, Inc.", country: "US" },
    legal_entity: null,
    email_dns_infrastructure: { mx: true, spf: true, dmarc: "reject", provider: "google" },
    domain_registration: { registrar: "MarkMonitor Inc.", created: "2010-01-25" },
    tech_stack: ["cloudflare", "google-workspace", "react"],
    agentic_readiness: { robots_txt: true, llms_txt: false, api_public_docs: true },
    completeness_score: 0.82,
    signal_groups_verified: 4,
    gdpr_pii_excluded: true,
    fetched_at: "2027-01-02T09:00:00.000Z",
  },
  outputSchema: {
    type: "object",
    properties: {
      domain: { type: "string" },
      company_identity: { type: "object" },
      legal_entity: { type: ["object", "null"] },
      email_dns_infrastructure: { type: "object" },
      domain_registration: { type: ["object", "null"] },
      tech_stack: { type: "array" },
      agentic_readiness: { type: "object" },
      completeness_score: { type: "number" },
      signal_groups_verified: { type: "number" },
      gdpr_pii_excluded: { type: "boolean" },
      fetched_at: { type: "string" },
    },
    required: ["domain", "company_identity", "email_dns_infrastructure", "completeness_score", "gdpr_pii_excluded"],
  },
  validate(q) {
    const raw = q?.domain ?? q?.url ?? "";
    const norm = normalizeDomain(raw);
    if (!norm) {
      return {
        ok: false,
        error: "invalid_domain",
        hint: "Provide a public B2B domain or URL, e.g. ?domain=stripe.com",
      };
    }
    return { ok: true, value: norm };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const { domain, url } = v;
    const t0 = Date.now();

    // Parallel live fan-out (all 5 signal groups concurrently)
    const [siteRes, mxRecs, txtRecs, dmarcRecs, rdap, llmsTxt, agentCard, x402Json] = await Promise.all([
      fetchImpl(url, {
        method: "GET",
        redirect: "follow",
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; SipitenoCompanyDossier/1.0; +https://sipiteno.com)",
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        },
        signal: AbortSignal.timeout(6500),
      }).catch(() => null),
      queryDoH(domain, "MX", fetchImpl),
      queryDoH(domain, "TXT", fetchImpl),
      queryDoH(`_dmarc.${domain}`, "TXT", fetchImpl),
      fetchRdap(domain, fetchImpl),
      probePath(url, "/llms.txt", fetchImpl),
      probePath(url, "/.well-known/agent-card.json", fetchImpl),
      probePath(url, "/.well-known/x402.json", fetchImpl),
    ]);

    let html = "";
    let httpStatus = null;
    let finalUrl = url;
    const headers = {};
    if (siteRes) {
      httpStatus = siteRes.status;
      finalUrl = siteRes.url || url;
      siteRes.headers.forEach((val, key) => {
        headers[key.toLowerCase()] = val;
      });
      if (siteRes.status < 500) {
        html = (await siteRes.text().catch(() => "")).slice(0, 200000);
      }
    }

    const identity = html
      ? extractHtmlSignals(html, domain)
      : {
          company_name: null,
          title: null,
          description: null,
          commercial_signals: { has_pricing_page: false, has_enterprise_motion: false, has_docs_or_api: false, is_hiring: false },
          social_profiles: { linkedin: null, x: null, github: null },
          role_contact_emails: [],
        };

    // Tech stack detection
    const techSet = new Map();
    for (const sig of TECH_SIGNATURES) {
      const hitHeader = sig.header && headers[sig.header[0]] && sig.header[1].test(headers[sig.header[0]]);
      const hitHeader2 = sig.header2 && headers[sig.header2[0]] && sig.header2[1].test(headers[sig.header2[0]]);
      const hitHtml = html && sig.html && sig.html.test(html);
      if (hitHeader || hitHeader2 || hitHtml) {
        techSet.set(sig.name, { name: sig.name, category: sig.cat, evidence: hitHeader || hitHeader2 ? "header" : "html" });
      }
    }
    const techStack = Array.from(techSet.values());

    // Email & DNS posture
    const emailProvider = detectEmailProvider(mxRecs, txtRecs);
    const hasSpf = txtRecs.some((r) => /v=spf1/i.test(r));
    const hasDmarc = dmarcRecs.some((r) => /v=dmarc1/i.test(r));
    const hasDns = mxRecs.length > 0 || txtRecs.length > 0;

    // GLEIF LEI lookup (uses detected company name or domain stem)
    const legalEntity = await fetchGleifLei(domain, identity.company_name, fetchImpl);

    // Count verified signal groups (fail-closed threshold >= 2)
    const groups = {
      live_site: Boolean(httpStatus && httpStatus < 500 && (identity.title || identity.description || techStack.length > 0)),
      dns_email: hasDns,
      rdap_registration: Boolean(rdap && (rdap.created_at || rdap.registrar)),
      legal_entity: Boolean(legalEntity),
      tech_or_agentic: techStack.length > 0 || llmsTxt || agentCard || x402Json,
    };
    const verifiedCount = Object.values(groups).filter(Boolean).length;

    // FAIL-CLOSED GUARANTEE: do NOT charge if domain is dead or <2 signal groups succeeded
    if (verifiedCount < 2) {
      return {
        ok: false,
        status: 424,
        error: "insufficient_live_signals",
        detail: `Only ${verifiedCount} signal group(s) verified for ${domain}; failing closed with $0 charged.`,
      };
    }

    // Deterministic completeness score (0-100)
    let score = 0;
    if (groups.live_site) score += 30;
    if (groups.dns_email) score += 20;
    if (groups.rdap_registration) score += 15;
    if (groups.legal_entity) score += 20;
    if (groups.tech_or_agentic) score += 15;

    return {
      ok: true,
      result: {
        domain,
        final_url: finalUrl,
        http_status: httpStatus,
        company_identity: identity,
        legal_entity: legalEntity,
        email_dns_infrastructure: {
          mx_valid: mxRecs.length > 0,
          mx_count: mxRecs.length,
          email_provider: emailProvider,
          has_spf: hasSpf,
          has_dmarc: hasDmarc,
        },
        domain_registration: rdap,
        tech_stack: techStack,
        agentic_readiness: {
          llms_txt: llmsTxt,
          well_known_agent_card: agentCard,
          well_known_x402: x402Json,
        },
        completeness_score: score,
        signal_groups_verified: verifiedCount,
        sources_verified: Object.keys(groups).filter((k) => groups[k]),
        gdpr_pii_excluded: true,
        latency_ms: Date.now() - t0,
        fetched_at: new Date().toISOString(),
      },
    };
  },
};

export async function runCompanyDossierPreview(rawDomain, fetchImpl = fetch) {
  const v = companyDossierTool.validate({ domain: rawDomain });
  if (!v.ok) return { ok: false, status: 400, error: v.error, hint: v.hint };
  const [mxRecs, txtRecs] = await Promise.all([
    queryDoH(v.value.domain, "MX", fetchImpl),
    queryDoH(v.value.domain, "TXT", fetchImpl),
  ]);
  return {
    ok: true,
    preview: true,
    domain: v.value.domain,
    mx_valid: mxRecs.length > 0,
    email_provider: detectEmailProvider(mxRecs, txtRecs),
    has_spf: txtRecs.some((r) => /v=spf1/i.test(r)),
    full_dossier_endpoint: "/api/x402/company-dossier?domain=" + encodeURIComponent(v.value.domain),
    full_dossier_price_usd: "0.015",
    guarantee: "Fail-closed: $0 charged if fewer than 2 live signal groups verify.",
  };
}
