import { splitsValidatorTool as t } from "../api/_lib/x402tools/x402-splits-validator.mjs";

let pass = 0, fail = 0;
const eq = (n, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`FAIL ${n}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); } };
const ok = (n, c) => { if (c) pass++; else { fail++; console.log(`FAIL ${n}`); } };

const PAY_TO = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const W1 = "4Nd1mBQtrMJVYVfKf2PJy9NZ8Z1ogpKz9T6y6VjKxWcP";
const W2 = "Gh9ZwEmdLJ8D4K7oGapmMuoQXvs3MMBpNiRpvDw4R9CT";
const W3 = "6dKfCmD3ALGcpWjZAbGZasTtsP1gSYt5ZkjdpKzL9rVG";

// shape asserts
eq("slug", t.slug, "x402-splits-validator");
eq("path", t.path, "/api/x402/x402-splits-validator");
eq("method", t.method, "GET");
eq("priceAtomic", t.priceAtomic, 3000);
eq("priceLabel", t.priceLabel, "0.003");
eq("serviceName", t.serviceName, "Sipiteno x402 Splits Validator");
eq("tags", t.tags, ["x402", "splits", "solana", "sellers"]);
ok("description opens with slug", t.description.startsWith("x402-splits-validator"));
ok("description ends with price + preview", t.description.endsWith("$0.003 USDC on Base. Free preview at /api/x402/x402-splits-validator-preview."));
ok("description <= 500 chars", t.description.length <= 500);
ok("outputSchema has valid", !!t.outputSchema.properties.valid);
ok("outputSchema has errors", !!t.outputSchema.properties.errors);
ok("outputSchema has warnings", !!t.outputSchema.properties.warnings);
ok("outputSchema has summary", !!t.outputSchema.properties.summary);
ok("outputSchema has checked_at", !!t.outputSchema.properties.checked_at);
ok("outputExample keys match schema", ["valid", "errors", "warnings", "summary", "checked_at"].every((k) => k in t.outputExample));

// validate()
ok("missing pay_to rejected", !t.validate({ splits: "[]" }).ok);
ok("empty pay_to rejected", !t.validate({ pay_to: "  ", splits: "[]" }).ok);
ok("unparseable splits rejected", !t.validate({ pay_to: PAY_TO, splits: "not json" }).ok);
ok("splits not array rejected", !t.validate({ pay_to: PAY_TO, splits: '{"wallet":"x"}' }).ok);
ok("happy validate", t.validate({ pay_to: PAY_TO, splits: JSON.stringify([{ wallet: W1, amount_atomic: 1000 }]) }).ok);
ok("validate defaults chain", t.validate({ pay_to: PAY_TO, splits: JSON.stringify([{ wallet: W1, amount_atomic: 1 }]) }).value.chain, "solana");
ok("empty splits array rejected", !t.validate({ pay_to: PAY_TO, splits: "[]" }).ok);

// run(): valid config passes
const good = '[{"wallet":"' + W1 + '","amount_atomic":1000},{"wallet":"' + W2 + '","amount_atomic":2500,"memo":"royalty"}]';
const r1 = await t.run({ pay_to: PAY_TO, splits: good }, { fetch: async () => { throw new Error("must not fetch"); } });
ok("valid config ok:true", r1.ok === true);
ok("valid config valid:true", r1.result.valid === true);
eq("valid config no errors", r1.result.errors, []);
ok("valid config reports sum_splits", r1.result.summary.includes("3500"));
ok("checked_at present", typeof r1.result.checked_at === "string" && r1.result.checked_at.length > 0);

// duplicate wallet error
const dupes = '[{"wallet":"' + W1 + '","amount_atomic":100},{"wallet":"' + W1 + '","amount_atomic":200}]';
const r2 = await t.run({ pay_to: PAY_TO, splits: dupes });
ok("duplicate wallet invalid", r2.result.valid === false);
ok("duplicate wallet error mentions duplicate", r2.result.errors.some((e) => e.includes("duplicate wallet")));

// pay_to overlap error
const overlap = '[{"wallet":"' + PAY_TO + '","amount_atomic":100}]';
const r3 = await t.run({ pay_to: PAY_TO, splits: overlap });
ok("pay_to overlap invalid", r3.result.valid === false);
ok("pay_to overlap error mentions pay_to", r3.result.errors.some((e) => e.includes("pay_to")));

// 9 splits error
const nine = JSON.stringify(Array.from({ length: 9 }, (_, i) => ({ wallet: W1 + i, amount_atomic: 1 })));
const r4 = await t.run({ pay_to: PAY_TO, splits: nine });
ok("9 splits invalid", r4.result.valid === false);
ok("9 splits error mentions cap", r4.result.errors.some((e) => e.includes("8-split")));

// 0 amount error
const zero = '[{"wallet":"' + W1 + '","amount_atomic":0}]';
const r5 = await t.run({ pay_to: PAY_TO, splits: zero });
ok("0 amount invalid", r5.result.valid === false);
ok("0 amount error mentions amount_atomic", r5.result.errors.some((e) => e.includes("amount_atomic")));

// non-integer amount error
const frac = '[{"wallet":"' + W1 + '","amount_atomic":10.5}]';
const r6 = await t.run({ pay_to: PAY_TO, splits: frac });
ok("non-integer amount invalid", r6.result.valid === false);
ok("non-integer error mentions amount_atomic", r6.result.errors.some((e) => e.includes("amount_atomic")));

// string amount_atomic accepted (deterministic coercion)
const strAmt = '[{"wallet":"' + W1 + '","amount_atomic":"500"}]';
const r7 = await t.run({ pay_to: PAY_TO, splits: strAmt });
ok("string amount accepted", r7.result.valid === true);

// memo > 64 warning
const longMemo = "x".repeat(65);
const memoCase = JSON.stringify([{ wallet: W1, amount_atomic: 100, memo: longMemo }]);
const r8 = await t.run({ pay_to: PAY_TO, splits: memoCase });
ok("long memo still valid", r8.result.valid === true);
ok("long memo warned", r8.result.warnings.some((w) => w.includes("memo")));

// empty splits array error
const r9 = await t.run({ pay_to: PAY_TO, splits: [] });
ok("empty splits invalid", r9.result.valid === false);
ok("empty splits error", r9.result.errors.some((e) => e.includes("at least one split")));

// missing wallet error
const noWallet = '[{"amount_atomic":100},{"wallet":"   ","amount_atomic":200}]';
const r10 = await t.run({ pay_to: PAY_TO, splits: noWallet });
ok("missing wallet invalid", r10.result.valid === false);
ok("missing wallet errors on both splits", r10.result.errors.filter((e) => e.includes("wallet is missing")).length === 2);

// errors never throw
const r11 = await t.run({ pay_to: PAY_TO, splits: '[{"wallet":"' + W1 + '","amount_atomic":1},{"wallet":"' + W1 + '","amount_atomic":"x"}]' });
ok("never throws, ok:true", r11.ok === true);
ok("mixed errors invalid", r11.result.valid === false);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
