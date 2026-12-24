// agent-job-audit: premium verdict on "did the agent actually finish the job?"
// Input: the task, a comma-separated checklist of completion criteria, and one
// or more evidence URLs (PR, deploy, file, report). The audit fetches the
// evidence and checks each criterion ONLY against what the fetched evidence
// actually shows. Criteria that cannot be checked from the provided evidence
// are labeled unverifiable - never guessed, never fabricated.
// Positioning: independent task-completion audit from supplied artifacts -
// NOT formal verification and NOT a code audit.
// Charged after evidence fetches are attempted; free preview at
// /api/x402/agent-job-audit-preview.
import { assertPublicHttpUrl } from "../ssrf-guard.mjs";

const UA = "SipitenoAgentJobAudit/1.0 (+https://sipiteno.com)";
const MAX_EVIDENCE = 5;
const MAX_CRITERIA = 12;
const MAX_BYTES = 400000;
const FETCH_TIMEOUT = 8000;

// Stopwords excluded from criterion keyword matching.
const STOP = new Set(("a,an,the,and,or,but,if,then,else,for,to,of,in,on,at,by,with,from,as,is,are,was,were,be,been,being,it,its,this,that,these,those,all,any,some,each,every,no,not,without,into,over,under,after,before,during,when,while,than,also,just,only,about,against,between,through,up,down,out,off,again,further,once,here,there,where,why,how,what,which,who,whom,can,could,should,would,will,shall,may,might,must,do,does,did,done,has,have,had,get,gets,got,make,makes,made,new".split(",")));

function tokens(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w.length >= 3 && !STOP.has(w));
}

function stripHtml(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function pageTitle(html) {
  const m = String(html || "").match(/<title[^>]*>([\s\S]{0,200}?)<\/title>/i);
  return m ? stripHtml(m[1]).slice(0, 140) : null;
}

// Fetch one evidence URL with SSRF guard on every redirect hop. Returns a
// labeled record; failures carry a reason and never throw.
export async function fetchEvidence(rawUrl, fetchImpl) {
  const f = fetchImpl || fetch;
  const rec = { url: String(rawUrl).slice(0, 500), reachable: false, status: null, final_url: null, content_type: null, bytes: 0, title: null, text: "", reason: null };
  try {
    let current = await assertPublicHttpUrl(rawUrl);
    let r;
    for (let hop = 0; ; hop++) {
      r = await f(current, { headers: { "User-Agent": UA, Accept: "text/html,application/json;q=0.9,*/*;q=0.5" }, signal: AbortSignal.timeout(FETCH_TIMEOUT), redirect: "manual" });
      if (r.status >= 300 && r.status < 400 && r.headers.get("location") && hop < 4) {
        try { await r.body?.cancel(); } catch {}
        current = await assertPublicHttpUrl(new URL(r.headers.get("location"), current).toString());
        continue;
      }
      break;
    }
    rec.status = r.status;
    rec.final_url = String(current).slice(0, 500);
    rec.content_type = (r.headers.get("content-type") || "").split(";")[0] || null;
    const buf = await r.arrayBuffer();
    rec.bytes = buf.byteLength;
    if (rec.bytes > MAX_BYTES) rec.bytes = MAX_BYTES;
    const body = new TextDecoder("utf-8", { fatal: false }).decode(buf.slice(0, MAX_BYTES));
    const ct = rec.content_type || "";
    if (r.status >= 200 && r.status < 300) {
      rec.reachable = true;
      rec.title = pageTitle(body);
      rec.text = ct.includes("json") ? body.slice(0, 6000) : stripHtml(body).slice(0, 6000);
    } else {
      rec.reason = "http_" + r.status;
    }
  } catch (e) {
    const msg = String((e && e.message) || e);
    rec.reason = msg.includes("timeout") || msg.includes("abort") ? "timeout" : msg.includes("dns") ? "dns_failed" : msg.includes("Private") || msg.includes("private") || msg.includes("blocked") ? "url_blocked_by_ssrf_guard" : "fetch_failed";
    rec.reason = rec.reason.slice(0, 60);
  }
  return rec;
}

// Pure verdict composition - unit-tested offline. evidences: array of fetchEvidence records.
export function agentJobAudit({ task, criteria }, evidences, now = Date.now()) {
  const corpus = evidences.filter((e) => e.reachable && e.text).map((e) => e.text.join ? e.text.join(" ") : e.text).join("\n").toLowerCase();
  const fetchedOk = evidences.filter((e) => e.reachable).length;

  const results = criteria.map((criterion) => {
    const toks = tokens(criterion);
    if (!toks.length) {
      return { criterion, status: "unverifiable", note: "criterion has no checkable keywords - restate it with concrete nouns", matched: [] };
    }
    if (!corpus) {
      return { criterion, status: "unverifiable", note: "no evidence could be fetched, so this criterion was not checked", matched: [] };
    }
    const matched = toks.filter((t) => corpus.includes(t));
    const ratio = matched.length / toks.length;
    if (ratio >= 0.5) {
      return { criterion, status: "pass", note: `${matched.length}/${toks.length} criterion terms found in fetched evidence (${matched.slice(0, 6).join(", ")})`, matched };
    }
    return { criterion, status: "fail", note: `only ${matched.length}/${toks.length} criterion terms found in fetched evidence - missing: ${toks.filter((t) => !matched.includes(t)).slice(0, 6).join(", ")}`, matched };
  });

  const passes = results.filter((r) => r.status === "pass").length;
  const fails = results.filter((r) => r.status === "fail").length;
  const unver = results.filter((r) => r.status === "unverifiable").length;
  const decided = passes + fails;

  const verdict = decided === 0 ? "unverifiable" : fails > 0 ? "failed" : unver === 0 ? "complete" : "partial";
  const confidence = fetchedOk >= 2 && unver === 0 ? "high" : fetchedOk >= 1 && decided > 0 ? "medium" : "low";

  const gaps = results.filter((r) => r.status !== "pass").map((r) => ({ criterion: r.criterion, status: r.status, what_is_missing: r.status === "fail" ? "criterion terms not found in the provided evidence - the evidence does not demonstrate completion" : r.note }));

  const bottom = [];
  if (verdict === "complete") {
    bottom.push(`All ${passes} checklist criteria were supported by the supplied evidence.`);
  } else if (verdict === "failed") {
    bottom.push(`${fails} of ${criteria.length} criteria are NOT demonstrated by the supplied evidence${passes ? `, ${passes} passed` : ""}.`);
  } else if (verdict === "partial") {
    bottom.push(`${passes} of ${criteria.length} criteria passed and ${unver} could not be verified from the supplied evidence - no criterion failed outright, but completion is not fully demonstrated.`);
  } else {
    bottom.push(`None of the checklist criteria could be verified: no supplied evidence URL was reachable${evidences.length ? ` (${evidences.length} URL(s) tried)` : ""}.`);
  }
  bottom.push(`This audit verifies only what the ${fetchedOk} fetched evidence document(s) actually show${fetchedOk < evidences.length ? `; ${evidences.length - fetchedOk} evidence URL(s) were unreachable` : ""} - it is an independent task-completion audit, not formal verification and not a code audit.`);

  return {
    verdict,
    confidence,
    task,
    criteria_total: criteria.length,
    summary: { pass: passes, fail: fails, unverifiable: unver },
    criteria_results: results,
    gaps,
    evidence: evidences.map((e) => ({ url: e.url, final_url: e.final_url, status: e.status, reachable: e.reachable, content_type: e.content_type, bytes: e.bytes, title: e.title, reason: e.reason })),
    headline: `${verdict} (${confidence} confidence): ${passes}/${criteria.length} criteria evidenced${fails ? `, ${fails} failed` : ""}${unver ? `, ${unver} unverifiable` : ""}`,
    bottom_line: bottom.join(" "),
    confidence_note: `confidence from ${fetchedOk} reachable evidence document(s) and ${decided}/${criteria.length} decided criteria`,
    positioning_note: "independent task-completion audit from provided evidence only - not formal verification, not a code audit, not a guarantee the underlying work is correct",
    checked_at: new Date(now).toISOString(),
  };
}

export const agentJobAuditTool = {
  slug: "agent-job-audit",
  path: "/api/x402/agent-job-audit",
  priceAtomic: 50000,
  priceLabel: "0.05",
  serviceName: "Sipiteno Agent Job Audit",
  tags: ["agents", "audit", "task-completion", "checklist", "evidence", "delivery", "quality", "verdict"],
  description:
    "Premium verdict on whether an agent actually finished a job: send the task, a comma-separated checklist of completion criteria, and evidence URLs (PR, deploy, file, report). Each criterion is checked only against what the fetched evidence shows; unverifiable criteria are labeled unverifiable, never guessed. One complete / partial / failed answer with per-criterion results, gaps, confidence and a plain-English bottom line. $0.05 on Base. Free preview at /api/x402/agent-job-audit-preview.",
  params: {
    task: { type: "string", description: "What the agent was asked to do, e.g. 'Ship the landing page and wire the contact form'." },
    checklist: { type: "string", description: "Comma-separated completion criteria, e.g. 'landing page deployed, contact form sends email, tests pass'." },
    evidence_url: { type: "string", description: "One evidence URL (PR, deploy, file, report). Use evidence_urls for several, comma-separated. Up to 5." },
    evidence_urls: { type: "string", description: "Comma-separated evidence URLs, up to 5. Optional if evidence_url is given." },
  },
  required: ["task", "checklist", "evidence_url"],
  exampleQuery: {
    task: "Ship the pricing page and wire the contact form",
    checklist: "pricing page deployed, contact form sends email, tests pass",
    evidence_url: "https://github.com/example/repo/pull/42",
  },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["complete", "partial", "failed", "unverifiable"] },
      confidence: { type: "string", enum: ["high", "medium", "low"] },
      task: { type: "string" },
      summary: { type: "object" },
      criteria_results: { type: "array", items: { type: "object" } },
      gaps: { type: "array", items: { type: "object" } },
      evidence: { type: "array", items: { type: "object" } },
      criteria_total: { type: "integer" },
      bottom_line: { type: "string" },
      headline: { type: "string" },
      confidence_note: { type: "string" },
      method_note: { type: "string" },
      positioning_note: { type: "string" },
      checked_at: { type: "string" },
    },
    required: ["verdict", "confidence", "task", "summary", "criteria_results", "evidence", "bottom_line", "headline", "checked_at"],
  },
  outputExample: {
    verdict: "partial",
    confidence: "medium",
    task: "Ship the pricing page and wire the contact form",
    summary: { passed: 2, failed: 0, unverifiable: 1 },
    criteria_results: [],
    evidence: [],
    headline: "partial (medium confidence): 2/3 criteria evidenced, 1 unverifiable",
    bottom_line: "2 of 3 criteria passed and 1 could not be verified from the supplied evidence - no criterion failed outright, but completion is not fully demonstrated. This audit verifies only what the fetched evidence document(s) actually show - it is an independent task-completion audit, not formal verification and not a code audit.",
    checked_at: "2026-12-19T18:00:00.000Z",
  },
  validate(v) {
    const task = String(v.task || "").trim();
    const checklistRaw = String(v.checklist || "").trim();
    const urlsRaw = [String(v.evidence_url || ""), String(v.evidence_urls || "")].join(",").split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
    if (!task) return { ok: false, error: "TASK_REQUIRED (?task=what the agent was asked to do)" };
    if (task.length > 500) return { ok: false, error: "TASK_TOO_LONG (max 500 chars)" };
    if (!checklistRaw) return { ok: false, error: "CHECKLIST_REQUIRED (?checklist=criterion one, criterion two, ...)" };
    const criteria = checklistRaw.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
    if (!criteria.length) return { ok: false, error: "CHECKLIST_EMPTY (comma-separated completion criteria)" };
    if (criteria.length > MAX_CRITERIA) return { ok: false, error: `CHECKLIST_TOO_LONG (max ${MAX_CRITERIA} criteria)` };
    if (!urlsRaw.length) return { ok: false, error: "EVIDENCE_REQUIRED (?evidence_url=https://... or evidence_urls=a,b)" };
    for (const u of urlsRaw) {
      if (!/^https?:\/\//i.test(u)) return { ok: false, error: `EVIDENCE_URL_INVALID (${u.slice(0, 80)}) - must start with http(s)://` };
    }
    if (urlsRaw.length > MAX_EVIDENCE) return { ok: false, error: `TOO_MANY_EVIDENCE_URLS (max ${MAX_EVIDENCE})` };
    return { ok: true, value: { task, criteria, urls: urlsRaw.slice(0, MAX_EVIDENCE) } };
  },
  async run(q, { fetch: fetchImpl } = {}) {
    const evidences = [];
    for (const u of q.urls) {
      evidences.push(await fetchEvidence(u, fetchImpl));
    }
    const audit = agentJobAudit(q, evidences);
    return {
      ok: true,
      result: {
        ...audit,
        method_note: "criteria are matched by meaningful-term presence across the fetched evidence text; a pass means the evidence demonstrates the criterion, a fail means the fetched evidence does not mention enough of it, unverifiable means the evidence was unreachable or the criterion is too vague to check",
      },
    };
  },
};
