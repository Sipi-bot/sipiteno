import { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Phone,
  FileSpreadsheet,
  Flame,
  MessageSquare,
} from "lucide-react";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import SEOHead from "@/components/SEOHead";
import DialSheetOrderForm from "@/components/DialSheetOrderForm";
import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics";
import { STRIPE_RESEARCH_LIST_LINK, STRIPE_DIAL_SHEET_LINK, STRIPE_DIAL_SHEET_WEEKLY_LINK, stripeCheckoutUrl } from "@/lib/utm";
import { SAMPLE_ROWS } from "@/data/dialSheetSample";

export const DIAL_SHEET_FAQS = [
  {
    q: "Lists are cheap. Why pay $97?",
    a: "Raw rows are cheap. A reason to call isn't. Every row here has a trigger, the page that proves it and an opener written for it.",
  },
  {
    q: "Where does the data come from?",
    a: "Public pages only: state license registers, the business's own website and public job posts. Phone numbers come from the business's own site or listing.",
  },
  {
    q: "Which trades and cities?",
    a: "HVAC, plumbing, roofing and electrical in US metros. Tell me yours in the form. If I can't build it from public registers and websites, I'll tell you before you pay anything.",
  },
  {
    q: "How fast?",
    a: "5 free rows within 24 hours of your request. Paid sheets land Monday morning, US time.",
  },
  {
    q: "What counts as a bad row?",
    a: "A dead number, a closed business or the wrong trade. Each one is replaced with two new rows within 24 hours.",
  },
  {
    q: "Can my competitor buy the same sheet?",
    a: "Not in the same week. One agency per trade per metro per week.",
  },
];

const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: DIAL_SHEET_FAQS.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
};

const trackCta = (cta_id: string, position: string) =>
  trackEvent("cta_clicked", { cta_id, position });

export default function DialSheet() {
  const [rawRowsUrl, setRawRowsUrl] = useState<string>(STRIPE_RESEARCH_LIST_LINK);
  const [sheetUrl, setSheetUrl] = useState<string>(STRIPE_DIAL_SHEET_LINK);
  const [weeklyUrl, setWeeklyUrl] = useState<string>(STRIPE_DIAL_SHEET_WEEKLY_LINK);

  useEffect(() => {
    trackEvent("dial_sheet_view", { path: window.location.pathname });
    setRawRowsUrl(stripeCheckoutUrl(STRIPE_RESEARCH_LIST_LINK, "dial_sheet_downsell_raw_50"));
    setSheetUrl(stripeCheckoutUrl(STRIPE_DIAL_SHEET_LINK, "dial_sheet_97"));
    setWeeklyUrl(stripeCheckoutUrl(STRIPE_DIAL_SHEET_WEEKLY_LINK, "dial_sheet_297_monthly"));
  }, []);

  const sampleRows = SAMPLE_ROWS.slice(0, 5);

  return (
    <div id="top" className="min-h-screen bg-background text-foreground">
      <SEOHead
        title="x402 pre-checks for AI agents: tx, token, sanctions, IBAN | Sipiteno"
        description="15 pay-per-call checks an agent runs before it pays or signs: tx guard ($0.01), token safety ($0.02), OFAC name screen ($0.005), IBAN check ($0.003) and more. USDC on Base via x402, no API key. MCP at sipiteno.com/mcp."
        url="https://sipiteno.com/"
        schemas={[faqSchema]}
      />
      <Navigation />

      <main className="pt-16">
        {/* HERO */}
        <section className="bg-primary text-primary-foreground">
          <div className="container mx-auto px-4 md:px-6 py-16 md:py-24">
            <p className="text-sm md:text-base uppercase tracking-wide opacity-80">
              For appointment-setting agencies and call centres that book meetings with US HVAC, plumbing and roofing owners
            </p>
            <h1 className="mt-4 text-3xl md:text-5xl font-bold leading-tight max-w-3xl">
              50 trade businesses in your metro with a reason to say yes. On your setters' desks Monday morning.
            </h1>
            <p className="mt-6 text-base md:text-lg max-w-2xl opacity-90">
              Every row has the trigger I found, the public page that proves it, the license holder's name, a phone number and an opening line. One trade, one metro, one agency per week.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row gap-4">
              <Button size="lg" className="bg-white text-primary hover:bg-white/90 font-semibold whitespace-normal h-auto py-3" asChild>
                <a
                  href="#order"
                  onClick={() => trackCta("hero_free_rows", "hero")}
                  className="inline-flex items-center gap-2"
                >
                  Get 5 free rows for your trade and city
                  <ArrowRight className="h-4 w-4" />
                </a>
              </Button>
              <Button size="lg" variant="outline" className="bg-transparent border-white text-white hover:bg-white/10 hover:text-white" asChild>
                <a
                  href="#sample"
                  onClick={() => trackCta("hero_see_sample", "hero")}
                >
                  See a real sample
                </a>
              </Button>
            </div>
            <ul className="mt-8 space-y-2 text-sm md:text-base">
              {[
                "5 free rows first, no card needed",
                "Bad rows replaced 2-for-1 within 24 hours",
                "$97 a sheet, or $297 a month for a new one every Monday",
              ].map((b) => (
                <li key={b} className="flex items-start gap-2">
                  <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* PROBLEM */}
        <section className="py-16 md:py-20">
          <div className="container mx-auto px-4 md:px-6">
            <h2 className="text-2xl md:text-3xl font-bold">Raw lists waste your setters' Monday</h2>
            <p className="mt-4 max-w-2xl text-muted-foreground">
              A row with only a name and a phone number gives a setter nothing to say. Your setters burn the morning on businesses that have no reason to take the call, and you're paid per booked appointment, not per dial.
            </p>
            <p className="mt-4 max-w-2xl text-muted-foreground">
              Raw Google Maps rows sell for cents. What's scarce is the reason to call.
            </p>
          </div>
        </section>

        {/* SAMPLE */}
        <section id="sample" className="py-16 md:py-20 bg-muted">
          <div className="container mx-auto px-4 md:px-6">
            <h2 className="text-2xl md:text-3xl font-bold">
              A real sample: Houston HVAC, built 29 November 2026
            </h2>
            <p className="mt-4 max-w-2xl text-muted-foreground">
              These 5 rows come from a 50-row internal sheet I built from public pages only: the Texas TDLR license register and each company's own website. Names are hidden here; you get them in your sheet.
            </p>

            {/* Mobile: stacked cards */}
            <div className="md:hidden mt-8 space-y-4">
              {sampleRows.map((row, i) => (
                <div key={i} className="border rounded-lg p-4 bg-background">
                  <div className="flex items-center gap-2">
                    {row.callFirst && (
                      <span className="inline-flex items-center gap-1 text-sm font-medium">
                        <Flame className="h-4 w-4" /> Call first
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-sm">
                    <span className="font-medium">Trigger:</span> {row.trigger}
                  </p>
                  <p className="mt-1 text-sm">
                    <span className="font-medium">Proof:</span> {row.proof}
                  </p>
                  <p className="mt-1 text-sm">
                    <span className="font-medium">License holder:</span> {row.licenseHolder}
                  </p>
                  <p className="mt-1 text-sm">
                    <span className="font-medium">Phone:</span> {row.phone}
                  </p>
                  <p className="mt-1 text-sm">
                    <span className="font-medium">Opener:</span> {row.opener}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {row.trade} - {row.area}
                  </p>
                </div>
              ))}
            </div>

            {/* Desktop: table */}
            <div className="hidden md:block mt-8 overflow-x-auto">
              <table className="min-w-[720px] w-full border rounded-lg bg-background text-sm">
                <thead>
                  <tr className="border-b text-left">
                    <th className="p-3">Trigger</th>
                    <th className="p-3">Proof</th>
                    <th className="p-3">License holder</th>
                    <th className="p-3">Phone</th>
                    <th className="p-3">Opener</th>
                    <th className="p-3">Call first</th>
                  </tr>
                </thead>
                <tbody>
                  {sampleRows.map((row, i) => (
                    <tr key={i} className="border-b last:border-b-0 align-top">
                      <td className="p-3">{row.trigger}</td>
                      <td className="p-3">{row.proof}</td>
                      <td className="p-3">{row.licenseHolder}</td>
                      <td className="p-3">{row.phone}</td>
                      <td className="p-3">{row.opener}</td>
                      <td className="p-3">
                        {row.callFirst && (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap">
                            <Flame className="h-4 w-4" /> Call first
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="mt-4 text-sm text-muted-foreground">
              Proof = the public page where you can check the trigger yourself.
            </p>
          </div>
        </section>

        {/* STACK */}
        <section id="stack" className="py-16 md:py-20">
          <div className="container mx-auto px-4 md:px-6">
            <h2 className="text-2xl md:text-3xl font-bold">What you get every Monday</h2>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  icon: FileSpreadsheet,
                  title: "The 50-row Dial Sheet",
                  line: "One trade, one metro, owner-run businesses only, each with a live trigger and the proof URL.",
                  tag: "Core",
                },
                {
                  icon: MessageSquare,
                  title: "An opener for every row",
                  line: "One line tied to that business's trigger, so the first 10 seconds aren't a guess.",
                  tag: "Included",
                },
                {
                  icon: Flame,
                  title: "5 rows flagged 'call first'",
                  line: "The strongest triggers go to the top.",
                  tag: "Bonus",
                },
                {
                  icon: Phone,
                  title: "Trade opener + 5-objection sheet",
                  line: "A 30-second opener and answers to the five objections owners use most in that trade.",
                  tag: "Bonus",
                },
                {
                  icon: FileSpreadsheet,
                  title: "CRM-ready CSV",
                  line: "Columns ready for GoHighLevel or HubSpot import.",
                  tag: "Bonus",
                },
                {
                  icon: Clock,
                  title: "Next week drops what you've dialled",
                  line: "Tell me which rows you called; next Monday's sheet won't repeat them.",
                  tag: "Monthly plan",
                },
              ].map((card) => (
                <div key={card.title} className="border rounded-lg p-5 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <card.icon className="h-6 w-6 shrink-0" />
                    <span className="text-xs uppercase tracking-wide border rounded-full px-2 py-0.5 whitespace-nowrap bg-muted text-muted-foreground">
                      {card.tag}
                    </span>
                  </div>
                  <h3 className="mt-3 font-semibold">{card.title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{card.line}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* GUARANTEE */}
        <section id="guarantee" className="py-16 md:py-20 bg-muted">
          <div className="container mx-auto px-4 md:px-6">
            <ShieldCheck className="h-10 w-10" />
            <h2 className="mt-4 text-2xl md:text-3xl font-bold">
              The guarantee
            </h2>
            <ul className="mt-6 max-w-2xl space-y-3">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
                <span>Dead number, closed business or wrong trade: I replace it 2-for-1 within 24 hours.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
                <span>Zero meetings booked from the sheet in 14 days: your next sheet is free.</span>
              </li>
            </ul>
            <p className="mt-8 max-w-2xl font-bold">
              One agency per trade per metro per week. If Houston HVAC is taken this week, I'll tell you before you order.
            </p>
          </div>
        </section>

        {/* PRICING */}
        <section id="pricing" className="py-16 md:py-20">
          <div className="container mx-auto px-4 md:px-6">
            <h2 className="text-2xl md:text-3xl font-bold">Price</h2>
            <p className="mt-4 max-w-2xl text-muted-foreground">
              If one booked meeting is worth more than $97 to your agency, the sheet pays for itself with the first one. That's under $2 a row, with the research and the opener already done.
            </p>

            <div className="mt-8 grid gap-6 md:grid-cols-2 max-w-3xl">
              <div className="border rounded-lg p-6">
                <h3 className="font-semibold">One sheet</h3>
                <p className="mt-2 text-3xl font-bold">$97</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  50 rows, one trade, one metro, delivered Monday
                </p>
                <Button className="mt-6 w-full" asChild>
                  <a
                    href={sheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      trackCta("price_one_sheet", "pricing");
                      trackEvent("payment_link_click", { link: "stripe_dial_sheet_97", position: "pricing" });
                    }}
                  >
                    Buy one sheet — $97
                  </a>
                </Button>
              </div>

              <div className="border-2 border-primary rounded-lg p-6 relative">
                <span className="absolute -top-3 left-6 bg-primary text-primary-foreground text-xs uppercase tracking-wide rounded-full px-3 py-1">
                  Best value
                </span>
                <h3 className="font-semibold">Every Monday</h3>
                <p className="mt-2 text-3xl font-bold">$297/mo</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  A new 50-row sheet every Monday, no repeats, cancel anytime
                </p>
                <Button className="mt-6 w-full" asChild>
                  <a
                    href={weeklyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      trackCta("price_weekly", "pricing");
                      trackEvent("payment_link_click", { link: "stripe_dial_sheet_297", position: "pricing" });
                    }}
                  >
                    Start weekly — $297/mo
                  </a>
                </Button>
              </div>
            </div>

            <p className="mt-8 text-sm text-muted-foreground">
              Just want raw rows? 100 businesses in one niche and city, without triggers or openers, are $50.{" "}
              <a
                href={rawRowsUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackCta("downsell_raw_50", "pricing")}
                className="underline text-foreground"
              >
                Buy 100 raw rows — $50
              </a>
            </p>
          </div>
        </section>

        {/* ORDER */}
        <section id="order" className="py-16 md:py-20 bg-muted">
          <div className="container mx-auto px-4 md:px-6">
            <h2 className="text-2xl md:text-3xl font-bold">Get 5 free rows first</h2>
            <p className="mt-4 max-w-2xl text-muted-foreground">
              Tell me the trade and the metro. I'll send 5 rows with triggers and openers within 24 hours, then you decide.
            </p>
            <div className="mt-8 max-w-xl">
              <DialSheetOrderForm position="order" />
            </div>
            <p className="mt-4 text-sm text-muted-foreground">
              Prefer email?{" "}
              <a
                href="mailto:sales@sipiteno.com?subject=Dial%20Sheet"
                className="underline text-foreground"
              >
                sales@sipiteno.com
              </a>
            </p>
          </div>
        </section>

        {/* WHO */}
        <section className="py-16 md:py-20">
          <div className="container mx-auto px-4 md:px-6">
            <h2 className="text-2xl md:text-3xl font-bold">Who builds it</h2>
            <p className="mt-4 max-w-2xl text-muted-foreground">
              I'm Maryan Kondratyuk. I run Sipiteno, and every sheet is built from public pages only: state license registers and the businesses' own websites. No bought databases. Sipiteno Ltd is registered in Cyprus.
            </p>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="py-16 md:py-20 bg-muted">
          <div className="container mx-auto px-4 md:px-6">
            <h2 className="text-2xl md:text-3xl font-bold">FAQ</h2>
            <div className="mt-8 max-w-2xl divide-y">
              {DIAL_SHEET_FAQS.map((f) => (
                <div key={f.q} className="py-4">
                  <h3 className="font-semibold">{f.q}</h3>
                  <p className="mt-2 text-muted-foreground">{f.a}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
