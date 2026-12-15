import { Link } from "react-router-dom";
import { ExternalLink, ArrowRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import AgentStatusBadge, { type AgentStatus } from "./AgentStatusBadge";

interface StartupAgent {
  id: string;
  display_name: string;
  status: string;
  goal: string;
}

interface StartupCardProps {
  id: string;
  name: string;
  domain: string;
  category: "signal" | "workflow" | "shell";
  description: string | null;
  agent_role: string;
  status: string;
  agents: StartupAgent[];
  actionCount: number;
  pendingApprovals: number;
}

const categoryBadge: Record<string, { label: string; className: string }> = {
  signal:   { label: "Signal Engine",   className: "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/30 dark:text-violet-400 dark:border-violet-800" },
  workflow: { label: "Workflow Engine", className: "bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/30 dark:text-cyan-400 dark:border-cyan-800" },
  shell:    { label: "Orchestration",   className: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/30 dark:text-rose-400 dark:border-rose-800" },
};

const StartupCard = ({ id, name, domain, category, description, agent_role, agents, actionCount, pendingApprovals }: StartupCardProps) => {
  const cat = categoryBadge[category] ?? categoryBadge.signal;

  return (
    <Card className="group hover:shadow-md transition-all duration-200 border-border/60 hover:border-primary/30">
      <CardContent className="p-5">
        <div className="flex items-start justify-between mb-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center text-sm font-bold text-primary">
              {name[0]}
            </div>
            <div>
              <h3 className="text-base font-semibold text-foreground group-hover:text-primary transition-colors">
                {name}
              </h3>
              <a
                href={`https://${domain}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 transition-colors"
              >
                {domain}
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
          <Badge variant="outline" className={cat.className}>
            {cat.label}
          </Badge>
        </div>

        <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
          {description || agent_role}
        </p>

        {/* Agents mini-list */}
        <div className="space-y-1.5 mb-4">
          {agents.map((agent) => (
            <div key={agent.id} className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground truncate max-w-[180px]">{agent.display_name}</span>
              <AgentStatusBadge status={agent.status as AgentStatus} showDot />
            </div>
          ))}
        </div>

        {/* Stats row */}
        <div className="flex items-center gap-4 text-xs text-muted-foreground mb-4 pb-4 border-b border-border/50">
          <span>{agents.length} agent{agents.length !== 1 ? "s" : ""}</span>
          <span>{actionCount} action{actionCount !== 1 ? "s" : ""}</span>
          {pendingApprovals > 0 && (
            <span className="text-amber-600 font-medium">{pendingApprovals} pending</span>
          )}
        </div>

        <Link to={`/agent-hq/detail?startup=${id}`}>
          <Button variant="ghost" size="sm" className="w-full justify-between group/btn">
            View agent details
            <ArrowRight className="w-4 h-4 transition-transform group-hover/btn:translate-x-1" />
          </Button>
        </Link>
      </CardContent>
    </Card>
  );
};

export default StartupCard;
