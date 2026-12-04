/**
 * Computes all 8 confirmed HR Telemetry signals from authoritative SQLite state,
 * surfacing any invalid dates or inconsistencies in `dataQualityIssues`.
 */
export function computeHrTelemetry({ candidates, employees, stages, now = new Date() }) {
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
    dataQualityIssues,
  };
}
