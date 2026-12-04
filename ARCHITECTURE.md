# Architecture — Agentic HR OS (`dom-002-agentic-hr-os`)

- **Delivery Type:** `operational-application`
- **Runtime:** Node.js `>=24.18.0 <25.0.0` (ESM, zero external npm dependencies)
- **Adopted Components:** `comp-telemetry-logger@1.0.0` (template-adopted, wired to stdout JSON sink)

## Layer Topology
1. **HTTP & CSP-Safe UI (`src/server.mjs`, `src/ui.mjs`):** `node:http` server, `/health`, `/ready`, `/api/v1/*`, `timingSafeEqual` CSRF, login rate limiting, 64 KB body limit (`413`), externalized `/app.js` with `script-src 'self'` (no `'unsafe-inline'`), HTML-escaped rendering.
2. **Authentication & HR Policy (`src/auth/auth.mjs`, `src/auth/policy.mjs`):** Separate local human accounts (`scrypt` + DB sessions) and scoped revocable agent tokens (SHA-256 hashed at rest). Strict `external_recruiter` boundary isolation, self-only employee PII access, and human-only final HR approvals with Separation of Duties.
3. **Stage-Gated HR Service (`src/services/hr-service.mjs`):** Transactional candidate pipeline (`applied -> interviewing -> offer_pending_approval -> hired`) and employee lifecycle stages (`onboarding`, `documentation`, `training`, `performance_review`, `benefits_attendance`, `offboarding`) enforcing required documentation and human approvals before completion.
4. **HR Telemetry (`src/domain/telemetry.mjs`):** Computes all 8 confirmed HR telemetry signals from SQLite + `dataQualityIssues`.
5. **Replaceable SQLite Persistence (`src/storage/sqlite-store.mjs`, `src/storage/migrations/001_initial.sql`):** WAL, FK, versioned migrations, `BEGIN IMMEDIATE` transactions, `PRAGMA integrity_check`, online `backup()`, and append-only `audit_events` triggers.
