/**
 * OpvangRadar NL — Netlify Function: Read-Only Source Health Endpoint
 *
 * - Zero secrets, zero external dependencies, zero paid API calls.
 * - Accepts GET / HEAD only; returns HTTP 405 on all other HTTP methods.
 * - Reads and validates `data/source-status.json` using `validateSourceStatusReport`.
 * - Returns honest HTTP 503 JSON if the report is unavailable or invalid (never leaks stack traces).
 */

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateSourceStatusReport } from '../../src/repositories/articleRepository.js';

const SECURITY_HEADERS = Object.freeze({
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
});

function getDefaultStatusFilePath() {
  const fromModule = resolve(fileURLToPath(new URL('../../data/source-status.json', import.meta.url)));
  return fromModule;
}

/**
 * Pure helper returning `{ status, headers, body }` for unit testing and Netlify handler reuse.
 *
 * @param {{ method?: string, statusFilePath?: string }} [options]
 * @returns {Promise<{ status: number, headers: Record<string, string>, body: object }>}
 */
export async function getSourceHealthResult(options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return {
      status: 405,
      headers: { ...SECURITY_HEADERS, Allow: 'GET, HEAD' },
      body: {
        generatedAt: null,
        sources: [],
        error: 'Methode niet toegestaan. Gebruik uitsluitend GET.',
      },
    };
  }

  const candidatePaths = options.statusFilePath
    ? [options.statusFilePath]
    : [getDefaultStatusFilePath(), resolve(process.cwd(), 'data/source-status.json')];

  for (const filePath of candidatePaths) {
    try {
      const raw = await readFile(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      const validation = validateSourceStatusReport(parsed);
      if (validation.valid) {
        return {
          status: 200,
          headers: { ...SECURITY_HEADERS },
          body: parsed,
        };
      }
    } catch {
      // Try next candidate path
    }
  }

  return {
    status: 503,
    headers: { ...SECURITY_HEADERS },
    body: {
      generatedAt: null,
      sources: [],
      error: 'Bronstatus momenteel niet beschikbaar.',
    },
  };
}

/**
 * Netlify Functions v2 ESM default handler (Web Request -> Web Response).
 *
 * @param {Request} req
 * @returns {Promise<Response>}
 */
export default async function handler(req) {
  const method = req && typeof req.method === 'string' ? req.method : 'GET';
  const result = await getSourceHealthResult({ method });
  return new Response(method.toUpperCase() === 'HEAD' ? null : JSON.stringify(result.body), {
    status: result.status,
    headers: result.headers,
  });
}
