import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import LanguageSwitcher from "./LanguageSwitcher";
import { useState, useEffect } from "react";

const Footer = () => {
  const { t } = useTranslation();
  const year = new Date().getFullYear();
  const location = useLocation();
  const [showStickyCTA, setShowStickyCTA] = useState(false);

  // Show sticky CTA after scrolling 600px, hide on pages that already convert
  useEffect(() => {
    const isConversionPage =
      location.pathname === "/contact" ||
      location.pathname === "/pricing" ||
      location.pathname === "/research-list" ||
      location.pathname === "/" ||
      location.hash === "#contact";
    const onScroll = () => {
      setShowStickyCTA(window.scrollY > 600 && !isConversionPage);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [location]);

  const offerLinks = [
    { label: "See a real sample", to: "/#sample" },
    { label: "$97 a sheet, $297/mo weekly", to: "/#pricing" },
    { label: "Get 5 free rows", to: "/#order" },
    { label: "100 raw rows, $50", to: "/research-list" },
  ];

  const companyLinks = [
    { label: "Guarantee", to: "/#guarantee" },
    { label: t("footer.faq"), to: "/#faq" },
    { label: "About", to: "/about" },
    { label: t("footer.blog"), to: "/blog" },
  ];

  return (
    <>
    <footer className="bg-primary text-white">
      <div className="container mx-auto px-4 md:px-6 py-10 md:py-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 md:gap-10 mb-8">
          {/* Company */}
          <div className="sm:col-span-2 lg:col-span-1">
            <h3 className="font-bold text-lg mb-3">{t("footer.company")}</h3>
            <p className="text-white/70 text-sm leading-relaxed max-w-xs">
              {t("footer.companyDesc")}
            </p>
          </div>

          {/* Research list offer */}
          <div>
            <h4 className="font-semibold mb-3 text-sm uppercase tracking-wider text-white/80">
              {t("footer.offer")}
            </h4>
            <ul className="space-y-2">
              {offerLinks.map((link) => (
                <li key={link.to + link.label}>
                  <Link
                    to={link.to}
                    className="inline-block py-1.5 text-white/85 hover:text-white text-sm transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Company Links */}
          <div>
            <h4 className="font-semibold mb-3 text-sm uppercase tracking-wider text-white/80">
              {t("footer.companyLinks")}
            </h4>
            <ul className="space-y-2">
              {companyLinks.map((link) => (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    className="inline-block py-1.5 text-white/85 hover:text-white text-sm transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact & Legal */}
          <div>
            <h4 className="font-semibold mb-3 text-sm uppercase tracking-wider text-white/80">
              {t("footer.contact")}
            </h4>
            <ul className="space-y-2">
              <li>
                <a
                  href="mailto:sales@sipiteno.com"
                  className="inline-block py-1.5 text-white/85 hover:text-white text-sm transition-colors"
                >
                  sales@sipiteno.com
                </a>
              </li>
              <li>
                <a
                  href="https://www.linkedin.com/company/34765968"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block py-1.5 text-white/85 hover:text-white text-sm transition-colors"
                >
                  {t("footer.linkedin")}
                </a>
              </li>
              <li>
                <a
                  href="https://x.com/sipiteno"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block py-1.5 text-white/85 hover:text-white text-sm transition-colors"
                >
                  X / Twitter
                </a>
              </li>
            </ul>
            <div className="mt-4">
              <LanguageSwitcher />
            </div>
            <h4 className="font-semibold mt-6 mb-3 text-sm uppercase tracking-wider text-white/80">
              {t("footer.legal")}
            </h4>
            <ul className="space-y-2">
              <li>
                <Link
                  to="/terms"
                  className="inline-block py-1.5 text-white/85 hover:text-white text-sm transition-colors"
                >
                  {t("footer.terms")}
                </Link>
              </li>
              <li>
                <Link
                  to="/privacy"
                  className="inline-block py-1.5 text-white/85 hover:text-white text-sm transition-colors"
                >
                  {t("footer.privacy")}
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-white/15 pt-6 text-center text-sm text-white/75">
          {/* Directory badges: required for free listing verification
              (SaaSCity/startupfa.me, Smol Launch). Light theme assets. */}
          <div className="flex flex-wrap items-center justify-center gap-4 mb-4">
            <a href="https://smollaunch.com" target="_blank" rel="noopener">
              <img src="https://smollaunch.com/badges/featured.svg" alt="Featured on Smol Launch" loading="lazy" width={125} height={30} className="h-7 w-auto rounded" />
            </a>
            <a href="https://startupfa.me" target="_blank" rel="noopener">
              <img src="https://startupfa.me/badges/featured/dark.webp" alt="Sipiteno - Featured on Startup Fame" loading="lazy" width={114} height={36} className="h-7 w-auto rounded" />
            </a>
            <a href="https://saascity.io" target="_blank" rel="noopener">
              <img src="https://saascity.io/badges/featured-dark.svg" alt="Featured on SaaSCity" loading="lazy" width={86} height={31} className="h-7 w-auto rounded" />
            </a>
            <a href="https://findesse.com/p/sipiteno"><img src="https://findesse.com/badge/sipiteno.svg" alt="Sipiteno on findesse" height="40" /></a>
          </div>
          <p>&copy; {year} {t("footer.copyright")}</p>
          <p className="mt-2 text-white/70 text-xs">Sipiteno Ltd, a company registered in Cyprus at 48 Inomenon Ethnon, 6042 Larnaca, Cyprus (EU VAT CY10395652Y).</p>
        </div>
      </div>
    </footer>

    {/* Mobile sticky CTA bar — appears after scroll on non-home pages */}
    {showStickyCTA && (
      <div className="fixed bottom-0 left-0 right-0 z-40 md:hidden px-4 pt-3"
        style={{ paddingBottom: "calc(12px + env(safe-area-inset-bottom))",
                 background: "hsl(var(--background))",
                 borderTop: "1px solid hsl(var(--border))",
                 boxShadow: "0 -4px 12px rgba(0, 0, 0, 0.08)" }}
      >
        <Link
          to="/monday-dial-sheet#order"
          className="flex items-center justify-center w-full gap-2 px-6 py-3.5 rounded-xl bg-primary text-white font-bold text-base shadow-lg active:scale-95 transition-transform"
        >
          Get 5 free rows
        </Link>
      </div>
    )}
    </>
  );
};

export default Footer;
