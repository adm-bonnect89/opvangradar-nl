/**
 * OpvangRadar NL — Untrusted Data Sanitization & Normalization Utilities
 *
 * Security principle: All external news content (RSS, XML, OData JSON) is
 * strictly untrusted data, NEVER executable code or instructions.
 * Zero external dependencies (Node.js 22 built-ins only).
 */

import { isValidIsoDateOrNull, sanitizeHttpsUrl } from '../../repositories/articleRepository.js';

const NAMED_ENTITIES = Object.freeze({
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  euro: '€',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  copy: '©',
  reg: '®',
  bull: '•',
  middot: '·',
  sect: '§',
  aacute: 'á',
  agrave: 'à',
  auml: 'ä',
  eacute: 'é',
  egrave: 'è',
  euml: 'ë',
  iacute: 'í',
  iuml: 'ï',
  oacute: 'ó',
  ouml: 'ö',
  uacute: 'ú',
  uuml: 'ü',
  Aacute: 'Á',
  Eacute: 'É',
  Euml: 'Ë',
  Iuml: 'Ï',
  Ouml: 'Ö',
  Uuml: 'Ü',
  ccedil: 'ç',
  ntilde: 'ñ',
});

/**
 * Decodes HTML/XML named and numeric entities in a single pass (never double-decodes).
 * Rejects control characters and invalid Unicode code points.
 *
 * @param {string} input
 * @returns {string}
 */
export function decodeHtmlEntities(input) {
  if (typeof input !== 'string' || !input.includes('&')) {
    return typeof input === 'string' ? input : '';
  }

  return input.replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-zA-Z][a-zA-Z0-9]{1,15});/g, (match, entity) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const codePoint = Number.parseInt(entity.slice(2), 16);
      return safeCodePoint(codePoint);
    }
    if (entity.startsWith('#')) {
      const codePoint = Number.parseInt(entity.slice(1), 10);
      return safeCodePoint(codePoint);
    }
    if (Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, entity)) {
      return NAMED_ENTITIES[entity];
    }
    return match;
  });
}

function safeCodePoint(codePoint) {
  if (!Number.isInteger(codePoint) || codePoint < 0x20 || codePoint > 0x10ffff) {
    return ' ';
  }
  // Reject surrogate range and C1 control range
  if ((codePoint >= 0xd800 && codePoint <= 0xdfff) || (codePoint >= 0x7f && codePoint <= 0x9f)) {
    return ' ';
  }
  if (codePoint === 0x00a0) {
    return ' ';
  }
  try {
    return String.fromCodePoint(codePoint);
  } catch {
    return ' ';
  }
}

/**
 * Linear-time removal of dangerous HTML block elements (script, style, noscript, iframe, object, svg)
 * and HTML comments without catastrophic regex backtracking.
 *
 * @param {string} input
 * @returns {string}
 */
function removeBlockedBlocks(input) {
  let text = input;

  // Strip HTML comments <!-- ... -->
  let out = '';
  let idx = 0;
  while (idx < text.length) {
    const start = text.indexOf('<!--', idx);
    if (start === -1) {
      out += text.slice(idx);
      break;
    }
    out += text.slice(idx, start);
    const end = text.indexOf('-->', start + 4);
    if (end === -1) {
      break;
    }
    idx = end + 3;
  }
  text = out;

  // Strip blocked tag pairs linearly
  const blockedTags = ['script', 'style', 'noscript', 'iframe', 'object', 'svg'];
  for (const tag of blockedTags) {
    const lower = text.toLowerCase();
    const openToken = `<${tag}`;
    const closeToken = `</${tag}`;
    let result = '';
    let pos = 0;

    while (pos < text.length) {
      const openIdx = lower.indexOf(openToken, pos);
      if (openIdx === -1) {
        result += text.slice(pos);
        break;
      }
      // Ensure tag boundary (space, >, /, or end)
      const nextChar = lower[openIdx + openToken.length];
      if (nextChar && !/[\s/>]/.test(nextChar)) {
        result += text.slice(pos, openIdx + openToken.length);
        pos = openIdx + openToken.length;
        continue;
      }
      result += text.slice(pos, openIdx);
      const closeIdx = lower.indexOf(closeToken, openIdx + openToken.length);
      if (closeIdx === -1) {
        // Unclosed blocked tag: drop until end to prevent XSS/leakage
        break;
      }
      const closeEnd = lower.indexOf('>', closeIdx + closeToken.length);
      if (closeEnd === -1) {
        break;
      }
      result += ' ';
      pos = closeEnd + 1;
    }
    text = result;
  }

  return text;
}

/**
 * Linear-time HTML tag stripper. Replaces tags with a single space so adjacent words do not merge.
 * Preserves bare comparison operators like `3 < 5` while stripping `<tag ...>`, `</tag>`, `<!...>`, `<?...>`.
 *
 * @param {string} input
 * @returns {string}
 */
function stripHtmlTagsLinear(input) {
  let out = '';
  let i = 0;
  const len = input.length;

  while (i < len) {
    const lt = input.indexOf('<', i);
    if (lt === -1) {
      out += input.slice(i);
      break;
    }
    out += input.slice(i, lt);
    const next = input[lt + 1];
    // Only treat as tag if followed by letter, '/', '!', or '?'
    if (next && /[a-zA-Z/!?]/.test(next)) {
      const gt = input.indexOf('>', lt + 1);
      if (gt === -1) {
        // Unclosed tag fragment — drop it safely
        break;
      }
      out += ' ';
      i = gt + 1;
    } else {
      out += '<';
      i = lt + 1;
    }
  }

  return out;
}

/**
 * Strips ASCII control chars, C1 control chars, zero-width / bidi spoofing characters,
 * and normalizes NBSP to regular space.
 *
 * @param {string} input
 * @returns {string}
 */
export function stripControlAndInvisibleChars(input) {
  if (typeof input !== 'string') return '';
  return input
    // Replace NBSP and Unicode spaces with regular space
    .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
    // Remove zero-width & bidi override characters (anti-spoofing / anti-prompt-injection)
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    // Remove ASCII & C1 control characters (keep \n, \r, \t for whitespace collapsing)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '');
}

/**
 * Strips LLM/prompt-injection special token delimiters (e.g., `<|system|>`, `<|im_start|>`)
 * and dangerous inline URI schemes (`javascript:`, `vbscript:`, `data:text/html`) from plain text.
 *
 * @param {string} input
 * @returns {string}
 */
function stripInjectionDelimiters(input) {
  return input
    .replace(/<\|[^|]{1,64}\|>/g, ' ')
    .replace(/\b(?:javascript|vbscript)\s*:/gi, '')
    .replace(/\bdata\s*:\s*text\/html\b/gi, '');
}

/**
 * Strict sanitizer for all untrusted external text (titles, descriptions, summaries, creator names).
 *
 * @param {unknown} raw
 * @param {{ maxLength?: number }} [options]
 * @returns {string}
 */
export function sanitizeUntrustedText(raw, options = {}) {
  if (typeof raw !== 'string') return '';
  const maxLength = Number.isInteger(options.maxLength) && options.maxLength > 0 ? options.maxLength : 2000;

  let text = stripControlAndInvisibleChars(raw);
  text = removeBlockedBlocks(text);
  text = stripHtmlTagsLinear(text);
  text = decodeHtmlEntities(text);
  // Second pass to neutralize entity-encoded tags like &lt;script&gt;alert(1)&lt;/script&gt;
  text = removeBlockedBlocks(text);
  text = stripHtmlTagsLinear(text);
  text = stripInjectionDelimiters(text);
  text = stripControlAndInvisibleChars(text);
  text = text.replace(/\s+/g, ' ').trim();

  if (text.length > maxLength) {
    const sliced = text.slice(0, Math.max(1, maxLength - 1));
    const lastSpace = sliced.lastIndexOf(' ');
    const base = lastSpace > maxLength * 0.6 ? sliced.slice(0, lastSpace) : sliced;
    text = `${base.trimEnd()}…`;
  }

  return text;
}

/**
 * Parses an ISO date (`YYYY-MM-DD`), ISO-8601 timestamp, or RFC 2822 RSS date string
 * into a strict `YYYY-MM-DD` UTC/calendar string. Returns `null` if absent or invalid.
 * NEVER fabricates a date.
 *
 * @param {unknown} rawDate
 * @returns {string | null}
 */
export function parseToIsoDate(rawDate) {
  if (typeof rawDate !== 'string') return null;
  const trimmed = rawDate.trim();
  if (!trimmed) return null;

  // Direct YYYY-MM-DD prefix (covers ISO date and ISO-8601 timestamps like 2026-11-26T00:00:00+01:00)
  const isoMatch = /^(\d{4}-\d{2}-\d{2})(?:$|T|\s)/.exec(trimmed);
  if (isoMatch) {
    return isValidIsoDateOrNull(isoMatch[1]) ? isoMatch[1] : null;
  }

  // RFC 2822 / HTTP-date (e.g., "Fri, 11 Dec 2026 12:04:00 GMT" or "+0100")
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  const year = parsed.getUTCFullYear();
  if (year < 1990 || year > 2100) {
    return null;
  }
  const month = String(parsed.getUTCMonth() + 1).padStart(2, '0');
  const day = String(parsed.getUTCDate()).padStart(2, '0');
  const iso = `${year}-${month}-${day}`;
  return isValidIsoDateOrNull(iso) ? iso : null;
}

/**
 * Checks whether a URL is a valid `https://` URL whose hostname matches
 * one of the allowed domains (exact or subdomain match).
 *
 * @param {unknown} rawUrl
 * @param {string[]} allowedDomains
 * @returns {{ valid: boolean, normalizedUrl: string | null, hostname: string | null }}
 */
export function validateAllowedHttpsUrl(rawUrl, allowedDomains = []) {
  const normalized = sanitizeHttpsUrl(rawUrl);
  if (!normalized) {
    return { valid: false, normalizedUrl: null, hostname: null };
  }

  const hostname = new URL(normalized).hostname.toLowerCase();
  if (!Array.isArray(allowedDomains) || allowedDomains.length === 0) {
    return { valid: true, normalizedUrl: normalized, hostname };
  }

  const allowed = allowedDomains.some((domain) => {
    if (typeof domain !== 'string' || !domain.trim()) return false;
    const d = domain.trim().toLowerCase();
    return hostname === d || hostname.endsWith(`.${d}`);
  });

  return { valid: allowed, normalizedUrl: allowed ? normalized : null, hostname };
}

/**
 * Normalizes a URL for deduplication:
 * lowercase host, strip fragment (#...), strip common tracking params (utm_*, fbclid, gclid),
 * strip trailing slash on non-root paths.
 *
 * @param {unknown} rawUrl
 * @returns {string}
 */
export function normalizeUrlForDedup(rawUrl) {
  const safe = sanitizeHttpsUrl(rawUrl);
  if (!safe) return '';
  try {
    const u = new URL(safe);
    u.hostname = u.hostname.toLowerCase();
    u.hash = '';
    const keysToDelete = [];
    for (const key of u.searchParams.keys()) {
      const lower = key.toLowerCase();
      if (lower.startsWith('utm_') || lower === 'fbclid' || lower === 'gclid') {
        keysToDelete.push(key);
      }
    }
    for (const key of keysToDelete) {
      u.searchParams.delete(key);
    }
    u.searchParams.sort();
    let pathname = u.pathname;
    if (pathname.length > 1 && pathname.endsWith('/')) {
      pathname = pathname.slice(0, -1);
    }
    u.pathname = pathname;
    return u.href;
  } catch {
    return '';
  }
}

/**
 * Creates a clean lowercase ASCII slug for article IDs.
 *
 * @param {string} input
 * @param {number} [maxLen=64]
 * @returns {string}
 */
export function slugifyId(input, maxLen = 64) {
  if (typeof input !== 'string') return 'item';
  const slug = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen)
    .replace(/-+$/g, '');
  return slug || 'item';
}

/**
 * Returns today's date in strict `YYYY-MM-DD` UTC format.
 *
 * @param {Date} [now]
 * @returns {string}
 */
export function toUtcIsoDate(now = new Date()) {
  return now.toISOString().slice(0, 10);
}
