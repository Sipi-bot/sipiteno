// Public x402 receiving address. Runtime and build both prefer SIPI_X402_PAY_TO_WALLET.
// Fallback is the self-custody address so a missing build env cannot republish the old payTo.
export const SELF_CUSTODY_PAY_TO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";

export function configuredPayTo(env = process.env) {
  const value = String((env && env.SIPI_X402_PAY_TO_WALLET) || "").trim();
  return value || SELF_CUSTODY_PAY_TO;
}
