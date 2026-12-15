import { useState, useEffect } from "react";
import { Link, Navigate } from "react-router-dom";
import { ShieldCheck, Loader2, Filter, ArrowLeft } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import SEOHead from "@/components/SEOHead";
import AgentHQSidebar from "@/components/agent-hq/AgentHQSidebar";
import ApprovalCard from "@/components/agent-hq/ApprovalCard";

interface Approval {
  id: string;
  action_id: string;
  agent_id: string;
  startup_id: string;
  summary: string;
  rationale: string | null;
  risk_level: string;
  status: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  expires_at: string | null;
  // Joined data
  startup_name?: string;
  agent_name?: string;
}

const AgentApprovals = () => {
  const { toast } = useToast();
  const { user, isAdmin, isLoading: authLoading } = useAuth();
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !isAdmin) return;

    const load = async () => {
      setIsLoading(true);
      try {
        const { data, error } = await supabase
          .from("agent_approvals")
          .select(`
            *,
            startups:startup_id (name),
            agents:agent_id (display_name)
          `)
          .order("created_at", { ascending: false });

        if (error) throw error;

        const enriched = (data || []).map((item: Record<string, unknown>) => ({
          ...item,
          startup_name: (item.startups as { name: string } | null)?.name || "Unknown",
          agent_name: (item.agents as { display_name: string } | null)?.display_name || "Unknown",
        })) as Approval[];

        setApprovals(enriched);
      } catch (err) {
        console.error("Failed to load approvals:", err);
      } finally {
        setIsLoading(false);
      }
    };

    load();
  }, [user, isAdmin]);

  const handleApprove = async (id: string) => {
    setProcessingId(id);
    try {
      const { error } = await supabase
        .from("agent_approvals")
        .update({
          status: "approved",
          reviewed_by: user?.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq("id", id);

      if (error) throw error;

      setApprovals((prev) =>
        prev.map((a) => (a.id === id ? { ...a, status: "approved", reviewed_at: new Date().toISOString() } : a))
      );
      toast({ title: "Approved", description: "Action has been approved." });
    } catch (err) {
      toast({ title: "Error", description: "Failed to approve action.", variant: "destructive" });
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (id: string) => {
    setProcessingId(id);
    try {
      const { error } = await supabase
        .from("agent_approvals")
        .update({
          status: "rejected",
          reviewed_by: user?.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq("id", id);

      if (error) throw error;

      setApprovals((prev) =>
        prev.map((a) => (a.id === id ? { ...a, status: "rejected", reviewed_at: new Date().toISOString() } : a))
      );
      toast({ title: "Rejected", description: "Action has been rejected." });
    } catch (err) {
      toast({ title: "Error", description: "Failed to reject action.", variant: "destructive" });
    } finally {
      setProcessingId(null);
    }
  };

  const pendingCount = approvals.filter((a) => a.status === "pending").length;
  const resolvedApprovals = approvals.filter((a) => a.status !== "pending");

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
        title="Approvals | Agent HQ"
        description="Pending agent action approvals"
        url="https://sipiteno.com/agent-hq/approvals"
        noindex
      />
      <Navigation />

      <main className="pt-24 pb-16">
        <div className="container mx-auto px-6">
          <div className="flex gap-8">
            <AgentHQSidebar />

            <div className="flex-1 min-w-0">
              <Link
                to="/agent-hq"
                className="inline-flex items-center gap-2 text-muted-foreground hover:text-primary mb-6 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Agent HQ
              </Link>

              <div className="flex items-center gap-4 mb-8">
                <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
                  <ShieldCheck className="w-6 h-6 text-primary" />
                </div>
                <div>
                  <h1 className="text-3xl font-bold text-foreground">Approvals</h1>
                  <p className="text-muted-foreground">
                    Human-in-the-loop review queue — {pendingCount} pending
                  </p>
                </div>
              </div>

              {isLoading ? (
                <div className="flex items-center justify-center py-20">
                  <Loader2 className="w-8 h-8 animate-spin text-primary" />
                </div>
              ) : (
                <>
                  {/* Pending */}
                  {approvals.filter((a) => a.status === "pending").length === 0 ? (
                    <Card className="border-border/60 mb-8">
                      <CardContent className="p-8 text-center">
                        <ShieldCheck className="w-10 h-10 text-emerald-500 mx-auto mb-3" />
                        <p className="text-foreground font-medium mb-1">All clear</p>
                        <p className="text-sm text-muted-foreground">
                          No actions pending approval. Agents are operating within safe boundaries.
                        </p>
                      </CardContent>
                    </Card>
                  ) : (
                    <div className="mb-8">
                      <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                        Pending ({pendingCount})
                      </h2>
                      <div className="grid md:grid-cols-2 gap-4">
                        {approvals
                          .filter((a) => a.status === "pending")
                          .map((approval) => (
                            <ApprovalCard
                              key={approval.id}
                              id={approval.id}
                              summary={approval.summary}
                              rationale={approval.rationale}
                              riskLevel={approval.risk_level as "low" | "medium" | "high" | "critical"}
                              startupName={approval.startup_name || "Unknown"}
                              agentName={approval.agent_name || "Unknown"}
                              createdAt={approval.created_at}
                              onApprove={handleApprove}
                              onReject={handleReject}
                              isProcessing={processingId === approval.id}
                            />
                          ))}
                      </div>
                    </div>
                  )}

                  {/* Resolved */}
                  {resolvedApprovals.length > 0 && (
                    <div>
                      <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                        Recently Resolved ({resolvedApprovals.length})
                      </h2>
                      <div className="space-y-2">
                        {resolvedApprovals.slice(0, 10).map((approval) => (
                          <Card key={approval.id} className="border-border/40 opacity-60 hover:opacity-100 transition-opacity">
                            <CardContent className="p-4 flex items-center gap-3">
                              <div className={`w-2 h-2 rounded-full ${
                                approval.status === "approved" ? "bg-emerald-500" : "bg-red-500"
                              }`} />
                              <div className="flex-1 min-w-0">
                                <p className="text-sm text-foreground truncate">{approval.summary}</p>
                                <p className="text-xs text-muted-foreground">
                                  {approval.startup_name} · {approval.agent_name} ·{" "}
                                  {approval.status} ·{" "}
                                  {approval.reviewed_at ? new Date(approval.reviewed_at).toLocaleString() : ""}
                                </p>
                              </div>
                            </CardContent>
                          </Card>
                        ))}
                      </div>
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

export default AgentApprovals;
