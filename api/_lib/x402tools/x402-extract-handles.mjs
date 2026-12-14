// x402-extract-handles: pull @usernames out of text, offline.
// Social pipelines, chat logs and support tickets mention people
// as @maryan, @support_team or @user123. Send text= to get each
// handle found, deduplicated, with first-seen position and the
// handle in lowercase plus the raw form. Shape follows platform
// rules: @ then 1-15 letters, digits or underscores, and it may
// not start with a digit, so @2024 and emails (a@b.com) are not
// matches. Emails are skipped because the char before @ is a
// letter or digit with no word boundary. No network lookups,
// deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-handles-preview.

export const extractHandlesTool = {
  slug: "x402-extract-handles",
  path: "/api/x402/x402-extract-handles",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Handles",
  tags: ["text", "social"],
  description:
    "Pull @usernames out of text, offline. Social pipelines, chat logs and tickets mention people as @maryan or @support_team. text= returns each handle found, deduplicated, with first-seen position, the handle lowercased and the raw form. Shape follows platform rules: @ then 1-15 letters, digits or underscores, not starting with a digit, so @2024 and email addresses are not matches. No network lookups, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-handles-preview.",
  params: {
    text: { description: "Text to scan", example: "ping @Maryan_K and @support_team, not john@example.com" },
  },
  required: [],
  exampleQuery: { text: "ping @Maryan_K and @support_team" },
  outputSchema: { type: "object", properties: { handles: { type: "array" }, count: { type: "number" } }, required: ["handles", "count"] },
  outputExample: {
      "handles": [
        {
          "handle": "maryan_k",
          "raw": "@Maryan_K",
          "first_at": 5
        },
        {
          "handle": "support_team",
          "raw": "@support_team",
          "first_at": 19
        }
      ],
      "count": 2
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    const seen = new Map();
    const re = /@([A-Za-z][A-Za-z0-9_]{0,14})(?![A-Za-z0-9_])/g;
    for (const m of v.text.matchAll(re)) {
      const raw = m[0];
      const before = v.text[m.index - 1];
      if (before && /[A-Za-z0-9_.@]/.test(before)) continue;
      const handle = m[1].toLowerCase();
      if (seen.has(handle)) continue;
      seen.set(handle, { handle, raw, first_at: m.index });
    }
    const handles = [...seen.values()];
    return { ok: true, result: { handles, count: handles.length } };
  },
};
