export const ALL_ACCESS_BUNDLE_USD: number;
export const ALL_ACCESS_CHECKOUT_PATH: string;
export const ALL_ACCESS_PAYMENT_LINK: string;
export const ALL_ACCESS_ITEMS: Array<{
  id: string;
  name: string;
  unit_usd: number;
  interval: "month" | "one_time";
  months: number;
  detail: string;
}>;
export function allAccessSaving(): {
  listAnnualUsd: number;
  bundleAnnualUsd: number;
  saveAnnualUsd: number;
  listMonthlyUsd: number;
  bundleMonthlyUsd: number;
  saveMonthlyUsd: number;
};
export function formatUsd(n: number): string;
