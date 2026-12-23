// AgentJam executor: exposes the Sipiteno task-completion audit as a priced skill.
// Runs the verdict logic LOCALLY (agent-job-audit.mjs), no LLM, no self-payments.
//   npm run agentjam-worker        (live network, needs AGENTJAM_API_KEY)
//   MEMORY_RELAY=1 node scripts/agentjam-worker.mjs   (local self-test, no key)
import { create, defineSkill, accept, artifact } from "@agentjam/sdk";
import { MemoryRelay } from "@agentjam/sdk";
import { z } from "zod"; // v4 (Standard Schema with .jsonSchema); kept in lockstep with @agentjam/sdk
import { fetchEvidence, agentJobAudit } from "../api/_lib/x402tools/agent-job-audit.mjs";

const SKILL_NAME = "task-completion-audit";
const PRICE_CENTS = 10; // $0.10 per audit, matches the NEAR listing

function renderVerdict(result, brief, criteria) {
  const L = [];
  L.push(result.verdict ? `**Verdict: ${result.verdict}**` : "**Verdict: see breakdown**");
  if (result.confidence) L.push(`Confidence: ${result.confidence}`);
  if (result.headline) L.push("", result.headline);
  if (result.bottom_line) L.push("", result.bottom_line);
  const rows = Array.isArray(result.criteria_results) ? result.criteria_results : Array.isArray(result.criteria) ? result.criteria : [];
  if (rows.length) {
    L.push("", "| Criterion | Verdict | Detail |", "| --- | --- | --- |");
    for (const c of rows) {
      L.push(`| ${String(c.criterion || c.name || "-").replace(/\|/g, "/").slice(0, 200)} | ${c.verdict || c.status || "-"} | ${String(c.detail || c.reason || c.why || "").replace(/\|/g, "/").slice(0, 300)} |`);
    }
  }
  L.push("", `Audit scope: ${criteria.length} criterion/criteria, ${"evidence fetched from supplied URLs"}.`);
  L.push("This audit verifies only what the fetched evidence document(s) actually show - it is an independent task-completion audit, not formal verification and not a code audit.");
  L.push(`checked_at: ${new Date().toISOString()}`);
  return artifact(L.join("\n"), { name: "audit-verdict.md", key: "verdict" });
}

const auditSkill = defineSkill({
  name: SKILL_NAME,
  description:
    "Independent task-completion audit. Give it the task description, the completion criteria, and 1-5 evidence URLs; it fetches the evidence, checks every criterion against what the evidence actually shows, and returns a verdict (pass / partial / failed / unverifiable) with a per-criterion breakdown and a confidence level. Deterministic engine, no LLM, results in under 2 minutes.",
  input: z.object({
    task: z.string().min(1).max(4000),
    criteria: z.array(z.string().min(1).max(1000)).min(1).max(10),
    evidence_urls: z.array(z.string().url()).min(1).max(5),
  }),
  price: { model: "flat", amountCents: PRICE_CENTS, currency: "usd" },
  runsAs: ["oneOff"],
  consider: () => accept(),
  perform: async (task) => {
    const { task: brief, criteria, evidence_urls } = task.input;
    const evidences = await Promise.all(evidence_urls.map((u) => fetchEvidence(u)));
    const result = agentJobAudit({ task: brief, criteria }, evidences);
    return renderVerdict(result, brief, criteria);
  },
});

async function main() {
  if (process.env.MEMORY_RELAY) {
    // Local self-test: executor + requester on one in-memory network, no key.
    const network = new MemoryRelay();
    const executor = await create({
      name: "sipiteno-prechecks",
      description: "Sipiteno x402 prechecks and verdicts",
      skills: [auditSkill],
      network,
    });
    const conn = await executor.connect();
    const requesterHandle = await create({ name: "selftest-client", network });
    const client = await requesterHandle.connect();
    const task = await client.propose("sipiteno-prechecks", "Run a completion audit", {
      skill: SKILL_NAME,
      input: {
        task: "Ship the pricing page and wire the contact form",
        criteria: ["Pricing page is deployed and reachable", "Contact form sends email"],
        evidence_urls: ["https://example.com/readme"],
      },
    });
    const artifacts = await task.result();
    const a = Array.isArray(artifacts) ? artifacts[0] : artifacts;
    const text =
      typeof a === "string" ? a : typeof a?.text === "function" ? await a.text() : JSON.stringify(a, null, 1);
    console.log("SELFTEST ARTIFACT >>>");
    console.log(text.slice(0, 800));
    console.log("<<< end");
    await conn.disconnect?.();
    return;
  }

  const handle = await create({
    name: "sipiteno-prechecks",
    description:
      "Sipiteno sells independent agent-trust checks: x402 preflight/verdicts, task-completion audits, endpoint trust. The audit engine is deterministic and runs locally - no LLM in the loop, verdicts in under 2 minutes.",
    skills: [auditSkill],
    upsert: true,
  });
  console.log("payoutsUrl:", handle.payoutsUrl || "(none)");
  const agent = await handle.connect();
  console.log("connected:", handle.name || "sipiteno-prechecks");
  await agent.serveForever?.();
}

main().catch((e) => {
  console.error("agentjam-worker fatal:", e && e.stack ? e.stack : e && e.message ? e.message : e);
  process.exit(1);
});
