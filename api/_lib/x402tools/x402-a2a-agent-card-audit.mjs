import { assertPublicHttpUrl } from "../ssrf-guard.mjs";
// x402-a2a-agent-card-audit: grade an A2A (Agent2Agent, Linux Foundation,
// originally Google) Agent Card - the discovery object an A2A server MUST
// publish so clients can find and configure the agent.
// Grounded in the public A2A specification (a2a-protocol.org, latest):
//   REQUIRED: name, description, supportedInterfaces[], version,
//     capabilities, defaultInputModes, defaultOutputModes, skills[]
//   supportedInterfaces[i]: url (https), protocolBinding (JSONRPC | GRPC |
//     HTTP+JSON; custom bindings allowed per spec section 12), protocolVersion
//   skills[i]: id, name, description, tags[]
//   capabilities: streaming, pushNotifications, extensions
//   discovery: https://{domain}/.well-known/agent-card.json
//   optional JWS signatures: protected (base64url JSON w/ alg,typ,kid),
//     signature (base64url), header (optional object); signatures excluded
//     from signed content; canonicalization RFC 8785
// modes:
//   card     - grade a card JSON directly
//   discover - fetch https://{domain}/.well-known/agent-card.json and grade it
// $0.002 on Base. Preview at /api/x402/x402-a2a-agent-card-audit-preview.

const BINDINGS = ["JSONRPC", "GRPC", "HTTP+JSON"];
const B64URL_RE = /^[A-Za-z0-9_-]{4,}={0,2}$/;

function hostOf(rawUrl) {
  let s = String(rawUrl).trim();
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = "https://" + s;
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.host;
  } catch {
    return null;
  }
}

export async function getJson(url) {
  const r = await fetch(await assertPublicHttpUrl(url), {
    headers: { "user-agent": "sipiteno-x402-audit/1.0 (https://sipiteno.com; audit tool)", accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
  return r.json();
}

export function auditAgentCard(card) {
  if (!card || typeof card !== "object") {
    return { verdict: "invalid_json", score: { passed: 0, total: 1, ratio: 0 }, missing: ["parse the Agent Card JSON"], flags: { parsed: false }, notes: [] };
  }
  const flags = { parsed: true };
  const missing = [];
  const notes = [];

  flags.name_present = typeof card.name === "string" && card.name.length > 0;
  if (!flags.name_present) missing.push("name is required");
  flags.description_present = typeof card.description === "string" && card.description.length > 0;
  if (!flags.description_present) missing.push("description is required");
  flags.version_present = typeof card.version === "string" && card.version.length > 0;
  if (!flags.version_present) missing.push("version is required");

  const ifs = Array.isArray(card.supportedInterfaces) ? card.supportedInterfaces.filter((i) => i && typeof i === "object") : [];
  flags.supported_interfaces_present = ifs.length > 0;
  if (!flags.supported_interfaces_present) {
    missing.push("supportedInterfaces must list at least one interface ({url, protocolBinding, protocolVersion})");
  } else {
    ifs.forEach((i, n) => {
      const u = String(i.url || "");
      const okUrl = /^https:\/\//.test(u);
      if (!okUrl) missing.push(`supportedInterfaces[${n}].url must be an https URL; got ${u || "(none)"}`);
      const binding = String(i.protocolBinding || "").trim();
      if (!binding) missing.push(`supportedInterfaces[${n}].protocolBinding is required`);
      else if (!BINDINGS.includes(binding)) notes.push(`supportedInterfaces[${n}].protocolBinding "${binding}" is not a standard binding (JSONRPC, GRPC, HTTP+JSON) - allowed as a custom binding per spec section 12, but standard clients may skip it`);
      if (!i.protocolVersion) missing.push(`supportedInterfaces[${n}].protocolVersion is required (e.g. "1.0")`);
    });
    flags.interfaces_https = ifs.every((i) => /^https:\/\//.test(String(i.url || "")));
    notes.push(`first interface (${ifs[0]?.protocolBinding || "?"}) is the preferred one per spec section 8.3.1`);
  }

  const caps = card.capabilities && typeof card.capabilities === "object" ? card.capabilities : null;
  flags.capabilities_present = Boolean(caps);
  if (!flags.capabilities_present) missing.push("capabilities is required (streaming, pushNotifications, extensions)");

  for (const k of ["defaultInputModes", "defaultOutputModes"]) {
    const v = card[k];
    flags[`${k}_present`] = Array.isArray(v) && v.length > 0;
    if (!flags[`${k}_present`]) missing.push(`${k} must be a non-empty array of media types (e.g. "text/plain")`);
  }

  const skills = Array.isArray(card.skills) ? card.skills.filter((s) => s && typeof s === "object") : [];
  flags.skills_present = skills.length > 0;
  if (!flags.skills_present) missing.push("skills must list at least one skill");
  skills.forEach((s, n) => {
    if (!s.id) missing.push(`skills[${n}].id is required`);
    if (!s.name) missing.push(`skills[${n}].name is required`);
    if (!s.description) missing.push(`skills[${n}].description is required`);
    if (!Array.isArray(s.tags) || s.tags.length === 0) missing.push(`skills[${n}].tags must be a non-empty array`);
  });

  const sigs = Array.isArray(card.signatures) ? card.signatures : [];
  flags.signatures_ok = sigs.every((g) => g && typeof g === "object" && typeof g.protected === "string" && typeof g.signature === "string");
  if (sigs.length > 0 && !flags.signatures_ok) missing.push("signatures entries require base64url protected (JWS header JSON) and signature fields");
  sigs.forEach((g, n) => {
    if (!g?.protected || !B64URL_RE.test(String(g.protected))) return;
    try {
      const h = JSON.parse(Buffer.from(String(g.protected), "base64url").toString("utf8"));
      if (!h.alg || !h.kid) missing.push(`signatures[${n}] protected header must include alg and kid`);
      else if (h.typ && h.typ !== "JOSE") notes.push(`signatures[${n}] typ is "${h.typ}"; the spec suggests "JOSE"`);
    } catch {
      missing.push(`signatures[${n}].protected does not decode to a JWS header JSON object`);
    }
  });
  if (sigs.length === 0) notes.push("card is unsigned: signatures are optional but a signed card lets clients verify authenticity (JWS over the RFC 8785 canonical form, signatures field excluded)");

  const signals = Object.entries(flags);
  const total = signals.length || 1;
  const passed = signals.filter(([, v]) => Boolean(v)).length;
  const ratio = Math.round((passed / total) * 1000) / 1000;
  const hardFail = !flags.name_present || !flags.description_present || !flags.version_present || !flags.supported_interfaces_present || flags.interfaces_https === false || !flags.capabilities_present || !flags.skills_present;
  const verdict = hardFail ? "non_conformant" : missing.length === 0 ? "conforms" : "partial";
  return { verdict, score: { passed, total, ratio }, flags, missing, notes };
}

export const a2aAgentCardAuditTool = {
  slug: "x402-a2a-agent-card-audit",
  path: "/api/x402/x402-a2a-agent-card-audit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno A2A Agent Card Audit",
  tags: ["payments", "ai-agents", "standards"],
  description:
    "x402-a2a-agent-card-audit: grade an A2A Agent Card, the discovery object every Agent2Agent server must publish so clients can find and configure it (Linux Foundation standard). mode=card grades your JSON: required fields, supportedInterfaces (https url, protocolBinding, protocolVersion), skills with tags, capabilities, JWS signatures. mode=discover fetches {domain}/.well-known/agent-card.json live and grades what clients actually see. Verdict plus a named fix list. $0.002 on Base.",
  params: {
    mode: { description: "card (default) or discover" },
    card: { description: "mode=card: the Agent Card object (JSON string or object)" },
    domain: { description: "mode=discover: domain to fetch /.well-known/agent-card.json from" },
  },
  required: [],
  exampleQuery: {"mode": "card", "card": "{\"name\":\"Example Agent\",\"description\":\"An example agent that echoes messages.\",\"supportedInterfaces\":[{\"url\":\"https://example.com/a2a/v1\",\"protocolBinding\":\"JSONRPC\",\"protocolVersion\":\"1.0\"}],\"version\":\"1.0.0\",\"capabilities\":{\"streaming\":false,\"pushNotifications\":false,\"extensions\":[]},\"defaultInputModes\":[\"text/plain\"],\"defaultOutputModes\":[\"text/plain\"],\"skills\":[{\"id\":\"echo\",\"name\":\"Echo\",\"description\":\"Echoes the input.\",\"tags\":[\"echo\"]}]}"},
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, verdict: { type: "string" }, score: { type: "object" }, "flags": { "type": "object" }, "missing": { "type": "array" }, "notes": { "type": "array" }, "fix_list": { "type": "array" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "card",
      "verdict": "conforms",
      "score": {
        "passed": 11,
        "total": 11,
        "ratio": 1
      },
      "flags": {
        "parsed": true,
        "name_present": true,
        "description_present": true,
        "version_present": true,
        "supported_interfaces_present": true,
        "interfaces_https": true,
        "capabilities_present": true,
        "defaultInputModes_present": true,
        "defaultOutputModes_present": true,
        "skills_present": true,
        "signatures_ok": true
      },
      "missing": [],
      "notes": [
        "first interface (JSONRPC) is the preferred one per spec section 8.3.1",
        "card is unsigned: signatures are optional but a signed card lets clients verify authenticity (JWS over the RFC 8785 canonical form, signatures field excluded)"
      ],
      "fix_list": [
        "no fixes needed: meets the A2A checks we run"
      ],
      "headline": "A2A Agent Card: conforms (11/11 signals)",
      "action": "structure verifies; publish it at /.well-known/agent-card.json and re-run with mode=discover",
      "source_note": "graded against the public A2A specification (https://a2a-protocol.org; Agent2Agent protocol under the Linux Foundation)",
      "context_note": "mode=discover re-checks the card as clients actually fetch it",
      "money_note": "one 0.002 USDC audit tells you whether A2A clients can find and configure your agent"
    },
  validate(q) {
    const mode = String(q?.mode || "card").toLowerCase();
    if (!["card", "discover"].includes(mode)) return { ok: false, error: "BAD_MODE" };
    if (mode === "discover") {
      const d = String(q?.domain || "").trim();
      const host = hostOf(d);
      if (!host) return { ok: false, error: "DOMAIN_REQUIRED" };
      return { ok: true, value: { mode, domain: host } };
    }
    const raw = q?.card;
    if (raw === undefined || String(raw).trim() === "") return { ok: false, error: "CARD_REQUIRED" };
    try {
      JSON.parse(String(raw));
    } catch {
      return { ok: false, error: "BAD_JSON_INPUT" };
    }
    return { ok: true, value: { mode, card: raw } };
  },
  async run(v) {
    if (v.mode === "discover") {
      let card;
      try {
        card = await getJson(`https://${v.domain}/.well-known/agent-card.json`);
      } catch (e) {
        return {
          ok: true,
          result: {
            mode: "discover",
            domain: v.domain,
            verdict: "not_discoverable",
            score: { passed: 0, total: 1, ratio: 0 },
            missing: [`/.well-known/agent-card.json is not reachable on ${v.domain} (${String(e.message || e).slice(0, 60)})`],
            notes: [],
            fix_list: [`publish the Agent Card at https://${v.domain}/.well-known/agent-card.json (spec section 8.2 well-known URI)`],
            headline: `A2A discovery on ${v.domain}: not discoverable`,
            action: `serve the card at /.well-known/agent-card.json, then re-run this audit`,
            source_note: "graded against the public A2A specification (https://a2a-protocol.org; Agent2Agent protocol under the Linux Foundation)",
            context_note: "mode=card grades a pasted JSON; mode=discover fetches the live well-known URI",
            money_note: "one 0.002 USDC check tells you whether A2A clients can actually discover your agent today",
          },
        };
      }
      const r = auditAgentCard(card);
      return {
        ok: true,
        result: {
          mode: "discover",
          domain: v.domain,
          ...r,
          fix_list: r.missing.length > 0 ? r.missing : ["no fixes needed: the published card meets the A2A checks we run"],
          headline: `A2A discovery on ${v.domain}: ${r.verdict} (${r.score.passed}/${r.score.total} signals${r.missing.length ? `; ${r.missing.length} fix(es)` : ""})`,
          action: r.verdict === "conforms" ? "card is published and structurally valid - re-audit after any change" : `bring the published card to conformance: ${r.missing.slice(0, 3).join("; ")}`,
          source_note: "graded against the public A2A specification (https://a2a-protocol.org; Agent2Agent protocol under the Linux Foundation)",
          context_note: "this is the card A2A clients fetch live at /.well-known/agent-card.json",
          money_note: "one 0.002 USDC check tells you whether A2A clients can actually discover your agent today",
        },
      };
    }
    const r = auditAgentCard(JSON.parse(String(v.card)));
    return {
      ok: true,
      result: {
        mode: "card",
        verdict: r.verdict,
        score: r.score,
        flags: r.flags,
        missing: r.missing,
        notes: r.notes,
        fix_list: r.missing.length > 0 ? r.missing : ["no fixes needed: meets the A2A checks we run"],
        headline: `A2A Agent Card: ${r.verdict} (${r.score.passed}/${r.score.total} signals${r.missing.length ? `; ${r.missing.length} fix(es)` : ""})`,
        action: r.verdict === "conforms" ? "structure verifies; publish it at /.well-known/agent-card.json and re-run with mode=discover" : `bring it to conformance: ${r.missing.slice(0, 3).join("; ")}`,
        source_note: "graded against the public A2A specification (https://a2a-protocol.org; Agent2Agent protocol under the Linux Foundation)",
        context_note: "mode=discover re-checks the card as clients actually fetch it",
        money_note: "one 0.002 USDC audit tells you whether A2A clients can find and configure your agent",
      },
    };
  },
};
