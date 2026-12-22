/**
 * OpvangRadar NL — Supabase PostgREST User Store (Server-Side Only)
 *
 * Uses `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` in Netlify Functions
 * to persist accounts in `public.app_users`. Never imported in frontend code.
 */

import { randomBytes } from 'node:crypto';
import { sanitizePublicUser, VALID_ROLES } from './authCore.mjs';

/**
 * @param {{ supabaseUrl: string, serviceRoleKey: string, fetchImpl?: typeof fetch }} config
 */
export function createSupabaseUserStore({ supabaseUrl, serviceRoleKey, fetchImpl = globalThis.fetch }) {
  const baseUrl = String(supabaseUrl || '').replace(/\/+$/, '');
  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    'Content-Type': 'application/json',
  };

  return {
    async findByEmail(email) {
      if (typeof email !== 'string') return null;
      const normalized = email.trim().toLowerCase();
      const url = `${baseUrl}/rest/v1/app_users?email=eq.${encodeURIComponent(normalized)}&select=id,name,email,role,password_hash,created_at&limit=1`;
      const res = await fetchImpl(url, { headers });
      if (!res.ok) throw new Error(`Supabase fout (${res.status})`);
      const rows = await res.json();
      if (!Array.isArray(rows) || rows.length === 0) return null;
      const row = rows[0];
      return {
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        passwordHash: row.password_hash,
        createdAt: row.created_at,
      };
    },

    async listUsers() {
      const url = `${baseUrl}/rest/v1/app_users?select=id,name,email,role,created_at&order=created_at.asc`;
      const res = await fetchImpl(url, { headers });
      if (!res.ok) throw new Error(`Supabase fout (${res.status})`);
      const rows = await res.json();
      return (Array.isArray(rows) ? rows : []).map((row) =>
        sanitizePublicUser({
          id: row.id,
          name: row.name,
          email: row.email,
          role: row.role,
          createdAt: row.created_at,
        })
      );
    },

    async createUser({ name, email, role, passwordHash }) {
      const normalizedEmail = String(email || '').trim().toLowerCase();
      if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        throw new Error('Ongeldig e-mailadres.');
      }
      if (!VALID_ROLES.includes(role)) {
        throw new Error('Ongeldige rol (kies admin of user).');
      }
      const cleanName = String(name || '').trim();
      if (cleanName.length < 2) {
        throw new Error('Naam moet minimaal 2 tekens bevatten.');
      }
      const id = `usr_${randomBytes(6).toString('hex')}`;
      const res = await fetchImpl(`${baseUrl}/rest/v1/app_users`, {
        method: 'POST',
        headers: { ...headers, Prefer: 'return=representation' },
        body: JSON.stringify({
          id,
          name: cleanName,
          email: normalizedEmail,
          role,
          password_hash: passwordHash,
        }),
      });
      if (res.status === 409) {
        throw new Error('Er bestaat al een account met dit e-mailadres.');
      }
      if (!res.ok) throw new Error(`Account opslaan mislukt (${res.status}).`);
      const rows = await res.json();
      const row = Array.isArray(rows) ? rows[0] : rows;
      return sanitizePublicUser({
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        createdAt: row.created_at,
      });
    },

    async updatePassword(email, newPasswordHash) {
      const normalizedEmail = String(email || '').trim().toLowerCase();
      const res = await fetchImpl(
        `${baseUrl}/rest/v1/app_users?email=eq.${encodeURIComponent(normalizedEmail)}`,
        {
          method: 'PATCH',
          headers: { ...headers, Prefer: 'return=representation' },
          body: JSON.stringify({ password_hash: newPasswordHash }),
        }
      );
      if (!res.ok) return false;
      const rows = await res.json();
      return Array.isArray(rows) && rows.length > 0;
    },

    async deleteUser(id) {
      const res = await fetchImpl(
        `${baseUrl}/rest/v1/app_users?id=eq.${encodeURIComponent(String(id || ''))}`,
        {
          method: 'DELETE',
          headers: { ...headers, Prefer: 'return=representation' },
        }
      );
      if (!res.ok) return false;
      const rows = await res.json();
      return Array.isArray(rows) && rows.length > 0;
    },
  };
}
