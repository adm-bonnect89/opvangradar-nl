/**
 * OpvangRadar NL — Pipeline Step 8: Source, Domain, Date & Schema Verification
 *
 * Validates:
 * - Strict `https://` URL via `sanitizeHttpsUrl`
 * - Hostname against source `allowedDomains` (exact or subdomain match)
 * - Strict ISO `publishedAt` and `effectiveDate` (`YYYY-MM-DD` or `null`, never fabricated)
 * - `sourceCheckedAt` (`YYYY-MM-DD` UTC)
 * - Deterministic `readingTimeMinutes` (integer >= 1)
 * - Full unified `Article` schema via `validateArticle`
 */

import {
  isValidIsoDateOrNull,
  LEGAL_STATUS_MAP,
  validateArticle,
} from '../../repositories/articleRepository.js';
import {
  sanitizeUntrustedText,
  slugifyId,
  toUtcIsoDate,
  validateAllowedHttpsUrl,
} from '../utils/sanitize.mjs';

/**
 * Deterministically computes reading time in whole minutes (>= 1).
 *
 * @param {string[]} textParts
 * @returns {number}
 */
export function computeReadingTimeMinutes(textParts) {
  const combined = textParts.filter((p) => typeof p === 'string').join(' ').trim();
  if (!combined) return 1;
  const wordCount = combined.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(wordCount / 180));
}

/**
 * Verifies a single candidate item and produces a canonical `Article` object (with `editorialStatus: 'concept'`).
 *
 * @param {object} item
 * @param {{ now?: Date }} [options]
 * @returns {{ valid: boolean, article: object | null, errors: string[] }}
 */
export function verifySingleArticle(item, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const checkedAt = toUtcIsoDate(now);
  const errors = [];

  const allowedDomains = Array.isArray(item.allowedDomains) ? item.allowedDomains : [];
  const urlCheck = validateAllowedHttpsUrl(item.sourceUrl, allowedDomains);
  if (!urlCheck.valid || !urlCheck.normalizedUrl) {
    errors.push(
      `Bron-URL ongeldig of buiten toegestane domeinen (${allowedDomains.join(', ') || 'geen'}): ${String(item.sourceUrl)}`
    );
  }

  // Strictly preserve null when date is missing or unparseable — NEVER fabricate dates
  const publishedAt =
    typeof item.publishedAt === 'string' && isValidIsoDateOrNull(item.publishedAt)
      ? item.publishedAt
      : null;

  const effectiveDate =
    typeof item.effectiveDate === 'string' && isValidIsoDateOrNull(item.effectiveDate)
      ? item.effectiveDate
      : null;

  const title = sanitizeUntrustedText(item.title || '', { maxLength: 220 });
  const whatChanged = sanitizeUntrustedText(item.whatChanged || '', { maxLength: 240 });
  const summary = sanitizeUntrustedText(item.summary || '', { maxLength: 540 });
  const action = sanitizeUntrustedText(item.action || '', { maxLength: 360 });
  const sourceName = sanitizeUntrustedText(item.sourceName || item.sourceDomain || '', {
    maxLength: 140,
  });
  const sourceDomain = sanitizeUntrustedText(item.sourceDomain || urlCheck.hostname || '', {
    maxLength: 120,
  }).toLowerCase();
  const effectiveLabel = sanitizeUntrustedText(item.effectiveLabel || 'Zie officiële bron', {
    maxLength: 80,
  });

  const legalStatusCode = item.legalStatusCode;
  const legalStatus = LEGAL_STATUS_MAP[legalStatusCode] || '';

  const readingTimeMinutes = computeReadingTimeMinutes([title, whatChanged, summary, action]);
  const id = slugifyId(item.id || item.sourceId || title, 72);

  const article = {
    id,
    sourceId: sanitizeUntrustedText(item.sourceId || `${sourceDomain}:${id}`, { maxLength: 140 }),
    title,
    publishedAt,
    effectiveDate,
    effectiveLabel,
    legalStatus,
    legalStatusCode,
    category: item.category,
    targets: Array.isArray(item.targets) ? [...item.targets] : [],
    isMajorChange: Boolean(item.isMajorChange),
    readingTimeMinutes,
    whatChanged,
    summary,
    action,
    sourceName,
    sourceDomain,
    sourceUrl: urlCheck.normalizedUrl || '',
    sourceCheckedAt: checkedAt,
    editorialStatus: 'concept',
  };

  const schemaCheck = validateArticle(article);
  if (!schemaCheck.valid) {
    errors.push(...schemaCheck.errors);
  }

  if (errors.length > 0) {
    return { valid: false, article: null, errors };
  }

  return { valid: true, article, errors: [] };
}

/**
 * Step 8: Verifies all candidate items against security, domain allowlist, date, and schema rules.
 *
 * @param {object[]} items
 * @param {{ now?: Date }} [options]
 * @returns {{ verifiedArticles: object[], rejectedItems: Array<{ sourceId: string, errors: string[] }> }}
 */
export function verifySources(items, options = {}) {
  const verifiedArticles = [];
  const rejectedItems = [];

  for (const item of items) {
    const res = verifySingleArticle(item, options);
    if (res.valid && res.article) {
      verifiedArticles.push({
        article: res.article,
        sourceConfigId: item.sourceConfigId || null,
      });
    } else {
      rejectedItems.push({
        sourceId: item.sourceId || '',
        errors: res.errors,
      });
    }
  }

  return { verifiedArticles, rejectedItems };
}
