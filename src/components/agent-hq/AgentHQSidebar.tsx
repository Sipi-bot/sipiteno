import { NavLink } from "react-router-dom";
import { LayoutDashboard, Building2, ShieldCheck, ScrollText, ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

const navItems = [
  {
    label: "Overview",
    path: "/agent-hq",
    icon: LayoutDashboard,
    end: true,
  },
  {
    label: "Approvals",
    path: "/agent-hq/approvals",
    icon: ShieldCheck,
  },
  {
    label: "Audit Log",
    path: "/agent-hq/audit",
    icon: ScrollText,
  },
];

const AgentHQSidebar = () => {
  return (
    <aside className="w-56 shrink-0 hidden lg:block">
      <div className="sticky top-24 space-y-1">
        {/* Back link */}
        <NavLink
          to="/"
          className="flex items-center gap-2 px-3 py-2 mb-4 text-sm text-muted-foreground hover:text-foreground rounded-lg transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to site
        </NavLink>

        {/* Section header */}
        <div className="px-3 py-2">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-primary" />
            <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Agent HQ
            </span>
          </div>
        </div>

        {/* Nav items */}
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.end}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
                isActive
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              )
            }
          >
            <item.icon className="w-4 h-4" />
            {item.label}
          </NavLink>
        ))}
      </div>
    </aside>
  );
};

export default AgentHQSidebar;
