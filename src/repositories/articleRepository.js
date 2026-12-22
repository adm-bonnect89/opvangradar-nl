/**
 * OpvangRadar NL — Repository Contract, Canonical Constants & Validators
 * Pure browser- & Node.js-compatible ES2022 module (zero external dependencies).
 */

/**
 * @typedef {'internet_consultation' | 'bill' | 'adopted_regulation' | 'scheduled_regulation' | 'active_regulation' | 'government_info' | 'sector_news'} LegalStatusCode
 * @typedef {'Ouders' | 'Medewerkers' | 'Wetsvoorstel' | 'Financiën' | 'Wetgeving' | 'Personeel' | 'Toezicht' | 'Veiligheid' | 'Kwaliteit'} Category
 * @typedef {'BSO' | 'KDV' | 'Gastouders'} TargetGroup
 * @typedef {'concept' | 'published' | 'rejected'} EditorialStatus
 * @typedef {'ok' | 'error' | 'degraded' | 'manual_only'} SourceStatus
 * @typedef {'automated' | 'manual_only'} SourceMode
 *
 * @typedef {Object} Article
 * @property {string} id
 * @property {string} sourceId
 * @property {string} title
 * @property {string | null} publishedAt
 * @property {string | null} effectiveDate
 * @property {string} effectiveLabel
 * @property {string} legalStatus
 * @property {LegalStatusCode} legalStatusCode
 * @property {Category} category
 * @property {TargetGroup[]} targets
 * @property {boolean} isMajorChange
 * @property {number} readingTimeMinutes
 * @property {string} whatChanged
 * @property {string} summary
 * @property {string} action
 * @property {string} sourceName
 * @property {string} sourceDomain
 * @property {string} sourceUrl
 * @property {string} sourceCheckedAt
 * @property {EditorialStatus} editorialStatus
 *
 * @typedef {Object} Task
 * @property {string} id
 * @property {string} articleId
 * @property {string} title
 * @property {TargetGroup[]} targets
 *
 * @typedef {Object} SourceStatusEntry
 * @property {string} sourceId
 * @property {string} name
 * @property {string} domain
 * @property {string} url
 * @property {SourceMode} mode
 * @property {SourceStatus} status
 * @property {string | null} [lastCheckedAt]
 * @property {number | null} [httpStatus]
 * @property {number} [itemsFetched]
 * @property {number} [itemsQueuedAsConcept]
 * @property {string | null} [errorMessage]
 *
 * @typedef {Object} SourceStatusReport
 * @property {string | null} generatedAt
 * @property {SourceStatusEntry[]} sources
 * @property {string} [error]
 */

export const LEGAL_STATUS_MAP = Object.freeze({
  internet_consultation: 'Internetconsultatie',
  bill: 'Wetsvoorstel',
  adopted_regulation: 'Aangenomen regelgeving',
  scheduled_regulation: 'Vastgestelde regelgeving met toekomstige ingangsdatum',
  active_regulation: 'Geldende regelgeving',
  government_info: 'Overheidsinformatie',
  sector_news: 'Branchenieuws',
});

export const LEGAL_STATUS_CODES = Object.freeze(Object.keys(LEGAL_STATUS_MAP));

export const CATEGORIES = Object.freeze([
  'Ouders',
  'Wetsvoorstel',
  'Medewerkers',
  'Financiën',
  'Wetgeving',
  'Personeel',
  'Toezicht',
  'Veiligheid',
  'Kwaliteit',
]);

export const TARGETS = Object.freeze(['BSO', 'KDV', 'Gastouders']);

export const EDITORIAL_STATUSES = Object.freeze(['concept', 'published', 'rejected']);

export const SOURCE_STATUSES = Object.freeze(['ok', 'error', 'degraded', 'manual_only']);

export const SOURCE_MODES = Object.freeze(['automated', 'manual_only']);

export const STORAGE_KEYS = Object.freeze({
  target: 'or_target',
  saved: 'or_saved',
  done: 'or_done',
  customTasks: 'or_custom_tasks',
  feedback: 'or_feedback',
  theme: 'or_theme',
  editorialOverlay: 'or_editorial_overlay',
});

const REPOSITORY_METHODS = Object.freeze([
  'getPublishedArticles',
  'getDraftArticles',
  'getDefaultTasks',
  'getSourceStatus',
  'approveDraft',
  'rejectDraft',
  'exportPublishedJson',
]);

/**
 * Validates and normalizes an external URL, strictly allowing only `https:` URLs
 * with a non-empty hostname, no ASCII control characters, and no embedded credentials.
 * Blocks `javascript:`, `data:`, `vbscript:`, `http:`, `file:`, userinfo spoofing, etc.
 *
 * @param {unknown} rawUrl
 * @returns {string | null}
 */
export function sanitizeHttpsUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (!parsed.hostname) return null;
    if (parsed.username || parsed.password) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Checks whether a value is either `null` or a valid strict ISO date (`YYYY-MM-DD`).
 *
 * @param {unknown} val
 * @returns {boolean}
 */
export function isValidIsoDateOrNull(val) {
  if (val === null) return true;
  if (typeof val !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;

  const [year, month, day] = val.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(date.getTime())) return false;

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function isPlainObject(val) {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

function isNonEmptyString(val) {
  return typeof val === 'string' && val.trim().length > 0;
}

/**
 * Validates an Article object against the unified OpvangRadar NL schema.
 *
 * @param {unknown} item
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateArticle(item) {
  const errors = [];
  if (!isPlainObject(item)) {
    return { valid: false, errors: ['Article must be a plain object'] };
  }

  const requiredStrings = [
    'id',
    'sourceId',
    'title',
    'effectiveLabel',
    'whatChanged',
    'summary',
    'action',
    'sourceName',
    'sourceDomain',
    'sourceCheckedAt',
  ];

  for (const field of requiredStrings) {
    if (!isNonEmptyString(item[field])) {
      errors.push(`Field "${field}" must be a non-empty string`);
    }
  }

  if (typeof item.sourceCheckedAt === 'string' && !isValidIsoDateOrNull(item.sourceCheckedAt)) {
    errors.push('Field "sourceCheckedAt" must be a valid YYYY-MM-DD date');
  }

  if (!isValidIsoDateOrNull(item.publishedAt)) {
    errors.push('Field "publishedAt" must be null or a valid YYYY-MM-DD date');
  }

  if (!isValidIsoDateOrNull(item.effectiveDate)) {
    errors.push('Field "effectiveDate" must be null or a valid YYYY-MM-DD date');
  }

  if (!LEGAL_STATUS_CODES.includes(item.legalStatusCode)) {
    errors.push(`Invalid "legalStatusCode": ${String(item.legalStatusCode)}`);
  } else if (item.legalStatus !== LEGAL_STATUS_MAP[item.legalStatusCode]) {
    errors.push(
      `Field "legalStatus" ("${String(item.legalStatus)}") does not match code "${item.legalStatusCode}"`
    );
  }

  if (!CATEGORIES.includes(item.category)) {
    errors.push(`Invalid "category": ${String(item.category)}`);
  }

  if (!Array.isArray(item.targets) || item.targets.length === 0) {
    errors.push('Field "targets" must be a non-empty array');
  } else {
    for (const target of item.targets) {
      if (!TARGETS.includes(target)) {
        errors.push(`Invalid target in "targets": ${String(target)}`);
      }
    }
  }

  if (typeof item.isMajorChange !== 'boolean') {
    errors.push('Field "isMajorChange" must be a boolean');
  }

  if (
    typeof item.readingTimeMinutes !== 'number' ||
    !Number.isInteger(item.readingTimeMinutes) ||
    item.readingTimeMinutes < 1
  ) {
    errors.push('Field "readingTimeMinutes" must be an integer >= 1');
  }

  if (sanitizeHttpsUrl(item.sourceUrl) === null) {
    errors.push('Field "sourceUrl" must be a valid https:// URL');
  }

  if (!EDITORIAL_STATUSES.includes(item.editorialStatus)) {
    errors.push(`Invalid "editorialStatus": ${String(item.editorialStatus)}`);
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validates a default Task object.
 *
 * @param {unknown} item
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateTask(item) {
  const errors = [];
  if (!isPlainObject(item)) {
    return { valid: false, errors: ['Task must be a plain object'] };
  }

  for (const field of ['id', 'articleId', 'title']) {
    if (!isNonEmptyString(item[field])) {
      errors.push(`Field "${field}" must be a non-empty string`);
    }
  }

  if (!Array.isArray(item.targets) || item.targets.length === 0) {
    errors.push('Field "targets" must be a non-empty array');
  } else {
    for (const target of item.targets) {
      if (!TARGETS.includes(target)) {
        errors.push(`Invalid target in "targets": ${String(target)}`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validates a SourceStatusReport object (`data/source-status.json`).
 *
 * @param {unknown} report
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateSourceStatusReport(report) {
  const errors = [];
  if (!isPlainObject(report)) {
    return { valid: false, errors: ['Source status report must be a plain object'] };
  }

  if (report.generatedAt !== null && !isNonEmptyString(report.generatedAt)) {
    errors.push('Field "generatedAt" must be null or a non-empty ISO timestamp string');
  }

  if (!Array.isArray(report.sources)) {
    errors.push('Field "sources" must be an array');
    return { valid: false, errors };
  }

  report.sources.forEach((src, index) => {
    if (!isPlainObject(src)) {
      errors.push(`sources[${index}] must be a plain object`);
      return;
    }
    for (const field of ['sourceId', 'name', 'domain']) {
      if (!isNonEmptyString(src[field])) {
        errors.push(`sources[${index}].${field} must be a non-empty string`);
      }
    }
    if (sanitizeHttpsUrl(src.url) === null) {
      errors.push(`sources[${index}].url must be a valid https:// URL`);
    }
    if (!SOURCE_MODES.includes(src.mode)) {
      errors.push(`sources[${index}].mode is invalid: ${String(src.mode)}`);
    }
    if (!SOURCE_STATUSES.includes(src.status)) {
      errors.push(`sources[${index}].status is invalid: ${String(src.status)}`);
    }
  });

  return { valid: errors.length === 0, errors };
}

/**
 * Runtime contract assertion verifying an object implements all 7 ArticleRepository methods.
 *
 * @param {unknown} repo
 * @returns {ArticleRepository}
 */
export function assertArticleRepository(repo) {
  if (!repo || typeof repo !== 'object') {
    throw new TypeError('Repository must be an object implementing ArticleRepository');
  }
  for (const method of REPOSITORY_METHODS) {
    if (typeof repo[method] !== 'function') {
      throw new TypeError(`Repository is missing required method "${method}()"`);
    }
  }
  return /** @type {ArticleRepository} */ (repo);
}

/**
 * Abstract base class defining the async ArticleRepository contract.
 */
export class ArticleRepository {
  /** @returns {Promise<Article[]>} */
  async getPublishedArticles() {
    throw new Error('Method getPublishedArticles() not implemented');
  }

  /** @returns {Promise<Article[]>} */
  async getDraftArticles() {
    throw new Error('Method getDraftArticles() not implemented');
  }

  /** @returns {Promise<Task[]>} */
  async getDefaultTasks() {
    throw new Error('Method getDefaultTasks() not implemented');
  }

  /** @returns {Promise<SourceStatusReport>} */
  async getSourceStatus() {
    throw new Error('Method getSourceStatus() not implemented');
  }

  /**
   * @param {string} _id
   * @returns {Promise<Article | null>}
   */
  async approveDraft(_id) {
    throw new Error('Method approveDraft() not implemented');
  }

  /**
   * @param {string} _id
   * @returns {Promise<boolean>}
   */
  async rejectDraft(_id) {
    throw new Error('Method rejectDraft() not implemented');
  }

  /** @returns {Promise<string>} */
  async exportPublishedJson() {
    throw new Error('Method exportPublishedJson() not implemented');
  }
}
