// x402-jsonpath: query JSON with a JSONPath subset, offline.
// Agents fish single values out of huge API responses and keep writing
// bespoke recursive walkers per schema. Send json= and path= (subset:
// $.a.b, $['key'], $[0], $[*], $..key recursive descent, [1:3] slices,
// [0,2] unions) and get the matched values array. Filters (?(@.x>1)) and
// expressions are explicitly rejected - never a silent wrong match.
// Deterministic, no external calls. Charged immediately. $0.002 USDC on Base.
// Preview at /api/x402/x402-jsonpath-preview.

function tokenize(path) {
  if (!path.startsWith("$")) throw new Error("path_must_start_with_$");
  const steps = [];
  let i = 1;
  while (i < path.length) {
    const c = path[i];
    if (c === ".") {
      if (path[i + 1] === ".") {
        i += 2;
        const m = path.slice(i).match(/^([\w-]+|\*)/);
        if (!m) throw new Error("unsupported_path_syntax");
        steps.push({ kind: "descend", key: m[1] });
        i += m[1].length;
        continue;
      }
      i++;
      const m = path.slice(i).match(/^([\w-]+)/);
      if (!m) throw new Error("unsupported_path_syntax");
      steps.push({ kind: "key", key: m[1] });
      i += m[1].length;
      continue;
    }
    if (c === "[") {
      const end = path.indexOf("]", i);
      if (end < 0) throw new Error("unsupported_path_syntax");
      const inner = path.slice(i + 1, end).trim();
      if (inner.startsWith("'") || inner.startsWith('"')) {
        steps.push({ kind: "key", key: inner.slice(1, -1) });
      } else if (inner === "*") {
        steps.push({ kind: "wild" });
      } else if (/^-?\d+$/.test(inner)) {
        steps.push({ kind: "index", index: parseInt(inner, 10) });
      } else if (/^-?\d+\s*:\s*(-?\d+)?$/.test(inner) || /^(-?\d+\s*:\s*)?-?\d+$/.test(inner)) {
        const [a, b] = inner.split(":");
        steps.push({ kind: "slice", from: a === "" ? null : parseInt(a, 10), to: b === undefined || b === "" ? null : parseInt(b, 10) });
      } else if (inner.includes(",")) {
        const idxs = inner.split(",").map((x) => parseInt(x.trim(), 10));
        if (idxs.some((x) => !isFinite(x))) throw new Error("unsupported_path_syntax");
        steps.push({ kind: "union", indexes: idxs });
      } else {
        throw new Error("unsupported_path_filter");
      }
      i = end + 1;
      continue;
    }
    throw new Error("unsupported_path_syntax");
  }
  return steps;
}

function descendAll(node, key, out) {
  if (Array.isArray(node)) {
    for (const n of node) {
      if (n !== null && typeof n === "object" && n[key] !== undefined) out.push(n[key]);
      descendAll(n, key, out);
    }
    return;
  }
  if (node !== null && typeof node === "object") {
    if (node[key] !== undefined) out.push(node[key]);
    for (const v of Object.values(node)) descendAll(v, key, out);
  }
}

function apply(steps, node) {
  let cur = [node];
  for (const st of steps) {
    const next = [];
    for (const n of cur) {
      if (st.kind === "key") {
        if (n !== null && typeof n === "object" && !Array.isArray(n) && n[st.key] !== undefined) next.push(n[st.key]);
        else if (Array.isArray(n) && !Number.isNaN(Number(st.key)) && n[Number(st.key)] !== undefined) next.push(n[Number(st.key)]);
      } else if (st.kind === "index") {
        if (Array.isArray(n) && n[st.index] !== undefined) next.push(n[st.index]);
        else if (n !== null && typeof n === "object" && n[st.index] !== undefined) next.push(n[st.index]);
      } else if (st.kind === "wild") {
        if (Array.isArray(n)) next.push(...n);
        else if (n !== null && typeof n === "object") next.push(...Object.values(n));
      } else if (st.kind === "descend") {
        if (st.key === "*") {
          const all = [];
          const walk = (x) => {
            if (Array.isArray(x)) { x.forEach(walk); return; }
            if (x !== null && typeof x === "object") { all.push(x); Object.values(x).forEach(walk); }
          };
          walk(n);
          next.push(...all);
        } else descendAll(n, st.key, next);
      } else if (st.kind === "slice") {
        if (Array.isArray(n)) next.push(...n.slice(st.from ?? 0, st.to ?? n.length));
      } else if (st.kind === "union") {
        for (const ix of st.indexes) {
          if (Array.isArray(n) && n[ix] !== undefined) next.push(n[ix]);
        }
      }
    }
    cur = next;
  }
  return cur;
}

export const jsonPathTool = {
  slug: "x402-jsonpath",
  path: "/api/x402/x402-jsonpath",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 JSONPath",
  tags: ["json", "jsonpath", "query", "dev", "agents"],
  description:
    "Query JSON with a JSONPath subset, offline. Send json= and path= - $.a.b, $['key'], $[0], $[*], $..key recursive descent, [1:3] slices, [0,2] unions - and get the matched values array with a count. Filter expressions (?(...)) are explicitly rejected, never a silent wrong match. Pull single fields out of big API responses without bespoke walkers. $0.002 USDC on Base. Preview at /api/x402/x402-jsonpath-preview.",
  params: {
    json: { description: "JSON string to query", example: '{"store":{"book":[{"title":"A"}]}}' },
    path: { description: "JSONPath expression starting with $", example: "$.store.book[0].title" },
  },
  required: ["json", "path"],
  exampleQuery: { json: '{"store":{"book":[{"title":"A"},{"title":"B"}]}}', path: "$.store.book[*].title" },
  outputSchema: {
    type: "object",
    properties: {
      matches: { type: "array" },
      count: { type: "number" },
      error: { type: "string" },
      hint: { type: "string" },
    },
    required: ["matches", "count"],
  },
  outputExample: { matches: ["A", "B"], count: 2 },
  validate(q) {
    const raw = String(q?.json || "");
    if (!raw.trim()) return { ok: false, error: "missing_json", hint: "send json=<string>" };
    let obj;
    try { obj = JSON.parse(raw); } catch (e) { return { ok: false, error: "invalid_json", hint: String(e && e.message).slice(0, 80) }; }
    const path = String(q?.path || "").trim();
    if (!path) return { ok: false, error: "missing_path", hint: "send path= starting with $, e.g. $.a.b" };
    if (path.includes("?")) return { ok: false, error: "filters_not_supported", hint: "supported: $.a.b, $['k'], $[0], $[*], $..k, [1:3], [0,2]" };
    return { ok: true, value: { obj, path } };
  },
  async run(v) {
    try {
      const steps = tokenize(v.path);
      const matches = apply(steps, v.obj);
      return { ok: true, result: { matches, count: matches.length } };
    } catch (e) {
      const msg = String((e && e.message) || e);
      return {
        ok: true,
        result: {
          matches: [],
          count: 0,
          error: msg.startsWith("unsupported") ? msg : "unsupported_path_syntax",
          hint: "supported subset: $.a.b, $['k'], $[0], $[*], $..k (recursive), [1:3] slices, [0,2] unions; filters ?(...) are not supported",
        },
      };
    }
  },
};
