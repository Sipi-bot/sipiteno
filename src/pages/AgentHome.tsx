import { AgentNav, AgentFooter } from "@/components/AgentChrome";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import SEOHead from "@/components/SEOHead";
import { Button } from "@/components/ui/button";
import AllAccessCard from "@/components/AllAccessCard";
import ChecklistCapture from "@/components/ChecklistCapture";
import EmailCapture from "@/components/EmailCapture";
import seo from "@/data/x402-seo.json";

// Homepage = the x402 agent tools (SEO fixes 16 Dec 2026, approved by Maryan 16 Dec 22:08).
// Title, H1 and meta all describe the same offer. Count and price range come from the paid
// tool registry via scripts/gen-seo-data.mjs (src/data/x402-seo.json).
// The Monday Dial Sheet moved to /monday-dial-sheet unchanged.

export const HOME_TITLE = `${seo.count} x402 tools for AI agents on Base: pay per call in USDC | Sipiteno`;
export const HOME_H1 = `${seo.count} x402 tools for AI agents on Base`;
export const HOME_DESC = `${seo.count} machine-payable tools your AI agent calls without an API key: pre-checks before it pays or signs, SaaS unit economics, crypto and data lookups. From ${seo.minPrice} to ${seo.maxPrice} per call in USDC on Base via x402, free preview on every tool. MCP server: com.sipiteno/agent-prechecks.`;

const FEATURED = [
  "preflight",
  "package-guard",
  "vat-check",
  "iban-check",
  "sanctions-screen",
  "tx-guard",
  "token-safety",
  "sign-or-stop",
  "domain-trust",
  "email-check",
  "fx-rate",
  "source-search",
];

const featured = FEATURED.map((s) => seo.tools.find((t) => t.slug === s)).filter(Boolean) as typeof seo.tools;

export default function AgentHome() {
  return (
    <div id="top" className="min-h-screen bg-background text-foreground">
      <SEOHead title={HOME_TITLE} description={HOME_DESC} url="https://sipiteno.com/" />
      <AgentNav />

      <main id="main" className="pt-16">
        {/* HERO */}
        <section className="bg-primary text-primary-foreground">
          <div className="container mx-auto px-4 md:px-6 py-16 md:py-24">
            <p className="text-sm md:text-base uppercase tracking-wide opacity-80">
              Pay-per-call APIs for AI agents, USDC on Base via x402
            </p>
            <h1 className="mt-4 text-3xl md:text-5xl font-bold leading-tight max-w-3xl">{HOME_H1}</h1>
            <p className="mt-6 text-base md:text-lg max-w-2xl opacity-90">
              Pre-checks an agent runs before it pays, signs or sends, plus SaaS unit economics, crypto and data lookups.
              No API key and no account. Each tool has a free preview; the paid call costs {seo.minPrice} to {seo.maxPrice} in USDC.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row gap-4">
              <Button size="lg" className="bg-white text-primary hover:bg-white/90 font-semibold whitespace-normal h-auto py-3" asChild>
                <a href="/x402-tools" className="inline-flex items-center gap-2">
                  Browse all {seo.count} tools
                  <ArrowRight className="h-4 w-4" />
                </a>
              </Button>
              <Button size="lg" variant="outline" className="bg-transparent border-white text-white hover:bg-white/10 hover:text-white" asChild>
                <a href="/pricing">See prices per call</a>
              </Button>
              <Button size="lg" variant="outline" className="bg-transparent border-white text-white hover:bg-white/10 hover:text-white" asChild>
                <a href="/compliance-pack">Compliance Pack $29/mo</a>
              </Button>
              <Button size="lg" variant="outline" className="bg-transparent border-white text-white hover:bg-white/10 hover:text-white" asChild>
                <a href="/sprint">Free audit, then $1,500 sprint</a>
              </Button>
            </div>
            <ul className="mt-8 space-y-2 text-sm md:text-base">
              {[
                "Free preview on every tool before you pay",
                `Pay per call, ${seo.minPrice} to ${seo.maxPrice} in USDC on Base`,
                "Pay-per-call needs no API key. Compliance Pack is $29/month.",
              ].map((b) => (
                <li key={b} className="flex items-start gap-2">
                  <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
            <EmailCapture source="home-hero" tone="hero" heading="Leave a work email for offer notes" />
          </div>
        </section>

        <section className="py-12">
          <div className="container mx-auto px-4 md:px-6 max-w-3xl">
            <ChecklistCapture />
          </div>
        </section>

        <section className="py-16 md:py-20">
          <div className="container mx-auto px-4 md:px-6 max-w-3xl">
            <h2 className="text-2xl md:text-3xl font-bold">Find why agents do not pay you</h2>
            <p className="mt-4 text-muted-foreground">
              Free sample first. Paste one paid endpoint into 402 Preflight and get a 0 to 100 score with your top 3 leaks. <a href="https://buy.stripe.com/5kQ9ASeNlg3S7kq5rO0x21L" className="text-primary underline underline-offset-4">Fix Pack $29</a>, then Seller Fix Sprint $149 credited toward the Organic Payer Audit within 14 days. Organic Payer Audit $750 for funded x402 teams:
              labelled payer recount, discovery and 402 leaks, fix list in buyer order, re-probe after fixes.
              No material gap found, no charge. We do not promise traffic or revenue.
            </p>
            <div className="mt-6 flex flex-col sm:flex-row gap-4">
              <Button size="lg" asChild><a href="/preflight">Run my free check</a></Button>
              <Button size="lg" variant="outline" asChild><a href="https://buy.stripe.com/8x2dR8cFdeZOeMS2fC0x22c">Seller Fix Sprint $149</a></Button>
              <Button size="lg" variant="outline" asChild><a href="/audit">Organic Payer Audit $750</a></Button>
              <Button size="lg" variant="outline" asChild><a href="/merchants">Merchant UCP Audit $149</a></Button>
            </div>
          </div>
        </section>

        {/* FEATURED TOOLS */}
        <section className="py-16 md:py-20">
          <div className="container mx-auto px-4 md:px-6">
            <h2 className="text-2xl md:text-3xl font-bold">Tools agents call before they act</h2>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {featured.map((t) => (
                <a
                  key={t.slug}
                  href={`/x402-tools/${t.page}`}
                  className="block border rounded-lg p-4 bg-background hover:border-primary/40 transition-colors"
                >
                  <span className="font-medium">{t.name}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{t.price} per call</span>
                </a>
              ))}
              <a href="/agent-payee-checks" className="block border rounded-lg p-4 bg-background hover:border-primary/40 transition-colors">
                <div className="font-semibold">Agent payee checks</div>
                <div className="text-sm text-muted-foreground">Verify who an agent is paying before funds move.</div>
              </a>
              <a href="/payee-card" className="block border rounded-lg p-4 bg-background hover:border-primary/40 transition-colors">
                <div className="font-semibold">Payee Card (free)</div>
                <div className="text-sm text-muted-foreground">Paste x402 payments to see which suppliers have no legal name, copy a request, or generate a payee.json card.</div>
              </a>
            </div>
            <p className="mt-6">
              <a href="/x402-tools" className="text-primary underline underline-offset-4">
                All {seo.count} x402 tools
              </a>
            </p>
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section className="py-16 md:py-20 bg-muted">
          <div className="container mx-auto px-4 md:px-6">
            <h2 className="text-2xl md:text-3xl font-bold">How an agent pays</h2>
            <ol className="mt-6 max-w-2xl space-y-3 list-decimal pl-5">
              <li>Call the free preview to see the answer format. The preview is not charged.</li>
              <li>Call the paid endpoint. It answers HTTP 402 with the price and payment details.</li>
              <li>Pay in USDC on Base with the x402 protocol and repeat the call to get the full JSON answer.</li>
            </ol>
            <p className="mt-6 max-w-2xl text-muted-foreground">
              Agents that speak MCP can use the same tools through the MCP server com.sipiteno/agent-prechecks.
              Machine-readable lists: <a href="/.well-known/x402" className="underline underline-offset-4">/.well-known/x402</a>,{" "}
              <a href="/openapi.json" className="underline underline-offset-4">openapi.json</a>,{" "}
              <a href="/llms.txt" className="underline underline-offset-4">llms.txt</a>.
            </p>
          </div>
        </section>

        {/* PRICING */}
        <section id="pricing" className="py-16 md:py-20">
          <div className="container mx-auto px-4 md:px-6">
            <h2 className="text-2xl md:text-3xl font-bold">Pricing</h2>
            <p className="mt-4 max-w-2xl text-muted-foreground">
              Card plan for agents: the{" "}
              <Link to="/compliance-pack" className="text-primary underline underline-offset-4">
                Agent Compliance Pack
              </Link>
              {" "}($29/month, 2,500 requests, 10 compliance APIs). All-Access is the annual bundle.
            </p>
            <div className="mt-8 max-w-3xl">
              <AllAccessCard />
            </div>
          </div>
        </section>

        {/* OTHER OFFERS */}
        <section className="py-16 md:py-20 bg-muted">
          <div className="container mx-auto px-4 md:px-6">
            <h2 className="text-2xl md:text-3xl font-bold">Other Sipiteno offers</h2>
            <p className="mt-4 max-w-2xl text-muted-foreground">
              Card plan for agents: the{" "}
              <Link to="/compliance-pack" className="text-primary underline underline-offset-4">
                Agent Compliance Pack
              </Link>
              {" "}($29/month, 2,500 requests, 10 compliance APIs).
            </p>
            <p className="mt-4 max-w-2xl text-muted-foreground">
              Appointment-setting agencies: the{" "}
              <Link to="/monday-dial-sheet" className="text-primary underline underline-offset-4">
                Monday Dial Sheet
              </Link>{" "}
              and{" "}
              <Link to="/research-list" className="text-primary underline underline-offset-4">
                raw research rows
              </Link>
              .
            </p>
          </div>
        </section>
      </main>

      <div className="bg-primary text-white">
        <div className="container mx-auto px-4 md:px-6 pt-10 flex justify-center">
          <a href="https://whatagentsbuy.com/s/sipiteno.com?utm_source=card"><img src="https://whatagentsbuy.com/card/sipiteno.com.svg" alt="Independently checked by What Agents Buy: grade A" width="440" height="132" style={{ maxWidth: "100%", height: "auto" }} /></a>
        </div>
      </div>

      <AgentFooter />
    </div>
  );
}
