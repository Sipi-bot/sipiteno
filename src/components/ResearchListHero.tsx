import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { CheckCircle2, ArrowRight } from "lucide-react";
import SampleRequestForm from "@/components/SampleRequestForm";
import { trackEvent } from "@/lib/analytics";
import { STRIPE_RESEARCH_LIST_LINK, stripeCheckoutUrl } from "@/lib/utm";

/**
 * First-screen offer for the $50 research list.
 * English only (US agencies / call centres). Consulting stays below the fold.
 * Copy: /workspace/sipiteno-hero-20261122/COPY.md
 */
const ResearchListHero = () => {
  const [stripeHref, setStripeHref] = useState(STRIPE_RESEARCH_LIST_LINK);

  useEffect(() => {
    setStripeHref(stripeCheckoutUrl(STRIPE_RESEARCH_LIST_LINK, "hero_buy"));
  }, []);

  return (
    <section
      className="relative min-h-[90dvh] flex items-center justify-center overflow-x-hidden bg-gradient-to-br from-primary via-primary to-[hsl(var(--hero-gradient-to))]"
    >
      <div
        className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNjAiIGhlaWdodD0iNjAiIHZpZXdCb3g9IjAgMCA2MCA2MCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48ZyBmaWxsPSJub25lIiBmaWxsLXJ1bGU9ImV2ZW5ub2RkIj48cGF0aCBkPSJNMzYgMThjMy4zMTQgMCA2IDIuNjg2IDYgNnMtMi42ODYgNi02IDYtNi0yLjY4Ni02LTYgMi42ODYtNiA2LTZ6IiBzdHJva2U9IiNmZmYiIHN0cm9rZS1vcGFjaXR5PSIuMSIvPjwvZz48L3N2Zz4=')] opacity-10"
        role="presentation"
        aria-hidden="true"
      />

      <div className="container mx-auto relative z-10 pt-12 md:pt-[clamp(8px,calc(100dvh-768px),64px)] pb-32 md:pb-40 px-4">
        <div className="max-w-6xl mx-auto grid lg:grid-cols-2 gap-10 lg:gap-14 items-center">
          <header className="text-center lg:text-left">
            <p className="text-secondary font-semibold tracking-wide uppercase text-xs md:text-sm mb-4 md:mb-6">
              Research list for agencies and call centres
            </p>
            <h1 className="text-[clamp(2rem,4.2vw+1rem,3.75rem)] font-bold text-white mb-4 md:mb-6 leading-[1.08] tracking-tight">
              100 local businesses for your setters. $50 per 100 rows. Check 10 free rows first.
            </h1>
            <p className="text-base md:text-xl text-white/90 mb-6 md:mb-8 leading-relaxed">
              100 local businesses in the niche and city you pick. $50 per 100 rows. Pay by PayPal or by card via Stripe. Start with 10 free sample rows.
            </p>
            <ul className="space-y-2 mb-6 md:mb-8 text-white/85 text-sm md:text-base">
              {[
                "100 rows, one niche, one city — $50 per 100 rows (up to 5 lists per order)",
                "10 sample rows first, free, no card",
                "Pay by PayPal or by card via Stripe",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 md:w-5 md:h-5 text-secondary flex-shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <p className="text-white/80 text-sm md:text-base mb-6">
              How it works: Pick a niche and a city. Get 10 free rows by email. If you want the 100: Pay by PayPal or by card via Stripe.
            </p>
            {/* Mobile/tablet only: the form sits below the copy, so give the
                primary CTA a jump link. On lg+ the form is beside the copy. */}
            <Button
              asChild
              size="lg"
              className="lg:hidden w-full sm:w-auto mb-3 font-bold bg-secondary hover:bg-secondary/80 text-secondary-foreground"
            >
              <a
                href="#sample-form"
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById("sample-form")?.scrollIntoView({ behavior: "smooth" });
                  trackEvent("cta_clicked", { cta_id: "get_10_free_rows", position: "hero_jump" });
                }}
              >
                Get 10 free rows first
              </a>
            </Button>
            <div className="flex flex-col sm:flex-row gap-3 items-center lg:items-start">
              <Button
                asChild
                variant="outline"
                size="lg"
                className="bg-transparent border-white/40 text-white hover:bg-white/10 hover:text-white w-full sm:w-auto"
              >
                <a
                  href={stripeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    trackEvent("cta_clicked", {
                      cta_id: "buy_100_rows",
                      position: "hero",
                    })
                  }
                >
                  Buy now — $50 per 100 rows
                  <ArrowRight className="w-4 h-4 ml-2" aria-hidden="true" />
                </a>
              </Button>
              <div className="text-white/60 text-xs self-center text-center sm:text-left">
                <p>Card checkout via Stripe.</p>
                <p>Sold by Sipiteno Ltd, Larnaca, Cyprus.</p>
                <p>Up to 5 lists per order.</p>
              </div>
            </div>
            <p className="mt-6 text-white/70 text-sm">
              Looking for market-entry consulting instead?{" "}
              <a href="#consulting" className="underline underline-offset-4 hover:text-white">
                It's further down this page.
              </a>
            </p>
          </header>

          <div id="sample-form" className="bg-white rounded-2xl md:rounded-3xl p-6 md:p-8 shadow-2xl scroll-mt-24">
            <h2 className="text-xl md:text-2xl font-bold mb-1 text-foreground">Get 10 free rows first</h2>
            <p className="text-sm text-muted-foreground mb-5">No card. Tell me the niche and the city.</p>
            <SampleRequestForm position="hero" variant="on-light" />
          </div>
        </div>
      </div>

      <div className="absolute bottom-0 left-0 right-0 leading-none pointer-events-none">
        <svg viewBox="0 0 1440 120" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-auto" preserveAspectRatio="none" aria-hidden="true">
          <path
            d="M0 0L60 10C120 20 240 40 360 46.7C480 53 600 47 720 43.3C840 40 960 40 1080 46.7C1200 53 1320 67 1380 73.3L1440 80V120H1380C1320 120 1200 120 1080 120C960 120 840 120 720 120C600 120 480 120 360 120C240 120 120 120 60 120H0V0Z"
            fill="hsl(var(--background))"
          />
        </svg>
      </div>
    </section>
  );
};

export default ResearchListHero;
