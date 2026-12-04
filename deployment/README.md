# Deployment & Operations — Agentic HR OS

Run as a non-root container or server with a **persistent volume** mounted at `DATA_DIR` (`/data`):

```bash
docker build -t dom-002-agentic-hr-os .
docker run -d --name agentic-hr -p 3000:3000 -v agentic_hr_data:/data \
  -e COOKIE_SECURE=true dom-002-agentic-hr-os
```

- **Liveness:** `GET /health` -> `200`
- **Readiness:** `GET /ready` -> `200` (runs `PRAGMA integrity_check` and reports applied migrations)
- **Backup & Restore:** Uses `repo.createBackup(destPath)` (`node:sqlite` online backup API). Serverless/ephemeral filesystems are unsupported for v1 SQLite persistence.
