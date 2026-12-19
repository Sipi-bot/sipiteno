// tests-x402/test-agent-job-audit.mjs — offline checks for agent-job-audit
import { agentJobAudit, agentJobAuditTool, fetchEvidence } from "../api/_lib/x402tools/agent-job-audit.mjs";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

const NOW = Date.parse("2026-12-19T18:00:00.000Z");

// tool shape
ok("slug", agentJobAuditTool.slug === "agent-job-audit");
ok("path", agentJobAuditTool.path === "/api/x402/agent-job-audit");
ok("priceAtomic 0.05", agentJobAuditTool.priceAtomic === 50000);
ok("priceLabel", agentJobAuditTool.priceLabel === "0.05");
ok("description <= 500", agentJobAuditTool.description.length <= 500);
ok("description has slug + price", agentJobAuditTool.description.includes("agent-job-audit") && agentJobAuditTool.description.includes("$0.05"));
ok("method GET", (agentJobAuditTool.method || "GET") === "GET");
ok("no formal-verification claim", !agentJobAuditTool.description.toLowerCase().includes("formal verification"));

// validate
ok("missing task", agentJobAuditTool.validate({ checklist: "a", evidence_url: "https://x.com" }).ok === false);
ok("missing checklist", agentJobAuditTool.validate({ task: "t", evidence_url: "https://x.com" }).ok === false);
ok("missing evidence", agentJobAuditTool.validate({ task: "t", checklist: "a" }).ok === false);
ok("bad url", agentJobAuditTool.validate({ task: "t", checklist: "a", evidence_url: "ftp://x" }).ok === false);
ok("valid single", agentJobAuditTool.validate({ task: "Ship the page", checklist: "page deployed, tests pass", evidence_url: "https://github.com/a/b/pull/1" }).ok === true);
const multi = agentJobAuditTool.validate({ task: "t", checklist: "a, b, c", evidence_urls: "https://a.com/x, https://b.com/y https://c.com/z" });
ok("valid multi + split", multi.ok === true && multi.value.urls.length === 3 && multi.value.criteria.length === 3);
ok("too many urls rejected", agentJobAuditTool.validate({ task: "t", checklist: "a", evidence_urls: "1,2,3,4,5,6".split(",").map((n) => "https://" + n + ".com").join(",") }).ok === false);
ok("too many criteria rejected", agentJobAuditTool.validate({ task: "t", checklist: Array.from({ length: 13 }, (_, i) => "crit" + i).join(","), evidence_url: "https://a.com" }).ok === false);

// composition: all pass -> complete
const ev1 = { url: "https://e.example/pr", reachable: true, status: 200, final_url: "https://e.example/pr", content_type: "text/html", bytes: 2000, title: "PR merged: pricing page deployed", text: "pricing page deployed to production and tests pass contact form sends email", reason: null };
const v1 = agentJobAudit({ task: "Ship the page", criteria: ["pricing page deployed", "tests pass"] }, [ev1], NOW);
ok("complete verdict", v1.verdict === "complete");
ok("summary counts", v1.summary.pass === 2 && v1.summary.fail === 0 && v1.summary.unverifiable === 0);
ok("gaps empty on complete", v1.gaps.length === 0);
ok("bottom line mentions audit scope", v1.bottom_line.includes("not formal verification"));

// composition: one criterion absent from evidence -> failed
const v2 = agentJobAudit({ task: "Ship the page", criteria: ["pricing page deployed", "screencast recorded"] }, [ev1], NOW);
ok("failed verdict", v2.verdict === "failed");
ok("gap names missing terms", v2.gaps.length === 1 && v2.gaps[0].status === "fail");

// composition: evidence unreachable -> unverifiable, not guessed
const evBad = { url: "https://e.example/x", reachable: false, status: 404, final_url: null, content_type: null, bytes: 0, title: null, text: "", reason: "http_404" };
const v3 = agentJobAudit({ task: "t", criteria: ["tests pass"] }, [evBad], NOW);
ok("unverifiable verdict when nothing reachable", v3.verdict === "unverifiable");
ok("criteria labeled unverifiable", v3.criteria_results[0].status === "unverifiable");
ok("confidence low when nothing fetched", v3.confidence === "low");
ok("bottom line states no evidence fetched", v3.bottom_line.includes("no supplied evidence URL was reachable"));

// composition: pass + vague criterion (no checkable terms), no fail -> partial
const v4 = agentJobAudit({ task: "t", criteria: ["pricing page deployed", "of the and"] }, [ev1, evBad], NOW);
ok("partial verdict on pass+unverifiable", v4.verdict === "partial");
ok("evidence record kept in output", v4.evidence.length === 2 && v4.evidence[1].reachable === false && v4.evidence[1].reason === "http_404");

// criterion absent from reachable evidence -> fail (evidence does not demonstrate it)
const v5 = agentJobAudit({ task: "t", criteria: ["screencast recorded"] }, [ev1], NOW);
ok("absent criterion fails honestly", v5.verdict === "failed" && v5.criteria_results[0].status === "fail");

// vague criterion (only stopwords) -> unverifiable, never fabricated
const v6 = agentJobAudit({ task: "t", criteria: ["of the and it"] }, [ev1], NOW);
ok("vague criterion unverifiable", v6.criteria_results[0].status === "unverifiable");
ok("vague note honest", v6.criteria_results[0].note.includes("restate"));

// fetchEvidence: unreachable host degrades to a labeled record, never throws
const rec = await fetchEvidence("https://nonexistent-domain-sipiteno-test.invalid/x");
ok("unreachable dns labeled", rec.reachable === false && rec.reason && rec.reason.length <= 60);
ok("record shape", typeof rec.status === "object" || rec.status === null || typeof rec.status === "number");

// stripHtml safety for titles
ok("no html in title fields", !JSON.stringify(v1).includes("<script"));

console.log(`\nagent-job-audit: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
