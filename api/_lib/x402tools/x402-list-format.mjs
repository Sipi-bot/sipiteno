// x402-list-format: turn an array into the string agents should have sent.
// Agents render lists to users all day and default to ugly joins: "a,b,c"
// or "a and b and c". Send items (JSON array or comma/newline separated)
// and get the natural list: "a", "a and b", "a, b, and c" (Oxford comma,
// on by default), custom conjunction (or |, | nor), bullet lines, numbered
// lines, or a full sentence with a count ("3 files: a, b, and c" via
// noun=). Sorts, dedupes and drops empties first unless keep=raw.
// Deterministic, no external calls. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-list-format-preview.

const ORDINAL = (n) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

export const listFormatTool = {
  slug: "x402-list-format",
  path: "/api/x402/x402-list-format",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 List Format",
  tags: ["text", "formatting", "dev"],
  description:
    "Turn an array into the string agents should have sent. Items (JSON array or comma/newline separated) become the natural list: \"a\", \"a and b\", \"a, b, and c\" (Oxford comma, on by default), custom conjunction (conjunction=or), bullet lines (mode=bullet), numbered lines (mode=numbered), or a full sentence with a count via noun= (\"3 files: a, b, and c\"). Sorts, dedupes and drops empties first unless keep=raw. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-list-format-preview.",
  params: {
    items: { description: "JSON array or comma/newline separated values", example: "[\"apple\",\"pear\",\"plum\"]" },
    mode: { description: "comma (default) | bullet | numbered", example: "comma" },
    conjunction: { description: "and (default) | or | nor | none", example: "or" },
    noun: { description: "Adds a count sentence when set", example: "files" },
  },
  required: ["items"],
  exampleQuery: { items: "apple,pear,plum" },
  outputSchema: {
    type: "object",
    properties: { formatted: { type: "string" }, count: { type: "number" } },
    required: ["formatted", "count"],
  },
  outputExample: { items: ["apple", "pear", "plum"], count: 3, formatted: "apple, pear, and plum", bullets: "- apple\\n- pear\\n- plum" },
  validate(q) {
    const raw = String(q?.items || "").trim();
    const mode = String(q?.mode || "comma").toLowerCase();
    const conj = String(q?.conjunction || "and").toLowerCase();
    if (!raw) return { ok: false, error: "missing_items" };
    if (raw.length > 8000) return { ok: false, error: "too_long" };
    if (!["comma", "bullet", "numbered"].includes(mode)) return { ok: false, error: "invalid_mode", hint: "comma | bullet | numbered" };
    if (!["and", "or", "nor", "none"].includes(conj)) return { ok: false, error: "invalid_conjunction", hint: "and | or | nor | none" };
    return { ok: true, value: { raw, mode, conj, noun: String(q?.noun || "").trim(), keep: String(q?.keep || "").toLowerCase() } };
  },
  async run(v) {
    let items;
    try {
      const j = JSON.parse(v.raw);
      if (Array.isArray(j)) items = j.map(String);
    } catch { /* fall through */ }
    if (!items) items = v.raw.split(/\r?\n|,(?![^[]*\])/).map((s) => s.trim()).filter(Boolean);
    if (v.keep !== "raw") {
      const seen = new Set();
      items = items.filter((s) => { const k = s.toLowerCase(); if (seen.has(k) || !s) return false; seen.add(k); return true; });
      items.sort((a, b) => a.localeCompare(b));
    }
    const count = items.length;
    if (!count) return { ok: true, result: { items: [], count: 0, formatted: "", bullets: "", numbered: "", warnings: ["no items after cleanup"] } };
    let formatted;
    if (count === 1) formatted = items[0];
    else if (v.conj === "none") formatted = items.join(", ");
    else if (count === 2) formatted = items[0] + " " + v.conj + " " + items[1];
    else formatted = items.slice(0, -1).join(", ") + ", " + v.conj + " " + items[count - 1];
    const result = { items, count, formatted };
    if (v.noun) {
      const noun = v.noun;
      const plural = /[^aeiou]y$/i.test(noun) && count !== 1 ? noun.slice(0, -1) + "ies" : count === 1 ? noun : noun + (/s|x|z|ch|sh$/i.test(noun) ? "es" : "s");
      result.sentence = count.toLocaleString("en-US") + " " + plural + ": " + formatted;
    }
    if (v.mode === "bullet") result.formatted = items.map((s) => "- " + s).join("\n");
    if (v.mode === "numbered") result.formatted = items.map((s, i) => ORDINAL(i + 1) + ". " + s).join("\n");
    return { ok: true, result };
  },
};
