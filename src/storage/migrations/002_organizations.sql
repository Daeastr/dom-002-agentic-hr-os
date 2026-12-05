-- Migration 002: Organization / Enterprise Accounts

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  plan_tier TEXT NOT NULL CHECK (plan_tier IN ('startup', 'growth', 'enterprise')),
  domain TEXT,
  admin_actor_id TEXT NOT NULL REFERENCES actors(id),
  created_at TEXT NOT NULL
);
