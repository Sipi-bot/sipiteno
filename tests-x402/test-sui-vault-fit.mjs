// offline checks for x402-sui-vault-fit
import { x402SuiVaultFitTool } from "../api/_lib/x402tools/x402-sui-vault-fit.mjs";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// module shape
ok("slug", x402SuiVaultFitTool.slug === "x402-sui-vault-fit");
ok("path", x402SuiVaultFitTool.path === "/api/x402/x402-sui-vault-fit");
ok("priceAtomic", x402SuiVaultFitTool.priceAtomic === 2000);
ok("priceLabel", x402SuiVaultFitTool.priceLabel === "0.002");
ok("description has slug", x402SuiVaultFitTool.description.includes("x402-sui-vault-fit"));
ok("exampleQuery all strings", Object.values(x402SuiVaultFitTool.exampleQuery).every((x) => typeof x === "string"));
ok("outputSchema has properties", !!x402SuiVaultFitTool.outputSchema.properties);
ok("outputSchema required subset", (x402SuiVaultFitTool.outputSchema.required || []).every((k) => k in x402SuiVaultFitTool.outputSchema.properties));

// validate errors on missing input
ok("missing input rejected", !x402SuiVaultFitTool.validate({}).ok);

// determinism: run(exampleQuery) equals outputExample (offline tool)
const direct = await x402SuiVaultFitTool.run(x402SuiVaultFitTool.exampleQuery);
const directBody = direct && direct.result !== undefined ? direct.result : direct;
ok("determinism run(exampleQuery) == outputExample", same(directBody, x402SuiVaultFitTool.outputExample));

// raw-string direct call must agree with the validate() router path (flag coercion regression)
const validated = x402SuiVaultFitTool.validate(x402SuiVaultFitTool.exampleQuery);
ok("validate(exampleQuery).ok", validated.ok === true);
if (validated.ok) {
  const routed = await x402SuiVaultFitTool.run(validated.value);
  const routedBody = routed && routed.result !== undefined ? routed.result : routed;
  ok("raw-string path == router path", same(directBody, routedBody));
}

// schema conformance of the live example
const props = x402SuiVaultFitTool.outputSchema.properties;
ok("example keys within schema", Object.keys(x402SuiVaultFitTool.outputExample).every((k) => k in props));
ok("required present on example", (x402SuiVaultFitTool.outputSchema.required || []).every((k) => k in x402SuiVaultFitTool.outputExample));

console.log("x402-sui-vault-fit: " + pass + " pass, " + fail + " fail");
if (fail > 0) process.exit(1);
