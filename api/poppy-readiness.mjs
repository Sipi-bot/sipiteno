// Free Poppy (Personal Agent Protocol) Readiness Scanner - inbound funnel for the $149 Readiness Audit.
// Muse (Meta's AI agent) "automatically looks for Poppy first on every site it visits", and since
// Nov 13 2026 every Shopify store automatically publishes poppy.json. This scan checks whether a
// domain serves a spec-level valid /.well-known/poppy.json (PAP 1.0, personalagentprotocol.org)
// and what a personal agent actually sees there. GET-only, nothing stored. Complements
// agent-commerce-check.mjs (UCP layer) with the PAP layer (discovery/identity before checkout).
const FETCH_TIMEOUT_MS = 6000;
const MAX_HTML_BYTES = 400000;
const MAX_JSON_BYTES = 120000;

function badRequest(res, message) {
  res.status(400).json({ error: message });
}

// SSRF guard: public hostnames only, no credentials, no IP literals in private space.
function normalizeDomain(raw) {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 253) return null;
  let host = raw.trim().toLowerCase();
  host = host.replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "");
  if (host.includes("@") || host.includes(":") || /\s/.test(host)) return null;
  if (!/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(host)) return null;
  if (/^(localhost|.*\.local|.*\.internal|.*\.localhost)$/.test(host)) return null;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return null;
  if (host.endsWith(".zip") || host.length > 100) return null;
  return host;
}

async function fetchUrl(url, maxBytes) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; PoppyReadinessScan/1.0; +https://sipiteno.com/poppy-readiness-check)" },
    });
    const reader = res.body?.getReader();
    if (!reader) return { status: res.status, text: "", contentType: "" };
    let text = "";
    let total = 0;
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      text += new TextDecoder("utf-8", { fatal: false }).decode(value);
    }
    try { await reader.cancel(); } catch {}
    return { status: res.status, text, contentType: res.headers.get("content-type") || "" };
  } catch {
    return { status: 0, text: "", contentType: "" };
  } finally {
    clearTimeout(timer);
  }
}

function isJsonResponse(r) {
  if ((r.contentType || "").includes("json")) return true;
  const t = (r.text || "").trim();
  return t.startsWith("{") || t.startsWith("[");
}

function isHtmlShell(r) {
  return r.status >= 200 && r.status < 300 && /<html|<!doctype/i.test(r.text || "");
}

// Spec 1.0 section 3.1: protocol_version "major.minor" is required.
function checkProtocolVersion(doc) {
  const v = doc?.protocol_version;
  if (typeof v !== "string") return { status: "FAIL", note: "poppy.json has no protocol_version field - required by PAP 1.0 section 3.1. Personal agents reject a document without a compatible version.", evidence: "missing protocol_version" };
  if (!/^\d+\.\d+$/.test(v.trim())) return { status: "FAIL", note: `protocol_version "${v}" is not in major.minor form (spec expects e.g. "1.0"). Agents cannot parse it and skip the document.`, evidence: `protocol_version=${v}` };
  const major = parseInt(v.trim().split(".")[0], 10);
  if (v.trim() === "1.0") return { status: "PASS", note: "protocol_version 1.0 - the version Muse and other Poppy agents look for.", evidence: "protocol_version=1.0" };
  if (major > 1) return { status: "WARN", note: `protocol_version ${v} - a newer major version. Agents that implement 1.0 may skip the document entirely (3.4 compatibility).`, evidence: `protocol_version=${v}` };
  return { status: "PASS", note: `protocol_version ${v} - minor drift from 1.0 is backward-compatible per spec 3.4.`, evidence: `protocol_version=${v}` };
}

// Spec 3.1: at least one of agent / apis / web must be present.
function checkSurfaces(doc) {
  const has = { agent: !!doc?.agent, apis: Array.isArray(doc?.apis) && doc.apis.length > 0, web: !!doc?.web };
  const present = Object.keys(has).filter((k) => has[k]);
  if (present.length === 0) return { status: "FAIL", note: "poppy.json lists none of the three surfaces (agent, apis, web) - a personal agent finds the file but no way to work with the company.", evidence: "no agent/apis/web" };
  const missing = Object.keys(has).filter((k) => !has[k]);
  if (missing.length === 0) return { status: "PASS", note: "All three surfaces advertised: company agent, APIs and web browsing.", evidence: "agent+apis+web" };
  return { status: "WARN", note: `Surfaces advertised: ${present.join(", ")}. Missing: ${missing.join(", ")}${missing.includes("web") ? " - without web, personal agents browse as ordinary signed-out visitors" : ""}${missing.includes("agent") ? " - without agent, no conversation surface for the shopper's agent" : ""}.`, evidence: `surfaces: ${present.join("/")}` };
}

// Spec 3.1 agent: protocols[] each need type, HTTPS endpoint, description.
function checkAgent(doc) {
  if (!doc?.agent) return { status: "WARN", note: "No agent surface in poppy.json - the shopper's personal agent cannot open a conversation with the company agent (it can still use APIs/web if listed).", evidence: "agent absent" };
  const protos = Array.isArray(doc.agent.protocols) ? doc.agent.protocols : [];
  if (protos.length === 0) return { status: "FAIL", note: "agent listed without a protocols array - PAP 1.0 requires each agent entry to list supported conversation protocols (type + HTTPS endpoint + description).", evidence: "agent.protocols empty" };
  const bad = [];
  for (const p of protos) {
    if (typeof p?.type !== "string" || !p.type) bad.push("type");
    else if (typeof p?.endpoint !== "string" || !/^https:\/\//.test(p.endpoint)) bad.push(`endpoint(${p.type})`);
    else if (typeof p?.description !== "string" || p.description.length < 3) bad.push(`description(${p.type})`);
  }
  if (bad.length > 0) return { status: "FAIL", note: `agent.protocols entries missing or malformed: ${[...new Set(bad)].join(", ")}. Personal agents pick the right protocol from these fields; malformed entries are ignored.`, evidence: `issues: ${[...new Set(bad)].join(", ")}` };
  return { status: "PASS", note: `agent advertises ${protos.length} conversation protocol${protos.length > 1 ? "s" : ""} (${protos.map((p) => p.type).join(", ")}) with HTTPS endpoints and descriptions.`, evidence: `protocols: ${protos.map((p) => p.type).join(", ")}` };
}

// Spec 3: "Every URL this protocol defines or exchanges MUST be an HTTPS URL."
function checkHttps(doc) {
  const urls = [];
  for (const p of doc?.agent?.protocols || []) if (typeof p?.endpoint === "string") urls.push(p.endpoint);
  for (const a of doc?.apis || []) if (typeof a?.url === "string") urls.push(a.url);
  if (doc?.web?.browser_session_endpoint) urls.push(doc.web.browser_session_endpoint);
  for (const v of Object.values(doc?.supported_versions || {})) if (typeof v === "string") urls.push(v);
  const plain = urls.filter((u) => /^http:\/\//.test(u));
  if (plain.length > 0) return { status: "FAIL", note: `Non-HTTPS URLs in the document (${plain.slice(0, 3).join(", ")}). PAP 1.0 section 3: agents MUST NOT use any URL that is not HTTPS.`, evidence: `http:// in ${plain.length} URL(s)` };
  if (urls.length === 0) return { status: "WARN", note: "No endpoint URLs found in the document to verify.", evidence: "no endpoint urls" };
  return { status: "PASS", note: `All ${urls.length} endpoint URL${urls.length > 1 ? "s are" : " is"} HTTPS - the spec's hard requirement holds.`, evidence: `${urls.length} https urls` };
}

// Spec 3.1 web: browser_session_endpoint optional; without it agents browse signed-out.
function checkWeb(doc) {
  if (!doc?.web) return { status: "WARN", note: "No web surface in poppy.json - personal agents cannot discover the site's browsing terms from the document.", evidence: "web absent" };
  if (doc.web.disabled === true) return { status: "WARN", note: "web.disabled is true - the company explicitly declines browser sessions; agents will not browse the site.", evidence: "web.disabled=true" };
  const bse = doc.web.browser_session_endpoint;
  if (typeof bse === "string" && /^https:\/\//.test(bse)) return { status: "PASS", note: "browser_session_endpoint present - the personal agent's browser can join a proper Session (signed-in, scoped).", evidence: "browser_session_endpoint https" };
  return { status: "WARN", note: "web listed without browser_session_endpoint - agents browse the site as ordinary signed-out visitors, with no account access.", evidence: "no browser_session_endpoint" };
}

// Spec 3.1 apis: each entry needs type, url, short description.
function checkApis(doc) {
  if (!Array.isArray(doc?.apis) || doc.apis.length === 0) return { status: "WARN", note: "No APIs listed - the company offers no machine-facing API surface in poppy.json.", evidence: "apis empty" };
  const bad = [];
  for (const a of doc.apis) {
    if (typeof a?.type !== "string" || !a.type) bad.push("type");
    else if (typeof a?.url !== "string" || !/^https:\/\//.test(a.url)) bad.push(`url(${a.type})`);
    else if (typeof a?.description !== "string" || a.description.length < 3) bad.push(`description(${a.type})`);
  }
  if (bad.length > 0) return { status: "FAIL", note: `apis entries missing or malformed: ${[...new Set(bad)].join(", ")} - each API needs type, HTTPS url and a short description agents use to pick the right one (7).`, evidence: `issues: ${[...new Set(bad)].join(", ")}` };
  return { status: "PASS", note: `${doc.apis.length} API surface${doc.apis.length > 1 ? "s" : ""} advertised (${doc.apis.map((a) => a.type).join(", ")}) with HTTPS urls and descriptions.`, evidence: `apis: ${doc.apis.map((a) => a.type).join(", ")}` };
}

export default async function handler(req, res) {
  const url = new URL(req.url, "https://sipiteno.com");
  const domain = normalizeDomain(url.searchParams.get("domain") || "");
  if (!domain) return badRequest(res, "send domain= as a public domain, e.g. domain=acmeflowers.com");

  const [home, poppy] = await Promise.all([
    fetchUrl(`https://${domain}/`, MAX_HTML_BYTES),
    fetchUrl(`https://${domain}/.well-known/poppy.json`, MAX_JSON_BYTES),
  ]);

  const reachable = home.status >= 200 && home.status < 400 && home.text.length > 50;
  if (!reachable) {
    return res.status(200).json({
      domain,
      reachable: false,
      verdict: "unreachable",
      headline: `https://${domain}/ did not return a usable page (status ${home.status || "network error"}) - a personal agent cannot even start here.`,
      action: "fix hosting/DNS first, then re-run this scan",
    });
  }

  const isShopify = /cdn\.shopify\.com|shopify\.com/i.test(home.text || "");
  const checks = [];
  const doc = isJsonResponse(poppy) && poppy.status >= 200 && poppy.status < 300 ? (() => { try { return JSON.parse(poppy.text); } catch { return null; } })() : null;

  if (poppy.status >= 200 && poppy.status < 300 && doc) {
    checks.push({ check: "poppy_file", status: "PASS", note: `/.well-known/poppy.json serves valid JSON (${poppy.text.length} bytes). Muse looks for Poppy first on every site it visits - the file is there.`, why: "Poppy discovery is the first thing Meta's Muse agent checks on a site." });
    checks.push({ check: "protocol_version", ...checkProtocolVersion(doc), why: "PAP 1.0 section 3.1 requires protocol_version in major.minor form; agents reject incompatible versions." });
    checks.push({ check: "surface_coverage", ...checkSurfaces(doc), why: "A personal agent needs at least one of agent/apis/web to know how it can work with the company." });
    checks.push({ check: "agent_protocols", ...checkAgent(doc), why: "The agent surface is where a shopper's personal agent talks to the company agent (PAP section 8)." });
    checks.push({ check: "apis", ...checkApis(doc), why: "API surfaces let a personal agent do concrete tasks (orders, returns) on the user's behalf (PAP section 7)." });
    checks.push({ check: "web_browsing", ...checkWeb(doc), why: "Without browser_session_endpoint the agent only sees the signed-out site; with it, scoped account access works (PAP section 6)." });
  } else if (poppy.status >= 200 && poppy.status < 300 && isHtmlShell(poppy)) {
    checks.push({ check: "poppy_file", status: "FAIL", note: "/.well-known/poppy.json returns an HTML app shell instead of JSON - a SPA fallback swallowed the well-known path. Muse sees no Poppy file.", why: "Poppy discovery must be JSON; an HTML shell equals missing." });
    checks.push({ check: "protocol_version", status: "FAIL", note: "No parseable poppy.json to check.", why: "PAP 1.0 requires the version field." });
    checks.push({ check: "surface_coverage", status: "FAIL", note: "No parseable poppy.json to check.", why: "PAP 1.0 requires at least one surface." });
    checks.push({ check: "agent_protocols", status: "FAIL", note: "No parseable poppy.json to check.", why: "Conversation discovery needs the agent surface." });
    checks.push({ check: "apis", status: "FAIL", note: "No parseable poppy.json to check.", why: "API discovery needs the document." });
    checks.push({ check: "web_browsing", status: "FAIL", note: "No parseable poppy.json to check.", why: "Web session discovery needs the document." });
  } else {
    checks.push({ check: "poppy_file", status: "FAIL", note: `No poppy.json at /.well-known/poppy.json (status ${poppy.status || "network error"}). Muse looks for Poppy first on every site it visits - without the file the agent treats the site as a plain page.${isShopify ? " This domain looks like a Shopify store; Poppy is supposed to publish automatically since Nov 13 2026, so a 404 here means the store or a theme/plugin override is serving a broken well-known path." : ""}`, why: "Poppy discovery is the first thing Meta's Muse agent checks on a site." });
    for (const [name, why] of [["protocol_version", "PAP 1.0 requires the version field."], ["surface_coverage", "PAP 1.0 requires at least one surface."], ["agent_protocols", "Conversation discovery needs the agent surface."], ["apis", "API discovery needs the document."], ["web_browsing", "Web session discovery needs the document."]]) {
      checks.push({ check: name, status: "FAIL", note: "Blocked: no poppy.json to check.", why });
    }
  }

  const passes = checks.filter((c) => c.status === "PASS").length;
  const warns = checks.filter((c) => c.status === "WARN").length;
  const score = Math.round((passes / checks.length) * 100);

  let verdict, headline;
  if (passes === checks.length) { verdict = "poppy_ready"; headline = "Poppy file is live and spec-clean - a personal agent arriving at this store knows who it is talking to and what it may do."; }
  else if (passes >= 3 && (warns > 0 || passes < checks.length)) { verdict = "partial_poppy"; headline = `${passes}/${checks.length} Poppy checks pass, ${warns} warning${warns > 1 ? "s" : ""}. The file is live but incomplete - agents degrade to signed-out guest behavior on the gaps.`; }
  else { verdict = "poppy_missing"; headline = `${passes}/${checks.length} Poppy checks pass. Muse and other personal agents find no usable Poppy file here - the site is invisible to the protocol's first look.`; }

  return res.status(200).json({
    domain,
    reachable: true,
    is_shopify: isShopify,
    score,
    verdict,
    headline,
    checks,
    checked_at: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
    what_next: verdict === "poppy_ready"
      ? "Poppy discovery is healthy. The remaining risk is drift and the UCP layer Muse hands off to for checkout - run the free agent-commerce-check to score the shopping half."
      : `A full Readiness Audit ($149 founding) covers Poppy + UCP + ACP together with evidence per finding (URL, timestamp, raw capture) and a fix list your developer can ship. ${isShopify ? "On Shopify the poppy.json is platform-published, so most fixes are theme/app-layer: contact routes, browser-session config, robots and metadata." : ""}`,
    audit: "sales@sipiteno.com",
    kit_url: "https://buy.stripe.com/28E14m5cLdVKeMS8E00x21z",
    next_scan: "https://sipiteno.com/agent-commerce-check",
  });
}
