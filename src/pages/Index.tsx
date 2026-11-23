import { lazy, Suspense, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import Navigation from "@/components/Navigation";
import ResearchListHero from "@/components/ResearchListHero";
import LeadMagnet from "@/components/LeadMagnet";
import Services from "@/components/Services";
import FAQ from "@/components/FAQ";
import Contact from "@/components/Contact";
import Footer from "@/components/Footer";
import SEOHead from "@/components/SEOHead";
import ReadingProgressBar from "@/components/ReadingProgressBar";
import BackToTop from "@/components/BackToTop";
import { organizationSchema, servicesSchema, faqSchema } from "@/lib/seo/schemas";

const EpiphanyBridge = lazy(() => import("@/components/EpiphanyBridge"));
const NewOpportunity = lazy(() => import("@/components/NewOpportunity"));
const WhyChooseUs = lazy(() => import("@/components/WhyChooseUs"));
const Testimonials = lazy(() => import("@/components/Testimonials"));
const ValueLadder = lazy(() => import("@/components/ValueLadder"));
const OrderBump = lazy(() => import("@/components/OrderBump"));
const MassMovement = lazy(() => import("@/components/MassMovement"));
const Markets = lazy(() => import("@/components/Markets"));
const ThreeSecrets = lazy(() => import("@/components/ThreeSecrets"));
const HookStoryOffer = lazy(() => import("@/components/HookStoryOffer"));
const Dream100 = lazy(() => import("@/components/Dream100"));

// Homepage-only: drop the unverified "15+ years" credential (owner decision 2026-11-23).
const homeOrganizationSchema = {
  ...organizationSchema,
  hasCredential: (organizationSchema.hasCredential || []).filter(
    (c: { credentialCategory?: string }) => c.credentialCategory !== "Experience",
  ),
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
        schemas={[homeOrganizationSchema, servicesSchema, faqSchema]}
      />
      <Navigation />
      <ReadingProgressBar />
      <main className="pt-16">
        <ResearchListHero />
        <div id="consulting">
          <Suspense fallback={null}><MassMovement /></Suspense>
          <Suspense fallback={null}><Testimonials /></Suspense>
          <Suspense fallback={null}><EpiphanyBridge /></Suspense>
          <Suspense fallback={null}><ThreeSecrets /></Suspense>
          <Suspense fallback={null}><NewOpportunity /></Suspense>
          <Suspense fallback={null}><Dream100 /></Suspense>
          <Suspense fallback={null}><ValueLadder /></Suspense>
          <Services />
          <Suspense fallback={null}><HookStoryOffer /></Suspense>
          <LeadMagnet />
          <Suspense fallback={null}><WhyChooseUs /></Suspense>
          <Suspense fallback={null}><OrderBump /></Suspense>
          <Suspense fallback={null}><Markets /></Suspense>
          <FAQ />
          <Contact />
        </div>
      </main>
      <Footer />
      <BackToTop />
    </div>
  );
};

export default Index;
