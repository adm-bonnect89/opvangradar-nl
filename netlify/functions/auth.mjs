/**
 * OpvangRadar NL — Netlify Function: Account & Beheerder Auth Backend
 *
 * Endpoints via `/.netlify/functions/auth`:
 * - GET  ?action=me      -> Geeft ingelogde gebruiker terug (Bearer token)
 * - GET  ?action=users   -> Geeft accountoverzicht terug (alleen beheerder/admin)
 * - POST action=login    -> Inloggen met e-mailadres + wachtwoord
 * - POST action=create_user -> Nieuw account aanmaken (alleen beheerder/admin)
 *
 * Configuratie via omgevingsvariabelen (nooit in frontendcode):
 * - AUTH_SECRET          (verplicht voor ondertekende sessietokens in productie)
 * - ADMIN_EMAIL          (optioneel: standaard beheerdersaccount voor initialisatie)
 * - ADMIN_PASSWORD_HASH  (scrypt$-hash van het beheerderswachtwoord)
 */

import {
  createInMemoryUserStore,
  hashPassword,
  sanitizePublicUser,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../../src/services/authCore.mjs';
import { createSupabaseUserStore } from '../../src/services/supabaseUserStore.mjs';

const SECURITY_HEADERS = Object.freeze({
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
});

let sharedDefaultStore = null;

function getDefaultUserStore() {
  if (sharedDefaultStore) return sharedDefaultStore;

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (supabaseUrl && serviceRoleKey) {
    sharedDefaultStore = createSupabaseUserStore({ supabaseUrl, serviceRoleKey });
    return sharedDefaultStore;
  }

  const initialUsers = [];
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminHash = process.env.ADMIN_PASSWORD_HASH;
  if (adminEmail && adminHash) {
    initialUsers.push({
      id: 'usr_admin_root',
      name: process.env.ADMIN_NAME || 'Beheerder',
      email: adminEmail,
      role: 'admin',
      passwordHash: adminHash,
      createdAt: new Date().toISOString(),
    });
  }
  sharedDefaultStore = createInMemoryUserStore(initialUsers);
  return sharedDefaultStore;
}

function getBearerToken(headers) {
  if (!headers) return null;
  const raw = typeof headers.get === 'function' ? headers.get('authorization') : headers.authorization || headers.Authorization;
  if (typeof raw !== 'string') return null;
  const match = raw.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

/**
 * Pure request handler for unit tests, local dev server, and Netlify Function.
 *
 * @param {{ method?: string, url?: string, headers?: Headers | Record<string, string>, body?: unknown }} reqInfo
 * @param {{ userStore?: ReturnType<typeof createInMemoryUserStore>, authSecret?: string, nowMs?: number }} [deps]
 */
export async function handleAuthRequest(reqInfo = {}, deps = {}) {
  const method = String(reqInfo.method || 'GET').toUpperCase();
  const secret = deps.authSecret ?? process.env.AUTH_SECRET ?? '';
  const userStore = deps.userStore ?? getDefaultUserStore();

  if (!secret || secret.length < 16) {
    return {
      status: 503,
      headers: { ...SECURITY_HEADERS },
      body: {
        error: 'Authenticatie-backend is nog niet geconfigureerd (AUTH_SECRET ontbreekt).',
      },
    };
  }

  let action = '';
  try {
    const parsedUrl = new URL(reqInfo.url || 'https://opvangradar.local/.netlify/functions/auth');
    action = parsedUrl.searchParams.get('action') || '';
  } catch {
    action = '';
  }

  if (method === 'GET') {
    const token = getBearerToken(reqInfo.headers);
    const session = verifySessionToken(token, secret, { nowMs: deps.nowMs });
    if (!session) {
      return {
        status: 401,
        headers: { ...SECURITY_HEADERS },
        body: { error: 'Niet ingelogd of sessie verlopen.' },
      };
    }

    if (action === 'users') {
      if (session.role !== 'admin') {
        return {
          status: 403,
          headers: { ...SECURITY_HEADERS },
          body: { error: 'Alleen een beheerder mag accounts bekijken.' },
        };
      }
      const users = await userStore.listUsers();
      return {
        status: 200,
        headers: { ...SECURITY_HEADERS },
        body: { users },
      };
    }

    return {
      status: 200,
      headers: { ...SECURITY_HEADERS },
      body: {
        user: {
          id: session.sub,
          name: session.name,
          email: session.email,
          role: session.role,
        },
      },
    };
  }

  if (method === 'POST') {
    const payload = typeof reqInfo.body === 'object' && reqInfo.body !== null ? reqInfo.body : {};
    const postAction = String(payload.action || action || '').trim();

    if (postAction === 'login') {
      const email = String(payload.email || '').trim().toLowerCase();
      const password = String(payload.password || '');
      const user = await userStore.findByEmail(email);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        return {
          status: 401,
          headers: { ...SECURITY_HEADERS },
          body: { error: 'Onjuist e-mailadres of wachtwoord.' },
        };
      }
      const token = signSessionToken(
        { sub: user.id, email: user.email, name: user.name, role: user.role },
        secret,
        { nowMs: deps.nowMs }
      );
      return {
        status: 200,
        headers: { ...SECURITY_HEADERS },
        body: { token, user: sanitizePublicUser(user) },
      };
    }

    if (postAction === 'create_user') {
      const token = getBearerToken(reqInfo.headers);
      const session = verifySessionToken(token, secret, { nowMs: deps.nowMs });
      if (!session) {
        return {
          status: 401,
          headers: { ...SECURITY_HEADERS },
          body: { error: 'Log eerst in als beheerder.' },
        };
      }
      if (session.role !== 'admin') {
        return {
          status: 403,
          headers: { ...SECURITY_HEADERS },
          body: { error: 'Alleen een beheerder mag nieuwe accounts aanmaken.' },
        };
      }

      try {
        const passwordHash = hashPassword(String(payload.password || ''));
        const created = await userStore.createUser({
          name: payload.name,
          email: payload.email,
          role: payload.role === 'admin' ? 'admin' : 'user',
          passwordHash,
        });
        return {
          status: 201,
          headers: { ...SECURITY_HEADERS },
          body: { user: created },
        };
      } catch (err) {
        return {
          status: 400,
          headers: { ...SECURITY_HEADERS },
          body: { error: err instanceof Error ? err.message : 'Account aanmaken mislukt.' },
        };
      }
    }

    if (postAction === 'change_password') {
      const token = getBearerToken(reqInfo.headers);
      const session = verifySessionToken(token, secret, { nowMs: deps.nowMs });
      if (!session) {
        return {
          status: 401,
          headers: { ...SECURITY_HEADERS },
          body: { error: 'Niet ingelogd of sessie verlopen.' },
        };
      }
      const user = await userStore.findByEmail(session.email);
      if (!user || !verifyPassword(String(payload.currentPassword || ''), user.passwordHash)) {
        return {
          status: 401,
          headers: { ...SECURITY_HEADERS },
          body: { error: 'Huidig wachtwoord klopt niet.' },
        };
      }
      try {
        const newHash = hashPassword(String(payload.newPassword || ''));
        await userStore.updatePassword(user.email, newHash);
        return {
          status: 200,
          headers: { ...SECURITY_HEADERS },
          body: { ok: true },
        };
      } catch (err) {
        return {
          status: 400,
          headers: { ...SECURITY_HEADERS },
          body: { error: err instanceof Error ? err.message : 'Wachtwoord wijzigen mislukt.' },
        };
      }
    }

    if (postAction === 'delete_user') {
      const token = getBearerToken(reqInfo.headers);
      const session = verifySessionToken(token, secret, { nowMs: deps.nowMs });
      if (!session) {
        return {
          status: 401,
          headers: { ...SECURITY_HEADERS },
          body: { error: 'Log eerst in als beheerder.' },
        };
      }
      if (session.role !== 'admin') {
        return {
          status: 403,
          headers: { ...SECURITY_HEADERS },
          body: { error: 'Alleen een beheerder mag accounts verwijderen.' },
        };
      }
      const targetId = String(payload.id || '').trim();
      if (!targetId) {
        return {
          status: 400,
          headers: { ...SECURITY_HEADERS },
          body: { error: 'Account-ID ontbreekt.' },
        };
      }
      if (targetId === session.sub) {
        return {
          status: 400,
          headers: { ...SECURITY_HEADERS },
          body: { error: 'Je kunt je eigen actieve beheerdersaccount niet verwijderen.' },
        };
      }
      const deleted = await userStore.deleteUser(targetId);
      if (!deleted) {
        return {
          status: 404,
          headers: { ...SECURITY_HEADERS },
          body: { error: 'Account niet gevonden.' },
        };
      }
      return {
        status: 200,
        headers: { ...SECURITY_HEADERS },
        body: { ok: true },
      };
    }

    return {
      status: 400,
      headers: { ...SECURITY_HEADERS },
      body: { error: 'Onbekende actie.' },
    };
  }

  return {
    status: 405,
    headers: { ...SECURITY_HEADERS, Allow: 'GET, POST' },
    body: { error: 'Methode niet toegestaan.' },
  };
}

/**
 * Netlify Functions v2 ESM default handler.
 *
 * @param {Request} req
 * @returns {Promise<Response>}
 */
export default async function handler(req) {
  let body = null;
  if (req && req.method === 'POST') {
    try {
      body = await req.json();
    } catch {
      body = null;
    }
  }
  const result = await handleAuthRequest({
    method: req?.method || 'GET',
    url: req?.url || '',
    headers: req?.headers,
    body,
  });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: result.headers,
  });
}
