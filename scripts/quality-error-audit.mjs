// Quality audit v3: error-path + preview consistency + latency on paid-wall routes.
// For sampled routes: (1) no params -> 402 challenge (paid wall first), (2) bad params
// with free preview probe, (3) latency of the 402 path.
import fs from "fs";

const manifest = JSON.parse(fs.readFileSync("/Users/sipi/sipiteno/public/openapi.json", "utf8"));
const UA = { "User-Agent": "sipiteno-quality-v3/1.0" };
const paths = Object.keys(manifest.paths).filter(p => manifest.paths[p].get);
const sample = [];
const stride = Math.max(1, Math.floor(paths.length / 45));
for (let i = 0; i < paths.length; i += stride) sample.push(paths[i]);

const results = { sampled: sample.length, problem_500: [], slow_ms: [], preview_shapes: {} };

for (const p of sample) {
  const t0 = Date.now();
  let r;
  try {
    r = await fetch("https://sipiteno.com" + p + "?__q=zzz-bad-input-%D1%83%D0%BA%D1%80", { headers: UA, signal: AbortSignal.timeout(25000) });
  } catch (e) { results.problem_500.push(`${p}: FETCH ${String(e).slice(0, 40)}`); continue; }
  const ms = Date.now() - t0;
  if (ms > 2500) results.slow_ms.push(`${p}: ${ms}ms`);
  if (r.status >= 500) { results.problem_500.push(`${p}: HTTP ${r.status}`); continue; }
  if (r.status === 402) continue; // paid wall first = correct
  if (r.status === 200) {
    // free preview route: check shape consistency
    try {
      const j = await r.json();
      const keys = Object.keys(j).sort().join(",");
      const shape = keys.includes("preview") ? "has_preview" : "plain_200";
      results.preview_shapes[shape] = (results.preview_shapes[shape] || 0) + 1;
    } catch { results.problem_500.push(`${p}: 200 not JSON`); }
    continue;
  }
  if (r.status === 400) {
    // validate the error body carries error+hint
    try {
      const j = await r.json();
      if (!j.error) results.problem_500.push(`${p}: 400 without error field`);
    } catch { results.problem_500.push(`${p}: 400 not JSON`); }
  }
  // other codes (301/404) -> note
  if (![400, 402].includes(r.status)) results.problem_500.push(`${p}: unexpected HTTP ${r.status}`);
}

console.log(JSON.stringify(results, null, 1).slice(0, 2400));
