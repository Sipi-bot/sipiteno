import fs from "node:fs";
const w30 = ["x402-payee-binding-check", "x402-lifecycle-audit", "x402-lnbtc-readiness"];
const b = JSON.parse(fs.readFileSync("DISTRIBUTION-BACKLOG.json", "utf8"));
b.priority = [...new Set([...w30, ...(b.priority || [])])];
fs.writeFileSync("DISTRIBUTION-BACKLOG.json", JSON.stringify(b, null, 2) + "\n");
console.log("priority head:", b.priority.slice(0, 5).join(","), "total", b.priority.length);
