// offline checks for x402-agent-checkout-survival
import { x402CheckoutSurvivalTool } from "../api/_lib/x402tools/x402-agent-checkout-survival.mjs";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// module shape
ok("slug", x402CheckoutSurvivalTool.slug === "x402-agent-checkout-survival");
ok("path", x402CheckoutSurvivalTool.path === "/api/x402/x402-agent-checkout-survival");
ok("priceAtomic", x402CheckoutSurvivalTool.priceAtomic === 2000);
ok("priceLabel", x402CheckoutSurvivalTool.priceLabel === "0.002");
ok("description has slug", x402CheckoutSurvivalTool.description.includes("x402-agent-checkout-survival"));
ok("exampleQuery all strings", Object.values(x402CheckoutSurvivalTool.exampleQuery).every((x) => typeof x === "string"));
ok("outputSchema has properties", !!x402CheckoutSurvivalTool.outputSchema.properties);
ok("outputSchema required subset", (x402CheckoutSurvivalTool.outputSchema.required || []).every((k) => k in x402CheckoutSurvivalTool.outputSchema.properties));

// validate errors on missing input
ok("missing input rejected", !x402CheckoutSurvivalTool.validate({}).ok);

// determinism: run(exampleQuery) equals outputExample (offline tool)
const direct = await x402CheckoutSurvivalTool.run(x402CheckoutSurvivalTool.exampleQuery);
const directBody = direct && direct.result !== undefined ? direct.result : direct;
ok("determinism run(exampleQuery) == outputExample", same(directBody, x402CheckoutSurvivalTool.outputExample));

// raw-string direct call must agree with the validate() router path (flag coercion regression)
const validated = x402CheckoutSurvivalTool.validate(x402CheckoutSurvivalTool.exampleQuery);
ok("validate(exampleQuery).ok", validated.ok === true);
if (validated.ok) {
  const routed = await x402CheckoutSurvivalTool.run(validated.value);
  const routedBody = routed && routed.result !== undefined ? routed.result : routed;
  ok("raw-string path == router path", same(directBody, routedBody));
}

// schema conformance of the live example
const props = x402CheckoutSurvivalTool.outputSchema.properties;
ok("example keys within schema", Object.keys(x402CheckoutSurvivalTool.outputExample).every((k) => k in props));
ok("required present on example", (x402CheckoutSurvivalTool.outputSchema.required || []).every((k) => k in x402CheckoutSurvivalTool.outputExample));

console.log("x402-agent-checkout-survival: " + pass + " pass, " + fail + " fail");
if (fail > 0) process.exit(1);
