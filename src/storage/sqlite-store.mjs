/**
 * Replaceable SQLite persistence implementation using Node.js built-in `node:sqlite`.
 * Stability note: `node:sqlite` is under active development in Node v24.18.0; isolating all SQL
 * behind this repository factory allows swapping to `better-sqlite3` or PostgreSQL cleanly.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync, backup } from 'node:sqlite';

const INITIAL_MIGRATION_PATH = fileURLToPath(new URL('./migrations/001_initial.sql', import.meta.url));
const ORG_MIGRATION_PATH = fileURLToPath(new URL('./migrations/002_organizations.sql', import.meta.url));
const MIGRATIONS_DIR = path.dirname(INITIAL_MIGRATION_PATH);
void ORG_MIGRATION_PATH;

const DEFAULT_HR_COMPANIONS = [
  ['recruitment', 'Recruitment', 'Operational'],
  ['candidate-screening', 'Candidate Screening', 'Operational'],
  ['interview-coordination', 'Interview Coordination', 'Execution'],
  ['onboarding', 'Onboarding', 'Operational'],
  ['employee-records', 'Employee Records', 'Management'],
  ['training', 'Training', 'Execution'],
  ['performance-reviews', 'Performance Reviews', 'Operational'],
  ['attendance', 'Attendance', 'Execution'],
  ['benefits-administration', 'Benefits Administration', 'Operational'],
  ['employee-relations', 'Employee Relations', 'Management'],
  ['retention-offboarding', 'Retention and Offboarding', 'Management'],
];

const clone = (v) => (v === undefined || v === null ? v : structuredClone(v));

export function openSqliteRepository({ dbPath }) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL);');
  const migDir = MIGRATIONS_DIR;
  const applied = new Set(db.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version));
  for (const f of fs.readdirSync(migDir).filter((x) => x.endsWith('.sql')).sort()) {
    if (applied.has(f)) continue;
    const sql = fs.readFileSync(path.join(migDir, f), 'utf8');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(f, new Date().toISOString());
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }

  const insComp = db.prepare('INSERT OR IGNORE INTO hr_companions (id, name, tier, active) VALUES (?, ?, ?, 1)');
  for (const [id, name, tier] of DEFAULT_HR_COMPANIONS) insComp.run(id, name, tier);

  let inTx = false;
  function transaction(fn) {
    if (inTx) return fn();
    db.exec('BEGIN IMMEDIATE;');
    inTx = true;
    try {
      const res = fn();
      db.exec('COMMIT;');
      return res;
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
      throw err;
    } finally {
      inTx = false;
    }
  }

  const mapActor = (r) => r ? clone({ id: r.id, name: r.name, role: r.role, tier: r.tier, departmentId: r.department_id, reportsTo: r.reports_to, active: Boolean(r.active), version: r.version, createdAt: r.created_at }) : null;

  function hydrateCandidate(r) {
    if (!r) return null;
    const feedback = db.prepare('SELECT * FROM interview_feedback WHERE candidate_id = ? ORDER BY submitted_at, id').all(r.id).map((f) => ({
      id: f.id, interviewerId: f.interviewer_id, recommendation: f.recommendation, notes: f.notes, submittedAt: f.submitted_at,
    }));
    return clone({
      id: r.id, fullName: r.full_name, email: r.email, roleApplied: r.role_applied, departmentId: r.department_id,
      sourceActorId: r.source_actor_id, status: r.status, approvedBy: r.approved_by, rejectionReason: r.rejection_reason,
      version: r.version, appliedAt: r.applied_at, hiredAt: r.hired_at, feedback,
    });
  }

  function hydrateStage(r) {
    if (!r) return null;
    const documents = db.prepare('SELECT * FROM stage_documents WHERE stage_id = ? ORDER BY submitted_at, id').all(r.id).map((d) => ({
      id: d.id, docType: d.doc_type, submittedBy: d.submitted_by, summary: d.summary, artifactRef: d.artifact_ref, submittedAt: d.submitted_at,
    }));
    return clone({
      id: r.id, employeeId: r.employee_id, stageType: r.stage_type, title: r.title, companionId: r.companion_id,
      requiredDocs: JSON.parse(r.required_docs_json), requiresHumanApproval: Boolean(r.requires_human_approval),
      dueDate: r.due_date, status: r.status, approvedBy: r.approved_by, rejectionReason: r.rejection_reason,
      version: r.version, createdAt: r.created_at, completedAt: r.completed_at, documents,
    });
  }

  const mapEmployee = (r) => r ? clone({
    id: r.id, actorId: r.actor_id, candidateId: r.candidate_id, fullName: r.full_name, departmentId: r.department_id,
    managerId: r.manager_id, lifecycleStatus: r.lifecycle_status, startDate: r.start_date,
    separationApprovedBy: r.separation_approved_by, version: r.version, createdAt: r.created_at,
  }) : null;

  const mapOrganization = (r) => r ? clone({
    id: r.id, name: r.name, slug: r.slug, planTier: r.plan_tier, domain: r.domain,
    adminActorId: r.admin_actor_id, createdAt: r.created_at,
  }) : null;

  return {
    dbPath,
    transaction,
    checkIntegrity() {
      const res = db.prepare('PRAGMA integrity_check;').get();
      const migrations = db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((r) => r.version);
      return { ok: res?.integrity_check === 'ok', detail: res?.integrity_check, migrations };
    },
    async createBackup(destPath) {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      await backup(db, destPath);
      return destPath;
    },
    close() { db.close(); },
    // Actors & Users & Sessions
    getActor: (id) => mapActor(db.prepare('SELECT * FROM actors WHERE id = ?').get(id)),
    listActors: () => db.prepare('SELECT * FROM actors ORDER BY created_at, id').all().map(mapActor),
    insertActor(a) {
      db.prepare('INSERT INTO actors (id, name, role, tier, department_id, reports_to, active, version, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?)')
        .run(a.id, a.name, a.role, a.tier, a.departmentId ?? null, a.reportsTo ?? null, a.createdAt);
      return this.getActor(a.id);
    },
    updateActorRole(id, { role, tier, active, expectedVersion }) {
      const info = db.prepare('UPDATE actors SET role = ?, tier = ?, active = ?, version = version + 1 WHERE id = ? AND version = ?')
        .run(role, tier, active ? 1 : 0, id, expectedVersion);
      return info.changes === 1 ? this.getActor(id) : null;
    },
    getUserByUsername: (u) => clone(db.prepare('SELECT * FROM users WHERE username = ?').get(u) || null),
    getUserById: (id) => clone(db.prepare('SELECT * FROM users WHERE id = ?').get(id) || null),
    insertUser(u) {
      db.prepare('INSERT INTO users (id, username, password_hash, password_salt, actor_id, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)')
        .run(u.id, u.username, u.passwordHash, u.passwordSalt, u.actorId, u.createdAt);
      return this.getUserById(u.id);
    },
    setUserActive: (userId, active) => db.prepare('UPDATE users SET active = ? WHERE id = ?').run(active ? 1 : 0, userId),
    insertSession(s) {
      db.prepare('INSERT INTO sessions (id, user_id, csrf_token, expires_at, idle_expires_at, revoked_at, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)')
        .run(s.id, s.userId, s.csrfToken, s.expiresAt, s.idleExpiresAt, s.createdAt);
    },
    getSession: (id) => clone(db.prepare('SELECT * FROM sessions WHERE id = ?').get(id) || null),
    touchSession: (id, newIdle) => db.prepare('UPDATE sessions SET idle_expires_at = ? WHERE id = ? AND revoked_at IS NULL').run(newIdle, id),
    revokeSession: (id, revokedAt) => db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').run(revokedAt, id),
    // Agent identities & tokens
    insertAgentIdentity(a) {
      db.prepare('INSERT INTO agent_identities (id, name, actor_id, scopes_json, active, created_at) VALUES (?, ?, ?, ?, 1, ?)')
        .run(a.id, a.name, a.actorId, JSON.stringify(a.scopes), a.createdAt);
    },
    getAgentIdentity(id) {
      const r = db.prepare('SELECT * FROM agent_identities WHERE id = ?').get(id);
      return r ? clone({ id: r.id, name: r.name, actorId: r.actor_id, scopes: JSON.parse(r.scopes_json), active: Boolean(r.active), createdAt: r.created_at }) : null;
    },
    insertAgentToken(t) {
      db.prepare('INSERT INTO agent_tokens (id, agent_id, token_hash, scopes_json, expires_at, revoked_at, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)')
        .run(t.id, t.agentId, t.tokenHash, JSON.stringify(t.scopes), t.expiresAt, t.createdAt);
    },
    getAgentTokenByHash(tokenHash) {
      const r = db.prepare('SELECT * FROM agent_tokens WHERE token_hash = ?').get(tokenHash);
      return r ? clone({ id: r.id, agentId: r.agent_id, tokenHash: r.token_hash, scopes: JSON.parse(r.scopes_json), expiresAt: r.expires_at, revokedAt: r.revoked_at, createdAt: r.created_at }) : null;
    },
    revokeAgentToken: (id, revokedAt) => db.prepare('UPDATE agent_tokens SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').run(revokedAt, id),
    // HR Companions
    listCompanions: () => db.prepare('SELECT * FROM hr_companions ORDER BY id').all().map((r) => clone({ id: r.id, name: r.name, tier: r.tier, active: Boolean(r.active) })),
    getCompanion: (id) => {
      const r = db.prepare('SELECT * FROM hr_companions WHERE id = ?').get(id);
      return r ? clone({ id: r.id, name: r.name, tier: r.tier, active: Boolean(r.active) }) : null;
    },
    // Candidates & Feedback
    getCandidate: (id) => hydrateCandidate(db.prepare('SELECT * FROM candidates WHERE id = ?').get(id)),
    listCandidates: () => db.prepare('SELECT * FROM candidates ORDER BY applied_at, id').all().map(hydrateCandidate),
    insertCandidate(c) {
      db.prepare('INSERT INTO candidates (id, full_name, email, role_applied, department_id, source_actor_id, status, approved_by, rejection_reason, version, applied_at, hired_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, 1, ?, NULL)')
        .run(c.id, c.fullName, c.email, c.roleApplied, c.departmentId, c.sourceActorId, c.status, c.appliedAt);
      return this.getCandidate(c.id);
    },
    updateCandidateState(id, { status, approvedBy, rejectionReason, hiredAt, expectedVersion }) {
      const info = db.prepare('UPDATE candidates SET status = ?, approved_by = ?, rejection_reason = ?, hired_at = ?, version = version + 1 WHERE id = ? AND version = ?')
        .run(status, approvedBy ?? null, rejectionReason ?? null, hiredAt ?? null, id, expectedVersion);
      return info.changes === 1 ? this.getCandidate(id) : null;
    },
    insertFeedback(f) {
      db.prepare('INSERT INTO interview_feedback (id, candidate_id, interviewer_id, recommendation, notes, submitted_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(f.id, f.candidateId, f.interviewerId, f.recommendation, f.notes, f.submittedAt);
    },
    // Employees & Lifecycle Stages
    getEmployee: (id) => mapEmployee(db.prepare('SELECT * FROM employees WHERE id = ?').get(id)),
    getEmployeeByActorId: (actorId) => mapEmployee(db.prepare('SELECT * FROM employees WHERE actor_id = ?').get(actorId)),
    listEmployees: () => db.prepare('SELECT * FROM employees ORDER BY created_at, id').all().map(mapEmployee),
    insertEmployee(e) {
      db.prepare('INSERT INTO employees (id, actor_id, candidate_id, full_name, department_id, manager_id, lifecycle_status, start_date, separation_approved_by, version, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 1, ?)')
        .run(e.id, e.actorId, e.candidateId ?? null, e.fullName, e.departmentId, e.managerId ?? null, e.lifecycleStatus, e.startDate, e.createdAt);
      return this.getEmployee(e.id);
    },
    updateEmployeeStatus(id, { lifecycleStatus, separationApprovedBy, expectedVersion }) {
      const info = db.prepare('UPDATE employees SET lifecycle_status = ?, separation_approved_by = ?, version = version + 1 WHERE id = ? AND version = ?')
        .run(lifecycleStatus, separationApprovedBy ?? null, id, expectedVersion);
      return info.changes === 1 ? this.getEmployee(id) : null;
    },
    getStage: (id) => hydrateStage(db.prepare('SELECT * FROM lifecycle_stages WHERE id = ?').get(id)),
    listStages: () => db.prepare('SELECT * FROM lifecycle_stages ORDER BY created_at, id').all().map(hydrateStage),
    insertStage(s) {
      db.prepare('INSERT INTO lifecycle_stages (id, employee_id, stage_type, title, companion_id, required_docs_json, requires_human_approval, due_date, status, approved_by, rejection_reason, version, created_at, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 1, ?, NULL)')
        .run(s.id, s.employeeId, s.stageType, s.title, s.companionId, JSON.stringify(s.requiredDocs), s.requiresHumanApproval ? 1 : 0, s.dueDate ?? null, s.status, s.createdAt);
      return this.getStage(s.id);
    },
    updateStageState(id, { status, approvedBy, rejectionReason, completedAt, expectedVersion }) {
      const info = db.prepare('UPDATE lifecycle_stages SET status = ?, approved_by = ?, rejection_reason = ?, completed_at = ?, version = version + 1 WHERE id = ? AND version = ?')
        .run(status, approvedBy ?? null, rejectionReason ?? null, completedAt ?? null, id, expectedVersion);
      return info.changes === 1 ? this.getStage(id) : null;
    },
    insertStageDocument(d) {
      db.prepare('INSERT INTO stage_documents (id, stage_id, doc_type, submitted_by, summary, artifact_ref, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(d.id, d.stageId, d.docType, d.submittedBy, d.summary, d.artifactRef ?? null, d.submittedAt);
    },
    // Organizations
    getOrganizationBySlug: (slug) => mapOrganization(db.prepare('SELECT * FROM organizations WHERE slug = ?').get(slug)),
    listOrganizations: () => db.prepare('SELECT * FROM organizations ORDER BY created_at, id').all().map(mapOrganization),
    insertOrganization(o) {
      db.prepare('INSERT INTO organizations (id, name, slug, plan_tier, domain, admin_actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(o.id, o.name, o.slug, o.planTier, o.domain ?? null, o.adminActorId, o.createdAt);
      return this.getOrganizationBySlug(o.slug);
    },
    // Append-only Audit
    insertAuditEvent(a) {
      db.prepare(
        `INSERT INTO audit_events (id, timestamp, principal_type, principal_id, actor_id, action, entity_type, entity_id, previous_state_json, new_state_json, outcome, evidence_refs_json, correlation_id, auth_context_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        a.id, a.timestamp, a.principalType, a.principalId, a.actorId ?? null, a.action, a.entityType, a.entityId,
        a.previousState !== undefined ? JSON.stringify(a.previousState) : null,
        a.newState !== undefined ? JSON.stringify(a.newState) : null,
        a.outcome, a.evidenceRefs !== undefined ? JSON.stringify(a.evidenceRefs) : null,
        a.correlationId, a.authContext !== undefined ? JSON.stringify(a.authContext) : null
      );
    },
    listAuditEvents() {
      return db.prepare('SELECT * FROM audit_events ORDER BY rowid ASC').all().map((r) => clone({
        id: r.id, timestamp: r.timestamp, principalType: r.principal_type, principalId: r.principal_id, actorId: r.actor_id,
        action: r.action, entityType: r.entity_type, entityId: r.entity_id,
        previousState: r.previous_state_json ? JSON.parse(r.previous_state_json) : null,
        newState: r.new_state_json ? JSON.parse(r.new_state_json) : null,
        outcome: r.outcome, evidenceRefs: r.evidence_refs_json ? JSON.parse(r.evidence_refs_json) : null,
        correlationId: r.correlation_id, authContext: r.auth_context_json ? JSON.parse(r.auth_context_json) : null,
      }));
    },
  };
}
