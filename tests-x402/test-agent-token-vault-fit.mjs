// tests-x402/test-agent-token-vault-fit.mjs
import { agentTokenVaultFitTool } from "../api/_lib/x402tools/x402-agent-token-vault-fit.mjs";
const t = agentTokenVaultFitTool;
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL:", n); } };
ok("slug", t.slug === "x402-agent-token-vault-fit");
ok("priceAtomic", t.priceAtomic === 2000);
ok("desc", t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("example covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("raw labor 1850", res.raw_total_month_usd === 1850);
ok("vault total 1005", res.vault_total_month_usd === 1005);
ok("savings 845", res.savings_month_usd === 845);
ok("adopt_vault", res.verdict === "adopt_vault");
ok("keep_raw", t.run({ card_ops_minutes_month: 60, ops_usd_hour: 35, pci_audit_usd_month: 100, vault_fee_usd_month: 900, labor_savings_pct: 70, pci_savings_pct: 60 }).verdict === "keep_raw");
ok("trial_vault", t.run({ card_ops_minutes_month: 600, ops_usd_hour: 35, pci_audit_usd_month: 700, vault_fee_usd_month: 700, labor_savings_pct: 70, pci_savings_pct: 60 }).verdict === "trial_vault");
// boundary pairs at pci 500 (raw 850): fee 545 -> vault exactly 850 -> trial; fee 540 -> 845 -> adopt; fee 550 -> 855 -> trial
ok("boundary vault exactly equals raw is trial_vault", t.run({ card_ops_minutes_month: 600, ops_usd_hour: 35, pci_audit_usd_month: 500, vault_fee_usd_month: 545, labor_savings_pct: 70, pci_savings_pct: 60 }).verdict === "trial_vault");
ok("boundary vault just under is adopt_vault", t.run({ card_ops_minutes_month: 600, ops_usd_hour: 35, pci_audit_usd_month: 500, vault_fee_usd_month: 540, labor_savings_pct: 70, pci_savings_pct: 60 }).verdict === "adopt_vault");
// 2x boundary: raw 850 -> vault 1700 -> fee 1395 -> trial; fee 1400 -> 1705 -> keep_raw
ok("boundary vault exactly 2x raw is trial_vault", t.run({ card_ops_minutes_month: 600, ops_usd_hour: 35, pci_audit_usd_month: 500, vault_fee_usd_month: 1395, labor_savings_pct: 70, pci_savings_pct: 60 }).verdict === "trial_vault");
ok("boundary vault just over 2x is keep_raw", t.run({ card_ops_minutes_month: 600, ops_usd_hour: 35, pci_audit_usd_month: 500, vault_fee_usd_month: 1400, labor_savings_pct: 70, pci_savings_pct: 60 }).verdict === "keep_raw");
ok("zero volume trial_vault", t.run({ card_ops_minutes_month: 0, ops_usd_hour: 0, pci_audit_usd_month: 0, vault_fee_usd_month: 0, labor_savings_pct: 0, pci_savings_pct: 0 }).verdict === "trial_vault");
ok("100% savings", t.run({ card_ops_minutes_month: 600, ops_usd_hour: 35, pci_audit_usd_month: 1000, vault_fee_usd_month: 0, labor_savings_pct: 100, pci_savings_pct: 100 }).savings_month_usd === 1350);
ok("bad pct 101 rejected", t.validate({ card_ops_minutes_month: 1, ops_usd_hour: 1, pci_audit_usd_month: 1, vault_fee_usd_month: 1, labor_savings_pct: 101, pci_savings_pct: 1 }).ok === false);
ok("negative fee rejected", t.validate({ card_ops_minutes_month: 1, ops_usd_hour: 1, pci_audit_usd_month: 1, vault_fee_usd_month: -1, labor_savings_pct: 1, pci_savings_pct: 1 }).ok === false);
ok("run throws", (() => { try { t.run({}); return false; } catch { return true; } })());
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
