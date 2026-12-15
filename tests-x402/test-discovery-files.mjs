// Tests for x402-discovery-files: verdict ladder, file shapes, validate.
import { discoveryVerdict, discoveryVerdictCopy, cleanUrl, buildFiles, discoveryFilesTool } from "../api/_lib/x402tools/x402-discovery-files.mjs";

let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) pass++; else { fail++; console.log("FAIL", label); } };

// verdict ladder
ok(discoveryVerdict({ catalog: "x", openapi: "x", email: "x" }) === "discovery_ready", "verdict: all -> ready");
ok(discoveryVerdict({ catalog: "x" }) === "discovery_partial", "verdict: catalog only -> partial");
ok(discoveryVerdict({}) === "discovery_minimal", "verdict: none -> minimal");

// copy
for (const v of ["discovery_ready", "discovery_partial", "discovery_minimal"]) {
  const c = discoveryVerdictCopy(v);
  ok(!!c.money_note && !!c.headline && !!c.action, `copy: ${v}`);
}
ok(discoveryVerdictCopy("nope") === undefined, "copy: unknown -> undefined");

// cleanUrl
ok(cleanUrl("https://x.com") === "https://x.com", "url: bare ok");
ok(cleanUrl("https://x.com/") === "https://x.com", "url: trailing slash stripped");
ok(cleanUrl("http://x.com") === null, "url: http rejected");
ok(cleanUrl("not a url") === null, "url: garbage rejected");

// buildFiles full
const full = buildFiles({
  site_url: "https://mantosupply.com/",
  name: "Manto Supply",
  description: "Fulfilment API for AI storefront agents: order status and dispute evidence. Paid per call via x402.",
  catalog_url: "https://mantosupply.com/.well-known/x402",
  openapi_url: "https://mantosupply.com/openapi.json",
  contact_email: "api@mantosupply.com",
});
ok(full.result.verdict === "discovery_ready", "files: full -> ready");
ok(full.result.files.length === 3, "files: three files");
const byPath = Object.fromEntries(full.result.files.map((f) => [f.path, f]));
ok(!!byPath["agent.json"] && !!byPath["ai-plugin.json"] && !!byPath[".well-known/agent-card.json"], "files: expected paths");
ok(byPath["agent.json"].content.url === "https://mantosupply.com", "files: root slash stripped");
ok(byPath[".well-known/agent-card.json"].content.skills[0].description.includes(".well-known/x402"), "files: card skill embeds registry");
ok(byPath["ai-plugin.json"].content.api.url === "https://mantosupply.com/openapi.json", "files: plugin api url passthrough");
ok(JSON.stringify(byPath["agent.json"].content).length > 100, "files: agent.json serializable");

// partial / minimal
const part = buildFiles({ site_url: "https://x.example", name: "X", description: "paid api" });
ok(part.result.verdict === "discovery_minimal", "files: no surfaces -> minimal");
ok(part.result.files[1].content.api.url === "https://x.example/openapi.json", "files: plugin falls back to conventional openapi path");
ok(!("contact_email" in part.result.files[0].content), "files: no email -> field absent");
const mini = buildFiles({ site_url: "https://x.example", name: "X", description: "" });
ok(mini.result.verdict === "discovery_minimal", "files: empty desc -> minimal");
ok(mini.result.files[0].content.description === "X paid API", "files: desc fallback");

// name_for_model sanitization
const sanit = buildFiles({ site_url: "https://x.example", name: "Manto Supply API!", description: "d" });
ok(sanit.result.files[1].content.name_for_model === "manto_supply_api", "files: name_for_model sanitized");

// descriptor validate
ok(discoveryFilesTool.validate({}) && !discoveryFilesTool.validate({}).ok, "validate: empty rejected");
ok(discoveryFilesTool.validate({ site_url: "http://x.com", name: "X", description: "d" }).error === "site_url_invalid (https URL)", "validate: http site rejected");
ok(discoveryFilesTool.validate({ site_url: "https://x.com", name: "X", description: "d", catalog_url: "ftp://y" }).error === "catalog_url_invalid (https URL)", "validate: bad catalog url");
ok(discoveryFilesTool.validate({ site_url: "https://x.com", name: "", description: "d" }).error === "name_required", "validate: no name");
const good = discoveryFilesTool.validate({ site_url: "https://x.com/", name: "X", description: "d" });
ok(good.ok === true && good.value.site_url === "https://x.com/", "validate: ok passthrough (slash kept, run strips)");
ok(discoveryFilesTool.description.length <= 500, "descriptor: description <= 500 chars");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
