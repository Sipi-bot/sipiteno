import { wrapFetch } from "../ssrf-guard.mjs";
// x402-llms-txt-verdict: premium verdict on "how agent-readable is this
// site?" Sellers spend on SEO while agents (the buyers of x402 APIs) read
// llms.txt, llms-full.txt and robots.txt AI rules. Probes the domain:
// does /llms.txt exist and follow the spec (H1 title, hint blockquote,
// linked sections), is it under the common 64KB read budget, do the
// advertised links resolve, and which AI agents do robots.txt allow.
// Three-tier agent policy: blocking shopper-assistant agents (GPTBot,
// ClaudeBot, PerplexityBot) FAILS; blocking training-only crawlers
// (CCBot, Google-Extended) passes with a nuance note. One
// ready / partial / missing answer. Charged only when the domain answers
// HTTP. $0.05 USDC on Base. Preview at /api/x402/x402-llms-txt-verdict-preview.

const UA = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0 Chrome/131.0" };
const SHOPPER_AGENTS = ["GPTBot", "ClaudeBot", "Claude-Web", "PerplexityBot"];
const TRAINING_AGENTS = ["CCBot", "Google-Extended"];

async function fetchText(f, url) {
  try {
    const r = await f(url, { headers: UA, redirect: "follow", signal: AbortSignal.timeout(5000) });
    if (r.status !== 200) return { status: r.status, text: null };
    const text = await r.text();
    return { status: 200, text };
  } catch (e) {
    return { status: 0, text: null, error: String((e && e.message) || e).slice(0, 80) };
  }
}

export function llmsTxtVerdict(now, llms, robots, linkChecks) {
  const reasons = [];
  let verdict;
  if (llms.status === 200 && llms.text) {
    const t = llms.text;
    const hasH1 = /^#\s+\S/m.test(t);
    const hasBlockquote = /^>\s+\S/m.test(t);
    const links = (t.match(/\]\((https?:\/\/[^)]+)\)/g) || []).map((s) => s.slice(2, -1));
    const sizeOk = t.length <= 65536;
    const checkedLinks = linkChecks.checked ? linkChecks.results : [];
    const deadLinks = checkedLinks.filter((c) => c.ok === false).map((c) => c.url);
    if (!hasH1) reasons.push("no H1 title line - agents cannot tell what the site is");
    if (!hasBlockquote) reasons.push("no > hint blockquote after the title - the one-line summary agents rely on is missing");
    if (!sizeOk) reasons.push(`llms.txt is ${t.length} bytes - over the 64KB budget many agent readers enforce`);
    if (deadLinks.length) reasons.push(`${deadLinks.length} of ${checkedLinks.length} advertised links are dead (e.g. ${deadLinks[0]})`);
    else if (checkedLinks.length) reasons.push(`all ${checkedLinks.length} sampled advertised links resolve`);

    const blocked = robots.checked ? SHOPPER_AGENTS.filter((a) => robots.blocked.includes(a)) : [];
    if (robots.checked && blocked.length) { verdict = "missing"; reasons.push(`robots.txt blocks shopper-assistant agents: ${blocked.join(", ")} - an llms.txt that says come in while robots.txt says stay out is worse than none`); }
    else if (hasH1 && sizeOk && !deadLinks.length) { verdict = "ready"; if (!reasons.length) reasons.push("llms.txt present, well-formed and within budget"); }
    else verdict = "partial";

    const trainingBlocked = robots.checked ? TRAINING_AGENTS.filter((a) => robots.blocked.includes(a)) : [];
    if (trainingBlocked.length) reasons.push(`robots.txt blocks training-only crawlers (${trainingBlocked.join(", ")}) - legitimate stance, does not affect agent-readiness`);

    return { verdict, reasons, links_found: links.length, bytes: t.length, robots_blocked: robots.checked ? robots.blocked : null, robots_checked: robots.checked, checked_at: new Date(now).toISOString() };
  }
  verdict = "missing";
  reasons.push(llms.status === 0 ? "domain unreachable: " + (llms.error || "network error") : `/llms.txt answered HTTP ${llms.status} - agents have no briefing for this site`);
  if (robots.checked && SHOPPER_AGENTS.some((a) => robots.blocked.includes(a))) reasons.push("robots.txt also blocks shopper-assistant agents - the site is effectively invisible to buyers");
  return { verdict, reasons, links_found: 0, bytes: 0, robots_blocked: robots.checked ? robots.blocked : null, robots_checked: robots.checked, checked_at: new Date(now).toISOString() };
}

export const llmsTxtVerdictTool = {
  slug: "x402-llms-txt-verdict",
  path: "/api/x402/x402-llms-txt-verdict",
  method: "GET",
  priceAtomic: 50000,
  priceLabel: "0.05",
  serviceName: "Sipiteno x402 llms.txt Verdict",
  tags: ["llms-txt", "discovery", "ai-visibility", "verdict", "agents", "seo"],
  description:
    "Premium verdict on how agent-readable a site is: live probe of /llms.txt (spec shape, 64KB budget, advertised links actually resolve) plus robots.txt AI-agent rules with the three-tier split - blocking shopper-assistant agents fails, blocking training-only crawlers passes with a nuance note. One ready / partial / missing answer with reasons. Charged only when the domain answers HTTP. $0.05 USDC on Base. Preview at /api/x402/x402-llms-txt-verdict-preview.",
  params: {
    domain: { description: "Domain to check, e.g. seller.com", example: "example.com" },
  },
  required: ["domain"],
  exampleQuery: { domain: "example.com" },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["ready", "partial", "missing"] },
      domain: { type: "string" },
      links_found: { type: "number" },
      bytes: { type: "number" },
      robots_blocked: { type: ["array", "null"], items: { type: "string" } },
      robots_checked: { type: "boolean" },
      reasons: { type: "array", items: { type: "string" } },
      reason: { type: "string" },
      bottom_line: { type: "string" },
      headline: { type: "string" },
      sources: { type: "array", items: { type: "string" } },
      checked_at: { type: "string" },
    },
    required: ["verdict", "domain", "reasons", "bottom_line", "headline", "checked_at"],
  },
  outputExample: {
    verdict: "missing",
    domain: "offline.invalid",
    headline: "missing (high confidence): offline.invalid - no agent briefing",
    bottom_line: "Publish an llms.txt with a title, a one-line summary and linked sections so agents can understand and cite the site.",
    reasons: ["domain unreachable: network error"],
    checked_at: "2026-12-23T00:00:00.000Z",
  },
  validate(q) {
    const raw = String(q?.domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (!raw) return { ok: false, error: "DOMAIN_REQUIRED", hint: "?domain=example.com" };
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(raw)) return { ok: false, error: "DOMAIN_INVALID", hint: "bare domain like example.com" };
    return { ok: true, value: { domain: raw } };
  },
  async run(v, { fetch: fetchImpl } = {}) {
    const f = fetchImpl || fetch;
    const now = Date.now();
    const [llms, robotsRes] = await Promise.all([
      fetchText(f, "https://" + v.domain + "/llms.txt"),
      fetchText(f, "https://" + v.domain + "/robots.txt"),
    ]);
    // Fail closed (2 Jan 2027 API quality sweep): "Charged only when the domain answers HTTP".
    if (llms.status === 0 && robotsRes.status === 0) {
      return { ok: false, status: 502, error: "domain_unreachable", note: "no payment was taken", hint: "the domain did not answer HTTP; retry later" };
    }
    // QA #182 (2 Jan 2027): a 5xx or network error on EITHER file is not an answer; fail closed
    // (502, no charge) instead of a partial "missing" verdict. 404 stays a valid "missing".
    const upstreamFailed = (s) => s === 0 || s >= 500;
    if (upstreamFailed(llms.status) || upstreamFailed(robotsRes.status)) {
      return { ok: false, status: 502, error: "domain_unreachable", note: "no payment was taken", hint: "llms.txt or robots.txt returned a server error or did not answer; retry later" };
    }
    const blocked = [];
    let robotsChecked = false;
    if (robotsRes.status === 200 && robotsRes.text) {
      robotsChecked = true;
      const lines = robotsRes.text.split("\n");
      for (const agent of [...SHOPPER_AGENTS, ...TRAINING_AGENTS]) {
        const re = new RegExp("^user-agent:\\s*" + agent.replace(/[-]/g, "\\-") + "\\s*$", "im");
        const idx = lines.findIndex((l) => re.test(l.trim()));
        if (idx >= 0) {
          for (let i = idx + 1; i < lines.length; i++) {
            const l = lines[i].trim();
            if (/^user-agent:/i.test(l)) break;
            if (/^disallow:\s*\/\s*$/i.test(l)) { blocked.push(agent); break; }
          }
        }
      }
    }
    // sample up to 5 advertised links and check they resolve
    let linkChecks = { checked: false };
    if (llms.status === 200 && llms.text) {
      const links = (llms.text.match(/\]\((https?:\/\/[^)]+)\)/g) || []).map((s) => s.slice(2, -1)).slice(0, 5);
      const results = await Promise.all(links.map(async (url) => {
        try {
          const r = await f(url, { headers: UA, redirect: "follow", signal: AbortSignal.timeout(5000) });
          return { url, ok: r.status < 400, status: r.status };
        } catch {
          return { url, ok: false, status: 0 };
        }
      }));
      linkChecks = { checked: true, results };
    }
    const out = llmsTxtVerdict(now, llms, { checked: robotsChecked, blocked }, linkChecks);
    const bottom = out.verdict === "ready"
      ? "Agents can read, summarize and cite this site. Keep the file under budget and the links alive."
      : out.verdict === "partial"
        ? "An llms.txt exists but has gaps agents notice - fix the flagged items before pushing AI discovery."
        : "Publish an llms.txt with a title, a one-line summary and linked sections so agents can understand and cite the site.";
    return {
      ok: true,
      result: {
        ...out,
        domain: v.domain,
        reason: out.reasons.join("; "),
        bottom_line: bottom,
        headline: `${out.verdict} (high confidence): ${v.domain}${out.verdict === "missing" ? " - no agent briefing" : ` - ${out.bytes} bytes, ${out.links_found} links`}`,
        sources: ["target /llms.txt", "target /robots.txt"],
      },
    };
  },
};
