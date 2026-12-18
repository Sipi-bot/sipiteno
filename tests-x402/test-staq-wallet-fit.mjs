// offline checks for x402-staq-wallet-fit
import { x402StaqWalletFitTool } from "../api/_lib/x402tools/x402-staq-wallet-fit.mjs";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// module shape
ok("slug", x402StaqWalletFitTool.slug === "x402-staq-wallet-fit");
ok("path", x402StaqWalletFitTool.path === "/api/x402/x402-staq-wallet-fit");
ok("priceAtomic", x402StaqWalletFitTool.priceAtomic === 2000);
ok("priceLabel", x402StaqWalletFitTool.priceLabel === "0.002");
ok("description has slug", x402StaqWalletFitTool.description.includes("x402-staq-wallet-fit"));
ok("exampleQuery all strings", Object.values(x402StaqWalletFitTool.exampleQuery).every((x) => typeof x === "string"));
ok("outputSchema has properties", !!x402StaqWalletFitTool.outputSchema.properties);
ok("outputSchema required subset", (x402StaqWalletFitTool.outputSchema.required || []).every((k) => k in x402StaqWalletFitTool.outputSchema.properties));

// validate errors on missing input
ok("missing input rejected", !x402StaqWalletFitTool.validate({}).ok);

// determinism: run(exampleQuery) equals outputExample (offline tool)
const direct = await x402StaqWalletFitTool.run(x402StaqWalletFitTool.exampleQuery);
const directBody = direct && direct.result !== undefined ? direct.result : direct;
ok("determinism run(exampleQuery) == outputExample", same(directBody, x402StaqWalletFitTool.outputExample));

// raw-string direct call must agree with the validate() router path (flag coercion regression)
const validated = x402StaqWalletFitTool.validate(x402StaqWalletFitTool.exampleQuery);
ok("validate(exampleQuery).ok", validated.ok === true);
if (validated.ok) {
  const routed = await x402StaqWalletFitTool.run(validated.value);
  const routedBody = routed && routed.result !== undefined ? routed.result : routed;
  ok("raw-string path == router path", same(directBody, routedBody));
}

// schema conformance of the live example
const props = x402StaqWalletFitTool.outputSchema.properties;
ok("example keys within schema", Object.keys(x402StaqWalletFitTool.outputExample).every((k) => k in props));
ok("required present on example", (x402StaqWalletFitTool.outputSchema.required || []).every((k) => k in x402StaqWalletFitTool.outputExample));

console.log("x402-staq-wallet-fit: " + pass + " pass, " + fail + " fail");
if (fail > 0) process.exit(1);
