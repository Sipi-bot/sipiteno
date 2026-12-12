#!/usr/bin/env node
// Prerender ERC-8004 agent passport pages into dist/erc8004/agent/<id>/index.html.
// Static pages: always served, crawlable, no dynamic-function routing involved.
// Seed list: our own registered agents; extend as more agents are added.
// Run AFTER vite build (part of npm run build chain).
import { mkdirSync, writeFileSync } from "node:fs";
import { renderPassport, ownerOf, intelFor, REGISTRIES } from "../api/erc8004/agent/[id].mjs";

const SEEDS = [
  { id: 1235480, chain: "base" },
];

for (const { id, chain } of SEEDS) {
  try {
    const owner = await ownerOf(chain, id);
    if (!owner) {
      console.log(`passport skip ${chain}/${id}: not registered`);
      continue;
    }
    const intel = await intelFor(chain, id);
    const html = renderPassport({ id, chainKey: chain, owner, intel });
    const dir = new URL(`../dist/erc8004/agent/${id}/`, import.meta.url);
    mkdirSync(dir, { recursive: true });
    writeFileSync(new URL("index.html", dir), html);
    console.log(`passport ok ${chain}/${id} (owner ${owner.slice(0, 10)}…, indexed: ${!!intel})`);
  } catch (e) {
    console.log(`passport FAIL ${chain}/${id}: ${e.message}`);
    process.exitCode = 1;
  }
}
