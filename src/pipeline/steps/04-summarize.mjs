/**
 * OpvangRadar NL — Pipeline Step 4: Plain-Dutch Summary & Change Extraction
 *
 * Deterministically produces sanitized plain-Dutch (B1/B2) `whatChanged`, `summary`,
 * optional explicit `effectiveDate`, and human-readable `effectiveLabel`.
 * Treats all external text strictly as untrusted data.
 */

import { isValidIsoDateOrNull } from '../../repositories/articleRepository.js';
import { sanitizeUntrustedText } from '../utils/sanitize.mjs';

const DUTCH_MONTHS = Object.freeze({
  januari: 1,
  februari: 2,
  maart: 3,
  april: 4,
  mei: 5,
  juni: 6,
  juli: 7,
  augustus: 8,
  september: 9,
  oktober: 10,
  november: 11,
  december: 12,
});

const DUTCH_MONTH_NAMES = Object.freeze([
  'januari',
  'februari',
  'maart',
  'april',
  'mei',
  'juni',
  'juli',
  'augustus',
  'september',
  'oktober',
  'november',
  'december',
]);

/**
 * Formats a valid `YYYY-MM-DD` ISO date into readable Dutch (e.g. `1 januari 2027`).
 *
 * @param {string | null} isoDate
 * @returns {string | null}
 */
export function formatDutchDate(isoDate) {
  if (!isoDate || !isValidIsoDateOrNull(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const monthName = DUTCH_MONTH_NAMES[m - 1];
  if (!monthName) return null;
  return `${d} ${monthName} ${y}`;
}

/**
 * Extracts an explicit Dutch effective date (e.g. "per 1 januari 2027", "vanaf 1 juli 2026")
 * ONLY when a full day + month + year is literally present in the text. Never fabricates dates.
 *
 * @param {string} text
 * @returns {string | null}
 */
export function extractExplicitEffectiveDate(text) {
  if (typeof text !== 'string' || !text) return null;
  const re =
    /\b(?:per|vanaf|ingangsdatum|in werking(?:\s+op)?)\s+(\d{1,2})\s+(januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december)\s+(20\d{2})\b/i;
  const match = re.exec(text);
  if (!match) return null;

  const day = Number.parseInt(match[1], 10);
  const month = DUTCH_MONTHS[match[2].toLowerCase()];
  const year = Number.parseInt(match[3], 10);
  if (!month) return null;

  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return isValidIsoDateOrNull(iso) ? iso : null;
}

function extractFirstSentence(text, maxLen = 220) {
  if (!text) return '';
  const match = /^(.+?[.!?])(?:\s|$)/.exec(text);
  const candidate = match ? match[1].trim() : text;
  return sanitizeUntrustedText(candidate, { maxLength: maxLen });
}

/**
 * Summarizes a single item into plain Dutch with strict sanitization.
 *
 * @param {object} item
 * @returns {object}
 */
export function summarizeItem(item) {
  const cleanTitle = sanitizeUntrustedText(item.title || '', { maxLength: 220 });
  const cleanDesc = sanitizeUntrustedText(item.description || '', { maxLength: 1400 });

  let whatChanged = '';
  if (cleanDesc && cleanDesc.toLowerCase() !== cleanTitle.toLowerCase()) {
    whatChanged = extractFirstSentence(cleanDesc, 220);
  }
  if (!whatChanged) {
    whatChanged = sanitizeUntrustedText(
      `Nieuwe officiële publicatie via ${item.sourceName || item.sourceDomain}: ${cleanTitle}.`,
      { maxLength: 220 }
    );
  }

  let summary = '';
  if (cleanDesc && cleanDesc.length >= 25) {
    summary = sanitizeUntrustedText(cleanDesc, { maxLength: 520 });
  } else {
    summary = sanitizeUntrustedText(
      `Officiële publicatie van ${item.sourceName || item.sourceDomain} over "${cleanTitle}". Raadpleeg de officiële bron voor de volledige tekst en eventuele gevolgen voor de kinderopvang.`,
      { maxLength: 520 }
    );
  }

  const effectiveDate =
    (typeof item.effectiveDate === 'string' && isValidIsoDateOrNull(item.effectiveDate)
      ? item.effectiveDate
      : null) || extractExplicitEffectiveDate(`${cleanTitle} ${cleanDesc}`);

  const formattedEffective = formatDutchDate(effectiveDate);
  const effectiveLabel = formattedEffective || 'Zie officiële bron';

  return {
    ...item,
    title: cleanTitle,
    whatChanged,
    summary,
    effectiveDate,
    effectiveLabel,
  };
}

/**
 * Step 4: Summarizes all items into sanitized plain-Dutch fields.
 *
 * @param {object[]} items
 * @returns {object[]}
 */
export function summarizeItems(items) {
  return items.map((item) => summarizeItem(item));
}
