/**
 * OpvangRadar NL — Pipeline Step 5: 7-Tier Legal Status Classification
 *
 * Maps every item to one of the 7 canonical `LEGAL_STATUS_MAP` codes using
 * domain config signals (`urlPatterns`, `keywords`, `sourceIds`) and source defaults.
 */

import { LEGAL_STATUS_CODES, LEGAL_STATUS_MAP } from '../../repositories/articleRepository.js';

const PRIORITY_ORDER = Object.freeze([
  'internet_consultation',
  'adopted_regulation',
  'scheduled_regulation',
  'active_regulation',
  'bill',
  'government_info',
  'sector_news',
]);

/**
 * Classifies a single item into one of the 7 canonical legal statuses.
 *
 * @param {object} item
 * @param {object} domainConfig
 * @returns {object}
 */
export function classifyLegalStatus(item, domainConfig) {
  const statusDefs = Array.isArray(domainConfig?.legalStatuses) ? domainConfig.legalStatuses : [];
  const defByCode = new Map(statusDefs.map((s) => [s.code, s]));

  const urlLower = String(item.sourceUrl || '').toLowerCase();
  const textLower = `${String(item.title || '')} ${String(item.summary || '')} ${String(item.whatChanged || '')} ${String(item.publicationType || '')}`.toLowerCase();
  const sourceConfigId = String(item.sourceConfigId || '').toLowerCase();

  let matchedCode = null;

  // 1. Check URL patterns (highest specificity: /stb-, /stcrt-, /kst-, internetconsultatie.nl, wetten.overheid.nl, etc.)
  for (const code of PRIORITY_ORDER) {
    const def = defByCode.get(code);
    const urlPatterns = def?.signals?.urlPatterns || [];
    if (urlPatterns.some((p) => urlLower.includes(String(p).toLowerCase()))) {
      matchedCode = code;
      break;
    }
  }

  // 2. Check explicit legal keywords (can elevate bill -> adopted_regulation, or detect internet_consultation / scheduled_regulation)
  if (!matchedCode || matchedCode === 'bill' || matchedCode === 'government_info' || matchedCode === 'sector_news') {
    for (const code of ['internet_consultation', 'adopted_regulation', 'scheduled_regulation']) {
      const def = defByCode.get(code);
      const keywords = def?.signals?.keywords || [];
      if (keywords.some((kw) => textLower.includes(String(kw).toLowerCase()))) {
        // Parliamentary bills/motions/advices mentioning a proposed future date remain `bill`
        // until officially enacted/published in Staatsblad or Staatscourant.
        if (
          code === 'scheduled_regulation' &&
          matchedCode === 'bill' &&
          (urlLower.includes('/kst-') ||
            sourceConfigId === 'tweedekamer' ||
            sourceConfigId === 'raadvanstate')
        ) {
          continue;
        }
        matchedCode = code;
        break;
      }
    }
  }

  // 3. Check general keywords if still unmatched
  if (!matchedCode) {
    for (const code of PRIORITY_ORDER) {
      const def = defByCode.get(code);
      const keywords = def?.signals?.keywords || [];
      if (keywords.some((kw) => textLower.includes(String(kw).toLowerCase()))) {
        matchedCode = code;
        break;
      }
    }
  }

  // 4. Check sourceIds from domainConfig
  if (!matchedCode && sourceConfigId) {
    for (const code of PRIORITY_ORDER) {
      const def = defByCode.get(code);
      const sourceIds = def?.signals?.sourceIds || [];
      if (sourceIds.some((id) => String(id).toLowerCase() === sourceConfigId)) {
        matchedCode = code;
        break;
      }
    }
  }

  // 5. Fallback to source defaultLegalStatusCode or 'government_info'
  if (!matchedCode || !LEGAL_STATUS_CODES.includes(matchedCode)) {
    matchedCode = LEGAL_STATUS_CODES.includes(item.defaultLegalStatusCode)
      ? item.defaultLegalStatusCode
      : 'government_info';
  }

  const legalStatus = LEGAL_STATUS_MAP[matchedCode];
  const isMajorChange =
    matchedCode === 'scheduled_regulation' ||
    matchedCode === 'adopted_regulation' ||
    matchedCode === 'active_regulation' ||
    (matchedCode === 'bill' && (item.relevanceScore || 0) >= 8);

  return {
    ...item,
    legalStatusCode: matchedCode,
    legalStatus,
    isMajorChange,
  };
}

/**
 * Step 5: Classifies legal status for all items.
 *
 * @param {object[]} items
 * @param {object} domainConfig
 * @returns {object[]}
 */
export function classifyLegalStatuses(items, domainConfig) {
  return items.map((item) => classifyLegalStatus(item, domainConfig));
}
