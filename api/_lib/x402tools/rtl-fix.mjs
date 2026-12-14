// RTL Fix: repair visually-ordered / bidi-mangled mixed Hebrew/Arabic and English text.
// Pure deterministic logic, no external backend, so it never fails on an outage.
//
// Two damage patterns this tool repairs:
//  1. visual order: the text was copied out of a right-aligned rendering, so the WHOLE
//     line is reversed (English words and digits read backwards too: "olleh", "6202").
//     Marker: a Latin word or digit run whose reverse is a known word/year.
//     Repair: reverse the whole line.
//  2. reversed RTL runs inside otherwise logical text: Hebrew/Arabic words come back
//     reversed ("שלום" as "םולש").
//     Marker: an RTL word whose reverse is a known common Hebrew/Arabic word while the
//     current form is not.
//     Repair: reverse only those words.
//
// When neither marker fires, the text is returned unchanged and flagged ambiguous
// (try mode=visual or mode=runs); both alternatives are always included.

const RTL_RANGES = [
  [0x0590, 0x05ff], // Hebrew
  [0x0600, 0x06ff], // Arabic
  [0x0700, 0x074f], // Syriac
  [0x0750, 0x077f], // Arabic supplement
  [0x08a0, 0x08ff], // Arabic extended-A
  [0xfb1d, 0xfdff], // Hebrew/Arabic presentation forms
  [0xfe70, 0xfeff], // Arabic presentation forms-B
];
const isRtl = (ch) => {
  const c = ch.codePointAt(0);
  return RTL_RANGES.some(([a, b]) => c >= a && c <= b);
};
const isLtrLetter = (ch) => /[A-Za-z\u00c0-\u024f\u0370-\u03ff\u0400-\u04ff]/.test(ch);
const reverseLatin = (s) => Array.from(s).reverse().join("");

const YEARS_RE = /^(19|20)\d\d$/;

// small lexicons of high-frequency words used as reversal markers (extendable)
const HEBREW_WORDS = new Set(
  ["שלום", "עולם", "תודה", "בבקשה", "מים", "שבת", "אמת", "אבא", "אמא", "ילד", "ילדה", "בית", "ספר", "מילה", "יום", "לילה", "בוקר", "ערב", "שנה", "חודש", "שבוע", "דבר", "סוף", "ראש", "יד", "לב", "עין", "פה", "אוכל", "חיים", "אהבה", "ישראל", "עברית", "מכתב", "לקוח", "חשבון", "תשלום", "הזמנה", "פריט", "שם", "תאריך", "שעה"]
);
const ARABIC_WORDS = new Set(
  ["مرحبا", "السلام", "عليكم", "عالم", "كلمة", "كتاب", "ماء", "بيت", "يوم", "ليل", "صباح", "مساء", "سنة", "شهر", "شيء", "نهاية", "راس", "يد", "قلب", "عين", "فم", "طعام", "حياة", "حب", "شكرا", "نعم", "اسم", "مدينة", "بلد", "عمل", "وقت", "ساعة", "أخبار", "خبر", "عميل", "فاتورة", "دفع", "طلب", "تاريخ", "سعر"]
);
const ENGLISH_WORDS = new Set(
  ["the", "and", "for", "with", "this", "that", "from", "have", "hello", "world", "test", "email", "price", "name", "date", "time", "order", "send", "check", "data", "text", "status", "error", "total", "item", "user", "agent", "payment", "report", "message", "invoice", "customer", "weather", "search", "company"]
);

function lineScore(line) {
  let rtl = 0, letters = 0;
  for (const ch of line) {
    if (isRtl(ch)) { rtl++; letters++; }
    else if (isLtrLetter(ch)) letters++;
  }
  return letters === 0 ? 0 : rtl / letters;
}

function visualMarkers(line) {
  const markers = [];
  const nums = line.match(/[0-9]{3,}/g) || [];
  for (const n of nums) {
    const r = reverseLatin(n);
    if (YEARS_RE.test(r) && !YEARS_RE.test(n)) markers.push("reversed_year:" + n + "->" + r);
    else if (/^(0[1-9]|1[0-2])\d{2}$/.test(r) && !/^(0[1-9]|1[0-2])\d{2}$/.test(n)) markers.push("reversed_date:" + n + "->" + r);
  }
  const words = line.toLowerCase().match(/[a-z]{3,}/g) || [];
  for (const w of words) {
    const r = reverseLatin(w);
    if (ENGLISH_WORDS.has(r) && !ENGLISH_WORDS.has(w)) markers.push("reversed_word:" + w + "->" + r);
  }
  // a Hebrew/Arabic word whose reverse is a known word also indicates visual order
  const rtlWords = line.split(/\s+/).filter((t) => Array.from(t).some(isRtl));
  for (const w of rtlWords) {
    const r = reverseLatin(w);
    if ((HEBREW_WORDS.has(r) || ARABIC_WORDS.has(r)) && !(HEBREW_WORDS.has(w) || ARABIC_WORDS.has(w))) {
      markers.push("reversed_rtl_word:" + w + "->" + r);
    }
  }
  return markers;
}

function fixVisual(line) {
  // the whole line was read in visual order: one full reversal repairs everything
  // (combining marks are kept attached to their base char)
  const cps = Array.from(line);
  const out = [];
  const MARK = /[\u0300-\u036f\u0591-\u05bd\u064b-\u065f]/;
  for (let i = cps.length - 1; i >= 0; i--) {
    if (MARK.test(cps[i]) && i > 0 && !MARK.test(cps[i - 1])) {
      out.push(cps[i - 1] + cps[i]);
      i--;
    } else {
      out.push(cps[i]);
    }
  }
  return out.join("");
}

function fixRuns(line) {
  // logical order with individually reversed RTL words: reverse only the words whose
  // reversed form is a known common Hebrew/Arabic word (and the current form is not)
  const tokens = line.split(/(\s+)/);
  const segments = [];
  let out = "";
  for (const tok of tokens) {
    const hasRtl = Array.from(tok).some(isRtl);
    const hasLatin = Array.from(tok).some((ch) => isLtrLetter(ch) || /[0-9]/.test(ch));
    if (hasRtl && !hasLatin && tok.length > 1) {
      const r = reverseLatin(tok);
      if ((HEBREW_WORDS.has(r) || ARABIC_WORDS.has(r)) && !(HEBREW_WORDS.has(tok) || ARABIC_WORDS.has(tok))) {
        segments.push({ original: tok, fixed: r, note: "reversed to logical order (lexicon match)" });
        out += r;
        continue;
      }
    }
    out += tok;
  }
  return { text: out, segments };
}

function fixText(text, mode) {
  const lines = text.split("\n");
  const fixedLines = [];
  const perLine = [];
  const alternatives = [];
  let detected = "none";
  let conf = 0;
  const counts = { visual: 0, runs: 0, unchanged: 0 };
  for (const line of lines) {
    const share = lineScore(line);
    const markers = visualMarkers(line);
    const resRuns = fixRuns(line);
    const visualText = fixVisual(line);
    const resVisual = { text: visualText, segments: [] };
    let strategy;
    if (mode === "visual") strategy = "visual";
    else if (mode === "runs") strategy = "runs";
    else {
      // full-line reversal only when LATIN/number markers prove visual order;
      // an RTL-word marker alone means reversed runs, not visual order
      const latinMarkers = markers.filter((m) => !m.startsWith("reversed_rtl_word"));
      strategy = share >= 0.3 && latinMarkers.length > 0 ? "visual" : "runs";
    }
    const primary = strategy === "visual" ? resVisual : resRuns;
    const alt = strategy === "visual"
      ? { strategy: "runs", fixed_text: resRuns.text }
      : { strategy: "visual", fixed_text: resVisual.text };
    const changed = primary.text !== line;
    if (changed) counts[strategy]++;
    else counts.unchanged++;
    if (changed && detected === "none") detected = strategy;
    else if (changed && detected !== strategy) detected = "mixed";
    let lineConf = 0;
    if (changed) {
      lineConf = strategy === "visual" ? Math.min(0.9, 0.6 + markers.length * 0.1) : 0.7;
    }
    if (lineConf > conf) conf = lineConf;
    fixedLines.push(primary.text);
    perLine.push({
      line: perLine.length + 1,
      strategy,
      changed,
      share_rtl: Math.round(share * 100) / 100,
      markers,
      segments: primary.segments,
    });
    if (changed) alternatives.push({ line: perLine.length, ...alt });
  }
  return {
    fixed_text: fixedLines.join("\n"),
    detected,
    confidence: Math.round(conf * 100) / 100,
    strategies: counts,
    lines: perLine,
    alternatives,
  };
}

export const rtlFixTool = {
  slug: "rtl-fix",
  path: "/api/x402/rtl-fix",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno RTL Fix",
  tags: ["rtl", "hebrew", "arabic", "bidi", "text-repair", "localization", "agents"],
  description:
    "Repair visually-ordered or bidi-mangled mixed Hebrew/Arabic and English text: agents that copy from right-aligned renderings often get reversed characters back. Detects whole-line visual order via known-word/year reversal markers, or individually reversed RTL words via a Hebrew/Arabic lexicon, applies the right repair per line, and returns fixed text with markers, confidence and the alternative repair. Deterministic pure logic, no external service. $0.002 USDC on Base.",
  params: {
    text: { description: "Text to repair, 1-20000 chars. URL-encoded for GET." },
    mode: { description: "Repair strategy: auto (default), visual, or runs", pattern: "^(auto|visual|runs)$" },
  },
  required: ["text"],
  exampleQuery: { text: "%D7%9D%D7%95%D7%9C%D7%A9 hello 6202", mode: "auto" },
  outputSchema: {
    type: "object",
    properties: {
      fixed_text: { type: "string" },
      detected: { type: "string" },
      confidence: { type: "number" },
      lines: { type: "array" },
      alternatives: { type: "array" }, "strategies": { "type": "object" }, "input_chars": { "type": "number" }, "changed": { "type": "boolean" }, "note": { "type": "string" } },
    required: ["fixed_text", "detected"],
  },
  outputExample: {
      "fixed_text": "%D7%9D%D7%95%D7%9C%D7%A9 hello 6202",
      "detected": "none",
      "confidence": 0,
      "strategies": {
        "visual": 0,
        "runs": 0,
        "unchanged": 1
      },
      "lines": [
        {
          "line": 1,
          "strategy": "runs",
          "changed": false,
          "share_rtl": 0,
          "markers": [
            "reversed_year:6202->2026"
          ],
          "segments": []
        }
      ],
      "alternatives": [],
      "input_chars": 35,
      "changed": false,
      "note": "Deterministic repair; verify critical content manually. Preview: /api/x402/rtl-fix-preview"
    },
  validate(q) {
    const text = String(q.text ?? "");
    if (text.length < 1 || text.length > 20000) return { ok: false, error: "missing_or_invalid_text", hint: "text=1..20000 chars" };
    const mode = q.mode || "auto";
    if (!["auto", "visual", "runs"].includes(mode)) return { ok: false, error: "invalid_mode", hint: "auto|visual|runs" };
    return { ok: true, value: { text, mode } };
  },
  async run({ text, mode }) {
    const out = fixText(text, mode);
    return {
      ok: true,
      result: {
        ...out,
        input_chars: text.length,
        changed: out.fixed_text !== text,
        note: "Deterministic repair; verify critical content manually. Preview: /api/x402/rtl-fix-preview",
      },
    };
  },
};
