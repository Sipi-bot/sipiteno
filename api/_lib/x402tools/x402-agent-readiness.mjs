import { wrapFetch } from "../ssrf-guard.mjs";
// x402-agent-readiness: grade how ready a domain is for agentic-economy traffic.
// Dec 2026 market signal: ACI Worldwide launched "ACI Agentic Commerce" for
// merchants (Dec 5-9) - merchants now need to SEE and serve agent traffic.
// Deterministic surface audit: robots.txt AI-crawler directives, ai-plugin.json,
// agent card, .well-known/x402 payment manifest, llms.txt agent docs. Score
// 0-100, letter grade, one concrete fix per miss. $0.003 USDC on Base.

const CHECKS = [
  { key: "robots_ai_rules", label: "AI-crawler rules in robots.txt", fetchPath: "/robots.txt", weight: 20, fix: "Add AI crawler directives (GPTBot, ClaudeBot, PerplexityBot) to /robots.txt so agents know they may fetch what they pay for." },
  { key: "ai_plugin_manifest", label: "ai-plugin.json manifest", fetchPath: "/.well-known/ai-plugin.json", weight: 15, fix: "Publish /.well-known/ai-plugin.json so plugin-capable assistants can discover the service." },
  { key: "agent_card", label: "agent card (.well-known/agents.json)", fetchPath: "/.well-known/agents.json", weight: 15, fix: "Publish /.well-known/agents.json describing capabilities, auth and payment endpoints." },
  { key: "x402_manifest", label: "x402 payment manifest", fetchPath: "/.well-known/x402", weight: 25, fix: "Publish /.well-known/x402 listing machine-payable endpoints so agents can pay without a human." },
  { key: "llms_txt", label: "llms.txt agent documentation", fetchPath: "/llms.txt", weight: 25, fix: "Publish /llms.txt so LLMs can read product docs without scraping HTML." },
];

export const agentReadinessTool = {
  slug: "x402-agent-readiness",
  path: "/api/x402/x402-agent-readiness",
  method: "GET",
  priceAtomic: 3000,
  priceLabel: "0.003",
  serviceName: "Sipiteno Agent Readiness Audit",
  tags: ["x402", "agents", "seo", "audit"],
  description:
    "x402-agent-readiness: Grade how ready any domain is for agentic-economy traffic. Five deterministic surface checks - robots.txt AI-crawler rules, ai-plugin.json, agent card, .well-known/x402 payment manifest, llms.txt docs - scored 0-100 with a letter grade and one concrete fix per miss. Built after ACI launched merchant agentic-commerce tooling: merchants must see and serve agent traffic or lose it. $0.003 USDC on Base. Free preview at /api/x402/x402-agent-readiness-preview.",
  params: {
    url: { description: "Domain or origin to audit, e.g. acme.com or https://acme.com" },
  },
  required: ["url"],
  exampleQuery: {
    url: "stripe.com",
  },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      score: { type: "number" },
      grade: { type: "string" },
      checks: {
        type: "array",
        items: {
          type: "object",
          properties: {
            key: { type: "string" },
            label: { type: "string" },
            present: { type: "boolean" },
            weight: { type: "number" },
            hint: { type: "string" },
          },
        },
      },
      fixes: { type: "array", items: { type: "string" } },
      audited_at: { type: "string" },
    },
    required: ["url", "score", "grade", "checks", "fixes", "audited_at"],
  },
  outputExample: {
    url: "https://example.com",
    score: 25,
    grade: "F",
    checks: [
      { key: "robots_ai_rules", label: "AI-crawler rules in robots.txt", present: false, weight: 20, hint: "robots.txt missing or unreachable" },
      { key: "ai_plugin_manifest", label: "ai-plugin.json manifest", present: false, weight: 15, hint: "not found" },
      { key: "agent_card", label: "agent card (.well-known/agents.json)", present: false, weight: 15, hint: "not found" },
      { key: "x402_manifest", label: "x402 payment manifest", present: false, weight: 25, hint: "not found" },
      { key: "llms_txt", label: "llms.txt agent documentation", present: false, weight: 25, hint: "not found" },
    ],
    fixes: [
      "Add AI crawler directives (GPTBot, ClaudeBot, PerplexityBot) to /robots.txt so agents know they may fetch what they pay for.",
      "Publish /.well-known/ai-plugin.json so plugin-capable assistants can discover the service.",
      "Publish /.well-known/agents.json describing capabilities, auth and payment endpoints.",
      "Publish /.well-known/x402 listing machine-payable endpoints so agents can pay without a human.",
      "Publish /llms.txt so LLMs can read product docs without scraping HTML.",
    ],
    audited_at: "2026-12-16T10:00:00.000Z",
  },
  validate(q) {
    const url = typeof q?.url === "string" ? q.url.trim() : "";
    if (!url) return { ok: false, error: "missing_url", hint: "send url= with a domain, e.g. url=acme.com" };
    let origin = url;
    if (!/^https?:\/\//i.test(origin)) origin = "https://" + origin;
    try {
      const u = new URL(origin);
      if (!u.hostname.includes(".")) return { ok: false, error: "invalid_url", hint: "hostname must contain a dot, e.g. acme.com" };
      return { ok: true, value: { url: u.origin } };
    } catch {
      return { ok: false, error: "invalid_url", hint: "url must parse as a domain or absolute URL" };
    }
  },
  gradeOf(score) {
    if (score >= 90) return "A";
    if (score >= 75) return "B";
    if (score >= 60) return "C";
    if (score >= 40) return "D";
    if (score >= 20) return "E";
    return "F";
  },
  async run(v, ctx) {
    const _f = wrapFetch(ctx?.fetch || fetch);
    const origin = v.url;
    const checks = [];
    const fixes = [];
    let score = 0;
    const results = await Promise.all(CHECKS.map((c) =>
      _f(origin + c.fetchPath, { redirect: "follow", signal: AbortSignal.timeout(5000) })
        .then(async (res) => ({ c, res, body: res.ok ? await res.text().catch(() => "") : "" }))
        .catch(() => ({ c, res: null, body: "" }))
    ));
    for (const { c, res, body } of results) {
      let present = false;
      let hint = "";
      if (c.key === "robots_ai_rules") {
        if (res && res.ok && body) {
          const ua = /user-agent\s*:/i.test(body);
          const ai = /gptbot|claudebot|claude-web|perplexitybot|ccbot|google-extended|bytespider/i.test(body);
          const ppc = /pay.per.crawl|x-crawl|crawl-budget/i.test(body);
          if (ua && ai) { present = true; hint = "AI crawler directives found"; }
          else if (ua) { present = false; hint = "robots.txt exists but no AI-crawler directives"; }
          else hint = "robots.txt exists but no User-agent groups";
          if (ppc && !present) hint += "; pay-per-crawl hint found";
        } else hint = "robots.txt missing or unreachable";
      } else if (c.key === "x402_manifest") {
        if (res && res.ok && body) {
          try {
            const j = JSON.parse(body);
            present = !!(j && (Array.isArray(j.resources) || j.endpoints || j.x402));
            hint = present ? "x402 manifest found with resources" : "file exists but not a recognizable x402 manifest";
          } catch { present = body.includes("resources") || body.includes("endpoints"); hint = present ? "x402-style manifest found" : "file exists but not valid JSON manifest"; }
        } else hint = "not found";
      } else {
        if (res && res.ok && body && body.trim().length > 0) {
          present = true;
          try { JSON.parse(body); hint = "found and valid JSON"; } catch { present = c.key === "llms_txt"; hint = c.key === "llms_txt" ? "found" : "found but not valid JSON"; }
        } else hint = "not found";
      }
      if (present) score += c.weight;
      else fixes.push(c.fix);
      checks.push({ key: c.key, label: c.label, present, weight: c.weight, hint });
    }
    return {
      ok: true,
      result: {
        url: origin,
        score,
        grade: this.gradeOf(score),
        checks,
        fixes,
        audited_at: new Date().toISOString(),
      },
    };
  },
};
