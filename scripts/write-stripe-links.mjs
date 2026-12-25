#!/usr/bin/env node
/**
 * Writes dist/stripe-links.js from env. Canonical names are VITE_STRIPE_LINK_*
 * because this is a Vite app. Also accepts NEXT_PUBLIC_STRIPE_LINK_* and
 * STRIPE_LINK_* so either naming works at build time.
 * Unset links stay empty; pages hide those CTAs.
 */
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const DIST = join(process.cwd(), "dist");
if (!existsSync(DIST)) mkdirSync(DIST, { recursive: true });

function pick(...names) {
  for (const name of names) {
    const value = process.env[name];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function flag(...names) {
  const value = pick(...names).toLowerCase();
  return value === "1" || value === "true" || value === "yes" || value === "on";
}

const payload = {
  expressScan: pick("VITE_STRIPE_LINK_EXPRESS_SCAN", "NEXT_PUBLIC_STRIPE_LINK_EXPRESS_SCAN", "STRIPE_LINK_EXPRESS_SCAN"),
  fullAudit: pick("VITE_STRIPE_LINK_FULL_AUDIT", "NEXT_PUBLIC_STRIPE_LINK_FULL_AUDIT", "STRIPE_LINK_FULL_AUDIT"),
  visibilityWatch: pick("VITE_STRIPE_LINK_VISIBILITY_WATCH", "NEXT_PUBLIC_STRIPE_LINK_VISIBILITY_WATCH", "STRIPE_LINK_VISIBILITY_WATCH"),
  sellerWatch: pick("VITE_STRIPE_LINK_SELLER_WATCH", "NEXT_PUBLIC_STRIPE_LINK_SELLER_WATCH", "STRIPE_LINK_SELLER_WATCH"),
  sellerWatchMarketplace: pick(
    "VITE_STRIPE_LINK_SELLER_WATCH_MARKETPLACE",
    "NEXT_PUBLIC_STRIPE_LINK_SELLER_WATCH_MARKETPLACE",
    "STRIPE_LINK_SELLER_WATCH_MARKETPLACE",
  ),
  agencyReport: pick("VITE_STRIPE_LINK_AGENCY_REPORT", "NEXT_PUBLIC_STRIPE_LINK_AGENCY_REPORT", "STRIPE_LINK_AGENCY_REPORT"),
  agencyMonthly: pick("VITE_STRIPE_LINK_AGENCY_MONTHLY", "NEXT_PUBLIC_STRIPE_LINK_AGENCY_MONTHLY", "STRIPE_LINK_AGENCY_MONTHLY"),
  expressScanScarcity: flag("VITE_EXPRESS_SCAN_SCARCITY", "NEXT_PUBLIC_EXPRESS_SCAN_SCARCITY", "EXPRESS_SCAN_SCARCITY"),
  expressScanScarcityText: pick(
    "VITE_EXPRESS_SCAN_SCARCITY_TEXT",
    "NEXT_PUBLIC_EXPRESS_SCAN_SCARCITY_TEXT",
    "EXPRESS_SCAN_SCARCITY_TEXT",
  ),
};

const js = `window.SIPI_STRIPE = ${JSON.stringify(payload)};\n`;
writeFileSync(join(DIST, "stripe-links.js"), js);
console.log("wrote dist/stripe-links.js");
