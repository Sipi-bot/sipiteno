// Live quality probe: verifies the payment contract of every router tool.
// - paid endpoint (no payment header) must answer 402 (real registration check;
//   bogus slugs get unknown_tool, so 402 proves existence)
// Uses curl subprocesses: the 402 challenge carries very large headers that
// overflow undici's default response-header buffer.
import { execFileSync } from "node:child_process";

const manifestUrl = "https://sipiteno.com/.well-known/x402";
const base = "https://sipiteno.com/api/x402";
const CONC = Number(process.env.PROBE_CONC || 8);

function code(url) {
  const out = execFileSync("curl", ["-s", "-o", "/dev/null", "-w", "%{http_code}", "-m", "25", url], { encoding: "utf8" });
  return out.trim();
}

const man = JSON.parse(execFileSync("curl", ["-s", "-m", "30", manifestUrl], { encoding: "utf8" }));
const slugs = new Set();
for (const res of man.resources || []) {
  for (const u of JSON.stringify(res).matchAll(/https:\/\/sipiteno\.com\/api\/x402\/([A-Za-z0-9_-]+)/g)) {
    if (!u[1].endsWith("-preview")) slugs.add(u[1]);
  }
}
const list = [...slugs].sort();
console.log(`probing ${list.length} paid endpoints (${CONC} concurrent)`);

const results = [];
let i = 0;
async function worker() {
  while (i < list.length) {
    const slug = list[i++];
    results.push({ slug, paid: await new Promise((res) => res(code(`${base}/${slug}`))) });
  }
}
await Promise.all(Array.from({ length: CONC }, worker));

const bad = results.filter((r) => r.paid !== "402");
const ok = results.length - bad.length;
console.log(`paid 402: ${ok}/${results.length}`);
if (bad.length) {
  console.log("FAILURES:");
  for (const r of bad) console.log(` ${r.slug}: ${r.paid}`);
  process.exitCode = 1;
} else {
  console.log("ALL GREEN: every registered tool answers the x402 challenge");
}
