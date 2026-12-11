/**
 * OpvangRadar NL — Pipeline Step 6: Target Group Identification
 *
 * Identifies applicable childcare targets (`BSO`, `KDV`, `Gastouders`) using
 * `config/domain-kinderopvang.json` target rules and `defaultTargets` fallback.
 */

import { TARGETS } from '../../repositories/articleRepository.js';

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesTargetKeyword(textLower, keyword) {
  const kw = String(keyword || '').trim().toLowerCase();
  if (!kw) return false;
  if (kw.length <= 4 && /^[a-z0-9]+$/.test(kw)) {
    return new RegExp(`\\b${escapeRegex(kw)}\\b`, 'i').test(textLower);
  }
  return textLower.includes(kw);
}

/**
 * Identifies canonical target groups for a single item.
 *
 * @param {object} item
 * @param {object} domainConfig
 * @returns {object}
 */
export function identifyItemTargets(item, domainConfig) {
  const targetDefs = Array.isArray(domainConfig?.targets) ? domainConfig.targets : [];
  const defaultTargets = (
    Array.isArray(domainConfig?.defaultTargets) ? domainConfig.defaultTargets : TARGETS
  ).filter((t) => TARGETS.includes(t));

  const textLower = `${String(item.title || '')} ${String(item.summary || '')} ${String(item.whatChanged || '')}`.toLowerCase();
  const matched = [];

  for (const def of targetDefs) {
    if (!TARGETS.includes(def.id)) continue;
    const keywords = Array.isArray(def.keywords) ? def.keywords : [];
    if (keywords.some((kw) => matchesTargetKeyword(textLower, kw))) {
      matched.push(def.id);
    }
  }

  const finalTargets = matched.length > 0 ? matched : defaultTargets.length > 0 ? [...defaultTargets] : [...TARGETS];

  return {
    ...item,
    targets: finalTargets,
  };
}

/**
 * Step 6: Identifies target groups for all items.
 *
 * @param {object[]} items
 * @param {object} domainConfig
 * @returns {object[]}
 */
export function identifyTargets(items, domainConfig) {
  return items.map((item) => identifyItemTargets(item, domainConfig));
}
