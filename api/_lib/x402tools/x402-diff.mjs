// x402-diff: compare two texts line by line, offline.
// Agents comparing file versions, config changes, or scraped page
// changes need an added/removed list. Classic LCS diff, pure JS, no
// upstream, never rate-limited. Send a=old&b=new (URL-encoded).
// Charged $0.002 USDC on Base. Preview at /api/x402/x402-diff-preview.

function lcsDiff(aLines, bLines) {
  const n = aLines.length, m = bLines.length;
  // trim common prefix/suffix first to keep DP small
  let pre = 0;
  while (pre < n && pre < m && aLines[pre] === bLines[pre]) pre++;
  let suf = 0;
  while (suf < n - pre && suf < m - pre && aLines[n - 1 - suf] === bLines[m - 1 - suf]) suf++;
  const a = aLines.slice(pre, n - suf), b = bLines.slice(pre, m - suf);
  const N = a.length, M = b.length;
  const dp = Array.from({ length: N + 1 }, () => new Uint16Array(M + 1));
  for (let i = N - 1; i >= 0; i--)
    for (let j = M - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ops = [];
  for (let k = 0; k < pre; k++) ops.push({ op: "same", line: aLines[k] });
  let i = 0, j = 0;
  while (i < N && j < M) {
    if (a[i] === b[j]) { ops.push({ op: "same", line: a[i] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ op: "removed", line: a[i] }); i++; }
    else { ops.push({ op: "added", line: b[j] }); j++; }
  }
  while (i < N) ops.push({ op: "removed", line: a[i++] });
  while (j < M) ops.push({ op: "added", line: b[j++] });
  for (let k = 0; k < suf; k++) ops.push({ op: "same", line: aLines[n - suf + k] });
  return ops;
}

export const diffTool = {
  slug: "x402-diff",
  path: "/api/x402/x402-diff",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Diff",
  tags: ["diff", "text", "versioning"],
  description:
    "Compare two texts line by line: classic LCS diff, fully offline. Send a=old&b=new URL-encoded (up to 10000 chars, 1000 lines each). Returns change list and summary (added, removed, unchanged). No upstream, never rate-limited. $0.002 USDC on Base. Preview at /api/x402/x402-diff-preview.",
  params: {
    a: { description: "old text (URL-encoded)" },
    b: { description: "new text (URL-encoded)" },
    changes_only: { description: "true to omit unchanged lines from the change list" },
  },
  required: ["a", "b"],
  exampleQuery: { a: "price: 10\ncolor: red", b: "price: 12\ncolor: red\nnote: sale" },
  outputSchema: { type: "object", properties: { summary: { type: "object" }, changes: { type: "array" }, "identical": { "type": "boolean" } }, required: ["summary"] },
  outputExample: {
      "summary": {
        "added": 2,
        "removed": 1,
        "unchanged": 1
      },
      "identical": false,
      "changes": [
        {
          "op": "removed",
          "line": "price: 10"
        },
        {
          "op": "added",
          "line": "price: 12"
        },
        {
          "op": "same",
          "line": "color: red"
        },
        {
          "op": "added",
          "line": "note: sale"
        }
      ]
    },
  validate(q) {
    const a = String(q?.a ?? ""), b = String(q?.b ?? "");
    if (!a && !b) return { ok: false, error: "a_and_b_required" };
    if (a.length > 10000 || b.length > 10000) return { ok: false, error: "text_too_long_max_10000" };
    const al = a.split("\n"), bl = b.split("\n");
    if (al.length > 1000 || bl.length > 1000) return { ok: false, error: "too_many_lines_max_1000" };
    return { ok: true, value: { a: al, b: bl, changesOnly: q?.changes_only === "true" } };
  },
  async run(v) {
    const ops = lcsDiff(v.a, v.b);
    const summary = {
      added: ops.filter(o => o.op === "added").length,
      removed: ops.filter(o => o.op === "removed").length,
      unchanged: ops.filter(o => o.op === "same").length,
    };
    const changes = v.changesOnly ? ops.filter(o => o.op !== "same") : ops;
    return { ok: true, result: { summary, identical: summary.added + summary.removed === 0, changes } };
  },
};
