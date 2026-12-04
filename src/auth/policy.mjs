import { forbidden, badRequest } from '../lib/errors.mjs';

export const HR_ROLES = {
  HR_EXECUTIVE: 'hr_executive',
  HR_ADMIN: 'hr_admin',
  RECRUITER: 'recruiter',
  MANAGER: 'manager',
  EMPLOYEE: 'employee',
  EXTERNAL_RECRUITER: 'external_recruiter',
};

export const HR_TIERS = [
  'HR Executive',
  'HR Department',
  'HR Function',
  'Employee or Candidate Workflow',
];

export const ROLE_TO_TIER = {
  [HR_ROLES.HR_EXECUTIVE]: 'HR Executive',
  [HR_ROLES.HR_ADMIN]: 'HR Department',
  [HR_ROLES.RECRUITER]: 'HR Function',
  [HR_ROLES.MANAGER]: 'HR Function',
  [HR_ROLES.EMPLOYEE]: 'Employee or Candidate Workflow',
  [HR_ROLES.EXTERNAL_RECRUITER]: 'Employee or Candidate Workflow',
};

export function validateRoleAndTier(role, tier) {
  if (!ROLE_TO_TIER[role]) {
    throw badRequest(`Invalid role "${role}". Allowed: ${Object.values(HR_ROLES).join(', ')}.`);
  }
  if (ROLE_TO_TIER[role] !== tier) {
    throw badRequest(`Role "${role}" must belong to tier "${ROLE_TO_TIER[role]}", not "${tier}".`);
  }
}

export function requireAgentScope(principal, scope) {
  if (principal.type === 'agent') {
    if (!Array.isArray(principal.scopes) || !principal.scopes.includes(scope)) {
      throw forbidden(`Agent token lacks required scope "${scope}".`);
    }
  }
}

/** Human-only HR Executive administration (accounts, actors, role updates). */
export function assertHrExecutiveAdmin(principal) {
  if (principal.type !== 'human') {
    throw forbidden('Agent identities cannot perform HR executive account or role administration.');
  }
  if (principal.actor.role !== HR_ROLES.HR_EXECUTIVE) {
    throw forbidden('HR Executive authority required.');
  }
}

export function assertCanCreateCandidate(principal) {
  requireAgentScope(principal, 'candidates:write');
  const allowed = new Set([HR_ROLES.HR_EXECUTIVE, HR_ROLES.HR_ADMIN, HR_ROLES.RECRUITER, HR_ROLES.EXTERNAL_RECRUITER]);
  if (!allowed.has(principal.actor.role)) {
    throw forbidden('Only HR or authorized recruiters may submit candidates.');
  }
}

export function assertCanViewCandidate(principal, candidate) {
  requireAgentScope(principal, 'candidates:read');
  const { id, role, departmentId } = principal.actor;
  if (role === HR_ROLES.HR_EXECUTIVE || role === HR_ROLES.HR_ADMIN || role === HR_ROLES.RECRUITER) return true;
  if (role === HR_ROLES.MANAGER && (!departmentId || departmentId === candidate.departmentId)) return true;
  if (role === HR_ROLES.EXTERNAL_RECRUITER && candidate.sourceActorId === id) return true;
  return false;
}

export function assertCanSubmitInterviewFeedback(principal, candidate) {
  requireAgentScope(principal, 'candidates:write');
  const { id, role, departmentId } = principal.actor;
  if (role === HR_ROLES.HR_EXECUTIVE || role === HR_ROLES.HR_ADMIN || role === HR_ROLES.RECRUITER) return;
  if (role === HR_ROLES.MANAGER && (!departmentId || departmentId === candidate.departmentId)) return;
  if (role === HR_ROLES.EXTERNAL_RECRUITER && candidate.sourceActorId === id) return;
  throw forbidden('Not authorized to submit interview feedback for this candidate.');
}

/** Hiring approval MUST be human HR Executive or HR Admin, never external_recruiter, never agent, with SoD. */
export function assertCanApproveHiring(principal, candidate) {
  if (principal.type !== 'human') {
    throw forbidden('Hiring approvals strictly require authenticated human authority.');
  }
  if (principal.actor.role !== HR_ROLES.HR_EXECUTIVE && principal.actor.role !== HR_ROLES.HR_ADMIN) {
    throw forbidden('Only HR Executives or HR Administrators may approve hiring.');
  }
  if (candidate.sourceActorId === principal.actor.id) {
    throw forbidden('Separation-of-duties violation: candidate submitter cannot approve hiring.');
  }
  if ((candidate.feedback || []).some((f) => f.interviewerId === principal.actor.id)) {
    throw forbidden('Separation-of-duties violation: interview feedback submitter cannot approve hiring.');
  }
}

export function assertCanViewEmployee(principal, employee) {
  requireAgentScope(principal, 'employees:read');
  const { id, role } = principal.actor;
  if (role === HR_ROLES.EXTERNAL_RECRUITER) return false;
  if (role === HR_ROLES.HR_EXECUTIVE || role === HR_ROLES.HR_ADMIN) return true;
  if (role === HR_ROLES.MANAGER && employee.managerId === id) return true;
  if (employee.actorId === id) return true;
  return false;
}

export function assertCanManageLifecycleStage(principal, employee) {
  requireAgentScope(principal, 'stages:write');
  const { id, role } = principal.actor;
  if (role === HR_ROLES.EXTERNAL_RECRUITER) {
    throw forbidden('External recruiters cannot access employee lifecycle stages.');
  }
  if (role === HR_ROLES.HR_EXECUTIVE || role === HR_ROLES.HR_ADMIN) return;
  if (role === HR_ROLES.MANAGER && employee.managerId === id) return;
  if (employee.actorId === id) return;
  throw forbidden('Not authorized to modify this employee lifecycle stage.');
}

/** Stage completion approval (onboarding, performance_review, offboarding) strictly requires HUMAN authority + SoD. */
export function assertCanApproveStage(principal, stage, employee) {
  if (principal.type !== 'human') {
    throw forbidden('Sensitive HR lifecycle approvals strictly require authenticated human authority.');
  }
  const { id, role } = principal.actor;
  if (role === HR_ROLES.EXTERNAL_RECRUITER || role === HR_ROLES.EMPLOYEE || role === HR_ROLES.RECRUITER) {
    throw forbidden('Actor lacks approval authority for employee lifecycle stages.');
  }
  if (employee.actorId === id) {
    throw forbidden('Separation-of-duties violation: employee cannot approve their own lifecycle stage.');
  }
  if ((stage.documents || []).some((d) => d.submittedBy === id)) {
    throw forbidden('Separation-of-duties violation: document submitter cannot approve the same stage.');
  }
  if (stage.stageType === 'offboarding' && role !== HR_ROLES.HR_EXECUTIVE && role !== HR_ROLES.HR_ADMIN) {
    throw forbidden('Employee separation/offboarding approval requires HR Executive or HR Admin authority.');
  }
  if (role === HR_ROLES.MANAGER && employee.managerId !== id) {
    throw forbidden('Managers may only approve stages for their direct reports.');
  }
}

export function assertCanViewAudit(principal) {
  requireAgentScope(principal, 'audit:read');
  if (principal.actor.role !== HR_ROLES.HR_EXECUTIVE && principal.actor.role !== HR_ROLES.HR_ADMIN) {
    throw forbidden('Audit log access requires HR Executive or HR Admin authority.');
  }
}

export function assertCanViewTelemetry(principal) {
  requireAgentScope(principal, 'telemetry:read');
  if (principal.actor.role === HR_ROLES.EXTERNAL_RECRUITER || principal.actor.role === HR_ROLES.EMPLOYEE) {
    throw forbidden('HR telemetry access requires HR or management authority.');
  }
}
