#!/usr/bin/env node
const res = await fetch("https://sipiteno.com/api/mcp-x402", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
});
const j = await res.json();
const names = (j.result?.tools || []).map((t) => t.name);
console.log("mcp tools:", names.length);
console.log("last 6:", names.slice(-6).join(", "));
const hit = names.filter((n) => /figma|headless|realtime|image_cdn|search_api/.test(n));
console.log("wave29 hits:", hit.join(", ") || "NONE");
