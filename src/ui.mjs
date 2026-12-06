function escHtml(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

const TIER_DESCRIPTIONS = {
  'HR Executive': {
    level: 'Tier 1',
    roles: 'hr_executive',
    summary: 'Strategic HR governance, org-wide hiring & separation approvals, actor/role administration, and full audit oversight.',
  },
  'HR Department': {
    level: 'Tier 2',
    roles: 'hr_admin',
    summary: 'Policy enforcement, stage-gated lifecycle & hiring approvals (with Separation of Duties), and operational telemetry.',
  },
  'HR Function': {
    level: 'Tier 3',
    roles: 'recruiter, manager',
    summary: 'Candidate intake, interview evaluation, department team coordination, and lifecycle stage execution.',
  },
  'Employee or Candidate Workflow': {
    level: 'Tier 4',
    roles: 'employee, external_recruiter',
    summary: 'Self-service onboarding & documentation tasks for employees; strictly isolated candidate intake for external recruiters.',
  },
};

export function renderHrHtml({ info, env, companions = [] }) {
  const tiers = Array.isArray(info?.hierarchyTiers) ? info.hierarchyTiers : Object.keys(TIER_DESCRIPTIONS);
  const tierCards = tiers.map((tier, idx) => {
    const meta = TIER_DESCRIPTIONS[tier] || { level: `Tier ${idx + 1}`, roles: '', summary: '' };
    return `<div class="tier-node">
      <div class="tier-head">
        <span class="badge badge-tier">${escHtml(meta.level)}</span>
        <strong>${escHtml(tier)}</strong>
        ${meta.roles ? `<code class="role-code">${escHtml(meta.roles)}</code>` : ''}
      </div>
      <p class="muted">${escHtml(meta.summary)}</p>
    </div>`;
  }).join('\n');

  const companionGroups = ['Management', 'Operational', 'Execution'].map((grp) => {
    const items = companions.filter((c) => c.tier === grp);
    if (!items.length) return '';
    return `<div class="companion-group">
      <h4>${escHtml(grp)} Tier (${items.length})</h4>
      <div class="pill-list">${items.map((c) => `<span class="pill">${escHtml(c.name)}</span>`).join('')}</div>
    </div>`;
  }).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escHtml(info.name)} — Organizational Hierarchy &amp; HR Command Center</title>
  <link rel="stylesheet" href="/styles.css" />
</head>
<body>
  <header class="topbar">
    <div class="brand">
      <strong>${escHtml(info.name)}</strong>
      <span class="badge badge-env">${escHtml(env)}</span>
      <span class="muted small">v${escHtml(info.version || '0.1.0')}</span>
    </div>
    <div id="user-bar" class="user-bar"></div>
  </header>
  <main class="container">
    <div id="login-view">
      <section class="hero card">
        <div class="hero-kicker">AGENTIC HR OPERATING SYSTEM</div>
        <h1>Stage-Gated Enterprise HR Operations &amp; Lifecycle Governance</h1>
        <p class="muted hero-sub">Coordinate candidate intake, human-only hiring &amp; separation approvals, required onboarding documentation, and real-time HR telemetry across 4 governance tiers and 11 operational companions — with strict external-recruiter and employee PII boundaries.</p>
      </section>
      <section class="landing-grid">
      <div class="card">
        <div class="section-head">
          <h2>Organizational Hierarchy</h2>
          <span class="badge badge-tier">4-Tier Governance Model</span>
        </div>
        <p class="muted">Role-based HR operating environment with stage-gated candidate &amp; employee lifecycle workflows, human-only final approvals, and per-applicant telemetry spread across HR companions.</p>
        <div class="hierarchy-stack">
          ${tierCards}
        </div>
        ${companionGroups ? `<div class="divider"></div><h3>HR Companions (${companions.length})</h3><div class="companion-grid">${companionGroups}</div>` : ''}
      </div>
      <div class="card login-card">
        <div class="auth-tabs">
          <button type="button" id="tab-signin" class="tab-btn active">HR Sign In</button>
          <button type="button" id="tab-signup" class="tab-btn">Enterprise Signup</button>
        </div>

        <div id="panel-signin">
          <h2>HR Sign In</h2>
          <p class="muted small">Sign in to inspect the live organizational hierarchy, applicant onboarding streamline across companions, and HR telemetry.</p>
          <form id="login-form" class="login-form">
            <label class="field">
              <span>Username</span>
              <input id="login-user" placeholder="e.g. diana.chro" autocomplete="username" required />
            </label>
            <label class="field">
              <span>Password</span>
              <input id="login-pass" type="password" placeholder="Password" autocomplete="current-password" required />
            </label>
            <button type="submit">Sign In</button>
          </form>
          <div id="login-err" class="err"></div>
        </div>

        <div id="panel-signup" class="hidden">
          <h2>Organization / Enterprise Signup</h2>
          <p class="muted small">Provision an organization workspace and initial Tier 1 HR Executive account.</p>
          <form id="signup-form" class="login-form">
            <label class="field">
              <span>Organization Name</span>
              <input id="signup-org" placeholder="e.g. Northstar Robotics" required />
            </label>
            <label class="field">
              <span>Plan Tier</span>
              <select id="signup-plan">
                <option value="enterprise">Enterprise (Multi-Department Governance)</option>
                <option value="growth">Growth</option>
                <option value="startup">Startup</option>
              </select>
            </label>
            <label class="field">
              <span>Corporate Domain (optional)</span>
              <input id="signup-domain" placeholder="e.g. northstar.io" />
            </label>
            <label class="field">
              <span>HR Executive Full Name</span>
              <input id="signup-admin" placeholder="e.g. Jordan Lee (CHRO)" required />
            </label>
            <label class="field">
              <span>Executive Username</span>
              <input id="signup-user" placeholder="e.g. jordan.chro" autocomplete="username" required />
            </label>
            <label class="field">
              <span>Password (min 8 chars)</span>
              <input id="signup-pass" type="password" placeholder="Strong password" autocomplete="new-password" minlength="8" required />
            </label>
            <button type="submit">Create Organization &amp; Sign In</button>
          </form>
          <div id="signup-err" class="err"></div>
        </div>
      </div>
      </section>
    </div>

    <section id="app-view" class="hidden">
      <nav class="app-nav card" aria-label="HR Command Center Navigation">
        <a href="#sec-hierarchy">Hierarchy</a>
        <a href="#sec-telemetry">HR Telemetry</a>
        <a href="#sec-streamline">Onboarding Streamline</a>
        <a href="#sec-companions">11 Companions</a>
        <a href="#sec-employees">Employees</a>
        <a href="#sec-candidates">Candidates</a>
        <a href="#sec-stages">Lifecycle Stages</a>
        <a href="#audit-card">Audit Trail</a>
      </nav>

      <div class="card" id="sec-hierarchy">
        <div class="section-head">
          <div>
            <h2>Organizational Hierarchy</h2>
            <div id="org-banner" class="org-banner"></div>
          </div>
          <span id="hierarchy-meta" class="muted small"></span>
        </div>
        <div id="hierarchy-box"></div>
      </div>

      <div class="card" id="sec-telemetry">
        <div class="section-head">
          <h3>HR Telemetry</h3>
          <span class="muted small">Live operational signals</span>
        </div>
        <div id="telemetry-box"></div>
      </div>

      <div class="card" id="sec-streamline">
        <div class="section-head">
          <div>
            <h3>Applicant Onboarding Streamline Telemetry</h3>
            <p class="muted small">Live progression of each applicant &amp; onboarding employee spread across the HR Companions</p>
          </div>
          <span id="streamline-meta" class="muted small"></span>
        </div>
        <div id="companion-dist-box"></div>
        <div class="divider"></div>
        <div id="streamline-box"></div>
      </div>

      <div class="card" id="sec-companions">
        <div class="section-head">
          <h3>HR Companions</h3>
          <span class="muted small">Specialized HR operational units</span>
        </div>
        <div id="companions-box"></div>
      </div>
      <div class="card" id="sec-employees">
        <h3>Employees</h3>
        <div id="employees-box"></div>
      </div>
      <div class="card" id="sec-candidates">
        <h3>Candidates</h3>
        <div id="candidates-box"></div>
      </div>
      <div class="card" id="sec-stages">
        <h3>Lifecycle Stages</h3>
        <div id="stages-box"></div>
      </div>
      <div class="card" id="audit-card">
        <h3>Audit Trail</h3>
        <div id="audit-box"></div>
      </div>
    </section>
  </main>
  <script src="/app.js"></script>
</body>
</html>`;
}

export function renderHrCss() {
  return `* { box-sizing: border-box; }
body { font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 0; background: #0b1120; color: #f8fafc; line-height: 1.5; }
.topbar { display: flex; justify-content: space-between; align-items: center; padding: 14px 24px; background: #111827; border-bottom: 1px solid #1f2937; position: sticky; top: 0; z-index: 10; }
.brand { display: flex; align-items: center; gap: 10px; font-size: 16px; }
.user-bar { display: flex; align-items: center; gap: 10px; font-size: 14px; }
.container { max-width: 1240px; margin: 24px auto; padding: 0 20px 48px; }
.landing-grid { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(300px, 1fr); gap: 20px; align-items: start; }
@media (max-width: 860px) { .landing-grid { grid-template-columns: 1fr; } }
.card { background: #111827; border: 1px solid #1f2937; border-radius: 12px; padding: 20px; margin-bottom: 18px; }
.hero { background: linear-gradient(135deg, #111827 0%, #1e293b 100%); }
.hero-kicker { font-size: 12px; letter-spacing: 0.08em; color: #60a5fa; font-weight: 700; margin-bottom: 6px; }
.hero h1 { margin: 0 0 8px; font-size: 26px; line-height: 1.25; }
.hero-sub { max-width: 860px; }
.app-nav { display: flex; flex-wrap: wrap; gap: 10px; padding: 12px 16px; }
.app-nav a { color: #cbd5e1; text-decoration: none; font-size: 13px; font-weight: 600; padding: 6px 10px; border-radius: 8px; background: #1e293b; border: 1px solid #334155; }
.app-nav a:hover { color: #fff; border-color: #60a5fa; }
.section-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; }
h2, h3, h4 { margin: 0 0 8px; }
.muted { color: #94a3b8; margin: 0; }
.small { font-size: 13px; }
.divider { border-top: 1px solid #1f2937; margin: 18px 0; }
.badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; }
.badge-env { background: #1e293b; color: #93c5fd; border: 1px solid #334155; }
.badge-tier { background: #1d4ed8; color: #eff6ff; }
.badge-plan { background: #4c1d95; color: #ede9fe; text-transform: uppercase; letter-spacing: 0.04em; }
.badge-role { background: #0f172a; color: #38bdf8; border: 1px solid #1e3a5f; }
.badge-you { background: #065f46; color: #a7f3d0; }
.badge-status { background: #1e293b; color: #e2e8f0; border: 1px solid #334155; }
.org-banner { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
.org-pill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 8px; background: #0f172a; border: 1px solid #334155; font-size: 13px; }
.role-code { font-size: 12px; color: #cbd5e1; background: #0f172a; padding: 2px 6px; border-radius: 4px; border: 1px solid #1f2937; }
.auth-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 16px; background: #0f172a; padding: 4px; border-radius: 8px; border: 1px solid #1f2937; }
.tab-btn { background: transparent; color: #94a3b8; border: none; padding: 8px 10px; border-radius: 6px; font-size: 13px; font-weight: 600; cursor: pointer; }
.tab-btn.active { background: #2563eb; color: #ffffff; }
.tab-btn:hover:not(.active) { background: #1e293b; color: #f8fafc; }
.hierarchy-stack { display: flex; flex-direction: column; gap: 10px; margin-top: 14px; }
.tier-node { background: #0f172a; border: 1px solid #1e293b; border-left: 4px solid #2563eb; border-radius: 8px; padding: 12px 14px; }
.tier-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 6px; }
.actor-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 10px; margin-top: 10px; }
.actor-card { background: #111827; border: 1px solid #334155; border-radius: 8px; padding: 10px 12px; }
.actor-card.is-self { border-color: #10b981; }
.actor-name { font-weight: 600; margin-bottom: 4px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.actor-meta { font-size: 12px; color: #94a3b8; display: flex; flex-direction: column; gap: 2px; margin-top: 4px; }
.companion-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; margin-top: 10px; }
.companion-group { background: #0f172a; border: 1px solid #1e293b; border-radius: 8px; padding: 12px; }
.companion-group h4 { font-size: 13px; color: #cbd5e1; margin-bottom: 8px; }
.pill-list { display: flex; flex-wrap: wrap; gap: 6px; }
.pill { font-size: 12px; padding: 3px 8px; border-radius: 6px; background: #1e293b; color: #e2e8f0; border: 1px solid #334155; }
.kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; }
.kpi-card { background: #0f172a; border: 1px solid #1e293b; border-radius: 8px; padding: 12px; }
.kpi-label { font-size: 12px; color: #94a3b8; }
.kpi-value { font-size: 22px; font-weight: 700; margin-top: 4px; color: #f8fafc; }
.dist-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(185px, 1fr)); gap: 10px; }
.dist-card { background: #0f172a; border: 1px solid #1e293b; border-radius: 8px; padding: 10px 12px; }
.dist-title { font-size: 13px; font-weight: 600; color: #f8fafc; margin-bottom: 4px; }
.dist-stats { font-size: 12px; color: #94a3b8; display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
.streamline-list { display: flex; flex-direction: column; gap: 14px; }
.applicant-track { background: #0f172a; border: 1px solid #1e293b; border-radius: 10px; padding: 14px; }
.applicant-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 10px; }
.applicant-title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.progress-pill { font-size: 12px; font-weight: 700; padding: 3px 9px; border-radius: 999px; background: #1e3a8a; color: #dbeafe; }
.step-lane { display: grid; grid-template-columns: repeat(7, minmax(120px, 1fr)); gap: 8px; overflow-x: auto; padding-bottom: 4px; }
.step-node { border-radius: 8px; padding: 8px 10px; border: 1px solid #334155; background: #111827; font-size: 12px; }
.step-node.status-completed { border-color: #10b981; background: #052e22; }
.step-node.status-awaiting_approval { border-color: #f59e0b; background: #3b2606; }
.step-node.status-in_progress, .step-node.status-pending { border-color: #3b82f6; background: #0f2447; }
.step-node.status-rejected { border-color: #ef4444; background: #3f1116; }
.step-node.status-not_started { border-color: #1f2937; opacity: 0.7; }
.step-comp { font-weight: 600; color: #f8fafc; margin-bottom: 3px; }
.step-state { font-size: 11px; text-transform: uppercase; letter-spacing: 0.03em; color: #cbd5e1; margin-bottom: 3px; }
.step-detail { font-size: 11px; color: #94a3b8; }
.blocker-list { margin-top: 8px; display: flex; flex-wrap: wrap; gap: 6px; }
.blocker-pill { font-size: 12px; padding: 2px 8px; border-radius: 6px; background: #451a03; color: #fde68a; border: 1px solid #b45309; }
.login-form { display: flex; flex-direction: column; gap: 12px; margin-top: 14px; }
.field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: #cbd5e1; }
input, select, button { padding: 9px 12px; border-radius: 6px; border: 1px solid #334155; background: #0f172a; color: #f8fafc; font-size: 14px; }
button { background: #2563eb; border: none; cursor: pointer; font-weight: 600; }
button:hover { background: #1d4ed8; }
table { width: 100%; border-collapse: collapse; font-size: 14px; }
th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #1f2937; }
th { color: #94a3b8; font-weight: 600; font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; }
.hidden { display: none; }
.err { color: #f87171; margin-top: 10px; font-size: 13px; }
`;
}

export function renderHrClientJs() {
  return `let csrfToken = null;
function esc(v) {
  return String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (csrfToken && opts.method && opts.method !== 'GET') headers['X-CSRF-Token'] = csrfToken;
  const res = await fetch(path, { ...opts, headers, credentials: 'same-origin' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
  return data;
}
function setupAuthTabs() {
  const tabIn = document.getElementById('tab-signin');
  const tabUp = document.getElementById('tab-signup');
  const panelIn = document.getElementById('panel-signin');
  const panelUp = document.getElementById('panel-signup');
  if (!tabIn || !tabUp) return;
  tabIn.onclick = () => {
    tabIn.classList.add('active');
    tabUp.classList.remove('active');
    panelIn.classList.remove('hidden');
    panelUp.classList.add('hidden');
  };
  tabUp.onclick = () => {
    tabUp.classList.add('active');
    tabIn.classList.remove('active');
    panelUp.classList.remove('hidden');
    panelIn.classList.add('hidden');
  };
}
function renderHierarchy(data, selfActorId) {
  const box = document.getElementById('hierarchy-box');
  const meta = document.getElementById('hierarchy-meta');
  const orgBanner = document.getElementById('org-banner');
  if (!data) {
    box.innerHTML = '<p class="muted">Unable to load organizational hierarchy.</p>';
    return;
  }
  const orgs = data.organizations || [];
  orgBanner.innerHTML = orgs.map(o =>
    '<span class="org-pill"><strong>' + esc(o.name) + '</strong> <span class="badge badge-plan">' + esc(o.planTier) + '</span>' +
    (o.domain ? '<span class="muted small">' + esc(o.domain) + '</span>' : '') + '</span>'
  ).join('');

  const actors = data.actors || [];
  const byId = new Map(actors.map(a => [a.id, a]));
  meta.textContent = data.restricted
    ? 'External Recruiter isolation active (internal org chart hidden)'
    : (actors.length + ' active actors across ' + (data.tiers || []).length + ' governance tiers');

  const tiersHtml = (data.tiers || []).map((tier, idx) => {
    const tierActors = actors.filter(a => a.tier === tier);
    const cards = tierActors.length
      ? '<div class="actor-grid">' + tierActors.map(a => {
          const mgr = a.reportsTo ? byId.get(a.reportsTo) : null;
          const isSelf = a.id === selfActorId;
          return '<div class="actor-card' + (isSelf ? ' is-self' : '') + '">' +
            '<div class="actor-name"><span>' + esc(a.name) + '</span>' + (isSelf ? '<span class="badge badge-you">You</span>' : '') + '</div>' +
            '<div><span class="badge badge-role">' + esc(a.role) + '</span></div>' +
            '<div class="actor-meta">' +
              '<span>Dept: ' + esc(a.departmentId || 'External / Unassigned') + '</span>' +
              '<span>Reports to: ' + esc(mgr ? mgr.name : (a.reportsTo || 'Board / Top Level')) + '</span>' +
            '</div>' +
          '</div>';
        }).join('') + '</div>'
      : '<p class="muted small">No visible actors in this tier.</p>';

    return '<div class="tier-node">' +
      '<div class="tier-head"><span class="badge badge-tier">Tier ' + (idx + 1) + '</span><strong>' + esc(tier) + '</strong><span class="muted small">(' + tierActors.length + ')</span></div>' +
      cards +
    '</div>';
  }).join('');

  box.innerHTML = '<div class="hierarchy-stack">' + tiersHtml + '</div>';
}
function renderCompanions(companions) {
  const box = document.getElementById('companions-box');
  if (!companions || !companions.length) {
    box.innerHTML = '<p class="muted">No HR companions visible for this role.</p>';
    return;
  }
  const groups = ['Management', 'Operational', 'Execution'].map(tier => {
    const items = companions.filter(c => c.tier === tier);
    if (!items.length) return '';
    return '<div class="companion-group"><h4>' + esc(tier) + ' Tier (' + items.length + ')</h4>' +
      '<div class="pill-list">' + items.map(c => '<span class="pill">' + esc(c.name) + '</span>').join('') + '</div></div>';
  }).join('');
  box.innerHTML = '<div class="companion-grid">' + groups + '</div>';
}
function renderTelemetry(tel) {
  const box = document.getElementById('telemetry-box');
  const distBox = document.getElementById('companion-dist-box');
  const streamBox = document.getElementById('streamline-box');
  const streamMeta = document.getElementById('streamline-meta');
  if (!tel) {
    box.innerHTML = '<p class="muted">Telemetry restricted to HR / Management authority.</p>';
    distBox.innerHTML = '<p class="muted">Companion streamline telemetry restricted to HR / Management authority.</p>';
    streamBox.innerHTML = '';
    streamMeta.textContent = '';
    return;
  }
  const empStatus = tel.employeeLifecycleStatus || {};
  const kpis = [
    ['Pending Approvals', tel.pendingApprovalsCount],
    ['Missing Docs', tel.missingDocumentationCount],
    ['Onboarding Rate', Math.round((tel.onboardingCompletionRate || 0) * 100) + '%'],
    ['Training Rate', Math.round((tel.trainingCompletionRate || 0) * 100) + '%'],
    ['Active Employees', empStatus.active || 0],
    ['Onboarding Employees', empStatus.onboarding || 0],
  ];
  box.innerHTML = '<div class="kpi-grid">' + kpis.map(([k, v]) =>
    '<div class="kpi-card"><div class="kpi-label">' + esc(k) + '</div><div class="kpi-value">' + esc(v) + '</div></div>'
  ).join('') + '</div>';

  const dist = (tel.companionDistribution || []).filter(d => d.activeCount || d.awaitingApprovalCount || d.completedCount || d.missingDocsCount);
  distBox.innerHTML = dist.length
    ? '<div class="dist-grid">' + dist.map(d =>
        '<div class="dist-card">' +
          '<div class="dist-title">' + esc(d.name) + '</div>' +
          '<span class="badge badge-status">' + esc(d.tier) + '</span>' +
          '<div class="dist-stats">' +
            '<span>Active: <strong>' + esc(d.activeCount) + '</strong></span>' +
            '<span>Approval: <strong>' + esc(d.awaitingApprovalCount) + '</strong></span>' +
            '<span>Done: <strong>' + esc(d.completedCount) + '</strong></span>' +
            '<span>Missing Docs: <strong>' + esc(d.missingDocsCount) + '</strong></span>' +
          '</div>' +
        '</div>'
      ).join('') + '</div>'
    : '<p class="muted small">No active companion telemetry yet.</p>';

  const tracks = tel.applicantStreamline || [];
  streamMeta.textContent = tracks.length + ' applicants / onboarding tracks across companions';
  streamBox.innerHTML = tracks.length
    ? '<div class="streamline-list">' + tracks.map(t => {
        const stepsHtml = (t.companionSteps || []).map(st => {
          const docLine = st.docsRequired > 0 ? ('Docs: ' + st.docsSubmitted + '/' + st.docsRequired + ' · ') : '';
          return '<div class="step-node status-' + esc(st.status) + '">' +
            '<div class="step-comp">' + esc(st.companionName) + '</div>' +
            '<div class="step-state">' + esc(st.status.replaceAll('_', ' ')) + '</div>' +
            '<div class="step-detail">' + esc(docLine + st.detail) + '</div>' +
          '</div>';
        }).join('');
        const blockersHtml = (t.blockers || []).length
          ? '<div class="blocker-list">' + t.blockers.map(b => '<span class="blocker-pill">' + esc(b) + '</span>').join('') + '</div>'
          : '';
        return '<div class="applicant-track">' +
          '<div class="applicant-head">' +
            '<div class="applicant-title">' +
              '<strong>' + esc(t.fullName) + '</strong>' +
              '<span class="muted small">' + esc(t.roleApplied) + ' · ' + esc(t.departmentId) + '</span>' +
              '<span class="badge badge-role">Current: ' + esc(t.currentCompanionName) + '</span>' +
            '</div>' +
            '<span class="progress-pill">' + esc(t.overallProgressPct) + '% complete</span>' +
          '</div>' +
          '<div class="step-lane">' + stepsHtml + '</div>' +
          blockersHtml +
        '</div>';
      }).join('') + '</div>'
    : '<p class="muted">No applicants in the onboarding streamline yet.</p>';
}
async function loadApp() {
  const me = await api('/api/v1/auth/me');
  csrfToken = me.csrfToken;
  document.getElementById('login-view').classList.add('hidden');
  document.getElementById('app-view').classList.remove('hidden');
  document.getElementById('user-bar').innerHTML =
    '<span class="badge badge-tier">' + esc(me.principal.actor.tier) + '</span>' +
    '<span>' + esc(me.principal.actor.name) + ' (' + esc(me.principal.actor.role) + ')</span>' +
    '<button id="btn-logout">Sign Out</button>';
  document.getElementById('btn-logout').onclick = async () => {
    await api('/api/v1/auth/logout', { method: 'POST', body: '{}' });
    location.reload();
  };

  const hierarchy = await api('/api/v1/hierarchy').catch(() => null);
  renderHierarchy(hierarchy, me.principal.actor.id);
  renderCompanions(hierarchy ? hierarchy.companions : []);

  const tel = await api('/api/v1/telemetry').catch(() => null);
  renderTelemetry(tel);

  const emps = await api('/api/v1/employees').catch(() => null);
  document.getElementById('employees-box').innerHTML = emps === null
    ? '<p class="muted">Employee records are restricted for this role.</p>'
    : (emps.length
      ? '<table><thead><tr><th>ID</th><th>Name</th><th>Department</th><th>Status</th></tr></thead><tbody>' +
        emps.map(e => '<tr><td><code>' + esc(e.id) + '</code></td><td>' + esc(e.fullName) + '</td><td>' + esc(e.departmentId) + '</td><td><span class="badge badge-status">' + esc(e.lifecycleStatus) + '</span></td></tr>').join('') +
        '</tbody></table>'
      : '<p class="muted">No visible employee records.</p>');

  const cands = await api('/api/v1/candidates').catch(() => []);
  document.getElementById('candidates-box').innerHTML = cands.length
    ? '<table><thead><tr><th>ID</th><th>Name</th><th>Role</th><th>Status</th></tr></thead><tbody>' +
      cands.map(c => '<tr><td><code>' + esc(c.id) + '</code></td><td>' + esc(c.fullName) + '</td><td>' + esc(c.roleApplied) + '</td><td><span class="badge badge-status">' + esc(c.status) + '</span></td></tr>').join('') +
      '</tbody></table>'
    : '<p class="muted">No candidates in pipeline yet.</p>';

  const stages = await api('/api/v1/stages').catch(() => null);
  document.getElementById('stages-box').innerHTML = stages === null
    ? '<p class="muted">Lifecycle stages are restricted for this role.</p>'
    : (stages.length
      ? '<table><thead><tr><th>ID</th><th>Type</th><th>Title</th><th>Status</th></tr></thead><tbody>' +
        stages.map(s => '<tr><td><code>' + esc(s.id) + '</code></td><td>' + esc(s.stageType) + '</td><td>' + esc(s.title) + '</td><td><span class="badge badge-status">' + esc(s.status) + '</span></td></tr>').join('') +
        '</tbody></table>'
      : '<p class="muted">No lifecycle stages scheduled.</p>');

  const audit = await api('/api/v1/audit').catch(() => null);
  const auditCard = document.getElementById('audit-card');
  if (audit === null) {
    auditCard.classList.add('hidden');
  } else {
    auditCard.classList.remove('hidden');
    document.getElementById('audit-box').innerHTML = audit.length
      ? '<table><thead><tr><th>Time</th><th>Event</th><th>Actor</th><th>Entity</th></tr></thead><tbody>' +
        audit.slice(0, 20).map(ev => '<tr><td>' + esc(ev.timestamp) + '</td><td><code>' + esc(ev.action) + '</code></td><td>' + esc(ev.actorId) + '</td><td>' + esc(ev.entityType + ':' + ev.entityId) + '</td></tr>').join('') +
        '</tbody></table>'
      : '<p class="muted">No audit events recorded yet.</p>';
  }
}
setupAuthTabs();
document.getElementById('login-form').onsubmit = async (e) => {
  e.preventDefault();
  document.getElementById('login-err').textContent = '';
  try {
    const res = await api('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: document.getElementById('login-user').value, password: document.getElementById('login-pass').value }),
    });
    csrfToken = res.csrfToken;
    await loadApp();
  } catch (err) {
    document.getElementById('login-err').textContent = err.message;
  }
};
document.getElementById('signup-form').onsubmit = async (e) => {
  e.preventDefault();
  document.getElementById('signup-err').textContent = '';
  try {
    const res = await api('/api/v1/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        organizationName: document.getElementById('signup-org').value,
        planTier: document.getElementById('signup-plan').value,
        domain: document.getElementById('signup-domain').value || null,
        adminName: document.getElementById('signup-admin').value,
        username: document.getElementById('signup-user').value,
        password: document.getElementById('signup-pass').value,
      }),
    });
    csrfToken = res.csrfToken;
    await loadApp();
  } catch (err) {
    document.getElementById('signup-err').textContent = err.message;
  }
};
loadApp().catch(() => {});
`;
}
