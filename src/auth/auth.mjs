import crypto from 'node:crypto';
import { unauthorized, badRequest, tooManyRequests } from '../lib/errors.mjs';

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  if (typeof password !== 'string' || password.length < 8) {
    throw badRequest('Password must be at least 8 characters.');
  }
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password, salt, expectedHash) {
  if (typeof password !== 'string') return false;
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export function timingSafeStringEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function createAuthService({
  repo,
  sessionTtlMinutes = Number(process.env.SESSION_TTL_MINUTES || 480),
  sessionIdleMinutes = Number(process.env.SESSION_IDLE_MINUTES || 60),
  rateLimitMax = Number(process.env.LOGIN_RATE_LIMIT_MAX || 10),
  rateLimitWindowMs = Number(process.env.LOGIN_RATE_LIMIT_WINDOW_MS || 60000),
}) {
  const loginAttempts = new Map();

  function checkRateLimit(key, nowMs) {
    const bucket = (loginAttempts.get(key) || []).filter((t) => nowMs - t < rateLimitWindowMs);
    if (bucket.length >= rateLimitMax) {
      throw tooManyRequests('Too many login attempts; please wait before retrying.');
    }
    bucket.push(nowMs);
    loginAttempts.set(key, bucket);
  }

  function loginHuman({ username, password, clientKey = 'default', now = new Date() }) {
    checkRateLimit(clientKey, now.getTime());
    if (typeof username !== 'string' || typeof password !== 'string') {
      throw unauthorized('Invalid credentials.');
    }
    const user = repo.getUserByUsername(username.trim().toLowerCase());
    if (!user || !user.active || !verifyPassword(password, user.password_salt, user.password_hash)) {
      throw unauthorized('Invalid username or password.');
    }
    const actor = repo.getActor(user.actor_id);
    if (!actor || !actor.active) {
      throw unauthorized('Associated HR actor is inactive.');
    }
    const sessionId = crypto.randomBytes(32).toString('hex');
    const csrfToken = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(now.getTime() + sessionTtlMinutes * 60000).toISOString();
    const idleExpiresAt = new Date(now.getTime() + sessionIdleMinutes * 60000).toISOString();

    repo.insertSession({
      id: sessionId,
      userId: user.id,
      csrfToken,
      expiresAt,
      idleExpiresAt,
      createdAt: now.toISOString(),
    });

    return {
      sessionId,
      csrfToken,
      expiresAt,
      principal: {
        type: 'human',
        principalId: user.id,
        username: user.username,
        actor,
        scopes: null,
      },
    };
  }

  function authenticateSession(sessionId, { now = new Date() } = {}) {
    if (!sessionId || typeof sessionId !== 'string') return null;
    const sess = repo.getSession(sessionId);
    if (!sess || sess.revoked_at) return null;
    const nowMs = now.getTime();
    if (nowMs >= Date.parse(sess.expires_at) || nowMs >= Date.parse(sess.idle_expires_at)) return null;
    const user = repo.getUserById(sess.user_id);
    if (!user || !user.active) return null;
    const actor = repo.getActor(user.actor_id);
    if (!actor || !actor.active) return null;

    repo.touchSession(sess.id, new Date(nowMs + sessionIdleMinutes * 60000).toISOString());
    return {
      type: 'human',
      principalId: user.id,
      username: user.username,
      sessionId: sess.id,
      csrfToken: sess.csrf_token,
      actor,
      scopes: null,
    };
  }

  function logoutSession(sessionId, { now = new Date() } = {}) {
    if (sessionId) repo.revokeSession(sessionId, now.toISOString());
  }

  function issueAgentToken({ agentId, scopes, ttlHours = 24, now = new Date() }) {
    const agent = repo.getAgentIdentity(agentId);
    if (!agent || !agent.active) throw badRequest(`Unknown or inactive agent identity "${agentId}".`);
    const effectiveScopes = scopes || agent.scopes;
    for (const s of effectiveScopes) {
      if (!agent.scopes.includes(s)) throw badRequest(`Scope "${s}" exceeds agent "${agentId}" grants.`);
    }
    const rawToken = `hr_ag_${crypto.randomBytes(24).toString('hex')}`;
    const tokenId = `tok-${crypto.randomBytes(8).toString('hex')}`;
    const expiresAt = new Date(now.getTime() + ttlHours * 3600000).toISOString();
    repo.insertAgentToken({
      id: tokenId,
      agentId: agent.id,
      tokenHash: hashToken(rawToken),
      scopes: effectiveScopes,
      expiresAt,
      createdAt: now.toISOString(),
    });
    return { tokenId, rawToken, scopes: effectiveScopes, expiresAt };
  }

  function authenticateAgentToken(rawToken, { now = new Date() } = {}) {
    if (!rawToken || typeof rawToken !== 'string') return null;
    const tok = repo.getAgentTokenByHash(hashToken(rawToken));
    if (!tok || tok.revokedAt || now.getTime() >= Date.parse(tok.expiresAt)) return null;
    const agent = repo.getAgentIdentity(tok.agentId);
    if (!agent || !agent.active) return null;
    const actor = repo.getActor(agent.actorId);
    if (!actor || !actor.active) return null;
    return {
      type: 'agent',
      principalId: agent.id,
      tokenId: tok.id,
      agentName: agent.name,
      actor,
      scopes: tok.scopes,
    };
  }

  function revokeAgentToken(tokenId, { now = new Date() } = {}) {
    repo.revokeAgentToken(tokenId, now.toISOString());
  }

  return {
    loginHuman,
    authenticateSession,
    logoutSession,
    issueAgentToken,
    authenticateAgentToken,
    revokeAgentToken,
  };
}
