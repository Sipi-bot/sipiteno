import { Clock, Shield, ShieldAlert, ShieldCheck, ShieldQuestion } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ApprovalCardProps {
  id: string;
  summary: string;
  rationale: string | null;
  riskLevel: "low" | "medium" | "high" | "critical";
  startupName: string;
  agentName: string;
  createdAt: string;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  isProcessing: boolean;
}

const riskConfig: Record<string, { icon: typeof Shield; label: string; className: string }> = {
  low:      { icon: ShieldCheck,    label: "Low Risk",      className: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800" },
  medium:   { icon: Shield,         label: "Medium Risk",   className: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800" },
  high:     { icon: ShieldAlert,    label: "High Risk",     className: "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/30 dark:text-orange-400 dark:border-orange-800" },
  critical: { icon: ShieldQuestion, label: "Critical Risk", className: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-400 dark:border-red-800" },
};

const formatTimeAgo = (dateStr: string) => {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
};

const ApprovalCard = ({ id, summary, rationale, riskLevel, startupName, agentName, createdAt, onApprove, onReject, isProcessing }: ApprovalCardProps) => {
  const risk = riskConfig[riskLevel] ?? riskConfig.medium;
  const RiskIcon = risk.icon;

  return (
    <Card className="border-border/60 hover:border-primary/20 transition-colors">
      <CardContent className="p-5">
        <div className="flex items-start justify-between mb-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className={cn("w-9 h-9 rounded-lg flex items-center justify-center shrink-0", risk.className)}>
              <RiskIcon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h4 className="text-sm font-semibold text-foreground truncate">{summary}</h4>
              <div className="flex items-center gap-2 mt-0.5 text-xs text-muted-foreground">
                <span>{startupName}</span>
                <span>·</span>
                <span>{agentName}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {formatTimeAgo(createdAt)}
                </span>
              </div>
            </div>
          </div>
          <Badge variant="outline" className={cn("shrink-0", risk.className)}>
            {risk.label}
          </Badge>
        </div>

        {rationale && (
          <div className="mb-4 p-3 rounded-lg bg-muted/50 border border-border/40">
            <p className="text-xs text-muted-foreground leading-relaxed italic">
              "{rationale}"
            </p>
          </div>
        )}

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="default"
            className="flex-1"
            onClick={() => onApprove(id)}
            disabled={isProcessing}
          >
            Approve
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="flex-1"
            onClick={() => onReject(id)}
            disabled={isProcessing}
          >
            Reject
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

export default ApprovalCard;
