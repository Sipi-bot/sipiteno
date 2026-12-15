import { cn } from "@/lib/utils";

export type AgentStatus = "idle" | "running" | "paused" | "error" | "completed";

const statusConfig: Record<AgentStatus, { label: string; className: string; dotClass: string }> = {
  idle:      { label: "Idle",      className: "bg-muted text-muted-foreground border-muted-foreground/20", dotClass: "bg-muted-foreground/50" },
  running:   { label: "Running",   className: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800", dotClass: "bg-emerald-500 animate-pulse" },
  paused:    { label: "Paused",    className: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800", dotClass: "bg-amber-500" },
  error:     { label: "Error",     className: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-400 dark:border-red-800", dotClass: "bg-red-500" },
  completed: { label: "Completed", className: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/30 dark:text-blue-400 dark:border-blue-800", dotClass: "bg-blue-500" },
};

interface AgentStatusBadgeProps {
  status: AgentStatus;
  className?: string;
  showDot?: boolean;
}

const AgentStatusBadge = ({ status, className, showDot = true }: AgentStatusBadgeProps) => {
  const config = statusConfig[status] ?? statusConfig.idle;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border transition-colors",
        config.className,
        className
      )}
    >
      {showDot && (
        <span className={cn("w-1.5 h-1.5 rounded-full", config.dotClass)} />
      )}
      {config.label}
    </span>
  );
};

export default AgentStatusBadge;
