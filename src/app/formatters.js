/**
 * OpvangRadar NL — Dutch Date, Number & Legal Status Formatters
 */

import { LEGAL_STATUS_CODES, LEGAL_STATUS_MAP } from '../repositories/articleRepository.js';

export const LEGAL_STATUS_DEFINITIONS = Object.freeze({
  internet_consultation:
    'Openbare consultatie waarbij organisaties en burgers kunnen reageren op een conceptregeling. Nog geen geldende regel.',
  bill:
    'Officieel voorstel dat nog door de Tweede en Eerste Kamer moet worden behandeld. Verander processen nog niet uitsluitend op basis hiervan.',
  adopted_regulation:
    'Regelgeving die formeel is aangenomen en wacht op definitieve publicatie of nadere uitwerking van de ingangsdatum.',
  scheduled_regulation:
    'Officieel gepubliceerde regelgeving met een vastgestelde toekomstige ingangsdatum waarop organisaties zich nu al kunnen voorbereiden.',
  active_regulation:
    'Regelgeving die op dit moment van kracht is en waaraan opvangorganisaties moeten voldoen.',
  government_info:
    'Praktische uitleg, handreiking of toezichtinformatie van een officiële overheidsinstantie.',
  sector_news:
    'Relevant nieuws of signalering uit de kinderopvangsector ter duiding; geen wettelijk voorschrift.',
});

const DUTCH_MONTHS_SHORT = Object.freeze([
  'JAN', 'FEB', 'MRT', 'APR', 'MEI', 'JUN',
  'JUL', 'AUG', 'SEP', 'OKT', 'NOV', 'DEC',
]);

/**
 * Parses a strict ISO date string (`YYYY-MM-DD`) into a UTC Date, or returns null.
 *
 * @param {unknown} isoDate
 * @returns {Date | null}
 */
function parseIsoDateUtc(isoDate) {
  if (typeof isoDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return null;
  }
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

/**
 * Formats an ISO `YYYY-MM-DD` date into readable Dutch (e.g. `19 november 2026`).
 * Returns `fallback` when `isoDate` is `null`, empty, or invalid.
 *
 * @param {string | null | undefined} isoDate
 * @param {string} [fallback='Doorlopende informatie']
 * @returns {string}
 */
export function formatDutchDate(isoDate, fallback = 'Doorlopende informatie') {
  const date = parseIsoDateUtc(isoDate);
  if (!date) return fallback;

  return new Intl.DateTimeFormat('nl-NL', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/**
 * Returns compact date block parts (`{ day: '01', monthYear: 'JAN 2027' }`) for the sidebar.
 *
 * @param {string | null | undefined} isoDate
 * @returns {{ day: string, monthYear: string } | null}
 */
export function formatShortDateParts(isoDate) {
  const date = parseIsoDateUtc(isoDate);
  if (!date) return null;

  const day = String(date.getUTCDate()).padStart(2, '0');
  const month = DUTCH_MONTHS_SHORT[date.getUTCMonth()];
  const year = date.getUTCFullYear();
  return { day, monthYear: `${month} ${year}` };
}

/**
 * Formats a full ISO timestamp in Dutch for `source-status.json` `generatedAt`.
 *
 * @param {string | null | undefined} isoTimestamp
 * @returns {string}
 */
export function formatTimestamp(isoTimestamp) {
  if (typeof isoTimestamp !== 'string' || !isoTimestamp.trim()) {
    return 'Onbekend';
  }
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return 'Onbekend';
  }
  return new Intl.DateTimeFormat('nl-NL', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Deterministic reading time label (`"1 min leestijd"`, `"3 min leestijd"`).
 *
 * @param {number} minutes
 * @returns {string}
 */
export function formatReadingTime(minutes) {
  const safe = Number.isInteger(minutes) && minutes >= 1 ? minutes : 1;
  return `${safe} min leestijd`;
}

/**
 * Singular/plural Dutch article count (`"1 bericht"` vs `"6 berichten"`).
 *
 * @param {number} count
 * @returns {string}
 */
export function formatArticleCount(count) {
  const n = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  return n === 1 ? '1 bericht' : `${n} berichten`;
}

/**
 * Joins target groups into a readable Dutch applicability string.
 *
 * @param {string[]} targets
 * @returns {string}
 */
export function formatTargets(targets) {
  if (!Array.isArray(targets) || targets.length === 0) {
    return 'Alle opvangvormen';
  }
  return targets.join(' · ');
}

/**
 * Resolves a canonical Dutch legal status label from its code.
 *
 * @param {string} code
 * @param {string} [fallback='Onbekende status']
 * @returns {string}
 */
export function getLegalStatusLabel(code, fallback = 'Onbekende status') {
  return LEGAL_STATUS_MAP[code] || fallback;
}

/**
 * Returns all 7 canonical legal status definitions in display order.
 *
 * @returns {Array<{ code: string, label: string, definition: string }>}
 */
export function getLegalStatusLegend() {
  return LEGAL_STATUS_CODES.map((code) => ({
    code,
    label: LEGAL_STATUS_MAP[code],
    definition: LEGAL_STATUS_DEFINITIONS[code],
  }));
}
