import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createInMemoryUserStore,
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../src/services/authCore.mjs';
import { handleAuthRequest } from '../netlify/functions/auth.mjs';

const TEST_SECRET = 'opvangradar-test-secret-minimum-32-chars';

test('hashPassword and verifyPassword use scrypt with per-user salt and reject wrong passwords', () => {
  const hashA = hashPassword('SterkWachtwoord123!');
  const hashB = hashPassword('SterkWachtwoord123!');
  assert.notEqual(hashA, hashB, 'Each password hash must have a unique salt');
  assert.equal(verifyPassword('SterkWachtwoord123!', hashA), true);
  assert.equal(verifyPassword('FoutWachtwoord', hashA), false);
  assert.throws(() => hashPassword('kort'), /8 tekens/);
});

test('signSessionToken and verifySessionToken reject tampered and expired tokens', () => {
  const now = 1_760_000_000_000;
  const token = signSessionToken(
    { sub: 'usr_1', email: 'beheerder@opvangradar.nl', name: 'Beheerder', role: 'admin' },
    TEST_SECRET,
    { ttlSeconds: 60, nowMs: now }
  );

  const ok = verifySessionToken(token, TEST_SECRET, { nowMs: now + 30_000 });
  assert.equal(ok?.role, 'admin');
  assert.equal(verifySessionToken(`${token}x`, TEST_SECRET, { nowMs: now + 30_000 }), null);
  assert.equal(verifySessionToken(token, TEST_SECRET, { nowMs: now + 120_000 }), null);
});

test('handleAuthRequest enforces admin-only account creation and login flow', async () => {
  const store = createInMemoryUserStore([
    {
      id: 'usr_admin',
      name: 'Hoofdbeheerder',
      email: 'beheerder@opvangradar.nl',
      role: 'admin',
      passwordHash: hashPassword('AdminGeheim2026!'),
    },
  ]);

  const unconfigured = await handleAuthRequest({ method: 'GET' }, { userStore: store, authSecret: '' });
  assert.equal(unconfigured.status, 503);

  const badLogin = await handleAuthRequest(
    { method: 'POST', body: { action: 'login', email: 'beheerder@opvangradar.nl', password: 'fout' } },
    { userStore: store, authSecret: TEST_SECRET }
  );
  assert.equal(badLogin.status, 401);

  const adminLogin = await handleAuthRequest(
    { method: 'POST', body: { action: 'login', email: 'beheerder@opvangradar.nl', password: 'AdminGeheim2026!' } },
    { userStore: store, authSecret: TEST_SECRET }
  );
  assert.equal(adminLogin.status, 200);
  assert.ok(adminLogin.body.token);
  assert.equal(adminLogin.body.user.passwordHash, undefined);

  const createUserRes = await handleAuthRequest(
    {
      method: 'POST',
      headers: { authorization: `Bearer ${adminLogin.body.token}` },
      body: {
        action: 'create_user',
        name: 'Sanne de Vries',
        email: 'sanne@kdv-zonnestraal.nl',
        role: 'user',
        password: 'WelkomUser2026!',
      },
    },
    { userStore: store, authSecret: TEST_SECRET }
  );
  assert.equal(createUserRes.status, 201);
  assert.equal(createUserRes.body.user.role, 'user');

  const userLogin = await handleAuthRequest(
    { method: 'POST', body: { action: 'login', email: 'sanne@kdv-zonnestraal.nl', password: 'WelkomUser2026!' } },
    { userStore: store, authSecret: TEST_SECRET }
  );
  assert.equal(userLogin.status, 200);

  const nonAdminCreate = await handleAuthRequest(
    {
      method: 'POST',
      headers: { authorization: `Bearer ${userLogin.body.token}` },
      body: {
        action: 'create_user',
        name: 'Illegale Gebruiker',
        email: 'hacker@example.nl',
        role: 'admin',
        password: 'Password123!',
      },
    },
    { userStore: store, authSecret: TEST_SECRET }
  );
  assert.equal(nonAdminCreate.status, 403);

  // User changes their own password
  const badPwChange = await handleAuthRequest(
    {
      method: 'POST',
      headers: { authorization: `Bearer ${userLogin.body.token}` },
      body: { action: 'change_password', currentPassword: 'fout', newPassword: 'NieuwWachtwoord2026!' },
    },
    { userStore: store, authSecret: TEST_SECRET }
  );
  assert.equal(badPwChange.status, 401);

  const okPwChange = await handleAuthRequest(
    {
      method: 'POST',
      headers: { authorization: `Bearer ${userLogin.body.token}` },
      body: { action: 'change_password', currentPassword: 'WelkomUser2026!', newPassword: 'NieuwWachtwoord2026!' },
    },
    { userStore: store, authSecret: TEST_SECRET }
  );
  assert.equal(okPwChange.status, 200);

  const reLogin = await handleAuthRequest(
    { method: 'POST', body: { action: 'login', email: 'sanne@kdv-zonnestraal.nl', password: 'NieuwWachtwoord2026!' } },
    { userStore: store, authSecret: TEST_SECRET }
  );
  assert.equal(reLogin.status, 200);

  // Admin cannot delete themselves, but can delete created user
  const selfDel = await handleAuthRequest(
    {
      method: 'POST',
      headers: { authorization: `Bearer ${adminLogin.body.token}` },
      body: { action: 'delete_user', id: adminLogin.body.user.id },
    },
    { userStore: store, authSecret: TEST_SECRET }
  );
  assert.equal(selfDel.status, 400);

  const delUser = await handleAuthRequest(
    {
      method: 'POST',
      headers: { authorization: `Bearer ${adminLogin.body.token}` },
      body: { action: 'delete_user', id: createUserRes.body.user.id },
    },
    { userStore: store, authSecret: TEST_SECRET }
  );
  assert.equal(delUser.status, 200);
});

test('createFileUserStore persists users to disk across instances and createSupabaseUserStore maps PostgREST rows', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { createFileUserStore } = await import('../src/services/authCore.mjs');
  const { createSupabaseUserStore } = await import('../src/services/supabaseUserStore.mjs');

  const dir = mkdtempSync(join(tmpdir(), 'or-auth-'));
  const filePath = join(dir, 'users.json');
  try {
    const storeA = createFileUserStore(filePath, [
      { id: 'usr_a', name: 'Admin', email: 'admin@test.nl', role: 'admin', passwordHash: hashPassword('AdminPass123!') },
    ]);
    await storeA.createUser({
      name: 'Collega',
      email: 'collega@test.nl',
      role: 'user',
      passwordHash: hashPassword('UserPass123!'),
    });

    const storeB = createFileUserStore(filePath);
    const found = await storeB.findByEmail('collega@test.nl');
    assert.equal(found?.name, 'Collega');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  const supaStore = createSupabaseUserStore({
    supabaseUrl: 'https://example.supabase.co',
    serviceRoleKey: 'service-role-mock-key',
    fetchImpl: async (url, init) => {
      if (init?.method === 'POST') {
        return new Response(JSON.stringify([{ id: 'usr_s1', name: 'Supa', email: 'supa@test.nl', role: 'user', created_at: '2026-12-22T00:00:00Z' }]), { status: 201 });
      }
      return new Response(JSON.stringify([{ id: 'usr_s1', name: 'Supa', email: 'supa@test.nl', role: 'user', password_hash: 'scrypt$a$b', created_at: '2026-12-22T00:00:00Z' }]), { status: 200 });
    },
  });
  const created = await supaStore.createUser({ name: 'Supa', email: 'supa@test.nl', role: 'user', passwordHash: 'scrypt$a$b' });
  assert.equal(created.email, 'supa@test.nl');
  const fetched = await supaStore.findByEmail('supa@test.nl');
  assert.equal(fetched?.passwordHash, 'scrypt$a$b');
});
