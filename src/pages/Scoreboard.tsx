import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AgentNav, AgentFooter } from "@/components/AgentChrome";
import SEOHead from "@/components/SEOHead";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";

type ScoreboardData = {
  fetched_at?: string;
  sources?: {
    paidbybots?: { ok?: boolean; generatedAt?: string | null; error?: string | null };
    x402stats?: { ok?: boolean; methodologyVersion?: string | null; computedAt?: string | null; error?: string | null };
  };
  kpis?: Record<string, number | null>;
  series_30d?: Array<{ date: string; transactions: number | null; volumeUsd: number | null }> | null;
  facilitator_share?: Array<{ facilitator: string; volumeUsd: number | null; share: number | null }> | null;
};

function known(n: number | null | undefined): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

function fmtInt(n: number | null | undefined) {
  return known(n) ? n.toLocaleString("en-US") : "unknown";
}

function fmtUsd(n: number | null | undefined) {
  if (!known(n)) return "unknown";
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(2)}k`;
  return `$${n.toFixed(2)}`;
}

function fmtPct(n: number | null | undefined) {
  return known(n) ? `${(n * 100).toFixed(1)}%` : "unknown";
}

const FACILITATOR_LABEL: Record<string, string> = {
  coinbase: "Coinbase",
  fluxa: "Fluxa",
  mrdn: "MRDN",
  payAI: "PayAI",
  payai: "PayAI",
  ultravioletadao: "UltravioletaDAO",
};

const Scoreboard = () => {
  const [data, setData] = useState<ScoreboardData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [email, setEmail] = useState("");
  const [emailStatus, setEmailStatus] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/scoreboard", { headers: { Accept: "application/json" } })
      .then(async (r) => {
        const body = await r.json().catch(() => null);
        if (cancelled) return;
        if (!r.ok || !body) setLoadError("Live sources could not be loaded.");
        else setData(body);
      })
      .catch(() => {
        if (!cancelled) setLoadError("Live sources could not be loaded.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const k = data?.kpis || {};
  const series = data?.series_30d || [];
  const facilitators = data?.facilitator_share || [];

  const washLabel = useMemo(() => {
    if (!known(k.wash_share)) return "unknown";
    return `${(k.wash_share * 100).toFixed(1)}% non-organic/wash flag`;
  }, [k.wash_share]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setEmailStatus("");
    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setEmailStatus("Enter a valid email.");
      return;
    }
    try {
      const r = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "Scoreboard subscriber",
          email: trimmed,
          message: "Weekly x402 Demand Index signup from /scoreboard",
          service: "Weekly Demand Index",
          landing_path: "/scoreboard",
        }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) setEmailStatus(body.error || "Could not save this email.");
      else setEmailStatus("Saved. Check your inbox if a confirmation is sent.");
    } catch {
      setEmailStatus("Could not save this email.");
    }
  }

  return (
    <>
      <SEOHead
        title="x402 Scoreboard: verified live 402s, organic sellers, wash-volume | Sipiteno"
        description="Public x402 market scoreboard with live PaidByBots and x402stats.io numbers. Unknowns stay labelled unknown."
        url="https://sipiteno.com/scoreboard"
        breadcrumbs={[
          { name: "Home", url: "https://sipiteno.com/" },
          { name: "Scoreboard", url: "https://sipiteno.com/scoreboard" },
        ]}
      />
      <div className="min-h-screen bg-background">
        <AgentNav />
        <main id="main" className="pt-24 pb-16">
          <section className="container mx-auto px-6 mb-12">
            <h1 className="text-4xl md:text-5xl font-bold text-foreground mb-4">x402 scoreboard</h1>
            <p className="text-lg text-muted-foreground max-w-3xl">
              Live market health from paidbybots.com/stats and x402stats.io. Figures appear only when the source returns them.
              Anything missing is labelled unknown.
            </p>
            {loadError ? <p className="mt-4 text-destructive">{loadError}</p> : null}
            {data?.fetched_at ? <p className="mt-2 text-sm text-muted-foreground">Fetched {data.fetched_at}</p> : null}
          </section>

          <section className="container mx-auto px-6 mb-12 grid md:grid-cols-2 xl:grid-cols-4 gap-4">
            <Card>
              <CardHeader><CardTitle className="text-base">Verified live 402s</CardTitle></CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold">{fmtInt(k.verified_live_402s)} / {fmtInt(k.listings_total)}</p>
                <p className="text-sm text-muted-foreground">{fmtPct(k.verified_share)}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">Organic sellers</CardTitle></CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold">{fmtInt(k.organic_sellers)} / {fmtInt(k.sellers_total)}</p>
                <p className="text-sm text-muted-foreground">{fmtPct(k.organic_seller_share)}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">Organic 30d volume</CardTitle></CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold">{fmtUsd(k.organic_volume_usd)}</p>
                <p className="text-sm text-muted-foreground">Raw {fmtUsd(k.raw_volume_usd)} · {washLabel}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">Median seller 30d revenue</CardTitle></CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold">{fmtUsd(k.median_seller_revenue_usd)}</p>
              </CardContent>
            </Card>
          </section>

          <section className="container mx-auto px-6 mb-12">
            <h2 className="text-2xl font-semibold mb-4">30-day trend</h2>
            {series.length ? (
              <div className="h-72 w-full">
                <ResponsiveContainer>
                  <LineChart data={series}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" hide />
                    <YAxis yAxisId="left" />
                    <YAxis yAxisId="right" orientation="right" />
                    <Tooltip />
                    <Line yAxisId="left" type="monotone" dataKey="transactions" stroke="#0ea5e9" dot={false} name="transactions" />
                    <Line yAxisId="right" type="monotone" dataKey="volumeUsd" stroke="#22c55e" dot={false} name="volumeUsd" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-muted-foreground">unknown</p>
            )}
          </section>

          <section className="container mx-auto px-6 mb-12">
            <h2 className="text-2xl font-semibold mb-4">Facilitator share</h2>
            {facilitators.length ? (
              <div className="space-y-3">
                {facilitators.map((row) => (
                  <div key={row.facilitator}>
                    <div className="flex justify-between text-sm mb-1">
                      <span>{FACILITATOR_LABEL[row.facilitator] || row.facilitator}</span>
                      <span>{fmtPct(row.share)} · {fmtUsd(row.volumeUsd)}</span>
                    </div>
                    <div className="h-2 bg-muted rounded">
                      <div className="h-2 bg-primary rounded" style={{ width: `${Math.max(0, Math.min(100, (row.share || 0) * 100))}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-muted-foreground">unknown</p>
            )}
          </section>

          <section className="container mx-auto px-6 mb-12 max-w-3xl">
            <h2 className="text-2xl font-semibold mb-4">Methodology and wash-volume</h2>
            <p className="text-muted-foreground mb-3">
              Catalog readiness comes from <a className="underline" href="https://paidbybots.com/stats">paidbybots.com/stats</a>
              {data?.sources?.paidbybots?.generatedAt ? ` (generated ${data.sources.paidbybots.generatedAt})` : ""}.
              Market volume comes from <a className="underline" href="https://x402stats.io/api/stats">x402stats.io</a>
              {data?.sources?.x402stats?.methodologyVersion ? ` methodology ${data.sources.x402stats.methodologyVersion}` : ""}.
            </p>
            <p className="text-muted-foreground">
              Raw 30-day volume overstates demand that x402stats marks organic. The wash flag is raw minus organic, divided by raw,
              and is shown only when both source fields are present. Current wash flag: {washLabel}.
              Distinct query IPs: {fmtInt(k.distinct_query_ips)}. Claimed listings: {fmtInt(k.claimed_listings)}.
            </p>
          </section>

          <section className="container mx-auto px-6 mb-12 max-w-xl">
            <h2 className="text-2xl font-semibold mb-4">Get the Weekly x402 Demand Index every Monday</h2>
            <form onSubmit={onSubmit} className="flex flex-col sm:flex-row gap-3">
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" aria-label="Email" />
              <Button type="submit">Subscribe</Button>
            </form>
            {emailStatus ? <p className="mt-2 text-sm">{emailStatus}</p> : null}
            <p className="mt-4 text-sm text-muted-foreground">
              Next: <a className="underline" href="https://paidbybots.com/health">Free health check</a>
              {" · "}
              <a className="underline" href="https://buy.stripe.com/6oU4gy0Wv8BqbAG1by0x21Y">Weekly Market Tape ($49/mo)</a>
              {" · "}
              <Link className="underline" to="/pricing">Sipiteno pricing</Link>
            </p>
          </section>
        </main>
        <AgentFooter />
      </div>
    </>
  );
};

export default Scoreboard;
