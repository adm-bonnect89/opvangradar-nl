/**
 * OpvangRadar NL — Pure Authentication & Admin User-Management Core
 *
 * - Zero external dependencies (uses Node built-in `node:crypto`).
 * - Passwords hashed with `scryptSync` + per-user random salt + `timingSafeEqual`.
 * - Session tokens signed with HMAC-SHA256 (`AUTH_SECRET` env var).
 * - Admin-only account creation: no open self-registration.
 */

import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const VALID_ROLES = Object.freeze(['admin', 'user']);

/**
 * Hashes a plain-text password using scrypt and a 16-byte random salt.
 *
 * @param {string} password
 * @returns {string} Format `scrypt$<saltHex>$<hashHex>`
 */
export function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 8) {
    throw new Error('Wachtwoord moet minimaal 8 tekens bevatten.');
  }
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

/**
 * Verifies a plain-text password against a stored `scrypt$...` hash in constant time.
 *
 * @param {string} password
 * @param {string} storedHash
 * @returns {boolean}
 */
export function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  try {
    const expected = Buffer.from(hashHex, 'hex');
    const actual = scryptSync(password, salt, expected.length);
    if (actual.length !== expected.length) return false;
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function toBase64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(input) {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4));
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return Buffer.from(normalized, 'base64').toString('utf8');
}

/**
 * Signs a compact HMAC-SHA256 session token.
 *
 * @param {{ sub: string, email: string, name: string, role: 'admin' | 'user' }} payload
 * @param {string} secret
 * @param {{ ttlSeconds?: number, nowMs?: number }} [options]
 * @returns {string}
 */
export function signSessionToken(payload, secret, options = {}) {
  if (!secret || typeof secret !== 'string' || secret.length < 16) {
    throw new Error('AUTH_SECRET moet minimaal 16 tekens bevatten.');
  }
  const nowSec = Math.floor((options.nowMs ?? Date.now()) / 1000);
  const ttl = Number.isFinite(options.ttlSeconds) ? options.ttlSeconds : 60 * 60 * 12;
  const body = {
    sub: payload.sub,
    email: payload.email,
    name: payload.name,
    role: payload.role,
    iat: nowSec,
    exp: nowSec + ttl,
  };
  const encodedBody = toBase64Url(JSON.stringify(body));
  const sig = createHmac('sha256', secret).update(encodedBody).digest('base64url');
  return `${encodedBody}.${sig}`;
}

/**
 * Verifies an HMAC-SHA256 session token and checks expiry.
 *
 * @param {string} token
 * @param {string} secret
 * @param {{ nowMs?: number }} [options]
 * @returns {{ sub: string, email: string, name: string, role: 'admin' | 'user', iat: number, exp: number } | null}
 */
export function verifySessionToken(token, secret, options = {}) {
  if (typeof token !== 'string' || typeof secret !== 'string' || !secret) {
    return null;
  }
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encodedBody = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encodedBody || !sig) return null;

  const expectedSig = createHmac('sha256', secret).update(encodedBody).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(encodedBody));
    const nowSec = Math.floor((options.nowMs ?? Date.now()) / 1000);
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp <= nowSec) {
      return null;
    }
    if (!VALID_ROLES.includes(parsed.role)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Strips `passwordHash` before returning user objects to clients.
 *
 * @param {{ id: string, name: string, email: string, role: 'admin' | 'user', createdAt?: string }} user
 */
export function sanitizePublicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt || null,
  };
}

/**
 * Creates an in-memory user store (suitable for unit tests and local dev;
 * swap with Supabase/PostgreSQL adapter in production).
 *
 * @param {Array<{ id: string, name: string, email: string, role: 'admin' | 'user', passwordHash: string, createdAt?: string }>} [initialUsers]
 */
export function createInMemoryUserStore(initialUsers = []) {
  const users = new Map();
  for (const u of initialUsers) {
    if (u && u.email) {
      users.set(String(u.email).trim().toLowerCase(), { ...u });
    }
  }

  return {
    async findByEmail(email) {
      if (typeof email !== 'string') return null;
      return users.get(email.trim().toLowerCase()) || null;
    },
    async listUsers() {
      return [...users.values()].map(sanitizePublicUser);
    },
    async createUser({ name, email, role, passwordHash }) {
      const normalizedEmail = String(email || '').trim().toLowerCase();
      if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        throw new Error('Ongeldig e-mailadres.');
      }
      if (users.has(normalizedEmail)) {
        throw new Error('Er bestaat al een account met dit e-mailadres.');
      }
      if (!VALID_ROLES.includes(role)) {
        throw new Error('Ongeldige rol (kies admin of user).');
      }
      const cleanName = String(name || '').trim();
      if (cleanName.length < 2) {
        throw new Error('Naam moet minimaal 2 tekens bevatten.');
      }
      const user = {
        id: `usr_${randomBytes(6).toString('hex')}`,
        name: cleanName,
        email: normalizedEmail,
        role,
        passwordHash,
        createdAt: new Date().toISOString(),
      };
      users.set(normalizedEmail, user);
      return sanitizePublicUser(user);
    },
    async updatePassword(email, newPasswordHash) {
      const normalizedEmail = String(email || '').trim().toLowerCase();
      const user = users.get(normalizedEmail);
      if (!user) return false;
      user.passwordHash = newPasswordHash;
      return true;
    },
    async deleteUser(id) {
      for (const [key, user] of users.entries()) {
        if (user.id === id) {
          users.delete(key);
          return true;
        }
      }
      return false;
    },
  };
}

/**
 * File-backed persistent user store for local development (`npm run serve:api`).
 *
 * @param {string} filePath
 * @param {Array<{ id: string, name: string, email: string, role: 'admin' | 'user', passwordHash: string, createdAt?: string }>} [seedUsers]
 */
export function createFileUserStore(filePath, seedUsers = []) {
  let initial = [...seedUsers];
  try {
    if (existsSync(filePath)) {
      const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
      if (Array.isArray(parsed)) {
        const byEmail = new Map(parsed.map((u) => [String(u.email || '').toLowerCase(), u]));
        for (const seed of seedUsers) {
          const key = String(seed.email || '').toLowerCase();
          if (!byEmail.has(key)) {
            byEmail.set(key, seed);
          }
        }
        initial = [...byEmail.values()];
      }
    }
  } catch {
    // Fall back to seedUsers on unreadable file
  }

  const rawUsers = new Map(initial.map((u) => [String(u.email || '').trim().toLowerCase(), { ...u }]));

  const persist = () => {
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, `${JSON.stringify([...rawUsers.values()], null, 2)}\n`, { mode: 0o600 });
  };
  persist();

  return {
    async findByEmail(email) {
      if (typeof email !== 'string') return null;
      return rawUsers.get(email.trim().toLowerCase()) || null;
    },
    async listUsers() {
      return [...rawUsers.values()].map(sanitizePublicUser);
    },
    async createUser({ name, email, role, passwordHash }) {
      const normalizedEmail = String(email || '').trim().toLowerCase();
      if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        throw new Error('Ongeldig e-mailadres.');
      }
      if (rawUsers.has(normalizedEmail)) {
        throw new Error('Er bestaat al een account met dit e-mailadres.');
      }
      if (!VALID_ROLES.includes(role)) {
        throw new Error('Ongeldige rol (kies admin of user).');
      }
      const cleanName = String(name || '').trim();
      if (cleanName.length < 2) {
        throw new Error('Naam moet minimaal 2 tekens bevatten.');
      }
      const user = {
        id: `usr_${randomBytes(6).toString('hex')}`,
        name: cleanName,
        email: normalizedEmail,
        role,
        passwordHash,
        createdAt: new Date().toISOString(),
      };
      rawUsers.set(normalizedEmail, user);
      persist();
      return sanitizePublicUser(user);
    },
    async updatePassword(email, newPasswordHash) {
      const normalizedEmail = String(email || '').trim().toLowerCase();
      const user = rawUsers.get(normalizedEmail);
      if (!user) return false;
      user.passwordHash = newPasswordHash;
      persist();
      return true;
    },
    async deleteUser(id) {
      for (const [key, user] of rawUsers.entries()) {
        if (user.id === id) {
          rawUsers.delete(key);
          persist();
          return true;
        }
      }
      return false;
    },
  };
}
