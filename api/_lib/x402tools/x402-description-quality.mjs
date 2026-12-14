// x402-description-quality: grade your x402 listing description before an
// agent buyer ever sees it. Tanod's State of the Bazaar review (Dec 2026)
// found 82.2% of catalog descriptions lack a "use when" sentence - the one
// line agent buyers scan to decide whether an endpoint fits their task -
// and a slice of descriptions blow past the 500-character catalog limit,
// where entries get truncated or rejected. This tool checks the five
// things that decide whether a description converts: the use-when line,
// length, a concrete example/param hint, a stated price, and sentence
// economy. Offline text checks, nothing stored. Send description= (the
// listing text). $0.002 USDC on Base. Preview at
// /api/x402/x402-description-quality-preview.

const r1 = (x) => Math.round(x * 10) / 10;

const USE_WHEN_RE = /\b(use (?:this |it )?when|useful when|best when|call (?:this )?when|when you need|when an agent (?:needs|wants))\b/i;
const EXAMPLE_RE = /(send\s+\w+\s*=|[?&]\w+=|\bexample\b|\bquery param|\bparam(?:s|eter)s?\b|\bbody\b)/i;
const PRICE_RE = /(\$\s?\d|\bprice\b|\busdc\b|\bper call\b|\bfree\b)/i;

function sentences(text) {
  return text.split(/[.!?\n]+/).map((s) => s.trim()).filter((s) => s.length > 0);
}

export const descriptionQualityTool = {
  slug: "x402-description-quality",
  path: "/api/x402/x402-description-quality",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Description Quality",
  tags: ["apis", "listing-quality", "ai-agents"],
  description:
    "Description quality for x402 listings: Tanod's Bazaar review found 82.2% of descriptions lack the use-when sentence buyers scan for, and long descriptions get truncated at the 500-character catalog limit. Grades your listing text on the five conversion checks (use-when line, length, example params, stated price, sentence economy), scores 0-100, and returns the exact fixes plus a use-when template. Send description=. $0.002 on Base. Preview at /api/x402/x402-description-quality-preview.",
  params: {
    description: { description: "your listing description text, URL-encoded" },
  },
  required: ["description"],
  exampleQuery: {
    description:
      "Fetches crypto prices. Use when an agent needs spot quotes before a trade.",
  },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, score: { type: "number" }, "checks": { "type": "object" }, "fixes": { "type": "array" }, "use_when_template": { "type": ["string", "null"] }, "headline": { "type": "string" }, "action": { "type": "string" }, "news_context": { "type": "object" } },
  },
  outputExample: {
      "verdict": "rewrite",
      "score": 80,
      "checks": {
        "has_use_when": true,
        "use_when_sentence": "Use when an agent needs spot quotes before a trade",
        "length_chars": 74,
        "length_ok": true,
        "has_example_params": false,
        "has_price": false,
        "sentence_count": 2
      },
      "fixes": [
        "show the call shape: name at least one query param or example body field so the agent knows the input format before paying",
        "state the price in the text: a $ figure or 'per call' line removes the last doubt before the 402"
      ],
      "use_when_template": null,
      "headline": "usable but leaking points: score 80/100 - apply the fixes below before resubmitting to catalogs",
      "action": "apply the fixes above, then re-grade; the x402 Listing Kit (kit.sipi.bot) ships the description template with the use-when formula",
      "news_context": {
        "source": "Tanod State of the Bazaar review, Dec 2026",
        "descriptions_missing_use_when_pct": 82.2,
        "catalog_char_limit": 500,
        "note": "market averages from third-party research, not a promise"
      }
    },
  validate(q) {
    const out = {};
    if (q?.description === undefined) return { ok: false, error: "description_required" };
    const d = String(q.description).trim();
    if (d.length < 10) return { ok: false, error: "description_too_short_min_10_chars" };
    if (d.length > 20000) return { ok: false, error: "description_too_long_max_20000_chars" };
    out.description = d;
    return { ok: true, value: out };
  },
  async run(v) {
    const d = v.description;
    const sents = sentences(d);

    const hasUseWhen = USE_WHEN_RE.test(d);
    const useWhenSentence = hasUseWhen
      ? (sents.find((s) => USE_WHEN_RE.test(s)) || "").slice(0, 200)
      : null;

    const lengthChars = d.length;
    const lengthOk = lengthChars <= 500;

    const hasExampleParams = EXAMPLE_RE.test(d);
    const hasPrice = PRICE_RE.test(d);

    const sentenceCount = sents.length;
    const sentenceEconomy = sentenceCount >= 1 && sentenceCount <= 6;

    let score = 0;
    if (hasUseWhen) score += 40;
    if (lengthOk) score += 20;
    if (hasExampleParams) score += 10;
    if (hasPrice) score += 10;
    if (sentenceEconomy) score += 20;

    let verdict;
    if (!lengthOk) verdict = "too_long";
    else if (!hasUseWhen) verdict = "fix_use_when";
    else if (score >= 85) verdict = "pass";
    else verdict = "rewrite";

    const fixes = [];
    if (!lengthOk)
      fixes.push(
        `cut to 500 chars max: at ${lengthChars} chars catalogs truncate or reject the entry; lead with the capability, drop the background`
      );
    if (!hasUseWhen)
      fixes.push(
        "add the use-when sentence: 82.2% of Bazaar descriptions are missing it, so a listing that states when to call it instantly stands out"
      );
    if (!hasExampleParams)
      fixes.push(
        "show the call shape: name at least one query param or example body field so the agent knows the input format before paying"
      );
    if (!hasPrice)
      fixes.push(
        "state the price in the text: a $ figure or 'per call' line removes the last doubt before the 402"
      );
    if (!sentenceEconomy)
      fixes.push(
        `tighten to 1-6 sentences: ${sentenceCount} sentences dilute the scanning agent's attention; capability, use-when, call shape, price, done`
      );

    const template = `Fixes the first sentence's capability. Use when an agent needs ${firstCapability(sents)}. Send <param>=<example value>. $<price> per call on Base.`;

    const newsContext = {
      source: "Tanod State of the Bazaar review, Dec 2026",
      descriptions_missing_use_when_pct: 82.2,
      catalog_char_limit: 500,
      note: "market averages from third-party research, not a promise",
    };

    return {
      ok: true,
      result: {
        verdict,
        score: r1(score),
        checks: {
          has_use_when: hasUseWhen,
          use_when_sentence: useWhenSentence,
          length_chars: lengthChars,
          length_ok: lengthOk,
          has_example_params: hasExampleParams,
          has_price: hasPrice,
          sentence_count: sentenceCount,
        },
        fixes,
        use_when_template: hasUseWhen ? null : template,
        headline:
          verdict === "pass"
            ? `description scores ${r1(score)}/100: it states when to call it, fits the 500-char catalog limit, and shows the call shape`
            : verdict === "fix_use_when"
              ? `the one missing line: no use-when sentence, the gap 82.2% of catalog descriptions share - add it and the listing starts converting scans into paid calls`
              : verdict === "too_long"
                ? `over the catalog limit: ${lengthChars} chars vs 500 max - shorter descriptions survive truncation and get read`
                : `usable but leaking points: score ${r1(score)}/100 - apply the fixes below before resubmitting to catalogs`,
        action:
          verdict === "pass"
            ? "keep this text in every catalog submission and re-grade after any product change"
            : "apply the fixes above, then re-grade; the x402 Listing Kit (kit.sipi.bot) ships the description template with the use-when formula",
        news_context: newsContext,
      },
    };
  },
};

function firstCapability(sents) {
  const s = (sents[0] || "your data task").replace(/\.$/, "").toLowerCase();
  return s.length > 80 ? s.slice(0, 77) + "..." : s;
}
