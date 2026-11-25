import { Link, useSearchParams } from "react-router-dom";
import SEOHead from "@/components/SEOHead";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";

// Post-checkout landing page for Stripe payment-link redirects (noindex).
// ?offer=research_list_50 → $50 research list; anything else → generic thanks.
const Thanks = () => {
  const [params] = useSearchParams();
  const isResearchList = params.get("offer") === "research_list_50";
  return (
    <div className="min-h-screen bg-background">
      <SEOHead
        title="Thank you | Sipiteno"
        description="Order confirmation page."
        url="https://sipiteno.com/thanks"
        noindex
      />
      <Navigation />
      <main id="main" className="container mx-auto px-6 pt-28 pb-20 max-w-2xl">
        <h1 className="text-3xl md:text-4xl font-bold mb-4">Thank you for your order</h1>
        {isResearchList ? (
          <p className="text-lg mb-4">
            Your card payment for the research list went through. We will email you at the
            address you used at checkout about your list.
          </p>
        ) : (
          <p className="text-lg mb-4">Your payment went through. We will email you at the address you used at checkout.</p>
        )}
        <p className="mb-6">
          Questions, or want to confirm the niche and city? Email{" "}
          <a className="underline underline-offset-4" href="mailto:sales@sipiteno.com?subject=Research%20list%20order">
            sales@sipiteno.com
          </a>{" "}
          and mention your order.
        </p>
        <p>
          <Link className="underline underline-offset-4" to="/research-list">
            Back to the research list
          </Link>
        </p>
      </main>
      <Footer />
    </div>
  );
};

export default Thanks;
