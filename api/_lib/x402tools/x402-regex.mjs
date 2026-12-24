import { rejectIfUnsafe } from "../regex-safety.mjs";

// x402-regex: test a regex pattern against a text, offline. Agents
// validating user input formats, extracting fields, or checking a
// find-replace rule need match results before they commit. Send
// pattern= and text=, optional flags= (subset of g,i,m,s), optional
// replace= to preview the substitution result. Returns match count,
// the matches with positions (capped at 50), and the replace preview
// when replace= is sent. Deterministic, no network.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-regex-preview.

export const regexTool = {
  slug: "x402-regex",
  path: "/api/x402/x402-regex",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Regex Tester",
  tags: ["text", "developer"],
  description:
    "x402 regex tester: test a regular expression against a text, offline. Send pattern= and text=, optional flags= (g, i, m, s), optional replace= to preview the substitution. Returns match count, matches with positions (max 50), and the replace result. Guarded against runaway patterns: pattern max 120 chars, text max 5000. Deterministic, no network. $0.002 USDC on Base. Preview at /api/x402/x402-regex-preview.",
  params: {
    pattern: { description: "Regular expression to test", example: "\\d{3}-\\d{4}" },
    text: { description: "Text to run the pattern against", example: "Call 555-1234 or 555-9876" },
    flags: { description: "Regex flags, subset of g i m s (default g)", example: "g" },
    replace: { description: "Replacement string, $1 $2 backrefs, to preview substitution", example: "[$&]" },
  },
  required: ["pattern", "text"],
  exampleQuery: { pattern: "\\d{3}-\\d{4}", text: "Call 555-1234 or 555-9876", replace: "[$&]" },
  outputSchema: { type: "object", properties: { matchCount: { type: "number" }, matches: { type: "array" }, replaced: { type: "string" }, flags: { type: "string" } }, required: ["matchCount", "matches", "flags"] },
  outputExample: {
      "matchCount": 2,
      "matches": [
        {
          "match": "555-1234",
          "index": 5
        },
        {
          "match": "555-9876",
          "index": 17
        }
      ],
      "flags": "g",
      "replaced": "Call [555-1234] or [555-9876]"
    },
  validate(q) {
    const pattern = String(q?.pattern ?? "");
    const text = String(q?.text ?? "");
    const flags = String(q?.flags ?? "g").replace(/[^gims]/g, "");
    const replace = q?.replace !== undefined && q?.replace !== "" ? String(q.replace) : null;
    if (!pattern.trim()) return { ok: false, error: "missing_pattern" };
    if (pattern.length > 120) return { ok: false, error: "pattern_too_long" };
    if (!text) return { ok: false, error: "missing_text" };
    if (text.length > 5000) return { ok: false, error: "text_too_long" };
    try {
      new RegExp(pattern, flags.replace("g", ""));
    } catch (e) {
      return { ok: false, error: "invalid_pattern" };
    }
    const safe = rejectIfUnsafe(pattern);
    if (!safe.ok) return safe;
    return { ok: true, value: { pattern, text, flags, replace } };
  },
  async run(v) {
    let re;
    try {
      re = new RegExp(v.pattern, v.flags);
    } catch (e) {
      return { ok: false, status: 400, error: "invalid_pattern" };
    }
    const started = Date.now();
    const TIME_LIMIT_MS = 1000;
    const matches = [];
    let count = 0;
    const MAX_STEPS = 200000;
    let steps = 0;
    const timedOut = () => Date.now() - started > TIME_LIMIT_MS;
    try {
      if (v.flags.includes("g")) {
        let m;
        let lastStart = -1;
        while ((m = re.exec(v.text)) !== null) {
          steps++;
          if (steps > MAX_STEPS || timedOut()) {
            return { ok: false, status: 422, error: "pattern_too_complex", hint: "matching exceeded the 1s safety limit" };
          }
          if (m.index === lastStart && m[0] === "") break;
          lastStart = m.index;
          count++;
          if (matches.length < 50) matches.push({ match: m[0].slice(0, 200), index: m.index });
          if (m[0] === "") re.lastIndex++;
        }
      } else {
        const m = re.exec(v.text);
        if (timedOut()) return { ok: false, status: 422, error: "pattern_too_complex", hint: "matching exceeded the 1s safety limit" };
        count = m ? 1 : 0;
        if (m) matches.push({ match: m[0].slice(0, 200), index: m.index });
      }
    } catch (e) {
      return { ok: false, status: 422, error: "pattern_too_complex", hint: "matching failed closed" };
    }
    const out = { matchCount: count, matches, flags: v.flags };
    if (v.replace !== null) out.replaced = v.text.replace(re, v.replace).slice(0, 5000);
    return { ok: true, result: out };
  },
};
