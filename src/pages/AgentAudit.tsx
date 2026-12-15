import { useState, useEffect } from "react";
import { Link, Navigate } from "react-router-dom";
import { ScrollText, Loader2, ArrowLeft, Search, Filter, Download } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import SEOHead from "@/components/SEOHead";
import AgentHQSidebar from "@/components/agent-hq/AgentHQSidebar";

interface AuditEntry {
  id: string;
  agent_id: string;
  startup_id: string;
  action_type: string;
  action_name: string;
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  status: string;
  duration_ms: number | null;
  created_at: string;
  completed_at: string | null;
  // Joined
  startup_name?: string;
  agent_name?: string;
}

const statusBadge: Record<string, string> = {
  success: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800",
  failed: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-400 dark:border-red-800",
  running: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/30 dark:text-blue-400 dark:border-blue-800",
  pending: "bg-muted text-muted-foreground border-muted-foreground/20",
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  rejected: "bg-red-50 text-red-700 border-red-200",
};

const AgentAudit = () => {
  const { toast } = useToast();
  const { user, isAdmin, isLoading: authLoading } = useAuth();
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [startupFilter, setStartupFilter] = useState("all");
  const [startups, setStartups] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    if (!user || !isAdmin) return;

    const load = async () => {
      setIsLoading(true);
      try {
        // Load startups for filter
        const { data: startupsData } = await supabase
          .from("startups")
          .select("id, name")
          .order("name");
        setStartups(startupsData || []);

        // Load actions with joins
        const { data, error } = await supabase
          .from("agent_actions")
          .select(`
            *,
            startups:startup_id (name),
            agents:agent_id (display_name)
          `)
          .order("created_at", { ascending: false })
          .limit(100);

        if (error) throw error;

        const enriched = (data || []).map((item: Record<string, unknown>) => ({
          ...item,
          startup_name: (item.startups as { name: string } | null)?.name || "Unknown",
          agent_name: (item.agents as { display_name: string } | null)?.display_name || "Unknown",
        })) as AuditEntry[];

        setEntries(enriched);
      } catch (err) {
        console.error("Failed to load audit log:", err);
      } finally {
        setIsLoading(false);
      }
    };

    load();
  }, [user, isAdmin]);

  const filtered = entries.filter((entry) => {
    if (statusFilter !== "all" && entry.status !== statusFilter) return false;
    if (startupFilter !== "all" && entry.startup_id !== startupFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        entry.action_name.toLowerCase().includes(q) ||
        entry.action_type.toLowerCase().includes(q) ||
        entry.startup_name?.toLowerCase().includes(q) ||
        entry.agent_name?.toLowerCase().includes(q)
      );
    }
    return true;
  });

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
        title="Audit Log | Agent HQ"
        description="Full audit trail of all agent actions"
        url="https://sipiteno.com/agent-hq/audit"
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

              <div className="flex items-center justify-between mb-8">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
                    <ScrollText className="w-6 h-6 text-primary" />
                  </div>
                  <div>
                    <h1 className="text-3xl font-bold text-foreground">Audit Log</h1>
                    <p className="text-muted-foreground">
                      Immutable record of every agent action — {filtered.length} entries
                    </p>
                  </div>
                </div>
                <Button variant="outline" size="sm" disabled>
                  <Download className="w-4 h-4 mr-2" />
                  Export CSV
                </Button>
              </div>

              {/* Filters */}
              <div className="flex flex-col sm:flex-row gap-3 mb-6">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Search actions..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-10"
                  />
                </div>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-[140px]">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="success">Success</SelectItem>
                    <SelectItem value="failed">Failed</SelectItem>
                    <SelectItem value="running">Running</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={startupFilter} onValueChange={setStartupFilter}>
                  <SelectTrigger className="w-[160px]">
                    <SelectValue placeholder="Startup" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Startups</SelectItem>
                    {startups.map((s) => (
                      <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Table */}
              {isLoading ? (
                <div className="flex items-center justify-center py-20">
                  <Loader2 className="w-8 h-8 animate-spin text-primary" />
                </div>
              ) : filtered.length === 0 ? (
                <Card className="border-border/60">
                  <CardContent className="p-8 text-center">
                    <ScrollText className="w-10 h-10 text-muted-foreground/40 mx-auto mb-3" />
                    <p className="text-foreground font-medium mb-1">No audit entries</p>
                    <p className="text-sm text-muted-foreground">
                      {entries.length === 0
                        ? "Agent actions will be logged here once agents start executing tasks."
                        : "No entries match your current filters."}
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-2">
                  {filtered.map((entry) => (
                    <Card key={entry.id} className="border-border/60 hover:border-primary/20 transition-colors">
                      <CardContent className="p-4">
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="text-sm font-medium text-foreground truncate">
                                {entry.action_name}
                              </span>
                              <Badge
                                variant="outline"
                                className={statusBadge[entry.status] || "bg-muted"}
                              >
                                {entry.status}
                              </Badge>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                              <span className="font-mono text-[10px] bg-muted px-1.5 py-0.5 rounded">
                                {entry.action_type}
                              </span>
                              <span>{entry.startup_name}</span>
                              <span>{entry.agent_name}</span>
                              <span>{new Date(entry.created_at).toLocaleString()}</span>
                              {entry.duration_ms != null && (
                                <span>{entry.duration_ms}ms</span>
                              )}
                            </div>
                            {/* Show input/output summary if present */}
                            {entry.input && Object.keys(entry.input).length > 0 && (
                              <div className="mt-2 text-xs text-muted-foreground/70 truncate">
                                Input: {JSON.stringify(entry.input).substring(0, 80)}
                                {JSON.stringify(entry.input).length > 80 ? "…" : ""}
                              </div>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default AgentAudit;
