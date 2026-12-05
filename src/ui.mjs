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
    <section id="login-view" class="landing-grid">
      <div class="card">
        <div class="section-head">
          <h2>Organizational Hierarchy</h2>
          <span class="badge badge-tier">4-Tier Governance Model</span>
        </div>
        <p class="muted">Role-based HR operating environment with stage-gated candidate &amp; employee lifecycle workflows, human-only final approvals, and Separation of Duties.</p>
        <div class="hierarchy-stack">
          ${tierCards}
        </div>
        ${companionGroups ? `<div class="divider"></div><h3>HR Companions (${companions.length})</h3><div class="companion-grid">${companionGroups}</div>` : ''}
      </div>
      <div class="card login-card">
        <h2>HR Sign In</h2>
        <p class="muted small">Authenticate to inspect the live organizational reporting tree, HR telemetry, candidates, and stage-gated employee workflows.</p>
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
    </section>

    <section id="app-view" class="hidden">
      <div class="card">
        <div class="section-head">
          <h2>Organizational Hierarchy</h2>
          <span id="hierarchy-meta" class="muted small"></span>
        </div>
        <div id="hierarchy-box"></div>
      </div>
      <div class="card">
        <div class="section-head">
          <h3>HR Telemetry</h3>
          <span class="muted small">Live operational signals</span>
        </div>
        <div id="telemetry-box"></div>
      </div>
      <div class="card">
        <div class="section-head">
          <h3>HR Companions</h3>
          <span class="muted small">Specialized HR operational units</span>
        </div>
        <div id="companions-box"></div>
      </div>
      <div class="card">
        <h3>Employees</h3>
        <div id="employees-box"></div>
      </div>
      <div class="card">
        <h3>Candidates</h3>
        <div id="candidates-box"></div>
      </div>
      <div class="card">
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
.container { max-width: 1200px; margin: 24px auto; padding: 0 20px 48px; }
.landing-grid { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(280px, 1fr); gap: 20px; align-items: start; }
@media (max-width: 860px) { .landing-grid { grid-template-columns: 1fr; } }
.card { background: #111827; border: 1px solid #1f2937; border-radius: 12px; padding: 20px; margin-bottom: 18px; }
.section-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; }
h2, h3, h4 { margin: 0 0 8px; }
.muted { color: #94a3b8; margin: 0; }
.small { font-size: 13px; }
.divider { border-top: 1px solid #1f2937; margin: 18px 0; }
.badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; }
.badge-env { background: #1e293b; color: #93c5fd; border: 1px solid #334155; }
.badge-tier { background: #1d4ed8; color: #eff6ff; }
.badge-role { background: #0f172a; color: #38bdf8; border: 1px solid #1e3a5f; }
.badge-you { background: #065f46; color: #a7f3d0; }
.badge-status { background: #1e293b; color: #e2e8f0; border: 1px solid #334155; }
.role-code { font-size: 12px; color: #cbd5e1; background: #0f172a; padding: 2px 6px; border-radius: 4px; border: 1px solid #1f2937; }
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
.login-form { display: flex; flex-direction: column; gap: 12px; margin-top: 14px; }
.field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: #cbd5e1; }
input, button { padding: 9px 12px; border-radius: 6px; border: 1px solid #334155; background: #0f172a; color: #f8fafc; font-size: 14px; }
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
function renderHierarchy(data, selfActorId) {
  const box = document.getElementById('hierarchy-box');
  const meta = document.getElementById('hierarchy-meta');
  if (!data) {
    box.innerHTML = '<p class="muted">Unable to load organizational hierarchy.</p>';
    return;
  }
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
  if (!tel) {
    box.innerHTML = '<p class="muted">Telemetry restricted to HR / Management authority.</p>';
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
        audit.slice(0, 20).map(ev => '<tr><td>' + esc(ev.createdAt) + '</td><td><code>' + esc(ev.eventType) + '</code></td><td>' + esc(ev.actorId) + '</td><td>' + esc(ev.entityType + ':' + ev.entityId) + '</td></tr>').join('') +
        '</tbody></table>'
      : '<p class="muted">No audit events recorded yet.</p>';
  }
}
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
loadApp().catch(() => {});
`;
}
