import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openSqliteRepository } from './storage/sqlite-store.mjs';
import { createAuthService, hashPassword } from './auth/auth.mjs';
import { HR_ROLES, ROLE_TO_TIER } from './auth/policy.mjs';

export function bootstrapFixtures({ dataDir = process.env.DATA_DIR || path.resolve('data') } = {}) {
  const dbPath = path.join(dataDir, 'agentic-hr.sqlite');
  const repo = openSqliteRepository({ dbPath });
  const auth = createAuthService({ repo });
  const now = new Date().toISOString();

  const ensureActor = (a) => { if (!repo.getActor(a.id)) repo.insertActor({ ...a, createdAt: now }); };
  const ensureUser = (id, username, password, actorId) => {
    if (!repo.getUserByUsername(username)) {
      const { salt, hash } = hashPassword(password);
      repo.insertUser({ id, username, passwordHash: hash, passwordSalt: salt, actorId, createdAt: now });
    }
  };

  ensureActor({ id: 'hrexec-1', name: 'Diana Cho (CHRO)', role: HR_ROLES.HR_EXECUTIVE, tier: ROLE_TO_TIER[HR_ROLES.HR_EXECUTIVE], departmentId: 'hr', reportsTo: null });
  ensureActor({ id: 'hradm-1', name: 'Sam Patel (HR Admin)', role: HR_ROLES.HR_ADMIN, tier: ROLE_TO_TIER[HR_ROLES.HR_ADMIN], departmentId: 'hr', reportsTo: 'hrexec-1' });
  ensureActor({ id: 'rec-1', name: 'Nora Lin (Recruiter)', role: HR_ROLES.RECRUITER, tier: ROLE_TO_TIER[HR_ROLES.RECRUITER], departmentId: 'hr', reportsTo: 'hradm-1' });
  ensureActor({ id: 'extrec-1', name: 'External Agency Partner', role: HR_ROLES.EXTERNAL_RECRUITER, tier: ROLE_TO_TIER[HR_ROLES.EXTERNAL_RECRUITER], departmentId: null, reportsTo: 'rec-1' });
  ensureActor({ id: 'mgr-1', name: 'Liam Park (Eng Manager)', role: HR_ROLES.MANAGER, tier: ROLE_TO_TIER[HR_ROLES.MANAGER], departmentId: 'engineering', reportsTo: 'hrexec-1' });
  ensureActor({ id: 'emp-1', name: 'Maya Brooks (Engineer)', role: HR_ROLES.EMPLOYEE, tier: ROLE_TO_TIER[HR_ROLES.EMPLOYEE], departmentId: 'engineering', reportsTo: 'mgr-1' });
  ensureActor({ id: 'emp-2', name: 'Owen Grant (Analyst)', role: HR_ROLES.EMPLOYEE, tier: ROLE_TO_TIER[HR_ROLES.EMPLOYEE], departmentId: 'finance', reportsTo: 'hrexec-1' });

  ensureUser('usr-hrexec-1', 'diana.chro', 'HrExecPass!2026', 'hrexec-1');
  ensureUser('usr-hradm-1', 'sam.hradmin', 'HrAdminPass!2026', 'hradm-1');
  ensureUser('usr-rec-1', 'nora.rec', 'RecPass!2026', 'rec-1');
  ensureUser('usr-extrec-1', 'ext.agency', 'ExtRecPass!2026', 'extrec-1');
  ensureUser('usr-mgr-1', 'liam.mgr', 'MgrPass!2026', 'mgr-1');
  ensureUser('usr-emp-1', 'maya.emp', 'EmpPass!2026', 'emp-1');
  ensureUser('usr-emp-2', 'owen.emp', 'Emp2Pass!2026', 'emp-2');

  if (!repo.getOrganizationBySlug('acme-enterprise-hr')) {
    repo.insertOrganization({
      id: 'org-acme-1',
      name: 'Acme Enterprise HR',
      slug: 'acme-enterprise-hr',
      planTier: 'enterprise',
      domain: 'acme.example.com',
      adminActorId: 'hrexec-1',
      createdAt: now,
    });
  }

  if (!repo.getCandidate('cand-seed-interview')) {
    repo.insertCandidate({
      id: 'cand-seed-interview',
      fullName: 'Elena Morales',
      email: 'elena.morales@example.com',
      roleApplied: 'Staff Platform Engineer',
      departmentId: 'engineering',
      sourceActorId: 'rec-1',
      status: 'interviewing',
      appliedAt: now,
    });
    repo.insertFeedback({
      id: 'fb-seed-1',
      candidateId: 'cand-seed-interview',
      interviewerId: 'mgr-1',
      recommendation: 'strong_yes',
      notes: 'Strong distributed systems and security architecture background.',
      submittedAt: now,
    });
  }
  if (!repo.getCandidate('cand-seed-approval')) {
    repo.insertCandidate({
      id: 'cand-seed-approval',
      fullName: 'Marcus Vance',
      email: 'marcus.vance@example.com',
      roleApplied: 'HR Operations Specialist',
      departmentId: 'hr',
      sourceActorId: 'extrec-1',
      status: 'offer_pending_approval',
      appliedAt: now,
    });
    repo.insertFeedback({
      id: 'fb-seed-2',
      candidateId: 'cand-seed-approval',
      interviewerId: 'rec-1',
      recommendation: 'strong_yes',
      notes: 'Excellent compliance and onboarding process depth.',
      submittedAt: now,
    });
  }

  if (!repo.getEmployee('e-emp-1')) {
    repo.insertEmployee({ id: 'e-emp-1', actorId: 'emp-1', candidateId: null, fullName: 'Maya Brooks', departmentId: 'engineering', managerId: 'mgr-1', lifecycleStatus: 'onboarding', startDate: now, createdAt: now });
  }
  if (!repo.getEmployee('e-emp-2')) {
    repo.insertEmployee({ id: 'e-emp-2', actorId: 'emp-2', candidateId: null, fullName: 'Owen Grant', departmentId: 'finance', managerId: 'hrexec-1', lifecycleStatus: 'active', startDate: now, createdAt: now });
  }
  if (!repo.getStage('stg-seed-incomplete')) {
    repo.insertStage({
      id: 'stg-seed-incomplete', employeeId: 'e-emp-1', stageType: 'onboarding', title: 'Initial Onboarding Verification',
      companionId: 'onboarding', requiredDocs: ['signed_offer', 'id_verification'], requiresHumanApproval: true,
      dueDate: '2026-12-20T00:00:00.000Z', status: 'pending', createdAt: now,
    });
  }
  if (!repo.getStage('stg-seed-training')) {
    repo.insertStage({
      id: 'stg-seed-training', employeeId: 'e-emp-1', stageType: 'training', title: 'Security & HR Compliance Orientation',
      companionId: 'training', requiredDocs: ['compliance_ack'], requiresHumanApproval: false,
      dueDate: '2026-12-28T00:00:00.000Z', status: 'in_progress', createdAt: now,
    });
  }

  if (!repo.getAgentIdentity('agent-recruiter-1')) {
    repo.insertAgentIdentity({
      id: 'agent-recruiter-1', name: 'Candidate Intake Assistant', actorId: 'rec-1',
      scopes: ['candidates:read', 'candidates:write', 'telemetry:read', 'companions:read'], createdAt: now,
    });
  }
  const agentTok = auth.issueAgentToken({ agentId: 'agent-recruiter-1', scopes: ['candidates:read', 'candidates:write', 'telemetry:read', 'companions:read'] });

  repo.close();

  return {
    privileged: { username: 'diana.chro', password: 'HrExecPass!2026', actorId: 'hrexec-1' },
    unprivileged: { username: 'maya.emp', password: 'EmpPass!2026', actorId: 'emp-1' },
    hrAdmin: { username: 'sam.hradmin', password: 'HrAdminPass!2026', actorId: 'hradm-1' },
    recruiter: { username: 'nora.rec', password: 'RecPass!2026', actorId: 'rec-1' },
    externalRecruiter: { username: 'ext.agency', password: 'ExtRecPass!2026', actorId: 'extrec-1' },
    manager: { username: 'liam.mgr', password: 'MgrPass!2026', actorId: 'mgr-1' },
    agent: { agentId: 'agent-recruiter-1', tokenId: agentTok.tokenId, token: agentTok.rawToken },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(bootstrapFixtures()));
}
