// tests-x402/test-dependency-trust-verdict.mjs — offline checks for dependency-trust-verdict
import { dependencyTrustVerdict, dependencyTrustVerdictTool } from "../api/_lib/x402tools/dependency-trust-verdict.mjs";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

const NOW = Date.parse("2026-12-19T12:00:00.000Z");
const goodFacts = {
  exists: true, latest_version: "4.21.2", maintainers: 3, repository: "git+https://github.com/expressjs/express.git",
  first_published: "2010-11-16T00:00:00Z", latest_published: "2026-11-01T00:00:00Z", version_count: 280,
  weekly_downloads: 32000000, install_scripts: [], license: "MIT", deprecated: false, security_holding: false,
};
const noAdv = { checked: true, total_advisories: 0, malware_advisories: [], advisories_listing_latest_version: [] };
const noTypo = { is_popular: true };
const goodGh = { checked: true, repo: "expressjs/express", stars: 65000, archived: false, last_push: "2026-12-10T00:00:00Z", security_policy: "present", bug_bounty: "unknown", third_party_audit: "not_found_publicly" };

// tool shape
ok("slug", dependencyTrustVerdictTool.slug === "dependency-trust-verdict");
ok("path", dependencyTrustVerdictTool.path === "/api/x402/dependency-trust-verdict");
ok("priceAtomic 0.05", dependencyTrustVerdictTool.priceAtomic === 50000);
ok("priceLabel", dependencyTrustVerdictTool.priceLabel === "0.05");
ok("description <= 500", dependencyTrustVerdictTool.description.length <= 500);
ok("description has slug + price", dependencyTrustVerdictTool.description.includes("dependency-trust-verdict") && dependencyTrustVerdictTool.description.includes("$0.05"));
ok("method GET", (dependencyTrustVerdictTool.method || "GET") === "GET");
ok("exampleQuery strings", Object.values(dependencyTrustVerdictTool.exampleQuery).every((x) => typeof x === "string"));
ok("no formal-verification claim", !dependencyTrustVerdictTool.description.toLowerCase().includes("formal verification"));

// validate
ok("missing package", dependencyTrustVerdictTool.validate({}).ok === false);
ok("bad name", dependencyTrustVerdictTool.validate({ package: "Not A Name!" }).ok === false);
ok("scoped ok", dependencyTrustVerdictTool.validate({ package: "@types/node" }).ok === true);
ok("repo slug ok", dependencyTrustVerdictTool.validate({ package: "expressjs/express" }).value.isRepoSlug === true);

// trust: established, popular, clean
const v1 = dependencyTrustVerdict({ name: "express" }, goodFacts, noAdv, noTypo, goodGh, NOW);
ok("trust verdict", v1.verdict === "trust");
ok("confidence high", v1.confidence === "high");
ok("provenance fields", v1.provenance.first_published === "2010-11-16T00:00:00Z" && v1.provenance.maintainers === 3);
ok("audit labeled unknown honestly", v1.audit_status.bug_bounty === "unknown" && v1.audit_status.third_party_audit === "not_found_publicly");
ok("typosquat is_popular", v1.supply_chain.typosquat_check === "is_a_popular_package");
ok("positioning note present", v1.positioning_note.includes("not formal verification"));

// distrust: malware advisory
const v2 = dependencyTrustVerdict({ name: "evil" }, goodFacts, { checked: true, total_advisories: 1, malware_advisories: [{ id: "MAL-2026-1", summary: "malware" }], advisories_listing_latest_version: [] }, noTypo, goodGh, NOW);
ok("malware -> distrust", v2.verdict === "distrust" && v2.reason.includes("MAL-2026-1"));

// caution: install scripts + young
const young = { ...goodFacts, install_scripts: ["postinstall"], first_published: "2026-12-01T00:00:00Z", weekly_downloads: 40 };
const v3 = dependencyTrustVerdict({ name: "shiny-new" }, young, noAdv, { is_popular: false, nearest: { name: "left-pad", distance: 2 } }, goodGh, NOW);
ok("caution verdict", v3.verdict === "caution");
ok("reasons include scripts + typo + young", v3.reasons.some((r) => r.startsWith("install_scripts_run")) && v3.reasons.some((r) => r.startsWith("name_close_to")) && v3.reasons.some((r) => r.startsWith("first_published")));

// nonexistent -> distrust high confidence
const v4 = dependencyTrustVerdict({ name: "totally-real-pkg" }, { exists: false }, { checked: false }, { is_popular: false, nearest: { name: "lodash", distance: 2 } }, { checked: false, reason: "no_github_repo_in_package_metadata" }, NOW);
ok("nonexistent distrust", v4.verdict === "distrust" && v4.confidence === "high");
ok("did-you-mean in reason", v4.reason.includes("lodash"));

// confidence degrades with missing sources
const v5 = dependencyTrustVerdict({ name: "x" }, goodFacts, { checked: false }, noTypo, { checked: false, reason: "github_rate_limited" }, NOW);
ok("confidence medium on 2 sources", v5.confidence === "medium");
ok("low-confidence caveat", v5.confidence_note.includes("weaker evidence"));

// download anomaly + stale maintenance flags
const stale = { ...goodFacts, weekly_downloads: 50, latest_published: "2023-01-01T00:00:00Z" };
const v6 = dependencyTrustVerdict({ name: "old" }, stale, noAdv, noTypo, goodGh, NOW);
ok("stale + low downloads flagged", v6.reasons.some((r) => r.startsWith("no_release_for")) && v6.reasons.some((r) => r.startsWith("only_50")));

// archived repo + no security policy add reasons but do not flip verdict alone
const v7 = dependencyTrustVerdict({ name: "z" }, goodFacts, noAdv, noTypo, { ...goodGh, archived: true, security_policy: "missing" }, NOW);
ok("archived/no-policy reasons", v7.reasons.includes("repo_archived") && v7.reasons.includes("no_security_policy_in_repo"));

// run() with mocked fetch: happy path end-to-end
const registryDoc = { "dist-tags": {}, versions: {}, time: {} }; // not used directly; package-guard does its own calls
const latest = { version: "1.0.0", description: "test pkg", scripts: { postinstall: "echo hi" }, maintainers: [{ name: "a" }], repository: { type: "git", url: "git+https://github.com/acme/test-pkg.git" }, license: "MIT" };
const depsDev = { versions: [{ publishedAt: "2020-01-01T00:00:00Z" }, { publishedAt: "2026-12-01T00:00:00Z" }] };
const ghRepo = { stargazers_count: 12, open_issues_count: 2, pushed_at: "2026-12-15T00:00:00Z", archived: false };
const mkRoute = (url) => {
  if (url.includes("/latest")) return { ok: true, status: 200, json: async () => latest };
  if (url.includes("downloads/point")) return { ok: true, status: 200, json: async () => ({ downloads: 5000 }) };
  if (url.includes("api.deps.dev")) return { ok: true, status: 200, json: async () => depsDev };
  if (url.includes("api.osv.dev")) return { ok: true, status: 200, json: async () => ({ vulns: [] }) };
  if (url.endsWith("/repos/acme/test-pkg")) return { ok: true, status: 200, json: async () => ghRepo };
  if (url.includes("contents/SECURITY.md") || url.includes("contents/.github/SECURITY.md")) return { status: 404, json: async () => ({}) };
  if (url.includes("FUNDING.yml")) return { status: 404, json: async () => ({}) };
  return { status: 404, json: async () => ({}) };
};
const mockFetch = (url) => Promise.resolve(mkRoute(String(url)));
const runRes = await dependencyTrustVerdictTool.run({ package: "test-pkg" }, { fetch: mockFetch });
ok("run ok", runRes.ok === true);
ok("run verdict caution (scripts, no policy)", runRes.result.verdict === "caution");
ok("run provenance repo url", runRes.result.provenance.repository.includes("github.com/acme/test-pkg"));
ok("run github enrichment checked", runRes.result.supply_chain.github.checked === true && runRes.result.supply_chain.github.stars === 12);

// registry fails -> no charge
const failRes = await dependencyTrustVerdictTool.run({ package: "whatever" }, { fetch: () => Promise.reject(new Error("boom")) });
ok("registry down -> ok:false (no charge)", failRes.ok === false);

console.log(`pass ${pass} fail ${fail}`);
process.exit(fail === 0 ? 0 : 1);
