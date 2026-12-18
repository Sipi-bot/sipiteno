// offline checks for x402-storefront-buyable-audit
import { x402StorefrontBuyableAuditTool } from "../api/_lib/x402tools/x402-storefront-buyable-audit.mjs";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// module shape
ok("slug", x402StorefrontBuyableAuditTool.slug === "x402-storefront-buyable-audit");
ok("path", x402StorefrontBuyableAuditTool.path === "/api/x402/x402-storefront-buyable-audit");
ok("priceAtomic", x402StorefrontBuyableAuditTool.priceAtomic === 2000);
ok("priceLabel", x402StorefrontBuyableAuditTool.priceLabel === "0.002");
ok("description has slug", x402StorefrontBuyableAuditTool.description.includes("x402-storefront-buyable-audit"));
ok("exampleQuery all strings", Object.values(x402StorefrontBuyableAuditTool.exampleQuery).every((x) => typeof x === "string"));
ok("outputSchema has properties", !!x402StorefrontBuyableAuditTool.outputSchema.properties);
ok("outputSchema required subset", (x402StorefrontBuyableAuditTool.outputSchema.required || []).every((k) => k in x402StorefrontBuyableAuditTool.outputSchema.properties));

// validate errors on missing input
ok("missing input rejected", !x402StorefrontBuyableAuditTool.validate({}).ok);

// determinism: run(exampleQuery) equals outputExample (offline tool)
const direct = await x402StorefrontBuyableAuditTool.run(x402StorefrontBuyableAuditTool.exampleQuery);
const directBody = direct && direct.result !== undefined ? direct.result : direct;
ok("determinism run(exampleQuery) == outputExample", same(directBody, x402StorefrontBuyableAuditTool.outputExample));

// raw-string direct call must agree with the validate() router path (flag coercion regression)
const validated = x402StorefrontBuyableAuditTool.validate(x402StorefrontBuyableAuditTool.exampleQuery);
ok("validate(exampleQuery).ok", validated.ok === true);
if (validated.ok) {
  const routed = await x402StorefrontBuyableAuditTool.run(validated.value);
  const routedBody = routed && routed.result !== undefined ? routed.result : routed;
  ok("raw-string path == router path", same(directBody, routedBody));
}

// schema conformance of the live example
const props = x402StorefrontBuyableAuditTool.outputSchema.properties;
ok("example keys within schema", Object.keys(x402StorefrontBuyableAuditTool.outputExample).every((k) => k in props));
ok("required present on example", (x402StorefrontBuyableAuditTool.outputSchema.required || []).every((k) => k in x402StorefrontBuyableAuditTool.outputExample));

console.log("x402-storefront-buyable-audit: " + pass + " pass, " + fail + " fail");
if (fail > 0) process.exit(1);
