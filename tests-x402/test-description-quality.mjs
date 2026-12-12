import { descriptionQualityTool as t } from "../api/_lib/x402tools/x402-description-quality.mjs";

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; } else { fail++; console.log("FAIL", name); } }
const err = (q) => t.validate(q);
const run = async (q) => (await t.run(t.validate(q).value)).result;

// validation
ok("valid", err({ description: "Grades listing text. Use when an agent writes catalog entries." }).ok === true);
ok("missing", err({}).error === "description_required");
ok("too short", err({ description: "hi" }).error === "description_too_short_min_10_chars");
ok("too long", err({ description: "x".repeat(20001) }).error === "description_too_long_max_20000_chars");

// perfect description
const good = await run({
  description:
    "Fetches spot crypto prices for any symbol. Use when an agent needs a price before a trade. Send symbol=btc. $0.002 per call on Base.",
});
ok("good verdict pass", good.verdict === "pass");
ok("good score 100", good.score === 100);
ok("good use_when", good.checks.has_use_when === true);
ok("good length", good.checks.length_ok === true);
ok("good params", good.checks.has_example_params === true);
ok("good price", good.checks.has_price === true);
ok("good no fixes", good.fixes.length === 0);
ok("good no template", good.use_when_template === null);
ok("good headline", good.headline.includes("100/100"));

// missing use-when (the 82.2% gap)
const bad = await run({
  description:
    "Fetches spot crypto prices for any symbol with live exchange data and caching. Send symbol=btc. $0.002 per call on Base.",
});
ok("bad verdict fix_use_when", bad.verdict === "fix_use_when");
ok("bad use_when false", bad.checks.has_use_when === false);
ok("bad score 60", bad.score === 60);
ok("bad has fix", bad.fixes.some((f) => f.includes("use-when")));
ok("bad template given", typeof bad.use_when_template === "string" && bad.use_when_template.includes("Use when"));
ok("bad headline 82.2", bad.headline.includes("82.2%"));

// too long
const long = await run({ description: "Fetches prices. Use when quotes needed. " + "x".repeat(520) });
ok("long verdict too_long", long.verdict === "too_long");
ok("long length_ok false", long.checks.length_ok === false);
ok("long fix", long.fixes.some((f) => f.includes("500 chars")));
ok("long score 60", long.score === 60);

// rewrite: has use-when but missing params+price
const mid = await run({
  description:
    "Fetches prices. Use when quotes are needed before settling a trade with a counterparty agent in your workflow today.",
});
ok("mid verdict rewrite", mid.verdict === "rewrite");
ok("mid no price fix", mid.fixes.some((f) => f.includes("price")));
ok("mid no params fix", mid.fixes.some((f) => f.includes("call shape")));

// sentence economy
const rambling = await run({
  description:
    "One. Two. Three. Four. Five. Six. Seven. Use when testing. Send a=1. $1 per call. Extra sentence here. And another one.",
});
ok("rambling economy false", rambling.checks.sentence_count > 6);
ok("rambling not pass", rambling.verdict !== "pass");

// meta
ok("slug/path", t.slug === "x402-description-quality" && t.path === "/api/x402/x402-description-quality");
ok("price fields", t.priceAtomic === 2000 && t.priceLabel === "0.002");
ok("description length", t.description.length <= 500);
ok("news context", good.news_context.descriptions_missing_use_when_pct === 82.2);
ok("use_when sentence extracted", typeof good.checks.use_when_sentence === "string" && good.checks.use_when_sentence.toLowerCase().includes("use when"));

console.log(`${pass}/${pass + fail} pass`);
process.exit(fail ? 1 : 0);
