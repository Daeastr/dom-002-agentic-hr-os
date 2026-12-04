-- Migration 001: Agentic HR OS Schema (SQLite WAL + FK + Append-Only Audit)

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS actors (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('hr_executive', 'hr_admin', 'recruiter', 'manager', 'employee', 'external_recruiter')),
  tier TEXT NOT NULL CHECK (tier IN ('HR Executive', 'HR Department', 'HR Function', 'Employee or Candidate Workflow')),
  department_id TEXT,
  reports_to TEXT REFERENCES actors(id),
  active INTEGER NOT NULL DEFAULT 1,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  actor_id TEXT NOT NULL UNIQUE REFERENCES actors(id),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  csrf_token TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  idle_expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_identities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES actors(id),
  scopes_json TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_tokens (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES agent_identities(id),
  token_hash TEXT NOT NULL UNIQUE,
  scopes_json TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS hr_companions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('Management', 'Operational', 'Execution')),
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS candidates (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  role_applied TEXT NOT NULL,
  department_id TEXT NOT NULL,
  source_actor_id TEXT NOT NULL REFERENCES actors(id),
  status TEXT NOT NULL CHECK (status IN ('applied', 'screening', 'interviewing', 'offer_pending_approval', 'hired', 'rejected')),
  approved_by TEXT REFERENCES actors(id),
  rejection_reason TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  applied_at TEXT NOT NULL,
  hired_at TEXT
);

CREATE TABLE IF NOT EXISTS interview_feedback (
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES candidates(id),
  interviewer_id TEXT NOT NULL REFERENCES actors(id),
  recommendation TEXT NOT NULL CHECK (recommendation IN ('strong_yes', 'yes', 'no', 'strong_no')),
  notes TEXT NOT NULL,
  submitted_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS employees (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL UNIQUE REFERENCES actors(id),
  candidate_id TEXT REFERENCES candidates(id),
  full_name TEXT NOT NULL,
  department_id TEXT NOT NULL,
  manager_id TEXT REFERENCES actors(id),
  lifecycle_status TEXT NOT NULL CHECK (lifecycle_status IN ('onboarding', 'active', 'offboarding', 'separated')),
  start_date TEXT NOT NULL,
  separation_approved_by TEXT REFERENCES actors(id),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lifecycle_stages (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  stage_type TEXT NOT NULL CHECK (stage_type IN ('onboarding', 'documentation', 'training', 'performance_review', 'benefits_attendance', 'offboarding')),
  title TEXT NOT NULL,
  companion_id TEXT NOT NULL REFERENCES hr_companions(id),
  required_docs_json TEXT NOT NULL,
  requires_human_approval INTEGER NOT NULL DEFAULT 1,
  due_date TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending', 'in_progress', 'awaiting_approval', 'completed', 'rejected')),
  approved_by TEXT REFERENCES actors(id),
  rejection_reason TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS stage_documents (
  id TEXT PRIMARY KEY,
  stage_id TEXT NOT NULL REFERENCES lifecycle_stages(id),
  doc_type TEXT NOT NULL,
  submitted_by TEXT NOT NULL REFERENCES actors(id),
  summary TEXT NOT NULL,
  artifact_ref TEXT,
  submitted_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  timestamp TEXT NOT NULL,
  principal_type TEXT NOT NULL CHECK (principal_type IN ('human', 'agent', 'system')),
  principal_id TEXT NOT NULL,
  actor_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  previous_state_json TEXT,
  new_state_json TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('committed', 'denied')),
  evidence_refs_json TEXT,
  correlation_id TEXT NOT NULL,
  auth_context_json TEXT
);

CREATE TRIGGER IF NOT EXISTS trg_hr_audit_no_update
BEFORE UPDATE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'audit_events is append-only and cannot be updated');
END;

CREATE TRIGGER IF NOT EXISTS trg_hr_audit_no_delete
BEFORE DELETE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'audit_events is append-only and cannot be deleted');
END;
