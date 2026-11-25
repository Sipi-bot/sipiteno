import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, X } from "lucide-react";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import SEOHead from "@/components/SEOHead";
import SampleRequestForm from "@/components/SampleRequestForm";
import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics";
import { STRIPE_RESEARCH_LIST_LINK, STRIPE_RESEARCH_LIST_WEEKLY_LINK, stripeCheckoutUrl } from "@/lib/utm";

/**
 * /research-list — squeeze + order page for the $50 list.
 * Copy: /workspace/sipiteno-hero-20261122/COPY.md
 *
 * INCLUDE_ROW_FIELDS / INCLUDE_SAMPLE_SOP default to false until Maryan
 * confirms the field list and the sample-check process (not standing facts
 * in facts.md). Flip them only after that yes, then redeploy.
 */
const INCLUDE_ROW_FIELDS = false;
const INCLUDE_SAMPLE_SOP = false;

const PAGE_URL = "https://sipiteno.com/research-list";
const TITLE = "100 local businesses, $50 per 100 rows — 10 free rows first | Sipiteno";
const DESCRIPTION =
  "100 local businesses in the niche and city you pick, $50 per 100 rows. Pay by PayPal or by card via Stripe. Start with 10 free sample rows.";

const faqs = [
  {
    q: "Scraped lists are cheaper.",
    a: "They can be. This is for when you want 100 rows for one niche and one city, and 10 sample rows to check first.",
  },
  {
    q: "I don't have time to brief anyone.",
    a: "One line: niche + city.",
  },
  {
    q: "What if I pay and nothing arrives?",
    a: "Start with the free 10-row sample. You see 10 rows before you pay anything. The Stripe card link is prepaid checkout.",
  },
];

const offerSchema = {
  "@context": "https://schema.org",
  "@type": "Service",
  name: "Research list - 100 rows",
  description: DESCRIPTION,
  url: PAGE_URL,
  provider: { "@type": "Organization", name: "Sipiteno", url: "https://sipiteno.com/" },
  areaServed: { "@type": "Country", name: "United States" },
  offers: [
    {
      "@type": "Offer",
      name: "Research list - 100 rows",
      price: "50",
      priceCurrency: "USD",
      url: STRIPE_RESEARCH_LIST_LINK,
    },
    {
      "@type": "Offer",
      name: "Research list - weekly refresh",
      price: "150",
      priceCurrency: "USD",
      url: STRIPE_RESEARCH_LIST_WEEKLY_LINK,
    },
  ],
};

const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
};

const ResearchList = () => {
  const [stripeHref, setStripeHref] = useState(STRIPE_RESEARCH_LIST_LINK);
  const [weeklyHref, setWeeklyHref] = useState(STRIPE_RESEARCH_LIST_WEEKLY_LINK);

  useEffect(() => {
    trackEvent("research_list_view", { path: window.location.pathname });
  }, []);

  useEffect(() => {
    setStripeHref(stripeCheckoutUrl(STRIPE_RESEARCH_LIST_LINK, "research_list_buy"));
    setWeeklyHref(stripeCheckoutUrl(STRIPE_RESEARCH_LIST_WEEKLY_LINK, "research_list_weekly"));
  }, []);

  const weeklyButton = (position: string) => (
    <div className="flex flex-col sm:flex-row gap-3 items-center">
      <Button asChild size="lg">
        <a
          href={weeklyHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            trackEvent("cta_clicked", { cta_id: "subscribe_weekly_150", position });
            trackEvent("payment_link_click", { link: "stripe_weekly_150", position });
          }}
        >
          Subscribe — $150/mo
          <ArrowRight className="w-4 h-4 ml-2" aria-hidden="true" />
        </a>
      </Button>
      <div className="text-muted-foreground text-xs text-center sm:text-left">
        <p>100 fresh rows every week, $150/mo, cancel anytime.</p>
        <p>Same format as the $50 list: one trade and one US city per batch.</p>
        <p>You can change them each week.</p>
      </div>
    </div>
  );

  const stripeButton = (position: string) => (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
      <div className="flex flex-col sm:flex-row gap-3 items-center">
      <Button asChild variant="outline" size="lg">
        <a
          href={stripeHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            trackEvent("cta_clicked", { cta_id: "buy_100_rows", position });
            trackEvent("payment_link_click", { link: "stripe_50", position });
          }}
        >
          Buy now — $50 per 100 rows
          <ArrowRight className="w-4 h-4 ml-2" aria-hidden="true" />
        </a>
      </Button>
      <div className="text-muted-foreground text-xs text-center sm:text-left">
        <p>Card checkout via Stripe.</p>
        <p>Sold by Sipiteno Ltd, Larnaca, Cyprus.</p>
        <p>Up to 5 lists per order.</p>
      </div>
      </div>
      {weeklyButton(position)}
    </div>
  );

  return (
    <>
      <SEOHead
        title={TITLE}
        description={DESCRIPTION}
        url={PAGE_URL}
        breadcrumbs={[
          { name: "Home", url: "https://sipiteno.com/" },
          { name: "Research list", url: PAGE_URL },
        ]}
        schemas={[offerSchema, faqSchema]}
      />
      <div className="min-h-screen bg-background">
        <Navigation />
        <main id="main" className="pt-20 md:pt-24 pb-16">
          <section className="container mx-auto px-4 md:px-6">
            <div className="max-w-6xl mx-auto grid lg:grid-cols-2 gap-10 lg:gap-14 items-start">
              <header>
                <p className="text-primary font-semibold tracking-wide uppercase text-xs md:text-sm mb-4">
                  Research list for agencies and call centres
                </p>
                <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold mb-5 leading-tight">
                  100 local businesses for your setters. $50 per 100 rows. Check 10 free rows first.
                </h1>
                <p className="text-base md:text-xl text-muted-foreground mb-6 leading-relaxed">
                  100 local businesses in the niche and city you pick. $50 per 100 rows. Pay by PayPal or by card via Stripe. Start with 10 free sample rows.
                </p>
                <ul className="space-y-2 mb-6 text-sm md:text-base">
                  {[
                    "100 rows, one niche, one city — $50 per 100 rows (up to 5 lists per order)",
                    "10 sample rows first, free, no card",
                    "Pay by PayPal or by card via Stripe",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckCircle2 className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-muted-foreground mb-6">
                  How it works: Pick a niche and a city. Get 10 free rows by email. If you want the 100: Pay by PayPal or by card via Stripe.
                </p>
                {stripeButton("research_list_top")}
              </header>
              <div id="sample-form" className="bg-card border border-border rounded-2xl md:rounded-3xl p-6 md:p-8 shadow-xl scroll-mt-24">
                <h2 className="text-xl md:text-2xl font-bold mb-1">Get 10 free rows first</h2>
                <p className="text-sm text-muted-foreground mb-5">No card. Tell me the niche and the city.</p>
                <SampleRequestForm position="research_list" variant="on-light" />
              </div>
            </div>
          </section>

          <section className="container mx-auto px-4 md:px-6 mt-16 md:mt-24 max-w-3xl">
            <h2 className="text-2xl md:text-3xl font-bold mb-6">Who it is for</h2>
            <ul className="space-y-2 mb-8">
              {[
                "Agencies and call centres booking appointments with US local-service businesses",
                "Teams whose setters need a fresh list for one niche and one city",
                "Anyone who wants to check 10 sample rows before paying $50 per 100 rows",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <h3 className="text-xl font-semibold mb-4">Not for</h3>
            <ul className="space-y-2">
              {[
                "Bulk scraping of thousands of rows",
                "Lists for spam or auto-dialers",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2 text-muted-foreground">
                  <X className="w-5 h-5 flex-shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>

          {INCLUDE_ROW_FIELDS && (
            <section className="container mx-auto px-4 md:px-6 mt-16 md:mt-24 max-w-3xl">
              <h2 className="text-2xl md:text-3xl font-bold mb-4">What you get</h2>
              <p className="mb-4">
                A spreadsheet of 100 businesses in the trades and places you name. Each row is checked against the company's own public website, and the source URL stays in the file. A typical row includes:
              </p>
              <ul className="list-disc pl-5 space-y-2 mb-4">
                <li>Business name, trade, town and state</li>
                <li>Public phone and public email, only when they appear on the company's own site (if there is no email, the cell says “not found”)</li>
                <li>Website</li>
                <li>Whether the site shows online booking or chat</li>
                <li>A short caller note (for example: “Yahoo email, no online booking”)</li>
                <li>The date the row was checked</li>
              </ul>
              <p className="text-muted-foreground">
                This is a list of publicly listed businesses. It is not a list of people who asked for a quote, and it is not a promise that any business will answer or buy. How you contact anyone on the list is your responsibility (including US outreach rules such as TCPA and CAN-SPAM).
              </p>
            </section>
          )}

          <section className="container mx-auto px-4 md:px-6 mt-16 md:mt-24 max-w-3xl">
            <h2 className="text-2xl md:text-3xl font-bold mb-6">How it works</h2>
            <ol className="list-decimal pl-5 space-y-3">
              <li>Pick a niche and a city.</li>
              <li>Get 10 free rows and check them yourself.</li>
              <li>Want the 100? Pay by PayPal or by card via Stripe.</li>
            </ol>
            {INCLUDE_SAMPLE_SOP && (
              <p className="mt-6 text-muted-foreground">
                Before a sample goes out, every website in it is opened and the phone and email are checked against the business's own site.
              </p>
            )}
          </section>

          <section className="container mx-auto px-4 md:px-6 mt-16 md:mt-24 max-w-3xl">
            <h2 className="text-2xl md:text-3xl font-bold mb-4">The offer</h2>
            <ul className="space-y-2 mb-6">
              <li>100 rows, one niche, one city — $50 per 100 rows (up to 5 lists per order)</li>
              <li>100 fresh rows every week, $150/mo, cancel anytime. Same format: one trade and one US city per batch, and you can change them each week.</li>
              <li>Free 10-row sample before you decide — $0</li>
              <li>Pay by PayPal or by card via Stripe</li>
            </ul>
            <p className="mb-4">
              Pay by PayPal, or by card via the Stripe link (prepaid checkout).
            </p>
            {stripeButton("research_list_offer")}
          </section>

          <section className="container mx-auto px-4 md:px-6 mt-16 md:mt-24 max-w-3xl">
            <h2 className="text-2xl md:text-3xl font-bold mb-6">Questions</h2>
            <dl className="space-y-6">
              {faqs.map((f) => (
                <div key={f.q}>
                  <dt className="font-semibold mb-1">{f.q}</dt>
                  <dd className="text-muted-foreground">{f.a}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="container mx-auto px-4 md:px-6 mt-16 md:mt-24 max-w-xl text-center">
            <h2 className="text-2xl md:text-3xl font-bold mb-4">Get 10 free rows first</h2>
            <div className="text-left mb-6">
              <SampleRequestForm position="research_list" variant="on-light" />
            </div>
            <div className="flex justify-center mb-6">{stripeButton("research_list_final")}</div>
            <p className="mb-3">
              <a href="/research-list/niches" className="text-sm underline underline-offset-4">
                Lists by niche and buyer: HVAC, plumbing, roofing, cleaning and more
              </a>
            </p>
            <p className="mb-3">
              <a href="/research-list/lead-list-pricing" className="text-sm underline underline-offset-4">
                How this list compares on price with Prospect Signal HQ and PlotLeads
              </a>
            </p>
            <p>
              <Link to="/#consulting" className="text-sm text-muted-foreground underline underline-offset-4">
                Looking for market-entry consulting instead?
              </Link>
            </p>
          </section>
        </main>
        <Footer />
      </div>
    </>
  );
};

export default ResearchList;
