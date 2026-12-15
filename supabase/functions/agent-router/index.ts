// Supabase Edge Function: agent-router
// Receives natural language commands and routes them to the appropriate startup agent.
// Creates audit trail entries for full traceability.
//
// Deploy: supabase functions deploy agent-router
// Config: verify_jwt = true (in supabase/config.toml)

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

// -- Type definitions --
interface CommandRouting {
  startupMatch: string;
  actionType: string;
  actionName: string;
}

interface CommandBody {
  command: string;
  options?: {
    requireApproval?: boolean;
    priority?: "low" | "medium" | "high";
  };
}

// -- Keyword-based command routing map --
// Each key is a lowercase keyword fragment present in natural language commands.
// When a match is found, the command is routed to the corresponding startup.
const COMMAND_ROUTING: Record<string, CommandRouting> = {
  // Portfolio-wide
  "upsell":           { startupMatch: "",           actionType: "portfolio.scan",       actionName: "Portfolio upsell opportunity scan" },
  "broken activation":{ startupMatch: "",           actionType: "portfolio.scan",       actionName: "Activation health scan across startups" },
  "billing anomal":   { startupMatch: "",           actionType: "portfolio.audit",      actionName: "Portfolio billing anomaly audit" },
  "weekly report":    { startupMatch: "",           actionType: "portfolio.report",     actionName: "Weekly portfolio summary" },
  "all startups":     { startupMatch: "",           actionType: "portfolio.health",     actionName: "Full portfolio health check" },

  // GitDealFlow / Signals
  "signal":           { startupMatch: "gitdealflow",actionType: "signal.scan",          actionName: "Scan for startup acceleration signals" },
  "publish":          { startupMatch: "signals",    actionType: "report.publish",       actionName: "Publish weekly signal rankings" },
  "investor brief":   { startupMatch: "gitdealflow",actionType: "report.generate",      actionName: "Generate investor brief" },
  "rank":             { startupMatch: "signals",    actionType: "signal.rank",          actionName: "Re-rank startup signals" },

  // ChurnLens
  "churn":            { startupMatch: "churnlens",  actionType: "churn.detect",         actionName: "Churn risk detection scan" },
  "retention":        { startupMatch: "churnlens",  actionType: "retention.analyze",    actionName: "Retention analysis and save-playbook" },
  "at-risk":          { startupMatch: "churnlens",  actionType: "churn.identify",       actionName: "Identify at-risk accounts" },

  // SanctionsAI
  "compliance":       { startupMatch: "sanctionsai",actionType: "compliance.screen",    actionName: "Sanctions compliance screening" },
  "sanctions":        { startupMatch: "sanctionsai",actionType: "compliance.screen",    actionName: "Sanctions entity screening" },
  "screen":           { startupMatch: "sanctionsai",actionType: "compliance.screen",    actionName: "Entity screening run" },

  // VoiceLogPro
  "voice":            { startupMatch: "voicelogpro",actionType: "voice.process",        actionName: "Process pending voice logs" },
  "transcri":         { startupMatch: "voicelogpro",actionType: "voice.transcribe",     actionName: "Transcribe voice recordings" },
  "diari":            { startupMatch: "voicelogpro",actionType: "voice.diarize",        actionName: "Speaker diarization run" },

  // CarShake
  "car":              { startupMatch: "carshake",   actionType: "evidence.verify",      actionName: "Verify damage evidence" },
  "damage":           { startupMatch: "carshake",   actionType: "evidence.compare",     actionName: "Compare before/after vehicle evidence" },
  "claim":            { startupMatch: "carshake",   actionType: "evidence.package",     actionName: "Assemble claim dispute package" },

  // UnlockSaaS
  "saas":             { startupMatch: "unlocksaas", actionType: "revenue.activate",     actionName: "Revenue activation diagnostics" },
  "revenue":          { startupMatch: "unlocksaas", actionType: "revenue.analyze",      actionName: "Revenue conversion analysis" },
  "conversion":       { startupMatch: "unlocksaas", actionType: "revenue.convert",      actionName: "Conversion funnel check" },

  // Invisible Exit
  "exit":             { startupMatch: "invisibleexit",actionType: "progress.coach",     actionName: "User progress coaching check" },
  "freedom":          { startupMatch: "invisibleexit",actionType: "progress.milestone", actionName: "Freedom number milestone check" },
  "launch":           { startupMatch: "invisibleexit",actionType: "progress.launch",    actionName: "Launch readiness assessment" },
  "niche":            { startupMatch: "invisibleexit",actionType: "progress.validate",  actionName: "Niche validation check" },

  // Sipiteno / Orchestrator
  "approval":         { startupMatch: "sipiteno",   actionType: "orchestrator.review",  actionName: "Review pending approvals" },
  "status":           { startupMatch: "sipiteno",   actionType: "orchestrator.status",  actionName: "Full system status report" },
  "deploy":           { startupMatch: "sipiteno",   actionType: "orchestrator.deploy",  actionName: "Deployment verification" },
};

function routeCommand(command: string): CommandRouting {
  const lower = command.toLowerCase();

  // Try exact keyword matches first
  for (const [keyword, routing] of Object.entries(COMMAND_ROUTING)) {
    if (lower.includes(keyword)) {
      return routing;
    }
  }

  // Fallback: route to orchestrator as generic task
  const truncated = command.length > 80 ? command.substring(0, 77) + "..." : command;
  return {
    startupMatch: "sipiteno",
    actionType: "orchestrator.task",
    actionName: truncated,
  };
}

// -- Main handler --
Deno.serve(async (req: Request) => {
  const requestId = crypto.randomUUID();
  const startTime = Date.now();

  // CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
      },
    });
  }

  if (req.method !== "POST") {
    return new Response(
      JSON.stringify({ error: "Method not allowed", requestId }),
      {
        status: 405,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      },
    );
  }

  try {
    const body: CommandBody = await req.json();
    const { command, options } = body;

    if (!command || typeof command !== "string" || command.trim().length === 0) {
      return new Response(
        JSON.stringify({ error: "Command is required", requestId }),
        {
          status: 400,
          headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
        },
      );
    }

    // Create Supabase client with auth context
    const authHeader = req.headers.get("Authorization") || "";
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_ANON_KEY") || "";

    if (!supabaseUrl || !supabaseKey) {
      console.error(`[${requestId}] Missing Supabase environment variables`);
      return new Response(
        JSON.stringify({ error: "Server configuration error", requestId }),
        {
          status: 500,
          headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
        },
      );
    }

    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false },
      global: { headers: { Authorization: authHeader } },
    });

    // Verify user is authenticated
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      console.warn(`[${requestId}] Unauthenticated request`);
      return new Response(
        JSON.stringify({ error: "Authentication required", requestId }),
        {
          status: 401,
          headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
        },
      );
    }

    // Verify admin role
    const { data: roleData } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("role", "admin")
      .maybeSingle();

    if (!roleData) {
      console.warn(`[${requestId}] Non-admin user ${user.id} attempted command`);
      return new Response(
        JSON.stringify({ error: "Admin access required", requestId }),
        {
          status: 403,
          headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
        },
      );
    }

    // Route the command
    const routing = routeCommand(command);
    console.log(`[${requestId}] Command: "${command}" → ${routing.actionType} (match: ${routing.startupMatch})`);

    // Find matching startup(s)
    let startupId: string | null = null;
    let startupName = "Orchestrator";

    if (routing.startupMatch) {
      const { data: startups } = await supabase
        .from("startups")
        .select("id, name")
        .ilike("domain", `%${routing.startupMatch}%`)
        .limit(1);

      if (startups && startups.length > 0) {
        startupId = startups[0].id;
        startupName = startups[0].name;
      }
    }

    // If no specific startup matched but it's a portfolio-wide command, use Sipiteno
    if (!startupId && !routing.startupMatch) {
      const { data: orchestrator } = await supabase
        .from("startups")
        .select("id, name")
        .eq("domain", "sipiteno.com")
        .single();

      if (orchestrator) {
        startupId = orchestrator.id;
        startupName = orchestrator.name;
      }
    }

    // Find agent for this startup
    let agentId: string | null = null;
    if (startupId) {
      const { data: agents } = await supabase
        .from("agents")
        .select("id")
        .eq("startup_id", startupId)
        .limit(1);
      agentId = agents?.[0]?.id || null;
    }

    if (!startupId || !agentId) {
      console.warn(`[${requestId}] No startup/agent found for match: ${routing.startupMatch}`);
      return new Response(
        JSON.stringify({
          success: false,
          message: `No matching startup found for command. Try a more specific command.`,
          requestId,
        }),
        {
          status: 404,
          headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
        },
      );
    }

    // Create audit action record
    const { error: actionError } = await supabase.from("agent_actions").insert({
      agent_id: agentId,
      startup_id: startupId,
      action_type: routing.actionType,
      action_name: routing.actionName,
      input: {
        command,
        routed_by: user.id,
        keyword_match: routing.startupMatch,
        options: options || {},
        request_id: requestId,
      },
      status: "pending",
    });

    if (actionError) {
      console.error(`[${requestId}] Failed to create action record:`, actionError);
      // Don't fail the request — the routing was successful even if audit logging failed
    }

    // If high-risk and approval required, create an approval record
    if (options?.requireApproval && actionError === null) {
      const { data: actionData } = await supabase
        .from("agent_actions")
        .select("id")
        .eq("input->>request_id", requestId)
        .order("created_at", { ascending: false })
        .limit(1)
        .single();

      if (actionData) {
        await supabase.from("agent_approvals").insert({
          action_id: actionData.id,
          agent_id: agentId,
          startup_id: startupId,
          summary: routing.actionName,
          rationale: `Auto-generated approval for command: "${command}"`,
          risk_level: options.priority === "high" ? "high" : "medium",
          status: "pending",
        });
      }
    }

    const duration = Date.now() - startTime;
    console.log(`[${requestId}] Completed in ${duration}ms`);

    return new Response(
      JSON.stringify({
        success: true,
        message: `Command routed: "${routing.actionName}" → ${startupName}`,
        requestId,
        routing: {
          startup: startupName,
          startupId,
          agentId,
          actionType: routing.actionType,
          actionName: routing.actionName,
        },
        durationMs: duration,
      }),
      {
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      },
    );
  } catch (err) {
    const duration = Date.now() - startTime;
    console.error(`[${requestId}] Unhandled error (${duration}ms):`, err);
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Internal server error",
        requestId,
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      },
    );
  }
});
