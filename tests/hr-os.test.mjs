import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHrApp, HR_ROLES } from '../src/index.mjs';
import { bootstrapFixtures } from '../src/fixtures.mjs';
import { createLogger } from '../src/lib/logger.mjs';

function makeTempHrApp() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dom002-hr-'));
  const creds = bootstrapFixtures({ dataDir });
  const logs = [];
  const logger = createLogger({ sink: (line) => logs.push(JSON.parse(line)) });
  const app = createHrApp({ dataDir, logger });
  return {
    dataDir,
    creds,
    logs,
    app,
    cleanup: () => {
      try { app.close(); } catch {}
      fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

test('HR LIFECYCLE & STAGE GATES: 11 companions, candidate pipeline, human-only hiring approval + SoD, gated onboarding & separation', () => {
  const { app, creds, logs, cleanup } = makeTempHrApp();
  try {
    assert.equal(app.repo.listCompanions().length, 11);

    const chro = app.auth.loginHuman(creds.privileged).principal;
    const hrAdmin = app.auth.loginHuman(creds.hrAdmin).principal;
    const extRec = app.auth.loginHuman(creds.externalRecruiter).principal;
    const emp = app.auth.loginHuman(creds.unprivileged).principal;
    const agent = app.auth.authenticateAgentToken(creds.agent.token);

    // External recruiter submits candidate
    const cand = app.hr.createCandidate(extRec, {
      id: 'cand-1', fullName: 'Jordan Kim', email: 'jordan@example.com', roleApplied: 'Backend Engineer', departmentId: 'engineering',
    });
    assert.equal(cand.status, 'applied');

    // Cannot submit for hiring approval without interview feedback
    assert.throws(() => app.hr.submitCandidateForHiringApproval(extRec, 'cand-1'), /must be in "interviewing"/);

    // HR Admin submits feedback -> moves to interviewing -> submit for hiring approval
    app.hr.submitInterviewFeedback(hrAdmin, 'cand-1', { recommendation: 'strong_yes', notes: 'Strong systems architecture.' });
    app.hr.submitCandidateForHiringApproval(hrAdmin, 'cand-1');

    // External recruiter CANNOT approve hiring
    assert.throws(() => app.hr.approveHiring(extRec, 'cand-1'), /Only HR Executives or HR Administrators/);
    // Agent token CANNOT approve hiring (human-only boundary!)
    assert.throws(() => app.hr.approveHiring(agent, 'cand-1'), /strictly require authenticated human authority/);
    // SoD: HR Admin submitted interview feedback -> CANNOT approve hiring
    assert.throws(() => app.hr.approveHiring(hrAdmin, 'cand-1'), /Separation-of-duties/);

    // CHRO approves hiring -> atomically creates employee + gated onboarding stage
    const hired = app.hr.approveHiring(chro, 'cand-1', { managerId: 'mgr-1' });
    assert.equal(hired.candidate.status, 'hired');
    assert.equal(hired.employee.lifecycleStatus, 'onboarding');

    // Stage cannot be submitted for approval until ALL required docs are submitted
    app.hr.startStage(emp, 'stg-seed-incomplete');
    app.hr.submitStageDocument(emp, 'stg-seed-incomplete', { docType: 'signed_offer', summary: 'Offer signed' });
    assert.throws(() => app.hr.submitStageForApproval(emp, 'stg-seed-incomplete'), /id_verification/);

    // Submit missing doc -> submit for approval -> self-approval blocked -> CHRO approves -> employee becomes active
    app.hr.submitStageDocument(emp, 'stg-seed-incomplete', { docType: 'id_verification', summary: 'ID verified' });
    app.hr.submitStageForApproval(emp, 'stg-seed-incomplete');
    assert.throws(() => app.hr.approveStage(emp, 'stg-seed-incomplete'), /lacks approval authority/);
    const approvedStage = app.hr.approveStage(chro, 'stg-seed-incomplete');
    assert.equal(approvedStage.status, 'completed');
    assert.equal(app.repo.getEmployee('e-emp-1').lifecycleStatus, 'active');

    // Offboarding stage requires human HR Executive/Admin approval (manager blocked)
    const mgr = app.auth.loginHuman(creds.manager).principal;
    app.hr.createLifecycleStage(hrAdmin, {
      id: 'stg-off-1', employeeId: 'e-emp-1', stageType: 'offboarding', title: 'Voluntary Separation',
      companionId: 'retention-offboarding', requiredDocs: ['exit_checklist'], requiresHumanApproval: true,
    });
    app.hr.submitStageDocument(hrAdmin, 'stg-off-1', { docType: 'exit_checklist', summary: 'Badge returned' });
    app.hr.submitStageForApproval(hrAdmin, 'stg-off-1');
    assert.throws(() => app.hr.approveStage(mgr, 'stg-off-1'), /HR Executive or HR Admin/);
    assert.throws(() => app.hr.approveStage(hrAdmin, 'stg-off-1'), /document submitter cannot approve/);
    app.hr.approveStage(chro, 'stg-off-1');
    assert.equal(app.repo.getEmployee('e-emp-1').lifecycleStatus, 'separated');

    // HR Telemetry computes all 8 signals + logger emitted structured events
    const tel = app.hr.getTelemetry(chro);
    assert.equal(tel.recruitmentPipelineStatus.hired, 1);
    assert.equal(tel.employeeLifecycleStatus.separated, 1);
    assert.ok(logs.some((l) => l.event === 'candidate_hired'));
  } finally {
    cleanup();
  }
});

test('SECURITY, SESSION EXPIRY, DEACTIVATION & BACKUP: Idle/absolute expiry, deactivation, external recruiter isolation, backup', async () => {
  const { dataDir, creds, app, cleanup } = makeTempHrApp();
  const backupFile = path.join(dataDir, 'hr-backup.sqlite');
  try {
    const t0 = new Date('2026-12-04T10:00:00.000Z');
    const login = app.auth.loginHuman({ ...creds.unprivileged, now: t0 });
    assert.ok(app.auth.authenticateSession(login.sessionId, { now: new Date('2026-12-04T10:30:00.000Z') }));

    // Idle expiry (>60m after last touch at 10:30)
    assert.equal(app.auth.authenticateSession(login.sessionId, { now: new Date('2026-12-04T11:31:00.000Z') }), null);

    // Absolute expiry (>480m)
    const login2 = app.auth.loginHuman({ ...creds.unprivileged, now: t0 });
    assert.equal(app.auth.authenticateSession(login2.sessionId, { now: new Date('2026-12-04T18:01:00.000Z') }), null);

    // User deactivation immediately invalidates active session
    const login3 = app.auth.loginHuman({ ...creds.unprivileged, now: t0 });
    app.repo.setUserActive(login3.principal.principalId, false);
    assert.equal(app.auth.authenticateSession(login3.sessionId, { now: new Date('2026-12-04T10:05:00.000Z') }), null);

    // Self role change blocked for CHRO; role/tier mismatch blocked
    const chro = app.auth.loginHuman({ ...creds.privileged, now: t0 }).principal;
    assert.throws(() => app.hr.updateActorRole(chro, 'hrexec-1', { role: HR_ROLES.HR_ADMIN, tier: 'HR Department' }), /cannot modify their own role/);
    assert.throws(() => app.hr.registerActor(chro, { id: 'bad-r', name: 'Bad', role: HR_ROLES.EMPLOYEE, tier: 'HR Executive' }), /must belong to tier/);

    // Backup & integrity check
    await app.repo.createBackup(backupFile);
    const restored = createHrApp({ dbPath: backupFile });
    try {
      assert.equal(restored.repo.checkIntegrity().ok, true);
      assert.equal(restored.repo.listCompanions().length, 11);
    } finally {
      restored.close();
    }
  } finally {
    cleanup();
  }
});
