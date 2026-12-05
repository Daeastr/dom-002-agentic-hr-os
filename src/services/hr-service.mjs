import crypto from 'node:crypto';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.mjs';
import {
  validateRoleAndTier,
  assertHrExecutiveAdmin,
  assertCanCreateCandidate,
  assertCanViewCandidate,
  assertCanSubmitInterviewFeedback,
  assertCanApproveHiring,
  assertCanViewEmployee,
  assertCanManageLifecycleStage,
  assertCanApproveStage,
  assertCanViewAudit,
  assertCanViewTelemetry,
  HR_ROLES,
  ROLE_TO_TIER,
} from '../auth/policy.mjs';
import { hashPassword } from '../auth/auth.mjs';
import { computeHrTelemetry } from '../domain/telemetry.mjs';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2}))?$/;
const SAFE_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}$/;

function validateId(id, label) {
  if (typeof id !== 'string' || !SAFE_ID_RE.test(id)) throw badRequest(`Invalid ${label} "${id}".`);
}

function validateDueDate(dueDate) {
  if (dueDate === undefined || dueDate === null || dueDate === '') return null;
  if (typeof dueDate !== 'string' || !ISO_DATE_RE.test(dueDate) || !Number.isFinite(Date.parse(dueDate))) {
    throw badRequest(`Invalid ISO-8601 dueDate "${dueDate}".`);
  }
  return new Date(dueDate).toISOString();
}

export function createHrService({ repo, logger }) {
  function writeAudit({ principal, action, entityType, entityId, previousState, newState, evidenceRefs = null, correlationId }) {
    const entry = {
      id: `aud-${crypto.randomBytes(6).toString('hex')}`,
      timestamp: new Date().toISOString(),
      principalType: principal.type,
      principalId: principal.principalId,
      actorId: principal.actor?.id ?? null,
      action,
      entityType,
      entityId,
      previousState: previousState ?? null,
      newState: newState ?? null,
      outcome: 'committed',
      evidenceRefs,
      correlationId: correlationId || `cor-${crypto.randomBytes(6).toString('hex')}`,
      authContext: { role: principal.actor?.role ?? null, tokenId: principal.tokenId ?? null },
    };
    repo.insertAuditEvent(entry);
    logger.info(action, { entityType, entityId, actorId: entry.actorId, correlationId: entry.correlationId });
    return entry;
  }

  const VALID_PLAN_TIERS = new Set(['startup', 'growth', 'enterprise']);

  function registerOrganization({ organizationName, planTier = 'enterprise', domain = null, adminName, username, password }, correlationId) {
    if (typeof organizationName !== 'string' || organizationName.trim().length < 2) {
      throw badRequest('Organization name must be at least 2 characters.');
    }
    const normalizedTier = String(planTier || 'enterprise').trim().toLowerCase();
    if (!VALID_PLAN_TIERS.has(normalizedTier)) {
      throw badRequest(`Invalid planTier "${planTier}". Allowed: startup, growth, enterprise.`);
    }
    if (typeof adminName !== 'string' || adminName.trim().length < 2) {
      throw badRequest('Executive admin name must be at least 2 characters.');
    }
    if (typeof username !== 'string' || username.trim().length < 3) {
      throw badRequest('Username must be at least 3 characters.');
    }
    const normalizedUsername = username.trim().toLowerCase();
    const slug = organizationName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (slug.length < 2) throw badRequest('Organization name must include alphanumeric characters.');
    const normalizedDomain = domain ? String(domain).trim().toLowerCase() : null;
    const { salt, hash } = hashPassword(password);

    return repo.transaction(() => {
      if (repo.getOrganizationBySlug(slug)) {
        throw conflict(`Organization "${organizationName.trim()}" is already registered.`);
      }
      if (repo.getUserByUsername(normalizedUsername)) {
        throw conflict(`Username "${normalizedUsername}" already exists.`);
      }
      const now = new Date().toISOString();
      const actorId = `hrexec-${crypto.randomBytes(4).toString('hex')}`;
      const userId = `usr-${crypto.randomBytes(6).toString('hex')}`;
      const orgId = `org-${crypto.randomBytes(5).toString('hex')}`;

      const actor = repo.insertActor({
        id: actorId,
        name: adminName.trim(),
        role: HR_ROLES.HR_EXECUTIVE,
        tier: ROLE_TO_TIER[HR_ROLES.HR_EXECUTIVE],
        departmentId: 'hr',
        reportsTo: null,
        createdAt: now,
      });
      repo.insertUser({
        id: userId,
        username: normalizedUsername,
        passwordHash: hash,
        passwordSalt: salt,
        actorId,
        createdAt: now,
      });
      const organization = repo.insertOrganization({
        id: orgId,
        name: organizationName.trim(),
        slug,
        planTier: normalizedTier,
        domain: normalizedDomain,
        adminActorId: actorId,
        createdAt: now,
      });
      writeAudit({
        principal: { type: 'system', principalId: 'org-signup', actor },
        action: 'organization_registered',
        entityType: 'organization',
        entityId: orgId,
        previousState: null,
        newState: { organization, adminActorId: actorId, username: normalizedUsername },
        correlationId,
      });
      return { organization, actor, user: { id: userId, username: normalizedUsername, actorId } };
    });
  }

  // --- Executive HR Administration ---
  function registerActor(principal, input, correlationId) {
    assertHrExecutiveAdmin(principal);
    const { id, name, role, tier, departmentId = null, reportsTo = null } = input;
    validateId(id, 'actor id');
    if (typeof name !== 'string' || name.trim().length < 2) throw badRequest('Actor name is required.');
    validateRoleAndTier(role, tier);

    return repo.transaction(() => {
      if (repo.getActor(id)) throw conflict(`Actor "${id}" already exists.`);
      if (reportsTo && !repo.getActor(reportsTo)) throw badRequest(`Supervisor "${reportsTo}" does not exist.`);
      const actor = repo.insertActor({ id, name: name.trim(), role, tier, departmentId, reportsTo, createdAt: new Date().toISOString() });
      writeAudit({ principal, action: 'actor_registered', entityType: 'actor', entityId: id, previousState: null, newState: actor, correlationId });
      return actor;
    });
  }

  function updateActorRole(principal, targetActorId, { role, tier, active = true }, correlationId) {
    assertHrExecutiveAdmin(principal);
    if (principal.actor.id === targetActorId) throw forbidden('HR Executives cannot modify their own role.');
    validateRoleAndTier(role, tier);

    return repo.transaction(() => {
      const existing = repo.getActor(targetActorId);
      if (!existing) throw notFound(`Actor "${targetActorId}" not found.`);
      const updated = repo.updateActorRole(targetActorId, { role, tier, active, expectedVersion: existing.version });
      if (!updated) throw conflict('Concurrent modification on actor.');
      writeAudit({
        principal, action: 'actor_role_updated', entityType: 'actor', entityId: targetActorId,
        previousState: { role: existing.role, tier: existing.tier, active: existing.active },
        newState: { role: updated.role, tier: updated.tier, active: updated.active },
        correlationId,
      });
      return updated;
    });
  }

  function createHumanAccount(principal, { username, password, actorId }, correlationId) {
    assertHrExecutiveAdmin(principal);
    if (typeof username !== 'string' || username.trim().length < 3) throw badRequest('Username must be at least 3 characters.');
    const normalized = username.trim().toLowerCase();
    const { salt, hash } = hashPassword(password);

    return repo.transaction(() => {
      if (!repo.getActor(actorId)) throw badRequest(`Actor "${actorId}" does not exist.`);
      if (repo.getUserByUsername(normalized)) throw conflict(`Username "${normalized}" already exists.`);
      const userId = `usr-${crypto.randomBytes(6).toString('hex')}`;
      repo.insertUser({ id: userId, username: normalized, passwordHash: hash, passwordSalt: salt, actorId, createdAt: new Date().toISOString() });
      writeAudit({ principal, action: 'user_account_created', entityType: 'user', entityId: userId, previousState: null, newState: { id: userId, username: normalized, actorId }, correlationId });
      return { id: userId, username: normalized, actorId, active: true };
    });
  }

  // --- Recruitment & Hiring Pipeline ---
  function createCandidate(principal, { id, fullName, email, roleApplied, departmentId }, correlationId) {
    assertCanCreateCandidate(principal);
    validateId(id, 'candidate id');
    if (typeof fullName !== 'string' || fullName.trim().length < 2) throw badRequest('fullName is required.');
    if (typeof email !== 'string' || !email.includes('@')) throw badRequest('Valid email is required.');
    if (typeof roleApplied !== 'string' || roleApplied.trim().length < 2) throw badRequest('roleApplied is required.');
    if (typeof departmentId !== 'string' || departmentId.trim().length < 2) throw badRequest('departmentId is required.');

    return repo.transaction(() => {
      if (repo.getCandidate(id)) throw conflict(`Candidate "${id}" already exists.`);
      const cand = repo.insertCandidate({
        id, fullName: fullName.trim(), email: email.trim().toLowerCase(), roleApplied: roleApplied.trim(),
        departmentId: departmentId.trim(), sourceActorId: principal.actor.id, status: 'applied', appliedAt: new Date().toISOString(),
      });
      writeAudit({ principal, action: 'candidate_created', entityType: 'candidate', entityId: id, previousState: null, newState: { status: cand.status, departmentId: cand.departmentId }, correlationId });
      return cand;
    });
  }

  function submitInterviewFeedback(principal, candidateId, { recommendation, notes }, correlationId) {
    if (!['strong_yes', 'yes', 'no', 'strong_no'].includes(recommendation)) throw badRequest('Invalid recommendation.');
    if (typeof notes !== 'string' || notes.trim().length < 3) throw badRequest('Feedback notes are required.');

    return repo.transaction(() => {
      const cand = repo.getCandidate(candidateId);
      if (!cand) throw notFound(`Candidate "${candidateId}" not found.`);
      assertCanSubmitInterviewFeedback(principal, cand);
      if (cand.status === 'hired' || cand.status === 'rejected') {
        throw conflict(`Cannot add feedback to candidate in terminal status "${cand.status}".`);
      }
      const fbId = `fb-${crypto.randomBytes(6).toString('hex')}`;
      repo.insertFeedback({ id: fbId, candidateId, interviewerId: principal.actor.id, recommendation, notes: notes.trim(), submittedAt: new Date().toISOString() });
      const nextStatus = cand.status === 'applied' || cand.status === 'screening' ? 'interviewing' : cand.status;
      const updated = nextStatus !== cand.status
        ? repo.updateCandidateState(candidateId, { status: nextStatus, approvedBy: null, rejectionReason: null, hiredAt: null, expectedVersion: cand.version })
        : repo.getCandidate(candidateId);
      writeAudit({ principal, action: 'interview_feedback_submitted', entityType: 'candidate', entityId: candidateId, previousState: { status: cand.status }, newState: { status: updated.status }, evidenceRefs: [fbId], correlationId });
      return updated;
    });
  }

  function submitCandidateForHiringApproval(principal, candidateId, correlationId) {
    return repo.transaction(() => {
      const cand = repo.getCandidate(candidateId);
      if (!cand) throw notFound(`Candidate "${candidateId}" not found.`);
      assertCanSubmitInterviewFeedback(principal, cand);
      if (cand.status !== 'interviewing') throw conflict(`Candidate must be in "interviewing" status (currently "${cand.status}").`);
      if (!cand.feedback || cand.feedback.length === 0) throw conflict('Candidate requires interview feedback before hiring approval.');
      const updated = repo.updateCandidateState(candidateId, { status: 'offer_pending_approval', approvedBy: null, rejectionReason: null, hiredAt: null, expectedVersion: cand.version });
      if (!updated) throw conflict('Concurrent modification on candidate.');
      writeAudit({ principal, action: 'candidate_submitted_for_hiring_approval', entityType: 'candidate', entityId: candidateId, previousState: { status: cand.status }, newState: { status: updated.status }, correlationId });
      return updated;
    });
  }

  function approveHiring(principal, candidateId, { managerId = null } = {}, correlationId) {
    return repo.transaction(() => {
      const cand = repo.getCandidate(candidateId);
      if (!cand) throw notFound(`Candidate "${candidateId}" not found.`);
      if (cand.status !== 'offer_pending_approval') {
        throw conflict(`Hiring approval requires candidate status "offer_pending_approval" (currently "${cand.status}").`);
      }
      if (!cand.feedback || cand.feedback.length === 0) {
        throw conflict('Cannot approve hiring without recorded interview feedback.');
      }
      assertCanApproveHiring(principal, cand);

      const now = new Date().toISOString();
      const updated = repo.updateCandidateState(candidateId, { status: 'hired', approvedBy: principal.actor.id, rejectionReason: null, hiredAt: now, expectedVersion: cand.version });
      if (!updated) throw conflict('Concurrent modification on candidate.');

      // Create employee actor + employee record + initial gated onboarding stage atomically
      const empActorId = `emp-${candidateId}`;
      if (!repo.getActor(empActorId)) {
        repo.insertActor({ id: empActorId, name: cand.fullName, role: HR_ROLES.EMPLOYEE, tier: ROLE_TO_TIER[HR_ROLES.EMPLOYEE], departmentId: cand.departmentId, reportsTo: managerId, createdAt: now });
      }
      const empId = `e-${candidateId}`;
      const employee = repo.insertEmployee({
        id: empId, actorId: empActorId, candidateId: cand.id, fullName: cand.fullName, departmentId: cand.departmentId,
        managerId, lifecycleStatus: 'onboarding', startDate: now, createdAt: now,
      });
      repo.insertStage({
        id: `stg-onb-${candidateId}`, employeeId: empId, stageType: 'onboarding', title: 'New Hire Onboarding & Documentation',
        companionId: 'onboarding', requiredDocs: ['signed_offer', 'id_verification', 'policy_ack'],
        requiresHumanApproval: true, dueDate: new Date(Date.now() + 14 * 86400000).toISOString(), status: 'pending', createdAt: now,
      });

      writeAudit({ principal, action: 'candidate_hired', entityType: 'candidate', entityId: candidateId, previousState: { status: cand.status }, newState: { status: 'hired', employeeId: empId, approvedBy: principal.actor.id }, correlationId });
      return { candidate: updated, employee };
    });
  }

  // --- Stage-Gated Employee Lifecycle ---
  function createLifecycleStage(principal, { id, employeeId, stageType, title, companionId, requiredDocs = [], requiresHumanApproval = true, dueDate = null }, correlationId) {
    validateId(id, 'stage id');
    if (typeof title !== 'string' || title.trim().length < 2) throw badRequest('Stage title is required.');
    if (!Array.isArray(requiredDocs)) throw badRequest('requiredDocs must be an array.');
    const normalizedDue = validateDueDate(dueDate);

    return repo.transaction(() => {
      const emp = repo.getEmployee(employeeId);
      if (!emp) throw notFound(`Employee "${employeeId}" not found.`);
      assertCanManageLifecycleStage(principal, emp);
      if (repo.getStage(id)) throw conflict(`Lifecycle stage "${id}" already exists.`);
      if (!repo.getCompanion(companionId)) throw badRequest(`Unknown HR companion "${companionId}".`);
      const stage = repo.insertStage({
        id, employeeId, stageType, title: title.trim(), companionId, requiredDocs,
        requiresHumanApproval: Boolean(requiresHumanApproval), dueDate: normalizedDue, status: 'pending', createdAt: new Date().toISOString(),
      });
      writeAudit({ principal, action: 'lifecycle_stage_created', entityType: 'lifecycle_stage', entityId: id, previousState: null, newState: { status: stage.status, stageType }, correlationId });
      return stage;
    });
  }

  function startStage(principal, stageId, correlationId) {
    return repo.transaction(() => {
      const stage = repo.getStage(stageId);
      if (!stage) throw notFound(`Lifecycle stage "${stageId}" not found.`);
      const emp = repo.getEmployee(stage.employeeId);
      assertCanManageLifecycleStage(principal, emp);
      if (stage.status !== 'pending' && stage.status !== 'rejected') {
        throw conflict(`Cannot start stage "${stageId}" from status "${stage.status}".`);
      }
      const updated = repo.updateStageState(stageId, { status: 'in_progress', approvedBy: null, rejectionReason: null, completedAt: null, expectedVersion: stage.version });
      if (!updated) throw conflict('Concurrent modification on stage.');
      writeAudit({ principal, action: 'lifecycle_stage_started', entityType: 'lifecycle_stage', entityId: stageId, previousState: { status: stage.status }, newState: { status: updated.status }, correlationId });
      return updated;
    });
  }

  function submitStageDocument(principal, stageId, { docType, summary, artifactRef = null }, correlationId) {
    if (typeof docType !== 'string' || docType.trim().length < 2) throw badRequest('docType is required.');
    if (typeof summary !== 'string' || summary.trim().length < 2) throw badRequest('summary is required.');

    return repo.transaction(() => {
      const stage = repo.getStage(stageId);
      if (!stage) throw notFound(`Lifecycle stage "${stageId}" not found.`);
      const emp = repo.getEmployee(stage.employeeId);
      assertCanManageLifecycleStage(principal, emp);
      if (stage.status === 'completed') throw conflict(`Cannot submit documents to completed stage "${stageId}".`);
      const docId = `doc-${crypto.randomBytes(6).toString('hex')}`;
      repo.insertStageDocument({ id: docId, stageId, docType: docType.trim(), submittedBy: principal.actor.id, summary: summary.trim(), artifactRef, submittedAt: new Date().toISOString() });
      const updated = repo.getStage(stageId);
      writeAudit({ principal, action: 'stage_document_submitted', entityType: 'lifecycle_stage', entityId: stageId, previousState: { docCount: stage.documents.length }, newState: { docCount: updated.documents.length, docType }, evidenceRefs: [docId], correlationId });
      return updated;
    });
  }

  function submitStageForApproval(principal, stageId, correlationId) {
    return repo.transaction(() => {
      const stage = repo.getStage(stageId);
      if (!stage) throw notFound(`Lifecycle stage "${stageId}" not found.`);
      const emp = repo.getEmployee(stage.employeeId);
      assertCanManageLifecycleStage(principal, emp);
      if (stage.status !== 'in_progress' && stage.status !== 'pending') {
        throw conflict(`Cannot submit stage "${stageId}" for approval from status "${stage.status}".`);
      }
      const submittedTypes = new Set(stage.documents.map((d) => d.docType));
      const missing = stage.requiredDocs.filter((d) => !submittedTypes.has(d));
      if (missing.length > 0) {
        throw conflict(`Stage "${stageId}" cannot be submitted until required documentation is satisfied: ${missing.join(', ')}`);
      }
      const updated = repo.updateStageState(stageId, { status: 'awaiting_approval', approvedBy: null, rejectionReason: null, completedAt: null, expectedVersion: stage.version });
      if (!updated) throw conflict('Concurrent modification on stage.');
      writeAudit({ principal, action: 'lifecycle_stage_submitted_for_approval', entityType: 'lifecycle_stage', entityId: stageId, previousState: { status: stage.status }, newState: { status: updated.status }, correlationId });
      return updated;
    });
  }

  function approveStage(principal, stageId, correlationId) {
    return repo.transaction(() => {
      const stage = repo.getStage(stageId);
      if (!stage) throw notFound(`Lifecycle stage "${stageId}" not found.`);
      if (stage.status !== 'awaiting_approval') {
        throw conflict(`Stage approval requires status "awaiting_approval" (currently "${stage.status}").`);
      }
      const submittedTypes = new Set(stage.documents.map((d) => d.docType));
      const missing = stage.requiredDocs.filter((d) => !submittedTypes.has(d));
      if (missing.length > 0) throw conflict(`Missing required documentation: ${missing.join(', ')}`);

      const emp = repo.getEmployee(stage.employeeId);
      assertCanApproveStage(principal, stage, emp);

      const now = new Date().toISOString();
      const updated = repo.updateStageState(stageId, { status: 'completed', approvedBy: principal.actor.id, rejectionReason: null, completedAt: now, expectedVersion: stage.version });
      if (!updated) throw conflict('Concurrent modification on stage.');

      if (stage.stageType === 'onboarding' && emp.lifecycleStatus === 'onboarding') {
        repo.updateEmployeeStatus(emp.id, { lifecycleStatus: 'active', separationApprovedBy: null, expectedVersion: emp.version });
      } else if (stage.stageType === 'offboarding') {
        repo.updateEmployeeStatus(emp.id, { lifecycleStatus: 'separated', separationApprovedBy: principal.actor.id, expectedVersion: emp.version });
      }

      writeAudit({
        principal, action: 'lifecycle_stage_approved', entityType: 'lifecycle_stage', entityId: stageId,
        previousState: { status: stage.status }, newState: { status: 'completed', approvedBy: principal.actor.id },
        evidenceRefs: updated.documents.map((d) => d.id), correlationId,
      });
      return updated;
    });
  }

  // --- Scoped Reads & Telemetry ---
  const listVisibleCandidates = (principal) => repo.listCandidates().filter((c) => assertCanViewCandidate(principal, c));
  const getVisibleCandidate = (principal, id) => {
    const c = repo.getCandidate(id);
    if (!c) throw notFound(`Candidate "${id}" not found.`);
    if (!assertCanViewCandidate(principal, c)) throw forbidden('Access to this candidate is restricted.');
    return c;
  };
  const listVisibleEmployees = (principal) => repo.listEmployees().filter((e) => assertCanViewEmployee(principal, e));
  const getVisibleEmployee = (principal, id) => {
    const e = repo.getEmployee(id);
    if (!e) throw notFound(`Employee "${id}" not found.`);
    if (!assertCanViewEmployee(principal, e)) throw forbidden('Access to this employee record is restricted.');
    return e;
  };
  const listVisibleStages = (principal) => {
    const empIds = new Set(listVisibleEmployees(principal).map((e) => e.id));
    return repo.listStages().filter((s) => empIds.has(s.employeeId));
  };
  const listAuditEvents = (principal) => {
    assertCanViewAudit(principal);
    return repo.listAuditEvents();
  };
  const getTelemetry = (principal, now = new Date()) => {
    assertCanViewTelemetry(principal);
    const canReadEmployees = principal.type !== 'agent' || (principal.scopes || []).includes('employees:read');
    return computeHrTelemetry({
      candidates: listVisibleCandidates(principal),
      employees: canReadEmployees ? listVisibleEmployees(principal) : [],
      stages: canReadEmployees ? listVisibleStages(principal) : [],
      companions: repo.listCompanions(),
      now,
    });
  };

  return {
    registerOrganization,
    registerActor,
    updateActorRole,
    createHumanAccount,
    createCandidate,
    submitInterviewFeedback,
    submitCandidateForHiringApproval,
    approveHiring,
    createLifecycleStage,
    startStage,
    submitStageDocument,
    submitStageForApproval,
    approveStage,
    listVisibleCandidates,
    getVisibleCandidate,
    listVisibleEmployees,
    getVisibleEmployee,
    listVisibleStages,
    listAuditEvents,
    getTelemetry,
  };
}
