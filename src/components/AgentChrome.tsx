import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Menu, X } from "lucide-react";
import seo from "@/data/x402-seo.json";

// Agent-tools chrome for the x402 homepage and /pricing (QA 16 Dec 2026).
// Same header, button and footer styles as the Dial Sheet Navigation/Footer, but with
// agent-tool links only: no Dial Sheet menu, no "Get 5 free rows", no sticky mobile bar.
// The Dial Sheet keeps its own Navigation and Footer unchanged on /monday-dial-sheet.

const LINKS = [
  { label: `All ${seo.count} tools`, href: "/x402-tools" },
  { label: "Pricing", href: "/pricing" },
  { label: "Sprint", href: "/sprint" },
  { label: "Connect to Claude, ChatGPT, Cursor", href: "/connect" },
  { label: "MCP server", href: "/x402-mcp-server" },
];

export function AgentNav() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return (
    <>
      <nav
        className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
          scrolled ? "bg-background/95 backdrop-blur-lg shadow-sm border-b border-border" : "bg-background/80 backdrop-blur-sm"
        }`}
        role="navigation"
        aria-label="Main navigation"
      >
        <div className="container mx-auto">
          <div className="flex items-center justify-between h-16 md:h-[72px]">
            <Link to="/" className="text-2xl font-bold tracking-tight text-primary hover:text-primary/90 transition-colors" aria-label="Sipiteno - Home">
              SIPITENO
            </Link>
            <div className="hidden md:flex items-center gap-1">
              {LINKS.map((l) => (
                <a key={l.href} href={l.href} className="px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors rounded-lg hover:bg-muted/50">
                  {l.label}
                </a>
              ))}
              <Button size="sm" className="ml-1 font-semibold" asChild>
                <a href="/x402-tools">Browse tools</a>
              </Button>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden relative z-50"
              onClick={() => setOpen(!open)}
              aria-label={open ? "Close menu" : "Open menu"}
              aria-expanded={open}
              aria-controls="agent-mobile-menu"
            >
              {open ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </Button>
          </div>
        </div>
      </nav>
      {open && (
        <div
          id="agent-mobile-menu"
          className="fixed inset-x-0 top-16 bottom-0 md:hidden bg-background z-40 animate-slide-in-right overflow-y-auto overscroll-contain"
          role="menu"
        >
          <div className="container mx-auto py-8 px-4 space-y-0.5 pb-[calc(env(safe-area-inset-bottom)+2rem)]">
            {LINKS.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="w-full text-left px-4 py-4 text-base font-medium text-foreground hover:text-primary hover:bg-muted/50 rounded-xl transition-colors min-h-[48px] flex items-center"
                role="menuitem"
              >
                {l.label}
              </a>
            ))}
            <div className="pt-4 border-t border-border">
              <Button size="lg" className="w-full font-semibold text-base h-12" asChild>
                <a href="/x402-tools">Browse all {seo.count} tools</a>
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function AgentFooter() {
  const year = new Date().getFullYear();
  const toolLinks = [
    { label: `All ${seo.count} x402 tools`, href: "/x402-tools" },
    { label: "Prices per call", href: "/pricing" },
    { label: "x402 catalog", href: "/x402-catalog" },
    { label: "Connect to Claude, ChatGPT, Cursor", href: "/connect" },
  ];
  const learnLinks = [
    { label: "What is x402", href: "/what-is-x402" },
    { label: "MCP server", href: "/x402-mcp-server" },
    { label: "llms.txt", href: "/llms.txt" },
    { label: "About", href: "/about" },
  ];
  const linkCls = "inline-block py-1.5 text-white/85 hover:text-white text-sm transition-colors";
  return (
    <footer className="bg-primary text-white">
      <div className="container mx-auto px-4 md:px-6 py-10 md:py-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 md:gap-10 mb-8">
          <div className="sm:col-span-2 lg:col-span-1">
            <h3 className="font-bold text-lg mb-3">Sipiteno</h3>
            <p className="text-white/70 text-sm leading-relaxed max-w-xs">
              {seo.count} pay-per-call x402 tools for AI agents, {seo.minPrice} to {seo.maxPrice} per call in USDC on Base. Free preview on every tool.
            </p>
          </div>
          <div>
            <h4 className="font-semibold mb-3 text-sm uppercase tracking-wider text-white/80">Agent tools</h4>
            <ul className="space-y-2">
              {toolLinks.map((l) => (
                <li key={l.href}><a href={l.href} className={linkCls}>{l.label}</a></li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="font-semibold mb-3 text-sm uppercase tracking-wider text-white/80">Learn</h4>
            <ul className="space-y-2">
              {learnLinks.map((l) => (
                <li key={l.href}><a href={l.href} className={linkCls}>{l.label}</a></li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="font-semibold mb-3 text-sm uppercase tracking-wider text-white/80">Contact</h4>
            <ul className="space-y-2">
              <li><a href="mailto:sales@sipiteno.com" className={linkCls}>sales@sipiteno.com</a></li>
              <li><Link to="/monday-dial-sheet" className={linkCls}>Monday Dial Sheet</Link></li>
              <li><Link to="/research-list" className={linkCls}>Research lists</Link></li>
            </ul>
            <h4 className="font-semibold mt-6 mb-3 text-sm uppercase tracking-wider text-white/80">Legal</h4>
            <ul className="space-y-2">
              <li><Link to="/terms" className={linkCls}>Terms</Link></li>
              <li><Link to="/privacy" className={linkCls}>Privacy</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/15 pt-6 text-center text-sm text-white/75">
          {/* Directory badges: required for free listing verification
              (SaaSCity/startupfa.me, Smol Launch). Same markup as Footer.tsx (e60869947). */}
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
          <p>&copy; {year} Sipiteno Ltd. All rights reserved.</p>
          <p className="mt-2 text-white/70 text-xs">Sipiteno Ltd, a company registered in Cyprus at 48 Inomenon Ethnon, 6042 Larnaca, Cyprus (EU VAT CY10395652Y).</p>
        </div>
      </div>
    </footer>
  );
}
