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
});
