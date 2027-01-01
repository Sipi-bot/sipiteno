// Test-only adapter for legacy tests whose mocked payments use placeholder
// addresses and transaction hashes. The production verifier still checks a
// generated receipt fixture. Dedicated settlement tests do not import this.
import { register } from "node:module";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const self = fileURLToPath(import.meta.url);
if (process.env.SIPI_LEGACY_SETTLEMENT_PROOF === self) {
  register("./legacy-settlement-proof-loader.mjs", import.meta.url);
} else {
  const child = spawnSync(process.execPath, [
    ...process.execArgv,
    "--import=" + import.meta.url,
    ...process.argv.slice(1),
  ], {
    stdio: "inherit",
    env: { ...process.env, SIPI_LEGACY_SETTLEMENT_PROOF: self },
  });
  if (child.error) throw child.error;
  process.exit(child.status ?? 1);
}
