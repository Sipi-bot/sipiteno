// x402-github-repo-stats: live GitHub repo facts for a decision, not a page.
// Agents cite "popular repo" claims, pick between libraries and check whether
// a project is maintained. Send repo=owner/name and get stars, forks, open
// issues, primary language, last push, archived flag and license from the
// GitHub API in one call. Public repos only, unauthenticated (60 req/h core
// limit shared per IP) - rate-limit answers are honest, not guessed.
// Charged $0.002 USDC on Base. Preview at /api/x402/x402-github-repo-stats-preview.

const UA = { "User-Agent": "SipitenoRepoStats/1.0 (+https://sipiteno.com)", Accept: "application/vnd.github+json" };

export const githubRepoStatsTool = {
  slug: "x402-github-repo-stats",
  path: "/api/x402/x402-github-repo-stats",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 GitHub Repo Stats",
  tags: ["github", "repo", "live-data", "dev", "agents"],
  description:
    "Live GitHub repo facts in one call: stars, forks, open issues, primary language, last push date, archived flag and license. Send repo=owner/name (or a full github.com URL). Public repos, unauthenticated API; a rate-limited answer says so honestly instead of returning stale numbers. For popularity claims, library picks and maintenance checks. $0.002 USDC on Base. Preview at /api/x402/x402-github-repo-stats-preview.",
  params: {
    repo: { description: "owner/name or a github.com repo URL", example: "vercel/next.js" },
  },
  required: ["repo"],
  exampleQuery: { repo: "vercel/next.js" },
  outputSchema: {
    type: "object",
    properties: {
      repo: { type: "string" },
      stars: { type: "number" },
      forks: { type: "number" },
      open_issues: { type: "number" },
      language: { type: "string" },
      last_push: { type: "string" },
      archived: { type: "boolean" },
      license: { type: "string" },
      error: { type: "string" },
      hint: { type: "string" },
    },
    required: ["repo", "stars", "forks", "open_issues", "last_push", "archived"],
  },
  outputExample: {
    repo: "vercel/next.js",
    stars: 132000,
    forks: 28000,
    open_issues: 600,
    language: "JavaScript",
    last_push: "2026-12-23T10:00:00.000Z",
    archived: false,
    license: "MIT",
  },
  validate(q) {
    const raw = String(q?.repo || "").trim();
    if (!raw) return { ok: false, error: "missing_repo", hint: "send repo=owner/name, e.g. vercel/next.js" };
    const m = raw.match(/github\.com[/:]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i) || raw.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
    if (!m) return { ok: false, error: "invalid_repo", hint: "owner/name or a github.com URL" };
    return { ok: true, value: { owner: m[1], name: m[2].replace(/\.git$/i, "") } };
  },
  async run(v, { fetch: fetchImpl } = {}) {
    const f = fetchImpl || fetch;
    const full = v.owner + "/" + v.name;
    try {
      const r = await f("https://api.github.com/repos/" + full, { headers: UA, signal: AbortSignal.timeout(8000) });
      if (r.status === 404) {
        return { ok: false, status: 404, error: "repo_not_found_or_private", note: "no payment was taken", hint: "check the owner/name spelling" };
      }
      if (r.status === 403 || r.status === 429) {
        return { ok: false, status: r.status, error: "github_rate_limited", note: "no payment was taken", hint: "unauthenticated GitHub API allows 60 req/h per IP - retry later" };
      }
      if (!r.ok) {
        return { ok: false, status: r.status, error: "github_unreachable", note: "no payment was taken", details: "HTTP " + r.status };
      }
      const d = await r.json();
      return {
        ok: true,
        result: {
          repo: d.full_name || full,
          stars: typeof d.stargazers_count === "number" ? d.stargazers_count : 0,
          forks: typeof d.forks_count === "number" ? d.forks_count : 0,
          open_issues: typeof d.open_issues_count === "number" ? d.open_issues_count : 0,
          language: d.language || "unknown",
          last_push: d.pushed_at || "unknown",
          archived: d.archived === true,
          license: (d.license && d.license.spdx_id) || "none",
        },
      };
    } catch (e) {
      return { ok: false, status: 502, error: "github_unreachable", note: "no payment was taken", details: String((e && e.message) || e).slice(0, 120) };
    }
  },
};
