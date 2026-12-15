import { useState, useEffect, useCallback, useRef } from "react";
import { Link, Navigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Building2, Activity, ShieldCheck, ScrollText, Loader2,
  Zap, TrendingUp, Clock, AlertTriangle, CheckCircle2,
  Radio
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import SEOHead from "@/components/SEOHead";
import AgentHQSidebar from "@/components/agent-hq/AgentHQSidebar";
import StartupCard from "@/components/agent-hq/StartupCard";
import CommandBar from "@/components/agent-hq/CommandBar";

interface Startup {
  id: string;
  name: string;
  domain: string;
  category: string;
  description: string | null;
  agent_role: string;
  agent_goal: string;
  status: string;
  created_at: string;
}

interface Agent {
  id: string;
  startup_id: string;
  display_name: string;
  status: string;
  goal: string;
}

interface StartupWithAgents extends Startup {
  agents: Agent[];
  actionCount: number;
  pendingApprovals: number;
}

// Skeleton for startup cards during load
const StartupCardSkeleton = () => (
  <Card className="border-border/60">
    <CardContent className="p-5">
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-3">
          <Skeleton className="w-9 h-9 rounded-lg" />
          <div>
            <Skeleton className="h-5 w-32 mb-1" />
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
        <Skeleton className="h-5 w-20 rounded-full" />
      </div>
      <Skeleton className="h-4 w-full mb-1" />
      <Skeleton className="h-4 w-3/4 mb-4" />
      <div className="space-y-2 mb-4">
        <Skeleton className="h-4 w-full" />
      </div>
      <Skeleton className="h-3 w-48 mb-4" />
      <Skeleton className="h-9 w-full rounded-lg" />
    </CardContent>
  </Card>
);

const StatCardSkeleton = () => (
  <Card className="border-border/60">
    <CardContent className="p-4 flex items-center gap-3">
      <Skeleton className="w-10 h-10 rounded-lg" />
      <div>
        <Skeleton className="h-7 w-12 mb-1" />
        <Skeleton className="h-3 w-20" />
      </div>
    </CardContent>
  </Card>
);

const AgentHQ = () => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { user, isAdmin, isLoading: authLoading } = useAuth();
  const [startups, setStartups] = useState<StartupWithAgents[]>([]);
  const [totalAgents, setTotalAgents] = useState(0);
  const [runningAgents, setRunningAgents] = useState(0);
  const [actionsToday, setActionsToday] = useState(0);
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isCommandProcessing, setIsCommandProcessing] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState<"connected" | "disconnected">("disconnected");
  const channelsRef = useRef<ReturnType<typeof supabase.channel>[]>([]);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const { data: startupsData, error: startupsError } = await supabase
        .from("startups")
        .select("*")
        .order("name");

      if (startupsError) throw startupsError;

      const { data: agentsData, error: agentsError } = await supabase
        .from("agents")
        .select("*");

      if (agentsError) throw agentsError;

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const { count: actionCount } = await supabase
        .from("agent_actions")
        .select("*", { count: "exact", head: true })
        .gte("created_at", today.toISOString());

      const { count: approvalCount } = await supabase
        .from("agent_approvals")
        .select("*", { count: "exact", head: true })
        .eq("status", "pending");

      const agentsMap = new Map<string, Agent[]>();
      (agentsData || []).forEach((agent: Agent) => {
        const existing = agentsMap.get(agent.startup_id) || [];
        existing.push(agent);
        agentsMap.set(agent.startup_id, existing);
      });

      const enriched = (startupsData || []).map((s: Startup) => {
        const startupAgents = agentsMap.get(s.id) || [];
        return { ...s, agents: startupAgents, actionCount: 0, pendingApprovals: 0 };
      });

      setStartups(enriched);
      setTotalAgents((agentsData || []).length);
      setRunningAgents((agentsData || []).filter((a: Agent) => a.status === "running").length);
      setActionsToday(actionCount || 0);
      setPendingApprovals(approvalCount || 0);
    } catch (err) {
      console.error("Failed to load Agent HQ data:", err);
      toast({
        title: "Error",
        description: "Failed to load Agent HQ data. Check your Supabase connection.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  // -- Realtime Subscriptions --
  useEffect(() => {
    if (!user || !isAdmin) return;

    // Only subscribe after initial load
    loadData().then(() => {
      // Clean up previous channels
      channelsRef.current.forEach((ch) => supabase.removeChannel(ch));
      channelsRef.current = [];

      // Channel 1: Agent status changes
      const agentsChannel = supabase
        .channel("agent-hq-agents")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "agents" },
          () => {
            // Re-fetch agent data to keep stats in sync
            supabase.from("agents").select("*").then(({ data }) => {
              if (data) {
                setTotalAgents(data.length);
                setRunningAgents(data.filter((a) => a.status === "running").length);
                // Also update per-startup agents
                const agentsMap = new Map<string, Agent[]>();
                data.forEach((agent: Agent) => {
                  const existing = agentsMap.get(agent.startup_id) || [];
                  existing.push(agent);
                  agentsMap.set(agent.startup_id, existing);
                });
                setStartups((prev) =>
                  prev.map((s) => ({
                    ...s,
                    agents: agentsMap.get(s.id) || [],
                  }))
                );
              }
            });
          }
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") setRealtimeStatus("connected");
        });
      channelsRef.current.push(agentsChannel);

      // Channel 2: New actions
      const actionsChannel = supabase
        .channel("agent-hq-actions")
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "agent_actions" },
          () => {
            setActionsToday((prev) => prev + 1);
          }
        )
        .subscribe();
      channelsRef.current.push(actionsChannel);

      // Channel 3: Approval changes
      const approvalsChannel = supabase
        .channel("agent-hq-approvals")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "agent_approvals" },
          () => {
            supabase
              .from("agent_approvals")
              .select("*", { count: "exact", head: true })
              .eq("status", "pending")
              .then(({ count }) => setPendingApprovals(count || 0));
          }
        )
        .subscribe();
      channelsRef.current.push(approvalsChannel);
    });

    return () => {
      channelsRef.current.forEach((ch) => supabase.removeChannel(ch));
      channelsRef.current = [];
    };
  }, [user, isAdmin, loadData]);

  const handleCommand = async (command: string) => {
    setIsCommandProcessing(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        toast({ title: "Auth required", description: "Please sign in again.", variant: "destructive" });
        return;
      }
      const { data, error } = await supabase.functions.invoke("agent-router", {
        headers: { Authorization: `Bearer ${session.access_token}` },
        body: { command },
      });
      if (error) throw error;
      toast({
        title: "Command dispatched",
        description: data?.message || `"${command}" has been routed.`,
      });
    } catch (err) {
      console.error("Command error:", err);
      toast({
        title: "Command failed",
        description: err instanceof Error ? err.message : "Failed to dispatch command",
        variant: "destructive",
      });
    } finally {
      setIsCommandProcessing(false);
    }
  };

  // -- Auth guard --
  if (authLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }
  if (!user) return <Navigate to="/auth" replace />;
  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-background">
        <Navigation />
        <main className="pt-24 pb-16">
          <div className="container mx-auto px-6">
            <Card className="max-w-md mx-auto">
              <CardHeader className="text-center">
                <CardTitle className="text-destructive">Access Denied</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground text-center mb-4">Admin access required for Agent HQ.</p>
                <Link to="/" className="block text-center text-primary hover:underline">Return Home</Link>
              </CardContent>
            </Card>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <SEOHead
        title="Agent HQ | Sipiteno"
        description="Cross-portfolio agent orchestration console"
        url="https://sipiteno.com/agent-hq"
        noindex
      />
      <Navigation />

      <main className="pt-24 pb-16">
        <div className="container mx-auto px-6">
          <div className="flex gap-8">
            <AgentHQSidebar />

            <div className="flex-1 min-w-0">
              {/* Header */}
              <div className="flex items-center gap-4 mb-8">
                <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
                  <Building2 className="w-6 h-6 text-primary" />
                </div>
                <div className="flex-1">
                  <h1 className="text-3xl font-bold text-foreground">Agent HQ</h1>
                  <p className="text-muted-foreground flex items-center gap-2">
                    Cross-portfolio command console
                    {!isLoading && (
                      <span className="text-xs text-muted-foreground/60">
                        — {totalAgents} agents across {startups.length} startups
                      </span>
                    )}
                    {realtimeStatus === "connected" && (
                      <span className="inline-flex items-center gap-1 text-[10px] text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30 px-1.5 py-0.5 rounded-full">
                        <Radio className="w-2.5 h-2.5" /> LIVE
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {/* Quick Stats */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
                {isLoading ? (
                  <>
                    <StatCardSkeleton />
                    <StatCardSkeleton />
                    <StatCardSkeleton />
                    <StatCardSkeleton />
                  </>
                ) : (
                  <>
                    <Card className="border-border/60 hover:border-primary/20 transition-colors">
                      <CardContent className="p-4 flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                          <Activity className="w-5 h-5 text-primary" />
                        </div>
                        <div>
                          <div className="text-2xl font-bold text-foreground">{totalAgents}</div>
                          <div className="text-xs text-muted-foreground">Total Agents</div>
                        </div>
                      </CardContent>
                    </Card>

                    <Card className="border-border/60 hover:border-primary/20 transition-colors">
                      <CardContent className="p-4 flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 flex items-center justify-center">
                          <Zap className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                        </div>
                        <div>
                          <div className="text-2xl font-bold text-foreground">{runningAgents}</div>
                          <div className="text-xs text-muted-foreground">Running</div>
                        </div>
                      </CardContent>
                    </Card>

                    <Card className="border-border/60 hover:border-primary/20 transition-colors">
                      <CardContent className="p-4 flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/30 flex items-center justify-center">
                          <TrendingUp className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                        </div>
                        <div>
                          <div className="text-2xl font-bold text-foreground">{actionsToday}</div>
                          <div className="text-xs text-muted-foreground">Actions Today</div>
                        </div>
                      </CardContent>
                    </Card>

                    <Card className={`border-border/60 hover:border-primary/20 transition-colors ${pendingApprovals > 0 ? "border-amber-300 dark:border-amber-700" : ""}`}>
                      <CardContent className="p-4 flex items-center gap-3">
                        <div className={pendingApprovals > 0
                          ? "w-10 h-10 rounded-lg bg-amber-50 dark:bg-amber-950/30 flex items-center justify-center"
                          : "w-10 h-10 rounded-lg bg-muted flex items-center justify-center"
                        }>
                          <ShieldCheck className={pendingApprovals > 0
                            ? "w-5 h-5 text-amber-600 dark:text-amber-400"
                            : "w-5 h-5 text-muted-foreground"
                          } />
                        </div>
                        <div>
                          <div className={`text-2xl font-bold ${pendingApprovals > 0 ? "text-amber-600 dark:text-amber-400" : "text-foreground"}`}>
                            {pendingApprovals}
                          </div>
                          <div className="text-xs text-muted-foreground">Pending Approvals</div>
                        </div>
                      </CardContent>
                    </Card>
                  </>
                )}
              </div>

              {/* Command Bar */}
              <div className="mb-8">
                <CommandBar onCommand={handleCommand} isProcessing={isCommandProcessing} />
              </div>

              {/* Portfolio Grid */}
              <div className="mb-6">
                <h2 className="text-lg font-semibold text-foreground mb-1">Portfolio Agents</h2>
                <p className="text-sm text-muted-foreground">
                  All {startups.length} startups with their assigned agents
                </p>
              </div>

              <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
                {isLoading ? (
                  <>
                    <StartupCardSkeleton />
                    <StartupCardSkeleton />
                    <StartupCardSkeleton />
                    <StartupCardSkeleton />
                    <StartupCardSkeleton />
                    <StartupCardSkeleton />
                  </>
                ) : (
                  startups.map((startup) => (
                    <StartupCard
                      key={startup.id}
                      id={startup.id}
                      name={startup.name}
                      domain={startup.domain}
                      category={startup.category as "signal" | "workflow" | "shell"}
                      description={startup.description}
                      agent_role={startup.agent_role}
                      status={startup.status}
                      agents={startup.agents}
                      actionCount={startup.actionCount}
                      pendingApprovals={startup.pendingApprovals}
                    />
                  ))
                )}
              </div>

              {/* Recent Activity */}
              <div className="mt-10">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-semibold text-foreground">Recent Activity</h2>
                  <Link
                    to="/agent-hq/audit"
                    className="text-xs text-primary hover:underline inline-flex items-center gap-1"
                  >
                    <ScrollText className="w-3.5 h-3.5" />
                    Full audit log
                  </Link>
                </div>
                <Card className="border-border/60">
                  <CardContent className="p-6 text-center">
                    {realtimeStatus === "connected" ? (
                      <div className="flex flex-col items-center gap-3 py-4">
                        <div className="w-10 h-10 rounded-full bg-emerald-50 dark:bg-emerald-950/30 flex items-center justify-center">
                          <Radio className="w-5 h-5 text-emerald-500 animate-pulse" />
                        </div>
                        <p className="text-sm text-muted-foreground">
                          Listening for agent activity in real time.
                        </p>
                        <p className="text-xs text-muted-foreground/60">
                          Activity will appear here as agents execute tasks across your portfolio.
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-3 py-4">
                        <Clock className="w-10 h-10 text-muted-foreground/40" />
                        <p className="text-sm text-muted-foreground">
                          {isLoading ? "Connecting to agent network..." : "Agent activity feed will appear here once agents start executing tasks."}
                        </p>
                        {!isLoading && (
                          <p className="text-xs text-muted-foreground/60">
                            Use the command bar above to dispatch your first command.
                          </p>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default AgentHQ;
