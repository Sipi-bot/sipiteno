// Tests for x402-agent-age-check: pure helpers and verdict copy (offline, 0 network).
import {
  padUint256, hexToInt, buildGetLogs, tierOf, ageFromTimestamp,
} from "../api/_lib/x402tools/x402-agent-age-check.mjs";

let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) pass++; else { fail++; console.log("FAIL", label); } };

// padUint256
ok(padUint256(1) === "0x" + "0".repeat(63) + "1", "pad: one");
ok(padUint256(1235480).length === 66, "pad: 66 chars");
ok(padUint256("255") === "0x" + "0".repeat(62) + "ff", "pad: string 255 -> 0xff right-aligned");

// hexToInt
ok(hexToInt("0x10") === 16, "hex: 0x10");
ok(hexToInt("0x0") === 0, "hex: zero");
ok(hexToInt("nope") === null, "hex: garbage -> null");
ok(hexToInt("") === null, "hex: empty -> null");
ok(hexToInt(42) === null, "hex: number input rejected");

// buildGetLogs: mint filter shape
const q = buildGetLogs("0xabc", 1235480);
ok(q.address === "0xabc", "logs: address passed");
ok(q.topics.length === 4, "logs: four topics");
ok(q.topics[0] === "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef", "logs: Transfer topic0");
ok(q.topics[1] === "0x" + "0".repeat(64), "logs: mint filter from=0x0");
ok(q.topics[2] === null, "logs: any recipient");
ok(q.topics[3] === padUint256(1235480), "logs: tokenId padded");
ok(q.fromBlock === "0x0" && q.toBlock === "latest", "logs: full range");

// ageFromTimestamp
const now = Date.UTC(2026, 11, 12);           // 2026-12-12
ok(ageFromTimestamp(Math.floor(now / 1000) - 30 * 86400, now) === 30, "age: 30 days");
ok(ageFromTimestamp(Math.floor(now / 1000), now) === 0, "age: today -> 0");
ok(ageFromTimestamp(0, now) === null, "age: zero ts -> null");
ok(ageFromTimestamp(-5, now) === null, "age: negative ts -> null");
ok(ageFromTimestamp(Math.floor(now / 1000) + 100, now) === 0, "age: future clamps to 0");

// tierOf
ok(tierOf(0) === "new_agent", "tier: 0 days new");
ok(tierOf(29) === "new_agent", "tier: 29 new");
ok(tierOf(30) === "young_agent", "tier: 30 young");
ok(tierOf(179) === "young_agent", "tier: 179 young");
ok(tierOf(180) === "established_agent", "tier: 180 established");
ok(tierOf(-1) === "scan_unavailable", "tier: negative -> scan_unavailable");
ok(tierOf(NaN) === "scan_unavailable", "tier: NaN -> scan_unavailable");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
