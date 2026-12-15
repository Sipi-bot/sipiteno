#!/usr/bin/env node
import fs from "fs";
const b = JSON.parse(fs.readFileSync("DISTRIBUTION-BACKLOG.json", "utf8"));
const w29 = ["x402-figma-seat-cost","x402-search-api-cost","x402-image-cdn-cost","x402-realtime-connections-cost","x402-headless-cms-cost"];
b.priority = [...new Set([...w29, ...(b.priority || [])])];
fs.writeFileSync("DISTRIBUTION-BACKLOG.json", JSON.stringify(b, null, 2) + "\n");
console.log("priority:", b.priority.length);
