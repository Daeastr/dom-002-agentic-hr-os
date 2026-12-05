/**
 * Computes all 8 confirmed HR Telemetry signals plus per-applicant onboarding streamline
 * telemetry spread across the HR Companions, surfacing any data quality issues.
 */

const STREAMLINE_COMPANIONS = [
  { id: 'recruitment', name: 'Recruitment', tier: 'Operational' },
  { id: 'candidate-screening', name: 'Candidate Screening', tier: 'Operational' },
  { id: 'interview-coordination', name: 'Interview Coordination', tier: 'Execution' },
  { id: 'onboarding', name: 'Onboarding', tier: 'Operational' },
  { id: 'employee-records', name: 'Employee Records', tier: 'Management' },
  { id: 'training', name: 'Training', tier: 'Execution' },
  { id: 'benefits-administration', name: 'Benefits Administration', tier: 'Operational' },
];

function summarizeStageForCompanion(matchingStages) {
  if (!matchingStages.length) return null;
  const stage = matchingStages[matchingStages.length - 1];
  const reqDocs = stage.requiredDocs || [];
  const submittedSet = new Set((stage.documents || []).map((d) => d.docType));
  const missingDocs = reqDocs.filter((d) => !submittedSet.has(d));
  return {
    stageId: stage.id,
    status: stage.status,
    docsSubmitted: reqDocs.length - missingDocs.length,
    docsRequired: reqDocs.length,
    missingDocs,
    detail: stage.title,
  };
}

function buildApplicantStreamline({ candidates, employees, stages }) {
  const empByCandId = new Map();
  for (const e of employees) {
    if (e.candidateId) empByCandId.set(e.candidateId, e);
  }
  const stagesByEmpId = new Map();
  for (const s of stages) {
    if (!stagesByEmpId.has(s.employeeId)) stagesByEmpId.set(s.employeeId, []);
    stagesByEmpId.get(s.employeeId).push(s);
  }

  const records = [];
  const linkedEmpIds = new Set();

  for (const c of candidates) {
    const emp = empByCandId.get(c.id) || null;
    if (emp) linkedEmpIds.add(emp.id);
    records.push({ candidate: c, employee: emp });
  }
  for (const e of employees) {
    if (!linkedEmpIds.has(e.id) && (e.lifecycleStatus === 'onboarding' || e.lifecycleStatus === 'active')) {
      records.push({ candidate: null, employee: e });
    }
  }

  return records.map(({ candidate, employee }) => {
    const empStages = employee ? (stagesByEmpId.get(employee.id) || []) : [];
    const candStatus = candidate ? candidate.status : 'hired';
    const feedbackCount = candidate ? (candidate.feedback || []).length : 0;
    const blockers = [];

    const steps = STREAMLINE_COMPANIONS.map((comp) => {
      const compStages = empStages.filter((s) => s.companionId === comp.id);
      const stageInfo = summarizeStageForCompanion(compStages);

      if (comp.id === 'recruitment') {
        return {
          companionId: comp.id,
          companionName: comp.name,
          tier: comp.tier,
          status: 'completed',
          detail: candidate ? `Applied for ${candidate.roleApplied}` : 'Direct employee record',
          docsSubmitted: 0,
          docsRequired: 0,
          stageId: null,
        };
      }

      if (comp.id === 'candidate-screening') {
        let status = 'completed';
        let detail = 'Qualified for interviews';
        if (candStatus === 'applied') {
          status = 'in_progress';
          detail = 'Awaiting initial screening';
        } else if (candStatus === 'screening') {
          status = 'in_progress';
          detail = 'Screening in progress';
        } else if (candStatus === 'rejected') {
          status = 'rejected';
          detail = candidate?.rejectionReason || 'Rejected at screening';
        }
        return { companionId: comp.id, companionName: comp.name, tier: comp.tier, status, detail, docsSubmitted: 0, docsRequired: 0, stageId: null };
      }

      if (comp.id === 'interview-coordination') {
        let status = 'not_started';
        let detail = 'Pending screening';
        if (candStatus === 'interviewing') {
          status = 'in_progress';
          detail = `${feedbackCount} interview feedback submitted`;
          if (feedbackCount === 0) blockers.push('Awaiting interview feedback (Interview Coordination)');
        } else if (candStatus === 'offer_pending_approval') {
          status = 'awaiting_approval';
          detail = `${feedbackCount} feedback — awaiting human hiring approval`;
          blockers.push('Awaiting human hiring approval (Interview Coordination)');
        } else if (candStatus === 'hired') {
          status = 'completed';
          detail = candidate ? 'Human hiring approval granted' : 'Hired';
        } else if (candStatus === 'rejected') {
          status = 'rejected';
          detail = 'Not selected';
        }
        return { companionId: comp.id, companionName: comp.name, tier: comp.tier, status, detail, docsSubmitted: 0, docsRequired: 0, stageId: null };
      }

      if (comp.id === 'employee-records') {
        if (stageInfo) {
          if (stageInfo.missingDocs.length) blockers.push(`Missing docs: ${stageInfo.missingDocs.join(', ')} (${comp.name})`);
          if (stageInfo.status === 'awaiting_approval') blockers.push(`Awaiting human approval (${comp.name})`);
          return { companionId: comp.id, companionName: comp.name, tier: comp.tier, ...stageInfo };
        }
        if (employee) {
          return {
            companionId: comp.id,
            companionName: comp.name,
            tier: comp.tier,
            status: employee.lifecycleStatus === 'active' ? 'completed' : 'in_progress',
            detail: `Employee ${employee.id} (${employee.lifecycleStatus})`,
            docsSubmitted: 0,
            docsRequired: 0,
            stageId: null,
          };
        }
        return { companionId: comp.id, companionName: comp.name, tier: comp.tier, status: 'not_started', detail: 'Created upon hire', docsSubmitted: 0, docsRequired: 0, stageId: null };
      }

      // Stage-backed companions: onboarding, training, benefits-administration
      if (stageInfo) {
        if (stageInfo.status !== 'completed' && stageInfo.missingDocs.length) {
          blockers.push(`Missing docs: ${stageInfo.missingDocs.join(', ')} (${comp.name})`);
        }
        if (stageInfo.status === 'awaiting_approval') {
          blockers.push(`Awaiting human approval (${comp.name})`);
        }
        return { companionId: comp.id, companionName: comp.name, tier: comp.tier, ...stageInfo };
      }

      if (comp.id === 'onboarding' && employee && employee.lifecycleStatus === 'active') {
        return { companionId: comp.id, companionName: comp.name, tier: comp.tier, status: 'completed', detail: 'Onboarding active', docsSubmitted: 0, docsRequired: 0, stageId: null };
      }

      return {
        companionId: comp.id,
        companionName: comp.name,
        tier: comp.tier,
        status: 'not_started',
        detail: employee ? 'Not yet scheduled' : 'Queued post-hire',
        docsSubmitted: 0,
        docsRequired: 0,
        stageId: null,
      };
    });

    const completedCount = steps.filter((s) => s.status === 'completed').length;
    const overallProgressPct = Math.round((completedCount / steps.length) * 100);
    const activeStep = steps.find((s) => s.status === 'awaiting_approval' || s.status === 'in_progress' || s.status === 'pending')
      || steps.find((s) => s.status === 'rejected')
      || steps[steps.length - 1];

    return {
      applicantId: candidate ? candidate.id : employee.id,
      fullName: candidate ? candidate.fullName : employee.fullName,
      roleApplied: candidate ? candidate.roleApplied : 'Employee',
      departmentId: candidate ? candidate.departmentId : employee.departmentId,
      candidateStatus: candStatus,
      employeeId: employee ? employee.id : null,
      lifecycleStatus: employee ? employee.lifecycleStatus : null,
      overallProgressPct,
      currentCompanionId: activeStep.companionId,
      currentCompanionName: activeStep.companionName,
      blockers,
      companionSteps: steps,
    };
  });
}

function buildCompanionDistribution({ companions = [], applicantStreamline, stages }) {
  const base = companions.length ? companions : STREAMLINE_COMPANIONS;
  const dist = new Map(base.map((c) => [c.id, {
    companionId: c.id,
    name: c.name,
    tier: c.tier,
    activeCount: 0,
    awaitingApprovalCount: 0,
    completedCount: 0,
    missingDocsCount: 0,
  }]));

  for (const app of applicantStreamline) {
    for (const step of app.companionSteps) {
      const entry = dist.get(step.companionId);
      if (!entry) continue;
      if (step.status === 'in_progress' || step.status === 'pending') entry.activeCount += 1;
      else if (step.status === 'awaiting_approval') entry.awaitingApprovalCount += 1;
      else if (step.status === 'completed') entry.completedCount += 1;
    }
  }

  for (const s of stages) {
    const entry = dist.get(s.companionId);
    if (!entry || s.status === 'completed') continue;
    const submitted = new Set((s.documents || []).map((d) => d.docType));
    for (const reqDoc of s.requiredDocs || []) {
      if (!submitted.has(reqDoc)) entry.missingDocsCount += 1;
    }
  }

  return Array.from(dist.values());
}

export function computeHrTelemetry({ candidates, employees, stages, companions = [], now = new Date() }) {
  const nowMs = now.getTime();
  const dataQualityIssues = [];

  // 1. Recruitment pipeline status
  const recruitmentPipelineStatus = { applied: 0, screening: 0, interviewing: 0, offer_pending_approval: 0, hired: 0, rejected: 0 };
  const hireDurations = [];
  for (const c of candidates) {
    if (Object.prototype.hasOwnProperty.call(recruitmentPipelineStatus, c.status)) {
      recruitmentPipelineStatus[c.status] += 1;
    }
    if (c.status === 'hired' && c.hiredAt && c.appliedAt) {
      const a = Date.parse(c.appliedAt);
      const h = Date.parse(c.hiredAt);
      if (Number.isFinite(a) && Number.isFinite(h) && h >= a) {
        hireDurations.push((h - a) / 86400000);
      } else {
        dataQualityIssues.push({ kind: 'invalid_hire_timestamp', entityId: c.id });
      }
    }
  }

  // 2. Time-to-hire (average days)
  const timeToHireDays = hireDurations.length
    ? Number((hireDurations.reduce((s, d) => s + d, 0) / hireDurations.length).toFixed(2))
    : null;

  // 3. Onboarding completion
  const onboardingStages = stages.filter((s) => s.stageType === 'onboarding');
  const onboardingCompleted = onboardingStages.filter((s) => s.status === 'completed').length;
  const onboardingCompletionRate = onboardingStages.length ? Number((onboardingCompleted / onboardingStages.length).toFixed(2)) : 1;

  // 4. Missing documentation count
  let missingDocumentationCount = 0;
  for (const s of stages) {
    if (s.status === 'completed') continue;
    const submittedTypes = new Set((s.documents || []).map((d) => d.docType));
    for (const reqDoc of s.requiredDocs || []) {
      if (!submittedTypes.has(reqDoc)) missingDocumentationCount += 1;
    }
  }

  // 5. Training completion
  const trainingStages = stages.filter((s) => s.stageType === 'training');
  const trainingCompleted = trainingStages.filter((s) => s.status === 'completed').length;
  const trainingCompletionRate = trainingStages.length ? Number((trainingCompleted / trainingStages.length).toFixed(2)) : 1;

  // 6. Pending approvals
  const pendingCandidateApprovals = candidates.filter((c) => c.status === 'offer_pending_approval').length;
  const pendingStageApprovals = stages.filter((s) => s.status === 'awaiting_approval').length;
  const pendingApprovalsCount = pendingCandidateApprovals + pendingStageApprovals;

  // 7. Certification & review deadlines (overdue or due within 14 days)
  const upcomingDeadlines = [];
  for (const s of stages) {
    if (s.status === 'completed' || !s.dueDate) continue;
    const dueMs = Date.parse(s.dueDate);
    if (!Number.isFinite(dueMs)) {
      dataQualityIssues.push({ kind: 'invalid_due_date', entityId: s.id, value: s.dueDate });
      continue;
    }
    const daysRemaining = Number(((dueMs - nowMs) / 86400000).toFixed(1));
    if (daysRemaining <= 14) {
      upcomingDeadlines.push({ stageId: s.id, employeeId: s.employeeId, stageType: s.stageType, dueDate: s.dueDate, overdue: dueMs < nowMs, daysRemaining });
    }
  }

  // 8. Employee lifecycle status
  const employeeLifecycleStatus = { onboarding: 0, active: 0, offboarding: 0, separated: 0 };
  for (const e of employees) {
    if (Object.prototype.hasOwnProperty.call(employeeLifecycleStatus, e.lifecycleStatus)) {
      employeeLifecycleStatus[e.lifecycleStatus] += 1;
    }
  }

  const applicantStreamline = buildApplicantStreamline({ candidates, employees, stages });
  const companionDistribution = buildCompanionDistribution({ companions, applicantStreamline, stages });

  return {
    generatedAt: now.toISOString(),
    recruitmentPipelineStatus,
    timeToHireDays,
    onboardingCompletionRate,
    missingDocumentationCount,
    trainingCompletionRate,
    pendingApprovalsCount,
    upcomingDeadlines,
    employeeLifecycleStatus,
    applicantStreamline,
    companionDistribution,
    dataQualityIssues,
  };
}
