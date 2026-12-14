import { assertPublicHttpUrl } from "../ssrf-guard.mjs";
// x402-bazaar-metadata: decode an endpoint's x402 v2 402 challenge and grade
// its Coinbase Bazaar discovery extension against the x402.org v2 spec.
// The Bazaar extension (extensions.bazaar) is what lets agent UIs render a rich
// purchase card: info.input (how to call), info.output (what comes back),
// optional JSON schema. Most sellers ship it wrong or not at all, and catalog
// scanners give no detail ("not observed"). This tool returns the exact state:
// verdict, per-field signals, and a fix list. Verdicts: bazaar_ready /
// bazaar_partial / bazaar_missing / target_unreachable / no_challenge.
// $0.002 on Base. Preview at /api/x402/x402-bazaar-metadata-preview.

const UA = "sipiteno-bazaar-metadata/1.0";

function hostOf(raw) {
  try {
    const u = new URL(String(raw).includes("://") ? String(raw) : "https://" + String(raw));
    return u.hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

// Decode a PAYMENT-REQUIRED header: base64 JSON, possibly several blobs
// joined by commas (the base64 alphabet never contains commas).
export function decodeChallenge(headerValue) {
  if (!headerValue) return null;
  const parts = String(headerValue).split(",").map((s) => s.trim()).filter(Boolean);
  for (const p of parts) {
    try {
      return JSON.parse(Buffer.from(p, "base64").toString("utf8"));
    } catch {
      continue;
    }
  }
  return null;
}

function httpCallSane(input) {
  if (!input || typeof input !== "object") return false;
  const type = String(input.type || "").toLowerCase();
  if (type && type !== "http" && type !== "mcp") return false;
  if (input.method && !/^[A-Z]+$/.test(String(input.method))) return false;
  if (input.queryParams && typeof input.queryParams !== "object") return false;
  return true;
}

function outputSane(output) {
  if (!output || typeof output !== "object") return false;
  const type = String(output.type || "").toLowerCase();
  if (type && type !== "json" && type !== "text" && type !== "image") return false;
  return output.example != null || output.schema != null || !!type;
}

// Pure grading, separated from fetch so tests run offline.
export function gradeBazaar(challenge, hadChallengeHeader) {
  const S = {};
  const fixes = [];
  const set = (name, ok, fix) => {
    S[name] = !!ok;
    if (!ok && fix) fixes.push(fix);
  };

  set("challenge_present", hadChallengeHeader || !!challenge, "the route must answer an unpaid GET with a real 402 challenge header (PAYMENT-REQUIRED)");

  const bz = challenge && challenge.extensions && challenge.extensions.bazaar;
  set("bazaar_extension_declared", !!bz, "declare extensions.bazaar in the 402 challenge (x402 v2 discovery extension)");

  const info = bz && bz.info;
  const input = info && info.input;
  set(
    "input_declared",
    !!input && (httpCallSane(input) || (input.type === "mcp" && !!input.tool)),
    "add info.input: for HTTP endpoints {type:'http', method, queryParams/path} or MCP {type:'mcp', tool} - this is how agent UIs call you"
  );

  const output = info && info.output;
  set(
    "output_declared",
    outputSane(output),
    "add info.output: {type:'json', example:{...}} so agents know what they get back before paying"
  );

  const schema = bz && bz.schema;
  let schemaOk = true;
  if (schema != null) {
    schemaOk =
      typeof schema === "object" &&
      (schema.properties ? typeof schema.properties === "object" : true) &&
      !Array.isArray(schema);
  }
  set("schema_valid_when_present", schema == null || schemaOk, "make extensions.bazaar.schema a valid JSON-Schema-style object with a properties map");

  const res = challenge && challenge.resource;
  set(
    "resource_named",
    !!res && (typeof res.description === "string" ? res.description.length >= 8 : !!res.name),
    "give the 402 resource a human description (>= 8 chars) - Bazaar cards show it to the agent"
  );

  const acc = challenge && Array.isArray(challenge.accepts) ? challenge.accepts : [];
  const acc0 = acc[0] || {};
  set(
    "accepts_pair_with_bazaar",
    !!(acc0.payTo && acc0.asset && acc0.amount),
    "keep accepts[0] complete (payTo, asset, amount, maxTimeoutSeconds) so the Bazaar card can actually charge"
  );

  const total = Object.keys(S).length;
  const passed = Object.values(S).filter(Boolean).length;
  const verdict =
    !challenge && !hadChallengeHeader
      ? "no_challenge"
      : passed === total
        ? "bazaar_ready"
        : passed >= total - 2
          ? "bazaar_partial"
          : "bazaar_missing";
  const score = Math.round((passed / total) * 100);
  return { verdict, score, signals: S, passed, total, fixes };
}

async function getText(url) {
  const r = await fetch(await assertPublicHttpUrl(url), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(9000), redirect: "follow" });
  if (!r.ok) throw new Error(`http_${r.status}`);
  return r.text();
}

export const bazaarMetadataTool = {
  slug: "x402-bazaar-metadata",
  path: "/api/x402/x402-bazaar-metadata",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Bazaar Metadata",
  tags: ["trust", "discovery", "ai-agents"],
  description:
    "x402-bazaar-metadata: decode your x402 v2 402 challenge and grade its Coinbase Bazaar discovery extension against the x402.org spec - info.input (how agents call you), info.output (what they get), schema, resource description, accepts completeness. Bazaar cards and catalog scanners depend on this metadata and give no detail when it is wrong. One call returns all signals, the verdict (bazaar_ready / bazaar_partial / bazaar_missing) and an exact fix list. $0.002 on Base.",
  params: {
    url: { description: "paid endpoint URL, e.g. https://seller.example.com/api/paid" },
  },
  required: ["url"],
  exampleQuery: { url: "https://sipiteno.com/api/x402/x402-seller-safety" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, score: { type: "number" }, fixes: { type: "array" }, "signals": { "type": "object" }, "passed": { "type": "number" }, "total": { "type": "number" }, "bazaar_info": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "verdict": "bazaar_ready",
      "score": 100,
      "signals": {
        "challenge_present": true,
        "bazaar_extension_declared": true,
        "input_declared": true,
        "output_declared": true,
        "schema_valid_when_present": true,
        "resource_named": true,
        "accepts_pair_with_bazaar": true
      },
      "passed": 7,
      "total": 7,
      "fixes": [],
      "bazaar_info": {
        "input": {
          "type": "http",
          "method": "GET",
          "queryParams": {
            "url": "https://sipiteno.com"
          }
        },
        "output": {
          "type": "json",
          "example": {
            "verdict": "safe",
            "flag_count": 0
          }
        }
      },
      "headline": "bazaar_ready: 7/7 Bazaar metadata signals pass - agent UIs can render a complete purchase card",
      "action": "keep it fresh: any route or price change must also update the Bazaar extension",
      "source_note": "x402.org v2 discovery extension spec + live 402 challenge",
      "context_note": "discovery family: x402-ontario-readiness (full Ontario verify spec), x402-bazaar-metadata (Bazaar card), x402-seller-safety (pay-safety)",
      "money_note": "Bazaar metadata is what turns a bare 402 into a rendered buy card agents actually click"
    },
  validate(q) {
    const url = String(q?.url || "").trim();
    if (!url) return { ok: false, error: "url_required" };
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return { ok: false, error: "url_unparseable" };
    }
    if (parsed.protocol !== "https:") return { ok: false, error: "https_required" };
    return { ok: true, value: { url } };
  },
  async run(v) {
    const endpoint = v.url;
    const sourceNote = "x402.org v2 discovery extension spec + live 402 challenge";
    let reachable = true;
    let headerRaw = null;
    let status = null;

    await fetch(endpoint, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(12000), redirect: "follow" })
      .then(async (r) => {
        status = r.status;
        headerRaw = r.headers.get("payment-required") || r.headers.get("x-payment-required");
        if (status !== 402) reachable = true;
      })
      .catch(() => {
        reachable = false;
      });

    if (!reachable) {
      return {
        ok: true,
        result: {
          verdict: "target_unreachable",
          score: 0,
          signals: {},
          fixes: ["the endpoint did not answer - fix reachability first"],
          headline: "target_unreachable: no response, nothing to grade",
          action: "fix the endpoint, then re-run",
          source_note: sourceNote,
        },
      };
    }

    let challenge = decodeChallenge(headerRaw);
    if (!challenge && status === 402) {
      // challenge may live in the 402 body instead of the header
      try {
        const body = JSON.parse(await getText(endpoint + "?body_probe=1"));
        if (body && (body.accepts || body.extensions)) challenge = body;
      } catch {}
    }
    const hadHeader = status === 402 && (!!headerRaw || !!challenge);

    if (status !== 402) {
      return {
        ok: true,
        result: {
          verdict: "no_challenge",
          score: 0,
          signals: {},
          fixes: [`GET returned ${status}, not 402 - unpaid requests must get a 402 with a PAYMENT-REQUIRED challenge`],
          headline: `no_challenge: endpoint answered ${status}; a paid x402 route must challenge unpaid callers with 402`,
          action: "wire challengeFor() into the unpaid path, then re-run",
          source_note: sourceNote,
        },
      };
    }

    const graded = gradeBazaar(challenge, hadHeader);
    const headline =
      graded.verdict === "bazaar_ready"
        ? `bazaar_ready: ${graded.passed}/${graded.total} Bazaar metadata signals pass - agent UIs can render a complete purchase card`
        : graded.verdict === "bazaar_partial"
          ? `bazaar_partial: ${graded.passed}/${graded.total} signals pass - the card renders but misses details agents use to decide`
          : graded.verdict === "bazaar_missing"
            ? `bazaar_missing: ${graded.total - graded.passed} signals failing - catalog UIs cannot show what you sell or how to call it`
            : "no_challenge: no 402 challenge found";

    const action =
      graded.verdict === "bazaar_ready"
        ? "keep it fresh: any route or price change must also update the Bazaar extension"
        : graded.fixes.length
          ? `fix in order: ${graded.fixes.slice(0, 3).join(" | ")}`
          : "re-run after changes";

    return {
      ok: true,
      result: {
        verdict: graded.verdict,
        score: graded.score,
        signals: graded.signals,
        passed: graded.passed,
        total: graded.total,
        fixes: graded.fixes,
        bazaar_info: challenge?.extensions?.bazaar?.info ?? null,
        headline,
        action,
        source_note: sourceNote,
        context_note: "discovery family: x402-ontario-readiness (full Ontario verify spec), x402-bazaar-metadata (Bazaar card), x402-seller-safety (pay-safety)",
        money_note: "Bazaar metadata is what turns a bare 402 into a rendered buy card agents actually click",
      },
    };
  },
};
