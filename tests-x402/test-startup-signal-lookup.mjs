// tests-x402/test-startup-signal-lookup.mjs — offline checks for x402-startup-signal-lookup
import { buildIndex, lookup, startupSignalLookupTool } from "../api/_lib/x402tools/x402-startup-signal-lookup.mjs";
import fs from "node:fs";
import path from "node:path";

const data = JSON.parse(fs.readFileSync(path.join(process.cwd(), "api", "_lib", "data", "signals-startups.json"), "utf8"));
const idx = buildIndex(data);
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", startupSignalLookupTool.slug === "x402-startup-signal-lookup");
ok("path", startupSignalLookupTool.path === "/api/x402/x402-startup-signal-lookup");
ok("priceAtomic", startupSignalLookupTool.priceAtomic === 5000);
ok("priceLabel", startupSignalLookupTool.priceLabel === "0.005");
ok("description length <= 500", startupSignalLookupTool.description.length <= 500);
ok("description has slug", startupSignalLookupTool.description.includes("x402-startup-signal-lookup"));
ok("required is [org]", startupSignalLookupTool.required.length === 1 && startupSignalLookupTool.required[0] === "org");
ok("exampleQuery all strings", Object.values(startupSignalLookupTool.exampleQuery).every((x) => typeof x === "string"));

// dataset
ok("dataset orgs >= 900", idx.orgCount >= 900);
ok("dataset fetchedAt present", !!idx.fetchedAt);

// validate
ok("missing org rejected", startupSignalLookupTool.validate({}).error === "invalid_org");
ok("bad org chars rejected", startupSignalLookupTool.validate({ org: "../etc/passwd" }).error === "invalid_org");
ok("valid org passes", startupSignalLookupTool.validate({ org: "langchain-ai" }).ok === true);
ok("sector filter passes validate", startupSignalLookupTool.validate({ org: "huggingface", sector: "ai-ml" }).ok === true);

// lookup picks the freshest period per org
const lc = lookup(idx, "langchain-ai");
ok("langchain found", !lc.error);
ok("langchain freshest period", lc.row.period === "q4-2026");
ok("langchain has velocity", typeof lc.row.commit_velocity_14d === "number");
ok("langchain last_seen set", !!lc.row.last_seen);
const hf = lookup(idx, "huggingface", "ai-ml");
ok("huggingface sector filter ok", !hf.error && hf.row.sector === "ai-ml");
ok("huggingface wrong sector errors", lookup(idx, "huggingface", "fintech").error === "org_not_in_sector");
ok("unknown org 404 path", lookup(idx, "definitely-not-tracked-xyz").error === "org_not_tracked");
ok("empty org errors", lookup(idx, "").error === "missing_org");

// run() end to end
const run = await startupSignalLookupTool.run({ org: "langchain-ai" });
ok("run ok", run.ok === true);
ok("run result fields", run.result.org === "langchain-ai" && run.result.dataset_fetched_at === idx.fetchedAt);
const runMiss = await startupSignalLookupTool.run({ org: "definitely-not-tracked-xyz" });
ok("run miss no-charge", runMiss.ok === false && runMiss.note.includes("no payment"));

console.log(`${pass}/${pass + fail} checks`);
process.exit(fail ? 1 : 0);
