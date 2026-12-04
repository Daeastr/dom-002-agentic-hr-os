function escHtml(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export function renderHrHtml({ info, env }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escHtml(info.name)} — HR Command Center</title>
  <link rel="stylesheet" href="/styles.css" />
</head>
<body>
  <header>
    <div><strong>${escHtml(info.name)}</strong> <small>(${escHtml(env)})</small></div>
    <div id="user-bar"></div>
  </header>
  <main>
    <section id="login-view" class="card">
      <h2>HR Sign In</h2>
      <form id="login-form">
        <input id="login-user" placeholder="Username" required />
        <input id="login-pass" type="password" placeholder="Password" required />
        <button type="submit">Sign In</button>
      </form>
      <div id="login-err" class="err"></div>
    </section>
    <section id="app-view" class="hidden">
      <div class="card"><h3>HR Telemetry</h3><div id="telemetry-box"></div></div>
      <div class="card"><h3>Candidates</h3><div id="candidates-box"></div></div>
      <div class="card"><h3>Lifecycle Stages</h3><div id="stages-box"></div></div>
    </section>
  </main>
  <script src="/app.js"></script>
</body>
</html>`;
}

export function renderHrCss() {
  return `body { font-family: system-ui, -apple-system, sans-serif; margin: 0; background: #0f172a; color: #f8fafc; }
header { display: flex; justify-content: space-between; align-items: center; padding: 14px 24px; background: #1e293b; border-bottom: 1px solid #334155; }
main { max-width: 1120px; margin: 24px auto; padding: 0 20px; }
.card { background: #1e293b; border: 1px solid #334155; border-radius: 10px; padding: 18px; margin-bottom: 18px; }
input, button { padding: 8px 12px; border-radius: 6px; border: 1px solid #475569; background: #0f172a; color: #f8fafc; }
button { background: #2563eb; border: none; cursor: pointer; font-weight: 600; }
table { width: 100%; border-collapse: collapse; font-size: 14px; }
th, td { text-align: left; padding: 8px; border-bottom: 1px solid #334155; }
.hidden { display: none; }
.err { color: #f87171; margin-top: 8px; }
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
async function loadApp() {
  const me = await api('/api/v1/auth/me');
  csrfToken = me.csrfToken;
  document.getElementById('login-view').classList.add('hidden');
  document.getElementById('app-view').classList.remove('hidden');
  document.getElementById('user-bar').innerHTML =
    '<span>' + esc(me.principal.actor.name) + ' (' + esc(me.principal.actor.role) + ')</span> <button id="btn-logout">Sign Out</button>';
  document.getElementById('btn-logout').onclick = async () => {
    await api('/api/v1/auth/logout', { method: 'POST', body: '{}' });
    location.reload();
  };
  const cands = await api('/api/v1/candidates').catch(() => []);
  document.getElementById('candidates-box').innerHTML =
    '<table><thead><tr><th>ID</th><th>Name</th><th>Role</th><th>Status</th></tr></thead><tbody>' +
    cands.map(c => '<tr><td><code>' + esc(c.id) + '</code></td><td>' + esc(c.fullName) + '</td><td>' + esc(c.roleApplied) + '</td><td>' + esc(c.status) + '</td></tr>').join('') +
    '</tbody></table>';
  const stages = await api('/api/v1/stages').catch(() => []);
  document.getElementById('stages-box').innerHTML =
    '<table><thead><tr><th>ID</th><th>Type</th><th>Title</th><th>Status</th></tr></thead><tbody>' +
    stages.map(s => '<tr><td><code>' + esc(s.id) + '</code></td><td>' + esc(s.stageType) + '</td><td>' + esc(s.title) + '</td><td>' + esc(s.status) + '</td></tr>').join('') +
    '</tbody></table>';
  const tel = await api('/api/v1/telemetry').catch(() => null);
  document.getElementById('telemetry-box').textContent = tel
    ? 'Pending Approvals: ' + tel.pendingApprovalsCount + ' | Missing Docs: ' + tel.missingDocumentationCount + ' | Onboarding Rate: ' + tel.onboardingCompletionRate
    : 'Telemetry restricted to HR / Management.';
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
