/**
 * OpvangRadar NL — Pipeline Step 7: Practical Action Point Suggestions
 *
 * Generates practical, non-legal-advice Dutch action suggestions based on
 * legal status and category templates from `config/domain-kinderopvang.json`.
 */

import { sanitizeUntrustedText } from '../utils/sanitize.mjs';

/**
 * Suggests a practical Dutch action point for a single item.
 *
 * @param {object} item
 * @param {object} domainConfig
 * @returns {object}
 */
export function suggestItemAction(item, domainConfig) {
  const templates = domainConfig?.actionTemplates || {};
  const byStatus = templates.byStatus || {};
  const byCategory = templates.byCategory || {};
  const fallback =
    typeof templates.default === 'string' && templates.default.trim()
      ? templates.default.trim()
      : 'Lees de officiële bron en beoordeel samen met de locatieverantwoordelijke of actie nodig is.';

  const statusAction =
    item.legalStatusCode && typeof byStatus[item.legalStatusCode] === 'string'
      ? byStatus[item.legalStatusCode].trim()
      : '';
  const categoryAction =
    item.category && typeof byCategory[item.category] === 'string'
      ? byCategory[item.category].trim()
      : '';

  let action = '';
  if (statusAction) {
    action = statusAction;
  } else if (categoryAction) {
    action = categoryAction;
  } else {
    action = fallback;
  }

  return {
    ...item,
    action: sanitizeUntrustedText(action, { maxLength: 360 }),
  };
}

/**
 * Step 7: Suggests practical action points for all items.
 *
 * @param {object[]} items
 * @param {object} domainConfig
 * @returns {object[]}
 */
export function suggestActions(items, domainConfig) {
  return items.map((item) => suggestItemAction(item, domainConfig));
}
