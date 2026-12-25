import { CheckCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ALL_ACCESS_CHECKOUT_PATH,
  ALL_ACCESS_ITEMS,
  ALL_ACCESS_PAYMENT_LINK,
  allAccessSaving,
  formatUsd,
} from "@/data/all-access-pricing.mjs";

export default function AllAccessCard() {
  const saving = allAccessSaving();
  return (
    <Card className="border-2 border-primary shadow-xl shadow-primary/10">
      <CardHeader>
        <CardTitle className="text-xl">All-Access, $490/year</CardTitle>
        <p className="text-sm text-muted-foreground">Annual bundle for compliance APIs and seller tools</p>
        <div className="mt-4">
          <span className="text-2xl sm:text-3xl font-bold text-foreground">$490</span>
          <span className="text-sm text-muted-foreground ml-1">/ year</span>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ul className="space-y-2.5 text-sm text-muted-foreground">
          {ALL_ACCESS_ITEMS.map((item) => (
            <li key={item.id} className="flex items-start gap-2">
              <CheckCircle className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
              <span>
                {item.name}
                {item.interval === "month" ? ` (${formatUsd(item.unit_usd)}/month)` : ` (${formatUsd(item.unit_usd)}${item.id === "paidbybots_launch_boost" ? " / 30 days" : " one-time"})`}
                {": "}
                {item.detail}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">
          Bought separately for a year the list price is {formatUsd(saving.listAnnualUsd)} ({formatUsd(saving.listMonthlyUsd)}/month).
          All-Access is {formatUsd(saving.bundleAnnualUsd)}/year ({formatUsd(saving.bundleMonthlyUsd)}/month).
          You save {formatUsd(saving.saveAnnualUsd)}/year ({formatUsd(saving.saveMonthlyUsd)}/month).
        </p>
        <Button asChild>
          <a href={ALL_ACCESS_CHECKOUT_PATH}>Pay by card — All-Access, $490/year</a>
        </Button>
        <a className="text-sm text-primary underline underline-offset-4" href={ALL_ACCESS_PAYMENT_LINK}>
          Or pay with the Stripe Payment Link
        </a>
      </CardContent>
    </Card>
  );
}
