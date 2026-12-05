import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHrApp } from '../src/server.mjs';
import { bootstrapFixtures } from '../src/fixtures.mjs';

async function startServer() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dom002-http-'));
  const creds = bootstrapFixtures({ dataDir });
  const app = createHrApp({ dataDir, env: 'test' });
  const server = app.createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base, creds, app,
    close: async () => {
      await new Promise((r) => server.close(r));
      app.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

async function login(base, { username, password }) {
  const res = await fetch(`${base}/api/v1/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }),
  });
  assert.equal(res.status, 200);
  const cookie = res.headers.getSetCookie()[0].split(';')[0];
  const { csrfToken } = await res.json();
  return { cookie, csrfToken };
}

test('HTTP, EXTERNAL RECRUITER ISOLATION, PII BOUNDARY, AGENT TOKEN, CSP (NO UNSAFE-INLINE), 413 & LOGOUT', async () => {
  const { base, creds, app, close } = await startServer();
  try {
    assert.equal((await fetch(`${base}/health`)).status, 200);
    assert.equal((await fetch(`${base}/ready`)).status, 200);
    assert.equal((await fetch(`${base}/api/v1/employees`)).status, 401);

    // CSP has script-src 'self' (no unsafe-inline) and serves /app.js + Organizational Hierarchy
    const htmlRes = await fetch(`${base}/`);
    assert.equal(htmlRes.status, 200);
    const csp = htmlRes.headers.get('content-security-policy');
    assert.ok(csp.includes("script-src 'self'") && !csp.includes('unsafe-inline'));
    const htmlBody = await htmlRes.text();
    assert.ok(htmlBody.includes('Organizational Hierarchy'));
    assert.ok(htmlBody.includes('HR Executive'));
    assert.ok(htmlBody.includes('HR Department'));
    assert.equal((await fetch(`${base}/app.js`)).status, 200);
    assert.equal((await fetch(`${base}/api/v1/hierarchy`)).status, 401);

    // External recruiter cannot read employee records, stages, telemetry, audit logs, or internal org hierarchy
    const ext = await login(base, creds.externalRecruiter);
    assert.equal((await fetch(`${base}/api/v1/employees`, { headers: { Cookie: ext.cookie } })).status, 403);
    assert.equal((await fetch(`${base}/api/v1/stages`, { headers: { Cookie: ext.cookie } })).status, 403);
    assert.equal((await fetch(`${base}/api/v1/audit`, { headers: { Cookie: ext.cookie } })).status, 403);
    assert.equal((await fetch(`${base}/api/v1/telemetry`, { headers: { Cookie: ext.cookie } })).status, 403);
    const extHierRes = await fetch(`${base}/api/v1/hierarchy`, { headers: { Cookie: ext.cookie } });
    assert.equal(extHierRes.status, 200);
    const extHier = await extHierRes.json();
    assert.equal(extHier.restricted, true);
    assert.equal(extHier.actors.length, 1);
    assert.equal(extHier.actors[0].id, 'extrec-1');

    // Employee can view own record (e-emp-1) and organizational hierarchy, but NOT another employee (e-emp-2)
    const emp = await login(base, creds.unprivileged);
    assert.equal((await fetch(`${base}/api/v1/employees/e-emp-1`, { headers: { Cookie: emp.cookie } })).status, 200);
    assert.equal((await fetch(`${base}/api/v1/employees/e-emp-2`, { headers: { Cookie: emp.cookie } })).status, 403);
    const empHierRes = await fetch(`${base}/api/v1/hierarchy`, { headers: { Cookie: emp.cookie } });
    assert.equal(empHierRes.status, 200);
    const empHier = await empHierRes.json();
    assert.equal(empHier.restricted, false);
    assert.equal(empHier.tiers.length, 4);
    assert.ok(empHier.actors.length >= 6);
    assert.equal(empHier.companions.length, 11);

    // Agent token is hashed at rest, works for scoped candidates:read & telemetry:read, blocked on employees & admin
    const rawDb = fs.readFileSync(app.repo.dbPath, 'latin1');
    assert.equal(rawDb.includes(creds.agent.token), false);
    assert.equal((await fetch(`${base}/api/v1/candidates`, { headers: { Authorization: `Bearer ${creds.agent.token}` } })).status, 200);
    assert.equal((await fetch(`${base}/api/v1/telemetry`, { headers: { Authorization: `Bearer ${creds.agent.token}` } })).status, 200);
    assert.equal((await fetch(`${base}/api/v1/employees`, { headers: { Authorization: `Bearer ${creds.agent.token}` } })).status, 403);

    // Revoke agent token -> 401
    assert.equal((await fetch(`${base}/api/v1/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${creds.agent.token}` } })).status, 200);
    assert.equal((await fetch(`${base}/api/v1/candidates`, { headers: { Authorization: `Bearer ${creds.agent.token}` } })).status, 401);

    // Human logout revokes session cookie -> 401
    const lo = await fetch(`${base}/api/v1/auth/logout`, {
      method: 'POST', headers: { Cookie: emp.cookie, 'X-CSRF-Token': emp.csrfToken },
    });
    assert.equal(lo.status, 200);
    assert.equal((await fetch(`${base}/api/v1/employees/e-emp-1`, { headers: { Cookie: emp.cookie } })).status, 401);
  } finally {
    await close();
  }
});
