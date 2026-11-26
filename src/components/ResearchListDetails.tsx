import { CheckCircle2, X, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import SampleRequestForm from "@/components/SampleRequestForm";

/**
 * Homepage body under the research-list hero (Brunson pass 6, 26 Nov 2026).
 * One page, one offer: every line below is copied from the live /research-list
 * page (approved copy). No new claims, prices or terms.
 */
export const RESEARCH_LIST_FAQS = [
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

const ResearchListDetails = () => (
  <div className="pb-16">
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
        {["Bulk scraping of thousands of rows", "Lists for spam or auto-dialers"].map((item) => (
          <li key={item} className="flex items-start gap-2 text-muted-foreground">
            <X className="w-5 h-5 flex-shrink-0 mt-0.5" aria-hidden="true" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </section>

    <section className="container mx-auto px-4 md:px-6 mt-16 md:mt-24 max-w-3xl">
      <h2 className="text-2xl md:text-3xl font-bold mb-6">How it works</h2>
      <ol className="list-decimal pl-5 space-y-3">
        <li>Pick a niche and a city.</li>
        <li>Get 10 free rows and check them yourself.</li>
        <li>Want the 100? Pay by PayPal or by card via Stripe.</li>
      </ol>
    </section>

    <section className="container mx-auto px-4 md:px-6 mt-16 md:mt-24 max-w-3xl">
      <h2 className="text-2xl md:text-3xl font-bold mb-4">The offer</h2>
      <ul className="space-y-2 mb-6">
        <li>100 rows, one niche, one city — $50 per 100 rows (up to 5 lists per order)</li>
        <li>100 fresh rows every week, $150/mo, cancel anytime. Same format: one trade and one US city per batch, and you can change them each week.</li>
        <li>Free 10-row sample before you decide — $0</li>
        <li>Pay by PayPal or by card via Stripe</li>
      </ul>
      <Button asChild size="lg">
        <a href="/research-list">
          Research list: details, FAQ and order
          <ArrowRight className="w-4 h-4 ml-2" aria-hidden="true" />
        </a>
      </Button>
    </section>

    <section id="faq" className="container mx-auto px-4 md:px-6 mt-16 md:mt-24 max-w-3xl scroll-mt-24">
      <h2 className="text-2xl md:text-3xl font-bold mb-6">Questions</h2>
      <dl className="space-y-6">
        {RESEARCH_LIST_FAQS.map((f) => (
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
      <p className="mb-3">
        <a href="/research-list/niches" className="text-sm underline underline-offset-4">
          Lists by niche and buyer: HVAC, plumbing, roofing, cleaning and more
        </a>
      </p>
      <p>
        <a href="/research-list/lead-list-pricing" className="text-sm underline underline-offset-4">
          How this list compares on price with Prospect Signal HQ and PlotLeads
        </a>
      </p>
    </section>
  </div>
);

export default ResearchListDetails;
