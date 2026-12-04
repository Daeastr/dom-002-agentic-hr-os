# Agentic HR OS (`dom-002-agentic-hr-os`)

Independent operational HR application with stage-gated candidate and employee lifecycle workflows, human-only final HR approvals, external recruiter isolation, and SQLite persistence.

## Runtime & v1 Scope Limits
- **Node.js:** `>=24.18.0 <25.0.0` (built-in `node:sqlite`, isolated behind `src/storage/sqlite-store.mjs`).
- **v1 Scope Limits (Owner-Approved):** Single organization; no external HRIS/payroll integrations; hiring, performance evaluation, and separation approvals strictly require authenticated human authority with Separation of Duties; external recruiters are scoped solely to candidate intake and interview coordination.

## Quick Start
```bash
npm.cmd run build      # Syntax-checks all .mjs files + runs SQLite migration dry-run
npm.cmd run bootstrap  # Seeds DATA_DIR with test principals
npm.cmd start          # Starts HTTP server on HOST:PORT
npm.cmd test           # Runs unit, DB, auth, SoD, security, and HTTP tests
```
