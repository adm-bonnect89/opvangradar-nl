#!/usr/bin/env node
/**
 * OpvangRadar NL — Lokale ontwikkelserver met static dist/ + backend endpoints
 *
 * Start met: `npm run serve:api`
 * Optionele omgevingsvariabelen:
 *   PORT=8080
 *   AUTH_SECRET=<minimaal 16 tekens>
 *   ADMIN_EMAIL=beheerder@opvangradar.nl
 *   ADMIN_PASSWORD=<tijdelijk wachtwoord voor lokaal testen>
 */

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createFileUserStore, hashPassword } from '../src/services/authCore.mjs';
import { handleAuthRequest } from '../netlify/functions/auth.mjs';
import { getSourceHealthResult } from '../netlify/functions/source-health.mjs';

const ROOT_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DIST_DIR = resolve(ROOT_DIR, 'dist');

try {
  const envRaw = readFileSync(resolve(ROOT_DIR, '.env.local'), 'utf8');
  for (const line of envRaw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim();
      if (!(k in process.env)) process.env[k] = v;
    }
  }
} catch {
  // .env.local is optional
}

const PORT = Number(process.env.PORT || 8080);
const AUTH_SECRET = process.env.AUTH_SECRET || randomBytes(32).toString('hex');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'beheerder@opvangradar.local';
const DEV_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || randomBytes(9).toString('base64url');
const ADMIN_PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH || hashPassword(DEV_ADMIN_PASSWORD);

const userStore = createFileUserStore(resolve(ROOT_DIR, '.auth-users.local.json'), [
  {
    id: 'usr_admin_local',
    name: process.env.ADMIN_NAME || 'Beheerder',
    email: ADMIN_EMAIL,
    role: 'admin',
    passwordHash: ADMIN_PASSWORD_HASH,
    createdAt: new Date().toISOString(),
  },
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
};

function readJsonBody(req) {
  return new Promise((resolveBody) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolveBody(raw ? JSON.parse(raw) : {});
      } catch {
        resolveBody(null);
      }
    });
    req.on('error', () => resolveBody(null));
  });
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);

  if (reqUrl.pathname === '/.netlify/functions/auth') {
    const body = req.method === 'POST' ? await readJsonBody(req) : null;
    const result = await handleAuthRequest(
      {
        method: req.method,
        url: reqUrl.toString(),
        headers: req.headers,
        body,
      },
      { userStore, authSecret: AUTH_SECRET }
    );
    res.writeHead(result.status, result.headers);
    res.end(JSON.stringify(result.body));
    return;
  }

  if (reqUrl.pathname === '/.netlify/functions/source-health') {
    const result = await getSourceHealthResult({ method: req.method });
    res.writeHead(result.status, result.headers);
    res.end(req.method === 'HEAD' ? '' : JSON.stringify(result.body));
    return;
  }

  const safePath = reqUrl.pathname === '/' ? '/index.html' : reqUrl.pathname;
  const fullPath = resolve(join(DIST_DIR, safePath));
  if (!fullPath.startsWith(DIST_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Verboden');
    return;
  }

  try {
    const data = await readFile(fullPath);
    const mime = MIME_TYPES[extname(fullPath)] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Niet gevonden');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`OpvangRadar NL dev-server actief op http://127.0.0.1:${PORT}`);
  console.log(`Lokaal beheerdersaccount: ${ADMIN_EMAIL}`);
  if (!process.env.ADMIN_PASSWORD && !process.env.ADMIN_PASSWORD_HASH) {
    console.log(`Eenmalig lokaal beheerderswachtwoord: ${DEV_ADMIN_PASSWORD}`);
  }
});
