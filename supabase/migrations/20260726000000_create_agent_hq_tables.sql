-- ============================================================
-- Agent HQ — Cross-Portfolio Orchestration Tables
-- Purpose: Central command console for managing AI agents
--          across all 10 portfolio startups.
-- ============================================================

-- 1. Portfolio Startups Registry
CREATE TABLE IF NOT EXISTS public.startups (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL,
  domain        TEXT NOT NULL UNIQUE,
  category      TEXT NOT NULL CHECK (category IN ('signal', 'workflow', 'shell')),
  description   TEXT,
  agent_role    TEXT NOT NULL,          -- e.g. 'Signal analyst agent'
  agent_goal    TEXT NOT NULL,          -- e.g. 'Detect unusual startup momentum, classify signals, draft investor briefs'
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'maintenance')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Agent Registry — one row per agent instance
CREATE TABLE IF NOT EXISTS public.agents (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  startup_id    UUID NOT NULL REFERENCES public.startups(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,          -- e.g. 'gitdealflow-signal-analyst'
  display_name  TEXT NOT NULL,          -- e.g. 'Signal Analyst'
  goal          TEXT NOT NULL,          -- what this agent owns
  status        TEXT NOT NULL DEFAULT 'idle' CHECK (status IN ('idle', 'running', 'paused', 'error', 'completed')),
  tool_access   JSONB NOT NULL DEFAULT '[]',  -- ["billing.refund", "lead.score", ...]
  constraints   JSONB NOT NULL DEFAULT '{}',  -- {"max_refund": 500, "requires_approval": true, ...}
  last_run_at   TIMESTAMPTZ,
  error_message TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Immutable Audit Log — every action by every agent
CREATE TABLE IF NOT EXISTS public.agent_actions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id      UUID NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  startup_id    UUID NOT NULL REFERENCES public.startups(id) ON DELETE CASCADE,
  action_type   TEXT NOT NULL,          -- e.g. 'lead.score', 'billing.refund', 'report.publish'
  action_name   TEXT NOT NULL,          -- human-readable: "Scored 15 leads from PostHog export"
  input         JSONB DEFAULT '{}',
  output        JSONB DEFAULT '{}',
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'running', 'success', 'failed', 'rejected')),
  duration_ms   INTEGER,               -- how long the action took
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at  TIMESTAMPTZ
);

-- Index for querying recent actions by startup/agent
CREATE INDEX IF NOT EXISTS idx_agent_actions_startup ON public.agent_actions(startup_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_actions_agent  ON public.agent_actions(agent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_actions_status ON public.agent_actions(status, created_at DESC);

-- 4. Human-in-the-Loop Approvals
CREATE TABLE IF NOT EXISTS public.agent_approvals (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action_id     UUID NOT NULL REFERENCES public.agent_actions(id) ON DELETE CASCADE,
  agent_id      UUID NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  startup_id    UUID NOT NULL REFERENCES public.startups(id) ON DELETE CASCADE,
  summary       TEXT NOT NULL,          -- one-liner: "Refund $149 to user@example.com"
  rationale     TEXT,                   -- agent's reasoning for this action
  risk_level    TEXT NOT NULL DEFAULT 'medium' CHECK (risk_level IN ('low', 'medium', 'high', 'critical')),
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'expired')),
  reviewed_by   UUID REFERENCES auth.users(id),
  reviewed_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at    TIMESTAMPTZ              -- optional auto-expiry
);

CREATE INDEX IF NOT EXISTS idx_agent_approvals_pending ON public.agent_approvals(status, created_at DESC)
  WHERE status = 'pending';

-- 5. Event Stream — inter-agent communication
CREATE TABLE IF NOT EXISTS public.agent_events (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type      TEXT NOT NULL,        -- e.g. 'signal.detected', 'churn.risk_high', 'billing.anomaly'
  source_agent_id UUID REFERENCES public.agents(id) ON DELETE SET NULL,
  source_startup_id UUID REFERENCES public.startups(id) ON DELETE SET NULL,
  target_startup_id UUID REFERENCES public.startups(id) ON DELETE SET NULL,
  target_agent_id UUID REFERENCES public.agents(id) ON DELETE SET NULL,
  payload         JSONB NOT NULL DEFAULT '{}',
  severity        TEXT DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
  acknowledged    BOOLEAN NOT NULL DEFAULT false,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_events_unack  ON public.agent_events(acknowledged, created_at DESC)
  WHERE acknowledged = false;
CREATE INDEX IF NOT EXISTS idx_agent_events_startup ON public.agent_events(source_startup_id, created_at DESC);

-- ============================================================
-- Helper: Update updated_at timestamps automatically
-- ============================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_startups_updated_at') THEN
    CREATE TRIGGER trg_startups_updated_at
      BEFORE UPDATE ON public.startups
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_agents_updated_at') THEN
    CREATE TRIGGER trg_agents_updated_at
      BEFORE UPDATE ON public.agents
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END;
$$;

-- ============================================================
-- Seed: The 10 Portfolio Startups
-- ============================================================
INSERT INTO public.startups (name, domain, category, description, agent_role, agent_goal)
VALUES
  ('GitDealFlow',    'gitdealflow.com',     'signal',   'GitHub-based investor deal-flow signal tool',                       'Signal analyst agent',     'Detect unusual startup momentum, classify signals, draft investor briefs'),
  ('Signals',        'signals.gitdealflow.com','signal','Public dataset and methodology layer for engineering acceleration signals','Research/reporting agent','Publish rankings, explain signal types, maintain evidence ledger'),
  ('Invisible Exit', 'invisibleexit.com',   'workflow', 'Anonymous side-business platform with AI tools for employed founders','Progress coach agent',    'Move users from freedom-number to launch, with next-step orchestration'),
  ('UnlockSaaS',     'unlocksaas.com',      'workflow', 'Playbook for getting a shipped SaaS to its first paying customer',    'Revenue activation agent', 'Diagnose why a launched SaaS is not converting and assign weekly actions'),
  ('VoiceLogPro',    'voicelogpro.com',     'workflow', 'Voice logging, transcription, diarization, and searchable reporting',  'Documentation agent',      'Turn raw voice into structured reports, QA checks, summaries, and compliance outputs'),
  ('CarShake',       'carshake.online',     'workflow', 'Free valet damage-proof workflow with hashed scans and QR handover',   'Incident evidence agent',  'Guide capture flow, verify proof completeness, compare evidence, produce claim package'),
  ('ChurnLens',      'churnlens.site',      'signal',   'Churn-focused retention analysis product',                             'Retention agent',          'Detect churn risk, explain why, and trigger save-playbooks'),
  ('SanctionsAI',    'sanctionsai.dev',     'signal',   'Sanctions/compliance verification engine',                            'Compliance verification agent','Screen entities, explain hits, log evidence, request human sign-off'),
  ('Sipiteno',       'sipiteno.com',        'shell',    'Cross-portfolio orchestrator and consulting hub',                     'Router/orchestrator agent','Act as umbrella workflow surface and cross-portfolio command layer'),
  ('Sipi',           'sipi.tech',           'shell',    'Personal agent OS and command layer',                                 'Personal agent OS',        'Central command interface routing work to the right product-agent')
ON CONFLICT (domain) DO NOTHING;

-- ============================================================
-- Seed: One agent per startup (the "default" agent for each)
-- ============================================================
DO $$
DECLARE
  s RECORD;
BEGIN
  FOR s IN SELECT id, agent_role, agent_goal, domain FROM public.startups LOOP
    INSERT INTO public.agents (startup_id, name, display_name, goal, status, tool_access, constraints)
    VALUES (
      s.id,
      replace(s.domain, '.', '-') || '-agent',
      s.agent_role,
      s.agent_goal,
      'idle',
      '["webhook.receive", "api.call", "report.generate", "email.send"]'::jsonb,
      jsonb_build_object('requires_approval', true, 'max_retries', 3, 'rate_limit_per_minute', 10)
    )
    ON CONFLICT DO NOTHING;
  END LOOP;
END;
$$;

-- ============================================================
-- Enable Realtime for live dashboard updates
-- ============================================================
ALTER PUBLICATION supabase_realtime ADD TABLE public.agents;
ALTER PUBLICATION supabase_realtime ADD TABLE public.agent_actions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.agent_approvals;
ALTER PUBLICATION supabase_realtime ADD TABLE public.agent_events;
