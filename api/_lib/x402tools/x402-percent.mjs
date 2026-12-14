// x402-percent: every percentage question an agent fumbles, one tool.
// "15% of 240", "37 is what % of 148", "price went 80 -> 92, how many %?",
// "60 is 30% of what?" Agents hallucinate these constantly. One endpoint
// answers all four directions with exact math and consistent rounding.
// op=of | what | change | base. Deterministic, no external calls. Charged
// $0.002 USDC on Base. Preview at /api/x402/x402-percent-preview.

export const percentTool = {
  slug: "x402-percent",
  path: "/api/x402/x402-percent",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Percent",
  tags: ["math", "finance", "text", "formatting"],
  description:
    "Percentage math in one call, four directions: op=of: a=percent, b=value -> percent of value (15% of 240). op=what: a=part, b=whole -> part is what % of whole. op=change: a=old, b=new -> percent change old to new. op=base: a=part, b=percent -> part is b% of what base. Exact math, rounded to 4 decimals, includes the formula used. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-percent-preview.",
  params: {
    op: { description: "of | what | change | base", example: "of" },
    a: { description: "First number (percent for op=of, part for what/base, old value for change)", example: "15" },
    b: { description: "Second number (value for op=of, whole for what, new value for change, percent for base)", example: "240" },
  },
  required: ["op", "a", "b"],
  exampleQuery: { op: "of", a: "15", b: "240" },
  outputSchema: {
    type: "object",
    properties: { result: { type: "number" }, formula: { type: "string" }, "op": { "type": "string" }, "a": { "type": "number" }, "b": { "type": "number" }, "rounded": { "type": "number" } },
    required: ["result", "formula"],
  },
  outputExample: {
      "op": "of",
      "a": 15,
      "b": 240,
      "result": 36,
      "formula": "15% of 240 = (15 / 100) * 240",
      "rounded": 4
    },
  validate(q) {
    const op = String(q?.op || "").toLowerCase();
    const a = Number(q?.a), b = Number(q?.b);
    if (!["of", "what", "change", "base"].includes(op)) return { ok: false, error: "invalid_op", hint: "of | what | change | base" };
    if (!isFinite(a) || !isFinite(b)) return { ok: false, error: "invalid_numbers", hint: "a and b must be numbers" };
    if (op === "what" && b === 0) return { ok: false, error: "divide_by_zero", hint: "whole cannot be 0" };
    if (op === "base" && b === 0) return { ok: false, error: "divide_by_zero", hint: "percent cannot be 0" };
    if (op === "change" && a === 0) return { ok: false, error: "divide_by_zero", hint: "old value cannot be 0" };
    return { ok: true, value: { op, a, b } };
  },
  async run(v) {
    const rnd = (n) => Number(n.toFixed(4));
    let result, formula;
    if (v.op === "of") { result = rnd((v.a / 100) * v.b); formula = `${v.a}% of ${v.b} = (${v.a} / 100) * ${v.b}`; }
    else if (v.op === "what") { result = rnd((v.a / v.b) * 100); formula = `${v.a} is what % of ${v.b} = (${v.a} / ${v.b}) * 100`; }
    else if (v.op === "change") { result = rnd(((v.b - v.a) / Math.abs(v.a)) * 100); formula = `percent change ${v.a} -> ${v.b} = ((${v.b} - ${v.a}) / |${v.a}|) * 100`; }
    else { result = rnd(v.a / (v.b / 100)); formula = `${v.a} is ${v.b}% of base = ${v.a} / (${v.b} / 100)`; }
    return { ok: true, result: { op: v.op, a: v.a, b: v.b, result, formula, rounded: 4 } };
  },
};
