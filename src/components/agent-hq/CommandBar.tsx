import { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { Search, Command, Loader2, Zap, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface CommandSuggestion {
  id: string;
  label: string;
  description: string;
  startup?: string;
}

const SUGGESTIONS: CommandSuggestion[] = [
  { id: "1", label: "Find upsell opportunities", description: "Scan portfolio for revenue expansion signals", startup: "All startups" },
  { id: "2", label: "Publish this week's best signals", description: "Generate and publish investor brief", startup: "GitDealFlow" },
  { id: "3", label: "Show broken activation", description: "List startups with low trial-to-paid conversion", startup: "All startups" },
  { id: "4", label: "Audit billing anomalies", description: "Check Stripe for failed charges and disputes", startup: "All startups" },
  { id: "5", label: "Generate weekly churn report", description: "Identify at-risk accounts across portfolio", startup: "ChurnLens" },
  { id: "6", label: "Screen recent entities", description: "Run sanctions compliance check on new signups", startup: "SanctionsAI" },
  { id: "7", label: "Process pending voice logs", description: "Convert raw voice to structured reports", startup: "VoiceLogPro" },
  { id: "8", label: "Review pending approvals", description: "Show all actions waiting for human sign-off", startup: "Agent HQ" },
];

interface CommandBarProps {
  onCommand: (command: string) => void;
  isProcessing: boolean;
}

const CommandBar = ({ onCommand, isProcessing }: CommandBarProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  const filtered = query.trim()
    ? SUGGESTIONS.filter(
        (s) =>
          s.label.toLowerCase().includes(query.toLowerCase()) ||
          s.description.toLowerCase().includes(query.toLowerCase())
      )
    : SUGGESTIONS;

  // Reset selection when filtered list changes
  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  // Keyboard shortcut
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
      if (e.key === "Escape" && isOpen) {
        setIsOpen(false);
      }
    },
    [isOpen]
  );

  useEffect(() => {
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  // Focus input on open
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
      setQuery("");
    }
  }, [isOpen]);

  // Lock body scroll when open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => { document.body.style.overflow = ""; };
  }, [isOpen]);

  const executeCommand = (suggestion?: CommandSuggestion) => {
    const cmd = suggestion?.label || query.trim();
    if (!cmd) return;
    onCommand(cmd);
    setIsOpen(false);
    setQuery("");
  };

  const handleListKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => Math.min(prev + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      executeCommand(filtered[selectedIndex]);
    } else if (e.key === "Escape") {
      setIsOpen(false);
    }
  };

  const overlay = isOpen && (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-[100] bg-background/80 backdrop-blur-sm"
      onClick={(e) => { if (e.target === overlayRef.current) setIsOpen(false); }}
    >
      <div className="fixed top-[20%] left-1/2 -translate-x-1/2 w-full max-w-xl px-4">
        <div className="bg-card border border-border rounded-2xl shadow-2xl overflow-hidden">
          {/* Input */}
          <div className="flex items-center gap-3 px-4 py-3 border-b border-border">
            <Search className="w-5 h-5 text-muted-foreground shrink-0" />
            <Input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleListKeyDown}
              placeholder="Issue a command to your agents..."
              className="border-0 bg-transparent h-auto p-0 text-base shadow-none focus-visible:ring-0 placeholder:text-muted-foreground/60"
            />
            <kbd className="hidden sm:inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-muted text-xs text-muted-foreground font-mono border border-border">
              <Command className="w-3 h-3" />K
            </kbd>
            <button
              onClick={() => setIsOpen(false)}
              className="sm:hidden text-muted-foreground hover:text-foreground"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Suggestions */}
          <div className="max-h-64 overflow-y-auto p-2">
            {isProcessing ? (
              <div className="flex items-center justify-center py-8 text-muted-foreground">
                <Loader2 className="w-5 h-5 animate-spin mr-2" />
                Processing command...
              </div>
            ) : filtered.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground text-sm">
                No matching commands. Press Enter to send: "{query}"
              </div>
            ) : (
              filtered.map((suggestion, idx) => (
                <button
                  key={suggestion.id}
                  onClick={() => executeCommand(suggestion)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={cn(
                    "w-full text-left px-3 py-2.5 rounded-lg flex items-center gap-3 transition-colors",
                    idx === selectedIndex
                      ? "bg-primary/10 text-primary"
                      : "text-foreground hover:bg-muted"
                  )}
                >
                  <div className="w-8 h-8 rounded-md bg-primary/10 flex items-center justify-center shrink-0">
                    <Zap className="w-4 h-4 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{suggestion.label}</div>
                    <div className="text-xs text-muted-foreground truncate">
                      {suggestion.description}
                      {suggestion.startup && (
                        <span className="ml-2 text-primary/70">{suggestion.startup}</span>
                      )}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>

          {/* Footer */}
          <div className="px-4 py-2 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
            <span>Navigate with ↑↓ · Enter to execute · Esc to close</span>
            <span>{filtered.length} commands</span>
          </div>
        </div>
      </div>
    </div>
  );

  // Inline trigger button
  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border-2 border-dashed border-border/70 hover:border-primary/50 bg-muted/30 hover:bg-muted/50 transition-all text-left group"
      >
        <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 group-hover:bg-primary/20 transition-colors">
          <Command className="w-4 h-4 text-primary" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-muted-foreground group-hover:text-foreground transition-colors">
            Issue a command to your agents...
          </div>
          <div className="text-xs text-muted-foreground/60">
            Press <kbd className="px-1 py-0.5 rounded bg-muted text-[10px] font-mono border border-border">⌘K</kbd> to open
          </div>
        </div>
      </button>
      {overlay && createPortal(overlay, document.body)}
    </>
  );
};

export default CommandBar;
