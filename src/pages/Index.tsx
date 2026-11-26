import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import Navigation from "@/components/Navigation";
import ResearchListHero from "@/components/ResearchListHero";
import ResearchListDetails, { RESEARCH_LIST_FAQS } from "@/components/ResearchListDetails";
import Footer from "@/components/Footer";
import SEOHead from "@/components/SEOHead";
import ReadingProgressBar from "@/components/ReadingProgressBar";
import BackToTop from "@/components/BackToTop";
import { organizationSchema } from "@/lib/seo/schemas";


// Homepage-only: drop the unverified "15+ years" credential (owner decision 2026-11-23).
const homeOrganizationSchema = {
  ...organizationSchema,
  hasCredential: (organizationSchema.hasCredential || []).filter(
    (c: { credentialCategory?: string }) => c.credentialCategory !== "Experience",
  ),
};

// Homepage FAQ = the research-list questions (pass6: one page, one offer).
const homeFaqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: RESEARCH_LIST_FAQS.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
};

const Index = () => {
  const location = useLocation();
  const { i18n } = useTranslation();
  const lang = i18n.language || "en";
  useEffect(() => {
    if (location.hash) {
      const id = location.hash.slice(1);
      setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
      }, 100);
    }
  }, [location.hash]);

  const localizedUrl = lang === "en" ? "https://sipiteno.com/" : `https://sipiteno.com/${lang}`;

  return (
    <div className="min-h-screen">
      <SEOHead
        title="100 local businesses, $50 per 100 rows — 10 free rows first | Sipiteno"
        description="100 local businesses in the niche and city you pick, $50 per 100 rows. Pay by PayPal or by card via Stripe. Start with 10 free sample rows."
        url={localizedUrl}
        ogImage="https://sipiteno.com/og-image.png"
        schemas={[homeOrganizationSchema, homeFaqSchema]}
      />
      <Navigation />
      <ReadingProgressBar />
      <main id="main" className="pt-16">
        <ResearchListHero />
        <ResearchListDetails />
      </main>
      <Footer />
      <BackToTop />
    </div>
  );
};

export default Index;
