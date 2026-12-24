#!/usr/bin/env node
import { preflight, summarizePreflight, SipitenoError } from "./index.js";

function usage(): never {
  console.error("Usage: sipiteno-preflight <url> [--preview] [--api-key KEY] [--referrer ID]");
  process.exit(2);
}

function argValue(args: string[], name: string): string | undefined {
  const idx = args.indexOf(name);
  if (idx === -1) return undefined;
  return args[idx + 1];
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const url = args.find((item) => !item.startsWith("--"));
  if (!url) usage();
  const apiKey = argValue(args, "--api-key") || process.env.SIPITENO_API_KEY;
  const referrer = argValue(args, "--referrer") || process.env.SIPITENO_REFERRER;
  const preview = args.includes("--preview") || !apiKey;
  try {
    const body = await preflight(url, { apiKey, referrer, preview });
    const summary = summarizePreflight(body);
    const label = summary.pass ? "PASS" : summary.verdict.toUpperCase();
    console.log(`${label}  score ${summary.score}/100  verdict=${summary.verdict}`);
    if (summary.leaks.length) {
      console.log("Top leaks:");
      for (const leak of summary.leaks) console.log(`- ${leak}`);
    } else {
      console.log("Top leaks: none");
    }
    process.exit(summary.pass ? 0 : 1);
  } catch (err) {
    if (err instanceof SipitenoError) {
      console.error(`FAIL  HTTP ${err.status}`);
      console.error(typeof err.body === "string" ? err.body : JSON.stringify(err.body));
      process.exit(1);
    }
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

await main();
