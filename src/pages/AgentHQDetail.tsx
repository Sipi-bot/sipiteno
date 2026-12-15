import { useState, useEffect } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft, ExternalLink, Loader2, Activity, Clock, Zap,
  CheckCircle2, XCircle, AlertTriangle, RefreshCw, Play, Pause
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import SEOHead from "@/components/SEOHead";
import AgentHQSidebar from "@/components/agent-hq/AgentHQSidebar";
import AgentStatusBadge, { type AgentStatus } from "@/components/agent-hq/AgentStatusBadge";

interface Startup {
  id: string;
  name: string;
  domain: string;
  category: string;
  description: string | null;
  agent_role: string;
  agent_goal: string;
  status: string;
}

interface Agent {
  id: string;
  startup_id: string;
  name: string;
  display_name: string;
  goal: string;
  status: string;
  tool_access: string[];
  constraints: Record<string, unknown>;
  last_run_at: string | null;
  error_message: string | null;
}

interface AgentAction {
  id: string;
  action_type: string;
  action_name: string;
  status: string;
  duration_ms: number | null;
  created_at: string;
}

const actionStatusIcon: Record<string, React.ElementType> = {
  success: CheckCircle2,
  failed: XCircle,
  running: RefreshCw,
  pending: Clock,
  approved: CheckCircle2,
  rejected: XCircle,
};

const actionStatusColor: Record<string, string> = {
  success: "text-emerald-500",
  failed: "text-red-500",
  running: "text-blue-500 animate-spin",
  pending: "text-muted-foreground",
  approved: "text-emerald-500",
  rejected: "text-red-500",
};

const AgentHQDetail = () => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [searchParams] = useSearchParams();
  const startupId = searchParams.get("startup");
  const { user, isAdmin, isLoading: authLoading } = useAuth();
  const [startup, setStartup] = useState<Startup | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [actions, setActions] = useState<AgentAction[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!user || !isAdmin || !startupId) return;

    const load = async () => {
      setIsLoading(true);
      try {
        const { data: startupData, error: startupError } = await supabase
          .from("startups")
          .select("*")
          .eq("id", startupId)
          .single();

        if (startupError) throw startupError;
        setStartup(startupData);

        const { data: agentsData } = await supabase
          .from("agents")
          .select("*")
          .eq("startup_id", startupId)
          .order("created_at");
        setAgents(agentsData || []);

        const { data: actionsData } = await supabase
          .from("agent_actions")
          .select("*")
          .eq("startup_id", startupId)
          .order("created_at", { ascending: false })
          .limit(20);
        setActions(actionsData || []);
      } catch (err) {
        console.error("Failed to load startup detail:", err);
        toast({ title: "Error", description: "Failed to load startup details", variant: "destructive" });
      } finally {
        setIsLoading(false);
      }
    };

    load();
  }, [user, isAdmin, startupId, toast]);

  const updateAgentStatus = async (agentId: string, newStatus: string) => {
    const { error } = await supabase
      .from("agents")
      .update({ status: newStatus })
      .eq("id", agentId);

    if (error) {
      toast({ title: "Error", description: "Failed to update agent status", variant: "destructive" });
      return;
    }

    setAgents((prev) =>
      prev.map((a) => (a.id === agentId ? { ...a, status: newStatus } : a))
    );
    toast({ title: "Agent updated", description: `Agent status changed to ${newStatus}` });
  };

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
                <p className="text-sm text-muted-foreground text-center mb-4">Admin access required.</p>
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
        title={`${startup?.name || "Startup"} Agents | Agent HQ`}
        description={`Agent details for ${startup?.name || "startup"}`}
        url={`https://sipiteno.com/agent-hq/detail?startup=${startupId}`}
        noindex
      />
      <Navigation />

      <main className="pt-24 pb-16">
        <div className="container mx-auto px-6">
          <div className="flex gap-8">
            <AgentHQSidebar />

            <div className="flex-1 min-w-0">
              {/* Back + header */}
              <Link
                to="/agent-hq"
                className="inline-flex items-center gap-2 text-muted-foreground hover:text-primary mb-6 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Agent HQ
              </Link>

              {isLoading ? (
                <div className="flex items-center justify-center py-20">
                  <Loader2 className="w-8 h-8 animate-spin text-primary" />
                </div>
              ) : !startup ? (
                <Card>
                  <CardContent className="p-8 text-center">
                    <p className="text-muted-foreground">Startup not found.</p>
                  </CardContent>
                </Card>
              ) : (
                <>
                  {/* Startup header */}
                  <div className="flex items-center gap-4 mb-8">
                    <div className="w-14 h-14 rounded-xl bg-primary/10 flex items-center justify-center text-xl font-bold text-primary">
                      {startup.name[0]}
                    </div>
                    <div>
                      <h1 className="text-2xl font-bold text-foreground">{startup.name}</h1>
                      <a
                        href={`https://${startup.domain}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-muted-foreground hover:text-foreground inline-flex items-center gap-1 transition-colors"
                      >
                        {startup.domain}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <Badge variant="outline" className="ml-auto">{startup.category}</Badge>
                  </div>

                  {/* Goal */}
                  <Card className="border-border/60 mb-8">
                    <CardContent className="p-5">
                      <div className="flex items-start gap-3">
                        <Zap className="w-5 h-5 text-primary mt-0.5 shrink-0" />
                        <div>
                          <h3 className="text-sm font-semibold text-foreground mb-1">Agent Goal</h3>
                          <p className="text-sm text-muted-foreground">{startup.agent_goal}</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Agents List */}
                  <h2 className="text-lg font-semibold text-foreground mb-4">
                    Agents ({agents.length})
                  </h2>
                  <div className="space-y-3 mb-10">
                    {agents.map((agent) => (
                      <Card key={agent.id} className="border-border/60">
                        <CardContent className="p-5">
                          <div className="flex items-start justify-between">
                            <div className="flex items-center gap-3">
                              <AgentStatusBadge status={agent.status as AgentStatus} />
                              <div>
                                <h3 className="text-sm font-semibold text-foreground">{agent.display_name}</h3>
                                <p className="text-xs text-muted-foreground mt-0.5">{agent.goal}</p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1">
                              {agent.status === "paused" && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => updateAgentStatus(agent.id, "idle")}
                                >
                                  <Play className="w-4 h-4" />
                                </Button>
                              )}
                              {agent.status === "running" && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => updateAgentStatus(agent.id, "paused")}
                                >
                                  <Pause className="w-4 h-4" />
                                </Button>
                              )}
                              {agent.status === "idle" && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => updateAgentStatus(agent.id, "running")}
                                >
                                  <Play className="w-4 h-4" />
                                </Button>
                              )}
                            </div>
                          </div>

                          {/* Tools */}
                          {agent.tool_access && Array.isArray(agent.tool_access) && agent.tool_access.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-1.5">
                              {(agent.tool_access as string[]).map((tool) => (
                                <Badge key={tool} variant="secondary" className="text-[10px]">
                                  {tool}
                                </Badge>
                              ))}
                            </div>
                          )}

                          {agent.error_message && (
                            <div className="mt-3 p-2 rounded-lg bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800">
                              <p className="text-xs text-red-700 dark:text-red-400 flex items-center gap-1.5">
                                <AlertTriangle className="w-3 h-3" />
                                {agent.error_message}
                              </p>
                            </div>
                          )}

                          {agent.last_run_at && (
                            <p className="mt-2 text-[11px] text-muted-foreground">
                              Last run: {new Date(agent.last_run_at).toLocaleString()}
                            </p>
                          )}
                        </CardContent>
                      </Card>
                    ))}
                  </div>

                  {/* Recent Actions */}
                  <h2 className="text-lg font-semibold text-foreground mb-4">Recent Actions</h2>
                  {actions.length === 0 ? (
                    <Card className="border-border/60">
                      <CardContent className="p-6 text-center">
                        <Clock className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
                        <p className="text-sm text-muted-foreground">No actions recorded yet.</p>
                      </CardContent>
                    </Card>
                  ) : (
                    <div className="space-y-2">
                      {actions.map((action) => {
                        const Icon = actionStatusIcon[action.status] || Clock;
                        const colorClass = actionStatusColor[action.status] || "text-muted-foreground";
                        return (
                          <Card key={action.id} className="border-border/60 hover:border-primary/20 transition-colors">
                            <CardContent className="p-4 flex items-center gap-3">
                              <Icon className={`w-4 h-4 shrink-0 ${colorClass}`} />
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-foreground truncate">{action.action_name}</p>
                                <p className="text-xs text-muted-foreground">
                                  {action.action_type} · {new Date(action.created_at).toLocaleString()}
                                  {action.duration_ms ? ` · ${action.duration_ms}ms` : ""}
                                </p>
                              </div>
                              <Badge
                                variant="outline"
                                className={
                                  action.status === "success" ? "text-emerald-600 border-emerald-200" :
                                  action.status === "failed" ? "text-red-600 border-red-200" :
                                  ""
                                }
                              >
                                {action.status}
                              </Badge>
                            </CardContent>
                          </Card>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default AgentHQDetail;
