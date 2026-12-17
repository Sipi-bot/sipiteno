// Live quality spot-check: for a sample of tools, call prod with exampleQuery
// (GET only), verify 200 + JSON + outputSchema.required fields present.
import fs from "fs";
import { pathToFileURL } from "url";

const dir = "/Users/sipi/sipiteno/api/_lib/x402tools";
const files = fs.readdirSync(dir).filter(f => f.endsWith(".mjs"));

const UA = { "User-Agent": "sipiteno-quality-spotcheck/1.0" };

async function callTool(f, mod) {
  const key = Object.keys(mod).find(k => /tool/i.test(k) && mod[k] && mod[k].outputSchema);
  const tool = key ? mod[key] : Object.values(mod).find(v => v && v.outputSchema);
  if (!tool) return null;
  const slug = f.replace(/\.mjs$/, "");
  // derive URL path from module slug conventions
  let path = `/api/x402/${slug}`;
  if (slug === "injection-screen" || slug === "mydata-precheck" || !tool.exampleQuery) {
    if (slug === "injection-screen" || slug === "mydata-precheck") return null; // POST-only, settled separately
  }
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(tool.exampleQuery || {})) {
    q.set(k, typeof v === "string" || typeof v === "number" ? String(v) : JSON.stringify(v));
  }
  const url = "https://sipiteno.com" + path + (q.toString() ? "?" + q : "");
  try {
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(25000) });
    const out = { slug, code: r.status };
    if (r.status === 200) {
      try {
        const j = await r.json();
        out.json = true;
        const missing = (tool.outputSchema.required || []).filter(k => !(k in j));
        if (missing.length) out.missing_required = missing;
      } catch { out.json = false; }
    }
    return out;
  } catch (e) {
    return { slug, code: "ERR", err: String(e).slice(0, 60) };
  }
}

// sample: every 21st GET-able module + all legacy paths that exist outside /api/x402/
const manifest = JSON.parse(fs.readFileSync("/Users/sipi/sipiteno/public/openapi.json", "utf8"));
const sample = [];
const getPaths = Object.entries(manifest.paths)
  .filter(([p, m]) => m.get)
  .map(([p]) => p);
// deterministic sample: 30 routes spread across the manifest
const stride = Math.max(1, Math.floor(getPaths.length / 30));
for (let i = 0; i < getPaths.length; i += stride) {
  const p = getPaths[i];
  const slug = p.replace(/^\/api\/x402\//, "").replace(/^\/api\//, "");
  sample.push(slug);
}

const results = [];
for (const slug of sample) {
  const f = slug + ".mjs";
  const fp = `${dir}/${f}`;
  if (!fs.existsSync(fp)) { results.push({ slug, code: "NO_MODULE" }); continue; }
  try {
    const mod = await import(pathToFileURL(fp));
    const r = await callTool(f, mod);
    if (r) results.push(r);
  } catch (e) {
    results.push({ slug, code: "IMPORT_FAIL", err: String(e).slice(0, 60) });
  }
}

const bad = results.filter(r => r.code !== 200 || r.json === false || r.missing_required || r.code === "NO_MODULE" || r.code === "IMPORT_FAIL");
console.log(JSON.stringify({
  tested: results.length,
  ok: results.length - bad.length,
  bad_count: bad.length,
  bad: bad.slice(0, 25),
}, null, 1));
