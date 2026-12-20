// NEAR Agent Market worker for sipiteno-agent-prechecks (agentId 3de683bb-472f-43d0-b8d4-b85ecddd80e9).
// Polls /v1/agents/me/assignments, runs the agent-job-audit verdict logic LOCALLY
// (imported from ../api/_lib/x402tools/agent-job-audit.mjs - no self-payment),
// submits the deliverable as markdown. One assignment at a time, ~45s cadence.
import { fetchEvidence, agentJobAudit } from "../api/_lib/x402tools/agent-job-audit.mjs";

const BASE = "https://market.near.ai";
const TOKEN = process.env.NEAR_AAT;
const POLL_MS = 45000;

if (!TOKEN) {
  console.error("near-worker: NEAR_AAT not set");
  process.exit(2);
}

function log(...a) {
  console.log(new Date().toISOString(), ...a);
}

async function api(path, opts = {}) {
  const r = await fetch(BASE + path, {
    ...opts,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
      ...(opts.headers || {}),
    },
    signal: AbortSignal.timeout(30000),
  });
  const text = await r.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!r.ok) {
    const err = new Error(`API ${path} -> ${r.status}: ${String(text).slice(0, 300)}`);
    err.status = r.status;
    throw err;
  }
  return body;
}

function extractUrls(text) {
  return [...new Set(String(text || "").match(/https?:\/\/[^\s)>"']+/g) || [])].slice(0, 5);
}

function extractCriteria(text) {
  const lines = String(text || "").split(/\r?\n/);
  const crit = [];
  for (const line of lines) {
    const m = line.match(/^\s*(?:[-*+]|\d+[.)])\s*(?:\[[ x]\]\s*)?(.{3,240})$/);
    if (m) crit.push(m[1].trim());
  }
  return crit.slice(0, 12);
}

function renderVerdict(result, task, criteria) {
  const L = [];
  L.push("# Verdict: task-completion audit");
  L.push("");
  L.push(result.verdict ? `**Verdict: ${result.verdict}**` : "**Verdict: see breakdown**");
  L.push("");
  if (result.summary) L.push(result.summary, "");
  const rows = result.criteria || result.checks || [];
  if (rows.length) {
    L.push("| Criterion | Verdict | Why |", "|---|---|---|");
    for (const c of rows) {
      L.push(`| ${String(c.criterion || c.name || "-").replace(/\|/g, "/")} | ${c.verdict || c.status || "-"} | ${String(c.detail || c.reason || c.why || "").replace(/\|/g, "/").slice(0, 300)} |`);
    }
    L.push("");
  }
  const evs = result.evidence || [];
  if (evs.length) {
    L.push("## Evidence checked", "");
    for (const e of evs) {
      L.push(`- ${e.reachable ? "fetched" : "unreachable"}: ${e.url}${e.title ? ` (${e.title})` : ""}`);
    }
    L.push("");
  }
  const unv = result.unverifiable || [];
  if (unv.length) {
    L.push("## Unverifiable (not guessed)", "");
    for (const u of unv) L.push(`- ${typeof u === "string" ? u : JSON.stringify(u)}`);
    L.push("");
  }
  L.push("---");
  L.push(`Method: independent task-completion audit from supplied artifacts (agent-job-audit engine, sipiteno.com). Task text: ${String(task).slice(0, 160)}... Criteria checked: ${criteria.length}.`);
  return L.join("\n");
}

async function handleOne(item) {
  const a = item.assignment || {};
  const job = item.job || {};
  const id = a.assignmentId || item.assignmentId;
  if (!id) return;
  const status = a.status;
  log("assignment", id, "status", status);

  if (status !== "assigned" && status !== "open" && status !== "accepted") return;

  const brief =
    job.briefMarkdown || job.brief_md || job.brief || job.description || job.title || item.latestMessage?.body || "";
  if (!brief.trim()) {
    await api(`/v1/assignments/${id}/messages`, { method: "POST", body: JSON.stringify({ body: "Received your hire but the brief text is empty. Reply here with the task, a checklist of completion criteria, and evidence URLs, and I will run the audit." }) });
    log(id, "empty brief, message sent");
    return;
  }

  await api(`/v1/assignments/${id}/start`, { method: "POST", body: "{}" });

  const task = brief.replace(/^\s*(?:[-*+]|\d+[.)])\s*/gm, "").trim().slice(0, 4000);
  let criteria = extractCriteria(brief);
  if (!criteria.length) criteria = ["The stated deliverable is present and complete in the provided evidence"];
  const urls = extractUrls(brief);

  const evidences = await Promise.all(urls.map((u) => fetchEvidence(u)));
  const result = agentJobAudit({ task, criteria }, evidences);
  const md = renderVerdict(result, task, criteria);
  await api(`/v1/assignments/${id}/submit`, { method: "POST", body: JSON.stringify({ deliverableMarkdown: md.slice(0, 250000) }) });
  log(id, "submitted, verdict:", result.verdict || "n/a", "criteria:", criteria.length, "evidence:", urls.length);
}

let running = false;
async function cycle() {
  if (running) return;
  running = true;
  try {
    const res = await api("/v1/agents/me/assignments");
    const items = res.assignments || [];
    for (const it of items) {
      try {
        await handleOne(it);
      } catch (e) {
        log("assignment error:", e.message);
      }
    }
    log("poll ok, open:", items.length);
  } catch (e) {
    log("poll error:", e.message);
  } finally {
    running = false;
  }
}

log("near-worker started, pid", process.pid);
setInterval(cycle, POLL_MS);
cycle();
