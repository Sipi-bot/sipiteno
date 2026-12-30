// email_send annotation fix. Run: node tests-x402/test-mcp-email-send-annotation.mjs
import { toolList } from "../api/mcp-x402.mjs";
let passes = 0, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };
const tools = toolList(false);
const es = tools.find((t) => t.name === "email_send");
ok(!!es, "email_send is listed on /mcp");
ok(es && es.annotations.readOnlyHint === false, "email_send annotations.readOnlyHint is false");
ok(es && es.annotations.openWorldHint === true && es.annotations.idempotentHint === true, "email_send keeps its other annotations");
const others = tools.filter((t) => t.name !== "email_send");
ok(others.every((t) => t.annotations.readOnlyHint === true), "every other /mcp tool keeps readOnlyHint true");
console.log("/mcp tools/list count: " + tools.length);
console.log(passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
