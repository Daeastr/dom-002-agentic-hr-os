import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { openSqliteRepository } from './storage/sqlite-store.mjs';
import { createAuthService, timingSafeStringEqual } from './auth/auth.mjs';
import { createHrService } from './services/hr-service.mjs';
import { HR_ROLES, HR_TIERS, requireAgentScope } from './auth/policy.mjs';
import { createLogger } from './lib/logger.mjs';
import { AppError, badRequest, unauthorized, forbidden, notFound, payloadTooLarge } from './lib/errors.mjs';
import { renderHrHtml, renderHrClientJs, renderHrCss } from './ui.mjs';

const FORBIDDEN_IDENTITY_FIELDS = ['actorId', 'approverId', 'userId', 'permissions', 'sourceActorId'];
const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function parseCookies(header) {
  const map = new Map();
  if (!header) return map;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    map.set(part.slice(0, idx).trim(), part.slice(idx + 1).trim());
  }
  return map;
}

async function readJsonBody(req, maxBytes) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw payloadTooLarge(`Request body exceeds ${maxBytes} bytes.`);
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw badRequest('JSON body must be an object.');
    return parsed;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw badRequest('Malformed JSON request body.');
  }
}

function rejectForgedFields(body, { allowActorId = false, allowRole = false } = {}) {
  for (const field of FORBIDDEN_IDENTITY_FIELDS) {
    if (field === 'actorId' && allowActorId) continue;
    if (Object.prototype.hasOwnProperty.call(body, field)) {
      throw forbidden(`Client-supplied identity/privilege field "${field}" is not permitted.`);
    }
  }
  if (!allowRole && Object.prototype.hasOwnProperty.call(body, 'role')) {
    throw forbidden('Client-supplied "role" field is not permitted on this endpoint.');
  }
}

function sendJson(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(payload));
}

function resolveDefaultDataDir() {
  if (process.env.DATA_DIR) return process.env.DATA_DIR;
  if (process.env.VERCEL) return path.join(os.tmpdir(), 'dom-002-agentic-hr-os');
  return path.resolve('data');
}

export function createHrApp({
  dataDir = resolveDefaultDataDir(),
  dbPath = path.join(dataDir, 'agentic-hr.sqlite'),
  env = process.env.NODE_ENV || 'development',
  maxBodyBytes = Number(process.env.MAX_BODY_BYTES || 65536),
  cookieSecure = process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : Boolean(process.env.VERCEL),
  logger = createLogger(),
} = {}) {
  const repo = openSqliteRepository({ dbPath });
  const auth = createAuthService({ repo });
  const hr = createHrService({ repo, logger });

  const info = {
    id: 'dom-002-agentic-hr-os',
    name: 'Agentic HR OS',
    version: '0.1.0',
    independent: true,
    hierarchyTiers: HR_TIERS,
  };

  function resolvePrincipal(req) {
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      const principal = auth.authenticateAgentToken(authHeader.slice(7).trim());
      if (!principal) throw unauthorized('Invalid, expired, or revoked agent token.');
      return principal;
    }
    const sid = parseCookies(req.headers.cookie).get('hr_session');
    if (sid) {
      const principal = auth.authenticateSession(sid);
      if (!principal) throw unauthorized('Invalid, expired, or revoked session.');
      return principal;
    }
    throw unauthorized('Authentication required.');
  }

  function enforceCsrf(req, principal) {
    if (principal.type === 'human' && STATE_CHANGING.has(req.method)) {
      const provided = req.headers['x-csrf-token'];
      if (!timingSafeStringEqual(provided, principal.csrfToken)) {
        throw forbidden('Missing or invalid CSRF token.');
      }
    }
  }

  async function handler(req, res) {
    const correlationId = req.headers['x-correlation-id'] || `cor-${crypto.randomBytes(6).toString('hex')}`;
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const reqPath = url.pathname;
      const method = req.method || 'GET';

      if (method === 'GET' && reqPath === '/health') {
        return sendJson(res, 200, { status: 'ok', env, service: info.id, timestamp: new Date().toISOString() }, { 'X-Correlation-Id': correlationId });
      }
      if (method === 'GET' && reqPath === '/ready') {
        const integrity = repo.checkIntegrity();
        if (!integrity.ok) return sendJson(res, 503, { status: 'not_ready', integrity }, { 'X-Correlation-Id': correlationId });
        return sendJson(res, 200, { status: 'ready', migrations: integrity.migrations }, { 'X-Correlation-Id': correlationId });
      }
      if (method === 'GET' && reqPath === '/') {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
          'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'",
        });
        res.end(renderHrHtml({ info, env, companions: repo.listCompanions() }));
        return;
      }
      if (method === 'GET' && reqPath === '/styles.css') {
        res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
        res.end(renderHrCss());
        return;
      }
      if (method === 'GET' && reqPath === '/app.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
        res.end(renderHrClientJs());
        return;
      }

      if (method === 'POST' && reqPath === '/api/v1/auth/signup') {
        const body = await readJsonBody(req, maxBodyBytes);
        rejectForgedFields(body);
        const clientKey = req.socket?.remoteAddress || 'local';
        const reg = hr.registerOrganization(body, correlationId);
        const resLogin = auth.loginHuman({ username: body.username, password: body.password, clientKey });
        const secureAttr = cookieSecure ? '; Secure' : '';
        const cookie = `hr_session=${resLogin.sessionId}; HttpOnly; SameSite=Strict; Path=/${secureAttr}`;
        logger.info('organization_signup', { organizationId: reg.organization.id, planTier: reg.organization.planTier, actorId: reg.actor.id, correlationId });
        return sendJson(res, 201, {
          organization: reg.organization,
          principal: resLogin.principal,
          csrfToken: resLogin.csrfToken,
          expiresAt: resLogin.expiresAt,
        }, { 'Set-Cookie': cookie, 'X-Correlation-Id': correlationId });
      }

      if (method === 'POST' && reqPath === '/api/v1/auth/login') {
        const body = await readJsonBody(req, maxBodyBytes);
        const clientKey = req.socket?.remoteAddress || 'local';
        const resLogin = auth.loginHuman({ username: body.username, password: body.password, clientKey });
        const secureAttr = cookieSecure ? '; Secure' : '';
        const cookie = `hr_session=${resLogin.sessionId}; HttpOnly; SameSite=Strict; Path=/${secureAttr}`;
        logger.info('human_login', { principalId: resLogin.principal.principalId, actorId: resLogin.principal.actor.id, correlationId });
        return sendJson(res, 200, { principal: resLogin.principal, csrfToken: resLogin.csrfToken, expiresAt: resLogin.expiresAt }, { 'Set-Cookie': cookie, 'X-Correlation-Id': correlationId });
      }

      if (method === 'POST' && reqPath === '/api/v1/auth/logout') {
        const principal = resolvePrincipal(req);
        enforceCsrf(req, principal);
        if (principal.type === 'human') auth.logoutSession(principal.sessionId);
        else auth.revokeAgentToken(principal.tokenId);
        logger.info('logout', { principalId: principal.principalId, correlationId });
        return sendJson(res, 200, { ok: true }, { 'Set-Cookie': 'hr_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0', 'X-Correlation-Id': correlationId });
      }

      if (!reqPath.startsWith('/api/v1/')) throw notFound(`Route ${method} ${reqPath} not found.`);

      const principal = resolvePrincipal(req);
      enforceCsrf(req, principal);

      if (method === 'GET' && reqPath === '/api/v1/auth/me') {
        return sendJson(res, 200, { principal, csrfToken: principal.csrfToken ?? null }, { 'X-Correlation-Id': correlationId });
      }

      if (method === 'GET' && reqPath === '/api/v1/companions') {
        requireAgentScope(principal, 'companions:read');
        return sendJson(res, 200, repo.listCompanions(), { 'X-Correlation-Id': correlationId });
      }

      if (method === 'GET' && reqPath === '/api/v1/hierarchy') {
        requireAgentScope(principal, 'companions:read');
        if (principal.actor.role === HR_ROLES.EXTERNAL_RECRUITER) {
          return sendJson(res, 200, {
            tiers: HR_TIERS,
            restricted: true,
            actors: [principal.actor],
            companions: [],
          }, { 'X-Correlation-Id': correlationId });
        }
        return sendJson(res, 200, {
          tiers: HR_TIERS,
          restricted: false,
          organizations: repo.listOrganizations(),
          actors: repo.listActors().filter((a) => a.active),
          companions: repo.listCompanions(),
        }, { 'X-Correlation-Id': correlationId });
      }

      // Admin endpoints (human HR Executive only)
      if (method === 'POST' && reqPath === '/api/v1/admin/actors') {
        const body = await readJsonBody(req, maxBodyBytes);
        rejectForgedFields(body, { allowRole: true });
        return sendJson(res, 201, hr.registerActor(principal, body, correlationId), { 'X-Correlation-Id': correlationId });
      }
      const actorRoleMatch = reqPath.match(/^\/api\/v1\/admin\/actors\/([^/]+)\/role$/);
      if (method === 'PUT' && actorRoleMatch) {
        const body = await readJsonBody(req, maxBodyBytes);
        rejectForgedFields(body, { allowRole: true });
        return sendJson(res, 200, hr.updateActorRole(principal, decodeURIComponent(actorRoleMatch[1]), body, correlationId), { 'X-Correlation-Id': correlationId });
      }
      if (method === 'POST' && reqPath === '/api/v1/admin/users') {
        const body = await readJsonBody(req, maxBodyBytes);
        rejectForgedFields(body, { allowActorId: true });
        return sendJson(res, 201, hr.createHumanAccount(principal, body, correlationId), { 'X-Correlation-Id': correlationId });
      }

      // Candidate pipeline endpoints
      if (method === 'GET' && reqPath === '/api/v1/candidates') {
        return sendJson(res, 200, hr.listVisibleCandidates(principal), { 'X-Correlation-Id': correlationId });
      }
      if (method === 'POST' && reqPath === '/api/v1/candidates') {
        const body = await readJsonBody(req, maxBodyBytes);
        rejectForgedFields(body);
        return sendJson(res, 201, hr.createCandidate(principal, body, correlationId), { 'X-Correlation-Id': correlationId });
      }
      const candGetMatch = reqPath.match(/^\/api\/v1\/candidates\/([^/]+)$/);
      if (method === 'GET' && candGetMatch) {
        return sendJson(res, 200, hr.getVisibleCandidate(principal, decodeURIComponent(candGetMatch[1])), { 'X-Correlation-Id': correlationId });
      }
      const candActMatch = reqPath.match(/^\/api\/v1\/candidates\/([^/]+)\/(feedback|submit-approval|approve-hiring)$/);
      if (method === 'POST' && candActMatch) {
        const id = decodeURIComponent(candActMatch[1]);
        const action = candActMatch[2];
        const body = await readJsonBody(req, maxBodyBytes);
        rejectForgedFields(body);
        if (action === 'feedback') return sendJson(res, 200, hr.submitInterviewFeedback(principal, id, body, correlationId), { 'X-Correlation-Id': correlationId });
        if (action === 'submit-approval') return sendJson(res, 200, hr.submitCandidateForHiringApproval(principal, id, correlationId), { 'X-Correlation-Id': correlationId });
        if (action === 'approve-hiring') return sendJson(res, 200, hr.approveHiring(principal, id, body, correlationId), { 'X-Correlation-Id': correlationId });
      }

      // Employee & lifecycle stage endpoints (strictly blocked for external_recruiter)
      if (method === 'GET' && reqPath === '/api/v1/employees') {
        if (principal.actor.role === HR_ROLES.EXTERNAL_RECRUITER) throw forbidden('External recruiters cannot access employee records.');
        return sendJson(res, 200, hr.listVisibleEmployees(principal), { 'X-Correlation-Id': correlationId });
      }
      const empGetMatch = reqPath.match(/^\/api\/v1\/employees\/([^/]+)$/);
      if (method === 'GET' && empGetMatch) {
        return sendJson(res, 200, hr.getVisibleEmployee(principal, decodeURIComponent(empGetMatch[1])), { 'X-Correlation-Id': correlationId });
      }
      if (method === 'GET' && reqPath === '/api/v1/stages') {
        if (principal.actor.role === HR_ROLES.EXTERNAL_RECRUITER) throw forbidden('External recruiters cannot access employee lifecycle stages.');
        return sendJson(res, 200, hr.listVisibleStages(principal), { 'X-Correlation-Id': correlationId });
      }
      if (method === 'POST' && reqPath === '/api/v1/stages') {
        const body = await readJsonBody(req, maxBodyBytes);
        rejectForgedFields(body);
        return sendJson(res, 201, hr.createLifecycleStage(principal, body, correlationId), { 'X-Correlation-Id': correlationId });
      }
      const stageActMatch = reqPath.match(/^\/api\/v1\/stages\/([^/]+)\/(start|documents|submit-approval|approve)$/);
      if (method === 'POST' && stageActMatch) {
        const id = decodeURIComponent(stageActMatch[1]);
        const action = stageActMatch[2];
        const body = await readJsonBody(req, maxBodyBytes);
        rejectForgedFields(body);
        if (action === 'start') return sendJson(res, 200, hr.startStage(principal, id, correlationId), { 'X-Correlation-Id': correlationId });
        if (action === 'documents') return sendJson(res, 200, hr.submitStageDocument(principal, id, body, correlationId), { 'X-Correlation-Id': correlationId });
        if (action === 'submit-approval') return sendJson(res, 200, hr.submitStageForApproval(principal, id, correlationId), { 'X-Correlation-Id': correlationId });
        if (action === 'approve') return sendJson(res, 200, hr.approveStage(principal, id, correlationId), { 'X-Correlation-Id': correlationId });
      }

      if (method === 'GET' && reqPath === '/api/v1/audit') {
        return sendJson(res, 200, hr.listAuditEvents(principal), { 'X-Correlation-Id': correlationId });
      }
      if (method === 'GET' && reqPath === '/api/v1/telemetry') {
        return sendJson(res, 200, hr.getTelemetry(principal), { 'X-Correlation-Id': correlationId });
      }

      throw notFound(`Route ${method} ${reqPath} not found.`);
    } catch (err) {
      if (err instanceof AppError) {
        logger.warn('request_rejected', { status: err.status, code: err.code, message: err.message, correlationId });
        return sendJson(res, err.status, { error: err.message, code: err.code, correlationId }, { 'X-Correlation-Id': correlationId });
      }
      logger.error('internal_error', { message: err?.message || 'Unexpected error', correlationId });
      return sendJson(res, 500, { error: 'Internal server error.', code: 'INTERNAL_ERROR', correlationId }, { 'X-Correlation-Id': correlationId });
    }
  }

  return {
    info,
    repo,
    auth,
    hr,
    handler,
    createServer: () => http.createServer(handler),
    close: () => repo.close(),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  const app = createHrApp();
  const server = app.createServer();
  server.listen(port, host, () => {
    console.log(JSON.stringify({ event: 'server_started', service: app.info.id, url: `http://${host}:${port}`, dbPath: app.repo.dbPath }));
  });
  const shutdown = () => server.close(() => { app.close(); process.exit(0); });
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
