import { AgentNav, AgentFooter } from "@/components/AgentChrome";
import { Link } from "react-router-dom";
import { CheckCircle, DollarSign, ArrowLeft, CreditCard, ShieldCheck, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import SEOHead from "@/components/SEOHead";
import EmailCapture from "@/components/EmailCapture";
import seo from "@/data/x402-seo.json";

// /pricing = 3-tier pricing ladder (approved 31 Dec 2026, t4206s25396).
// Tier 1: Free preview + pay-per-call (Flagship 10 front and center, x402 USDC + Stripe MPP card).
// Tier 2: $29/month Agent Compliance Pack paid by card (Stripe Checkout -> sipi_ API key).
// Tier 3: $499-$1,500 Done-For-You Agent / MCP Sprint.
// Retired offers ($99 seller audit, cold-outreach audits) are never shown.

const FLAGSHIP_10 = [
  {
    slug: "vendor-legal-audit",
    name: "Vendor Legal & ToS Risk Audit",
    price: "$0.50",
    source: "Live Terms, Privacy & DPA pages",
    summary: "Audit a vendor's public Terms, Privacy Policy, and DPA clauses before signing.",
  },
  {
    slug: "x402-readiness-verdict",
    name: "x402 Readiness Verdict",
    price: "$0.25",
    source: "Live 402 payment wall probe",
    summary: "Conformance and payment-readiness verdict on any x402 seller endpoint.",
  },
  {
    slug: "lookalike-domain-scan",
    name: "Lookalike Domain Scan",
    price: "$0.25",
    source: "Live DNS & RDAP",
    summary: "Find registered typosquat and impersonation domains targeting a brand.",
  },
  {
    slug: "uk-officers-psc",
    name: "UK Officers & PSC Lookup",
    price: "$0.15",
    source: "UK Companies House API",
    summary: "Directors, secretaries, and persons with significant control for any UK company.",
  },
  {
    slug: "sanctions-screen",
    name: "OFAC Sanctions Screen",
    price: "$0.10",
    source: "U.S. Treasury OFAC SDN & Consolidated",
    summary: "Screen a person, company, vessel, or aircraft name against OFAC sanctions lists.",
  },
  {
    slug: "fatca-giin-check",
    name: "FATCA GIIN Verification",
    price: "$0.10",
    source: "IRS FFI list",
    summary: "Validate a counterparty FATCA GIIN against the live IRS FFI list.",
  },
  {
    slug: "store-policy",
    name: "Shopify Store Policy Card",
    price: "$0.10",
    source: "Live Shopify Storefront policies",
    summary: "Extract refund, shipping, warranty, and privacy terms before agent checkout.",
  },
  {
    slug: "token-safety",
    name: "Base ERC-20 Token Safety",
    price: "$0.10",
    source: "Live Base JSON-RPC & Sourcify",
    summary: "On-chain pre-trade check for Base ERC-20 tokens: proxy, privileges, and pools.",
  },
  {
    slug: "vat-check",
    name: "EU VAT Check (VIES)",
    price: "$0.05",
    source: "European Commission VIES",
    summary: "Verify an EU VAT number and registered business details before invoicing.",
  },
  {
    slug: "domain-trust",
    name: "Domain Trust Check",
    price: "$0.05",
    source: "Live RDAP & DNS",
    summary: "Check domain age, registrar, and DNS/email trust signals before trusting a vendor.",
  },
];

const Pricing = () => {
  const title = "Pricing: Pay-Per-Call APIs, $29/mo Compliance Pack & Agent Sprint | Sipiteno";
  const canonicalUrl = "https://sipiteno.com/pricing";
  const description = `Three ways to buy Sipiteno live-data and compliance APIs: free preview plus pay-per-call (Flagship 10 at $0.05-$0.50 via x402 USDC or Stripe MPP card), $29/month Agent Compliance Pack by card, or a $499-$1,500 done-for-you Agent/MCP Sprint.`;

  return (
    <>
      <SEOHead
        title={title}
        description={description}
        url={canonicalUrl}
        breadcrumbs={[
          { name: "Home", url: "https://sipiteno.com/" },
          { name: "Pricing", url: canonicalUrl },
        ]}
      />

      <div className="min-h-screen bg-background">
        <AgentNav />

        <main id="main" className="pt-24 pb-16">
          <section className="container mx-auto px-6 mb-16">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-muted-foreground hover:text-primary mb-8 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Home
            </Link>

            <div className="max-w-4xl mx-auto text-center mb-14">
              <div className="inline-flex items-center gap-2 mb-6 px-4 py-2 rounded-full bg-primary/10 border border-primary/20">
                <DollarSign className="w-5 h-5 text-primary" />
                <span className="text-primary font-semibold text-sm">Simple 3-tier pricing</span>
              </div>

              <h1 className="text-4xl md:text-5xl font-bold text-foreground mb-6 leading-tight">
                Live-data APIs for agents. Start free, pay only for what you use.
              </h1>

              <p className="text-xl text-muted-foreground max-w-3xl mx-auto leading-relaxed">
                Every endpoint includes a free preview. Pay per call with x402 USDC or Stripe MPP card,
                subscribe to the $29/month Compliance Pack by card, or book a done-for-you Agent/MCP Sprint.
              </p>
            </div>

            {/* 3 Clear Tiers */}
            <div className="grid md:grid-cols-3 gap-6 max-w-6xl mx-auto mb-16">
              {/* Tier 1: Free Preview + Pay-Per-Call */}
              <Card className="border-2 border-border flex flex-col">
                <CardHeader>
                  <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary mb-2">
                    <DollarSign className="w-4 h-4" />
                    Tier 1 · Pay per call
                  </div>
                  <CardTitle className="text-2xl">Free Preview + Pay-Per-Call</CardTitle>
                  <div className="mt-4">
                    <span className="text-3xl font-bold text-foreground">$0.05 – $0.50</span>
                    <span className="text-sm text-muted-foreground"> / Flagship 10 call</span>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col flex-1 justify-between gap-6">
                  <ul className="space-y-3 text-sm text-muted-foreground">
                    <li className="flex items-start gap-2">
                      <CheckCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span>Free preview on every endpoint: no account, wallet, or API key required.</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span>Flagship 10 live-data and compliance APIs accept x402 USDC on Base and Stripe MPP card payments ($0.50 Stripe card minimum).</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span>Fail-closed billing: failed or unreachable upstream checks never charge you.</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span>Full catalog of {seo.count} live x402 endpoints ({seo.minPrice} to {seo.maxPrice}/call) stays available.</span>
                    </li>
                  </ul>
                  <div className="flex flex-col gap-2">
                    <Button asChild variant="outline">
                      <a href="#flagship-10">Explore Flagship 10</a>
                    </Button>
                    <a
                      href="/x402-tools"
                      className="text-center text-sm text-primary underline underline-offset-4"
                    >
                      Browse all {seo.count} endpoints
                    </a>
                  </div>
                </CardContent>
              </Card>

              {/* Tier 2: $29/mo Agent Compliance Pack */}
              <Card className="border-2 border-primary shadow-xl shadow-primary/10 flex flex-col">
                <CardHeader>
                  <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary mb-2">
                    <ShieldCheck className="w-4 h-4" />
                    Tier 2 · Card subscription
                  </div>
                  <CardTitle className="text-2xl">Agent Compliance Pack</CardTitle>
                  <div className="mt-4">
                    <span className="text-3xl font-bold text-foreground">$29</span>
                    <span className="text-sm text-muted-foreground"> / month</span>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col flex-1 justify-between gap-6">
                  <ul className="space-y-3 text-sm text-muted-foreground">
                    <li className="flex items-start gap-2">
                      <CheckCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span>Pay by credit or debit card via Stripe Checkout: no crypto wallet needed.</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span>2,500 requests per month across 10 compliance endpoints (OFAC sanctions, EU VIES VAT, vendor legal audit, domain trust, EORI, FATCA GIIN, IBAN, package guard, prompt-injection screen, security.txt).</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span>Instant <code className="text-xs">sipi_</code> API key issued after checkout; cancel any time.</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span>No quota consumed on upstream errors.</span>
                    </li>
                  </ul>
                  <div className="flex flex-col gap-2">
                    <Button asChild>
                      <a href="/api/billing/checkout?plan=starter">
                        <CreditCard className="w-4 h-4 mr-2" />
                        Subscribe by card: $29/mo
                      </a>
                    </Button>
                    <Link
                      to="/compliance-pack"
                      className="text-center text-sm text-primary underline underline-offset-4"
                    >
                      See all 10 included endpoints
                    </Link>
                  </div>
                </CardContent>
              </Card>

              {/* Tier 3: $499-$1,500 Done-For-You Agent / MCP Sprint */}
              <Card className="border-2 border-border flex flex-col">
                <CardHeader>
                  <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary mb-2">
                    <Wrench className="w-4 h-4" />
                    Tier 3 · Done-for-you
                  </div>
                  <CardTitle className="text-2xl">Agent / MCP Sprint</CardTitle>
                  <div className="mt-4">
                    <span className="text-3xl font-bold text-foreground">$499 – $1,500</span>
                    <span className="text-sm text-muted-foreground"> one-time</span>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col flex-1 justify-between gap-6">
                  <ul className="space-y-3 text-sm text-muted-foreground">
                    <li className="flex items-start gap-2">
                      <CheckCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span><strong>Agent Launch ($499):</strong> configure your merchant store so shopping and payment agents can discover, quote, and pay.</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span><strong>Agent-Ready Checkout &amp; MCP Sprint ($1,500):</strong> 7-business-day implementation for Shopify stores or B2B APIs.</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span><strong>$0 upfront on the $1,500 Sprint:</strong> you pay only after every agreed check passes live on production.</span>
                    </li>
                  </ul>
                  <div className="flex flex-col gap-2">
                    <Button asChild>
                      <a href="/sprint">Apply for $1,500 Sprint ($0 upfront)</a>
                    </Button>
                    <a
                      href="https://buy.stripe.com/3cI4gy0WvdVKbAG07u0x220"
                      className="text-center text-sm text-primary underline underline-offset-4"
                    >
                      Or book Agent Launch: $499
                    </a>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Flagship 10 Front and Center */}
            <div id="flagship-10" className="max-w-6xl mx-auto mb-16">
              <div className="text-center mb-8">
                <h2 className="text-3xl font-bold text-foreground mb-3">
                  Flagship 10 live-data &amp; compliance endpoints
                </h2>
                <p className="text-muted-foreground max-w-2xl mx-auto">
                  Each endpoint queries live external registries, DNS/RDAP, on-chain state, or public legal pages.
                  Pay per call via x402 USDC on Base or Stripe MPP card ($0.50 Stripe card minimum).
                </p>
              </div>

              <div className="grid md:grid-cols-2 gap-4">
                {FLAGSHIP_10.map((item) => (
                  <Card key={item.slug} className="border border-border">
                    <CardContent className="p-5 flex items-start justify-between gap-4">
                      <div className="space-y-1">
                        <a
                          href={`/x402-tools/${item.slug}`}
                          className="font-semibold text-foreground hover:text-primary underline-offset-4 hover:underline"
                        >
                          {item.name}
                        </a>
                        <p className="text-sm text-muted-foreground">{item.summary}</p>
                        <p className="text-xs text-muted-foreground">Source: {item.source}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-lg font-bold text-foreground">{item.price}</div>
                        <div className="text-xs text-muted-foreground">per call</div>
                        <a
                          href={`/x402-tools/${item.slug}`}
                          className="text-xs text-primary underline underline-offset-4"
                        >
                          Free preview
                        </a>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>

            <div className="max-w-xl mx-auto mb-12">
              <EmailCapture source="pricing" />
            </div>
          </section>

          <section className="container mx-auto px-6 text-center">
            <div className="bg-gradient-to-br from-primary/10 to-secondary/10 rounded-2xl p-8 md:p-12 max-w-4xl mx-auto">
              <h2 className="text-3xl font-bold text-foreground mb-4">Need another endpoint?</h2>
              <p className="text-lg text-muted-foreground mb-8 max-w-2xl mx-auto">
                All {seo.count} x402 endpoints remain live with free previews and per-call USDC pricing.
              </p>
              <Button size="lg" className="bg-primary text-primary-foreground hover:bg-primary/90" asChild>
                <a href="/x402-tools">See all {seo.count} endpoints</a>
              </Button>
            </div>
          </section>
        </main>

        <AgentFooter />
      </div>
    </>
  );
};

export default Pricing;
