import { assertPublicHttpUrl, mapGuardError } from "../ssrf-guard.mjs";
// x402-protocol-coverage: seller-side multi-protocol readiness audit, built on
// the December 2026 reality that ONE paid endpoint can speak several machine-pay
// dialects at once (x402 v1, x402 v2, MPP - some middleware emits multiple 402
// challenges in a single response) and that agent-facing discovery layers
// (/.well-known/agent.json A2A, /mcp MCP surface) are how mass assistants find
// you. This tool makes a real unauthenticated GET of your paid endpoint, parses
// every payment-required challenge, classifies the dialects it offers, and
// probes the origin for agent.json and an MCP surface. Verdicts:
// multi_protocol / agent_ready / x402_only / not_gated / source_unavailable.
// $0.002 on Base. Preview at /api/x402/x402-protocol-coverage-preview.

const UA = "sipiteno-protocol-coverage/1.0";

function originOf(raw) {
  try {
    const u = new URL(String(raw).includes("://") ? String(raw) : "https://" + String(raw));
    return u.origin;
  } catch {
    return "";
  }
}

// Pure grading, separated from fetch so tests run offline.
// challenges: array of {dialect: 'x402_v1'|'x402_v2'|'mpp'|'other', version?, scheme?, network?}
// wellknown: {agent_json: true|false|null, mcp_probe: string|null}
export function gradeCoverage(challenges, wellknown) {
  const dialects = [...new Set(challenges.map((c) => c.dialect))];
  const hasX402 = dialects.some((d) => d.startsWith("x402"));
  const hasMpp = dialects.includes("mpp");
  const signals = challenges.map((c) => {
    const net = c.network ? ` on ${c.network}` : "";
    return c.dialect === "mpp"
      ? `MPP challenge${net} - Tempo/Machine Payments Protocol buyers can pay you`
      : `x402 v${c.version} exact scheme${net} - onchain USDC buyers can pay you`;
  });
  if (wellknown.agent_json === true) signals.push(" /.well-known/agent.json present (A2A discovery)");
  if (wellknown.agent_json === false) signals.push(" no /.well-known/agent.json - A2A-style assistants cannot discover you");
  if (wellknown.mcp_probe) signals.push(` /mcp probe: ${wellknown.mcp_probe}`);

  let verdict;
  if (dialects.length >= 2 || (hasX402 && hasMpp)) verdict = "multi_protocol";
  else if (hasX402 && wellknown.agent_json === true) verdict = "agent_ready";
  else if (hasX402) verdict = "x402_only";
  else verdict = "not_gated";

  return { verdict, dialects, challenges, signals };
}

function classifyChallenge(ch) {
  if (!ch || typeof ch !== "object") return null;
  const s = JSON.stringify(ch).toLowerCase();
  const ver = Number(ch.x402Version);
  if (ch.method === "mpp" || s.includes('"mpp"') || /tempo|mpp-rail/.test(s)) {
    return { dialect: "mpp", network: ch.accepts?.[0]?.network || ch.network || null };
  }
  if (ch.accepts || ch.x402Version || ch.payTo) {
    return {
      dialect: ver === 1 ? "x402_v1" : ver === 2 ? "x402_v2" : "x402_v1",
      version: ver || 1,
      scheme: ch.accepts?.[0]?.scheme || null,
      network: ch.accepts?.[0]?.network || null,
    };
  }
  return { dialect: "other", version: null, scheme: null, network: null };
}

async function fetchChallenges(url) {
  const r = await fetch(await assertPublicHttpUrl(url), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(5000), redirect: "manual" });
  if (r.status !== 402) return { status: r.status, challenges: null };
  const challenges = [];
  // dialect 1+2: payment-required header - base64 JSON (x402 v2 style) or raw JSON
  // (multi-dialect middleware may join several blobs with ',' - base64 never contains commas)
  const pr = r.headers.get("payment-required") || "";
  for (const part of pr.split(",")) {
    const s = part.trim();
    if (!s) continue;
    let obj = null;
    if (s.startsWith("{")) {
      try {
        obj = JSON.parse(s);
      } catch {
        obj = null;
      }
    } else {
      try {
        obj = JSON.parse(Buffer.from(s, "base64").toString("utf8"));
      } catch {
        obj = null;
      }
    }
    const cls = obj ? classifyChallenge(obj) : null;
    if (cls) challenges.push(cls);
  }
  // dialect 3: WWW-Authenticate with method="mpp"/"tempo" (MPP rail challenge, x402-on-tempo style)
  const wa = r.headers.get("www-authenticate") || "";
  const waMethod = wa.match(/method="(mpp|tempo)"/i);
  if (waMethod) {
    challenges.push({ dialect: "mpp", network: /tempo/i.test(waMethod[1]) ? "tempo" : "mpp" });
  }
  // dialect 4: legacy x402 v1 X-PAYMENT response header (base64 JSON challenge)
  const xpay = r.headers.get("x-payment");
  if (xpay) {
    try {
      const cls = classifyChallenge(JSON.parse(Buffer.from(xpay, "base64").toString("utf8")));
      if (cls && cls.dialect.startsWith("x402") && !challenges.some((c) => c.dialect === cls.dialect)) {
        challenges.push(cls);
      }
    } catch {
      /* not a parseable challenge */
    }
  }
  return { status: r.status, challenges };
}

async function probe(url) {
  try {
    const r = await fetch(await assertPublicHttpUrl(url), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(5000) });
    return r.status;
  } catch {
    return null;
  }
}

export const protocolCoverageTool = {
  slug: "x402-protocol-coverage",
  path: "/api/x402/x402-protocol-coverage",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Protocol Coverage",
  tags: ["interoperability", "mcp", "ai-agents"],
  description:
    "x402-protocol-coverage: how many machine-pay dialects does your paid endpoint speak? One endpoint can return x402 v1, x402 v2 and MPP challenges in a single 402. This audit makes a real GET of your endpoint, classifies every challenge it offers, and probes your origin for /.well-known/agent.json (A2A) and an MCP surface - the layers mass assistants actually use. $0.002 on Base.",
  params: {
    url: { description: "your PAID endpoint URL (one that returns 402), e.g. https://seller.example.com/api/tool" },
  },
  required: ["url"],
  exampleQuery: { url: "https://sipiteno.com/api/x402/x402-seller-safety?q=test" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, dialects: { type: "array" }, "challenges": { "type": "array" }, "wellknown": { "type": "object" }, "signals": { "type": "array" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" } },
  },
  outputExample: {
      "verdict": "not_gated",
      "dialects": [
        "mpp"
      ],
      "challenges": [
        {
          "dialect": "mpp",
          "network": "eip155:8453"
        },
        {
          "dialect": "mpp",
          "network": "tempo"
        }
      ],
      "wellknown": {
        "agent_json": false,
        "manifest": true,
        "mcp_probe": "HTTP 405 (surface exists)"
      },
      "signals": [
        "MPP challenge on eip155:8453 - Tempo/Machine Payments Protocol buyers can pay you",
        "MPP challenge on tempo - Tempo/Machine Payments Protocol buyers can pay you",
        " no /.well-known/agent.json - A2A-style assistants cannot discover you",
        " /mcp probe: HTTP 405 (surface exists)"
      ],
      "headline": "not_gated",
      "action": "gate the endpoint behind a real 402 challenge first, then widen dialects",
      "source_note": "live GET of the endpoint + origin well-known probes",
      "context_note": "interoperability reality Dec 2026: payment layer is thin middleware; the real protocol risk is packaging for humans (cards need >=0.30 fixed fee, so pack per-call into credits/subscription), not the wire protocol"
    },
  validate(q) {
    const url = String(q?.url || "").trim();
    if (!url) return { ok: false, error: "url_required" };
    if (!/^https?:\/\/.+/i.test(url)) return { ok: false, error: "url_must_be_full_endpoint" };
    if (url.length > 400) return { ok: false, error: "url_too_long" };
    return { ok: true, value: { url } };
  },
  async run(v) {
    try { await assertPublicHttpUrl(v.url); } catch (e) { const ge = mapGuardError(e); if (ge) return ge; }
    const origin = originOf(v.url);
    const [res, agentStatus, manifestStatus, mcpStatus] = await Promise.all([
      fetchChallenges(v.url),
      origin ? probe(`${origin}/.well-known/agent.json`) : Promise.resolve(null),
      origin ? probe(`${origin}/.well-known/x402`) : Promise.resolve(null),
      origin ? probe(`${origin}/mcp`) : Promise.resolve(null),
    ]);

    if (res.challenges === null) {
      const verdict = res.status === null ? "source_unavailable" : "not_gated";
      return {
        ok: true,
        result: {
          verdict,
          dialects: [],
          challenges: [],
          wellknown: {
            agent_json: agentStatus === 200,
            manifest: manifestStatus === 200,
            mcp_probe: mcpStatus === null ? "unreachable" : `HTTP ${mcpStatus}`,
          },
          signals: [
            res.status === null
              ? "endpoint unreachable, no coverage audit possible"
              : `endpoint answered HTTP ${res.status}, not 402 - no machine-pay challenge to audit`,
          ],
          headline:
            verdict === "source_unavailable"
              ? "endpoint unreachable right now, no protocol coverage audit possible"
              : `not_gated: HTTP ${res.status} without a payment challenge - machine-pay buyers see no way to pay this URL`,
          action:
            verdict === "source_unavailable"
              ? "retry in a few minutes"
              : "gate the endpoint behind a real 402 challenge (x402 middleware) so agent buyers can pay it",
          source_note: "live GET of the endpoint + origin well-known probes",
        },
      };
    }

    const wellknown = {
      agent_json: agentStatus === 200,
      manifest: manifestStatus === 200,
      mcp_probe: mcpStatus === null ? "unreachable" : mcpStatus === 200 ? "HTTP 200" : `HTTP ${mcpStatus} (surface exists)`,
    };
    const graded = gradeCoverage(res.challenges, wellknown);
    const headline =
      graded.verdict === "multi_protocol"
        ? `multi_protocol: your 402 offers ${graded.dialects.join(" + ")} - you are reachable by x402-wallet agents AND MPP rails in one request`
        : graded.verdict === "agent_ready"
          ? `agent_ready: solid x402 v${graded.challenges[0].version} gate plus A2A agent.json - agents can discover AND pay you; next ceiling is MPP and an MCP surface`
          : graded.verdict === "x402_only"
            ? "x402_only: you speak exactly one dialect - every MPP-rail or assistant-native buyer path is closed to you"
            : "not_gated";
    const action =
      graded.verdict === "multi_protocol"
        ? "defend it: keep all challenges in one 402 response (that is the middleware pattern agents expect) and keep agent.json fresh"
        : graded.verdict === "agent_ready"
          ? "add a second dialect: middleware that emits x402 + MPP challenges together takes days, not weeks; and publish your tool as an MCP server - that is the current door into mass assistants"
          : graded.verdict === "x402_only"
            ? "two moves: (1) multi-dialect 402 middleware (x402 v1/v2 + MPP), (2) publish /.well-known/agent.json and an MCP server so assistants can find you without a catalog"
            : "gate the endpoint behind a real 402 challenge first, then widen dialects";
    return {
      ok: true,
      result: {
        verdict: graded.verdict,
        dialects: graded.dialects,
        challenges: graded.challenges,
        wellknown,
        signals: graded.signals,
        headline,
        action,
        source_note: "live GET of the endpoint + origin well-known probes",
        context_note:
          "interoperability reality Dec 2026: payment layer is thin middleware; the real protocol risk is packaging for humans (cards need >=0.30 fixed fee, so pack per-call into credits/subscription), not the wire protocol",
      },
    };
  },
};
