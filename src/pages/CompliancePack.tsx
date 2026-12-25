import { AgentNav, AgentFooter } from "@/components/AgentChrome";
import { Link } from "react-router-dom";
import { CheckCircle, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import SEOHead from "@/components/SEOHead";
import AllAccessCard from "@/components/AllAccessCard";
import EmailCapture from "@/components/EmailCapture";

const ENDPOINTS = [
  { slug: "sanctions-screen", text: "OFAC SDN and Consolidated name screen" },
  { slug: "vat-check", text: "EU VAT number check against VIES" },
  { slug: "vendor-legal-audit", text: "Vendor Terms, Privacy, and DPA clause audit" },
  { slug: "iban-check", text: "IBAN and optional BIC format check" },
  { slug: "injection-screen", text: "Prompt-injection screen for untrusted text" },
  { slug: "package-guard", text: "npm / PyPI install risk check" },
  { slug: "eori-check", text: "EU EORI check against EOS" },
  { slug: "fatca-giin-check", text: "FATCA GIIN check against the IRS FFI list" },
  { slug: "security-txt-audit", text: "RFC 9116 security.txt audit" },
  { slug: "domain-trust", text: "Domain RDAP and DNS trust check" },
];

const CompliancePack = () => {
  const title = "Agent Compliance Pack: $29/month, 2,500 requests | Sipiteno";
  const canonicalUrl = "https://sipiteno.com/compliance-pack";
  const description =
    "Agent Compliance Pack: $29 per month, 2,500 requests across 10 compliance APIs. Pay by card with Stripe and receive a sipi_ API key.";

  return (
    <>
      <SEOHead
        title={title}
        description={description}
        url={canonicalUrl}
        breadcrumbs={[
          { name: "Home", url: "https://sipiteno.com/" },
          { name: "Compliance Pack", url: canonicalUrl },
        ]}
      />
      <div className="min-h-screen bg-background">
        <AgentNav />
        <main id="main" className="pt-24 pb-16">
          <section className="container mx-auto px-6">
            <Link to="/" className="inline-flex items-center gap-2 text-muted-foreground hover:text-primary mb-8 transition-colors">
              <ArrowLeft className="w-4 h-4" />
              Back to Home
            </Link>
            <div className="max-w-3xl mx-auto">
              <h1 className="text-4xl md:text-5xl font-bold text-foreground mb-6 leading-tight">
                Agent Compliance Pack
              </h1>
              <p className="text-xl text-muted-foreground mb-8 leading-relaxed">
                $29 per month. 2,500 requests shared across all 10 compliance endpoints.
                Pay by card through Stripe. After checkout you get a <code>sipi_</code> API key
                to send as <code>Authorization: Bearer</code>.
              </p>
              <Card className="border-2 border-primary shadow-xl shadow-primary/10 mb-10">
                <CardHeader>
                  <CardTitle className="text-xl">Starter card plan</CardTitle>
                  <p className="text-sm text-muted-foreground">Same checkout as /pricing Starter</p>
                  <div className="mt-4">
                    <span className="text-2xl sm:text-3xl font-bold text-foreground">$29</span>
                    <span className="text-sm text-muted-foreground ml-1">/ month</span>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  <ul className="space-y-2.5 text-sm text-muted-foreground">
                    <li className="flex items-start gap-2"><CheckCircle className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />2,500 requests per month across the 10 endpoints below</li>
                    <li className="flex items-start gap-2"><CheckCircle className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />Card payment via Stripe Checkout</li>
                    <li className="flex items-start gap-2"><CheckCircle className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />API key shown once on the success page</li>
                    <li className="flex items-start gap-2"><CheckCircle className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />x402 and MPP pay-per-call stay available without a key</li>
                  </ul>
                  <Button asChild>
                    <a href="/api/billing/checkout?plan=starter">Pay by card — $29/month</a>
                  </Button>
                </CardContent>
              </Card>
              <div className="mb-10">
                <AllAccessCard />
              </div>
              <div className="mb-10">
                <EmailCapture source="compliance-pack" />
              </div>
              <h2 className="text-2xl font-bold mb-4">The 10 endpoints</h2>
              <ul className="space-y-3 mb-10">
                {ENDPOINTS.map((e) => (
                  <li key={e.slug} className="flex items-start gap-2 text-muted-foreground">
                    <CheckCircle className="w-4 h-4 text-primary mt-1 flex-shrink-0" />
                    <span>
                      <code className="text-foreground">{e.slug}</code>
                      {" — "}
                      {e.text}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-sm text-muted-foreground mb-4">
                These checks return registry and page signals. They are not legal advice, not a bank
                confirmation, and OFAC screening does not include EU, UN, or UK lists.
              </p>
              <p>
                <Link className="underline underline-offset-4" to="/pricing">See all pricing</Link>
              </p>
            </div>
          </section>
        </main>
        <AgentFooter />
      </div>
    </>
  );
};

export default CompliancePack;
