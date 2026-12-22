import {
  ArticleRepository,
  STORAGE_KEYS,
  sanitizeHttpsUrl,
  validateArticle,
  validateSourceStatusReport,
  validateTask,
} from './articleRepository.js';

const DEFAULT_STATUS_ERROR =
  'Bronstatus kon niet worden geladen. Controleer data/source-status.json.';

/**
 * Pilot v1.0 static JSON repository with resilient localStorage editorial overlay.
 * Works identically in browser ES2022 modules and Node.js 22 unit tests.
 */
export class StaticJsonRepository extends ArticleRepository {
  /**
   * @param {Object} [options]
   * @param {string} [options.basePath='./data']
   * @param {typeof fetch | null} [options.fetchImpl]
   * @param {Storage | null} [options.storage]
   * @param {string} [options.overlayKey]
   */
  constructor({
    basePath = './data',
    fetchImpl = typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null,
    storage = typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null,
    overlayKey = STORAGE_KEYS.editorialOverlay,
  } = {}) {
    super();
    this._basePath = String(basePath).replace(/\/+$/, '');
    this._fetchImpl = fetchImpl;
    this._storage = storage;
    this._overlayKey = overlayKey;
    /** @type {{ approved: import('./articleRepository.js').Article[], rejectedIds: string[] }} */
    this._memoryOverlay = { approved: [], rejectedIds: [] };
    this._storageWriteFailed = false;
    this._lastDrafts = null;
  }

  /**
   * Returns a safe deep copy of the in-memory editorial overlay.
   */
  _cloneMemoryOverlay() {
    return {
      approved: this._memoryOverlay.approved.map((item) => ({ ...item, targets: [...item.targets] })),
      rejectedIds: [...this._memoryOverlay.rejectedIds],
    };
  }

  /**
   * Reads the editorial overlay safely, falling back to in-memory state if
   * localStorage is unavailable, previously failed a write, throws, or contains corrupt JSON.
   */
  _readOverlay() {
    if (!this._storage || this._storageWriteFailed) {
      return this._cloneMemoryOverlay();
    }

    let raw = null;
    try {
      raw = this._storage.getItem(this._overlayKey);
    } catch {
      return this._cloneMemoryOverlay();
    }

    if (!raw) {
      return { approved: [], rejectedIds: [] };
    }

    try {
      const parsed = JSON.parse(raw);
      const rawApproved = Array.isArray(parsed?.approved) ? parsed.approved : [];
      const approved = rawApproved
        .filter((item) => validateArticle(item).valid && item.editorialStatus === 'published')
        .map((item) => ({
          ...item,
          targets: [...item.targets],
          sourceUrl: sanitizeHttpsUrl(item.sourceUrl),
        }))
        .filter((item) => item.sourceUrl !== null);

      const rejectedIds = Array.isArray(parsed?.rejectedIds)
        ? parsed.rejectedIds.filter((id) => typeof id === 'string' && id.trim().length > 0)
        : [];

      const sanitized = { approved, rejectedIds };
      this._memoryOverlay = {
        approved: approved.map((item) => ({ ...item, targets: [...item.targets] })),
        rejectedIds: [...rejectedIds],
      };
      return sanitized;
    } catch {
      return { approved: [], rejectedIds: [] };
    }
  }

  /**
   * Persists overlay in memory first, then attempts localStorage write inside try/catch.
   *
   * @param {{ approved: import('./articleRepository.js').Article[], rejectedIds: string[] }} overlay
   */
  _writeOverlay(overlay) {
    this._memoryOverlay = {
      approved: overlay.approved.map((item) => ({ ...item, targets: [...item.targets] })),
      rejectedIds: [...overlay.rejectedIds],
    };

    if (!this._storage) return;
    try {
      this._storage.setItem(this._overlayKey, JSON.stringify(this._memoryOverlay));
      this._storageWriteFailed = false;
    } catch {
      this._storageWriteFailed = true;
      // Swallow QuotaExceededError / SecurityError; in-memory overlay remains active.
    }
  }

  /**
   * Fetches and parses a JSON file relative to `basePath`.
   *
   * @param {string} filename
   * @param {{ optional?: boolean }} [options]
   */
  async _fetchJson(filename, { optional = false } = {}) {
    if (typeof this._fetchImpl !== 'function') {
      throw new Error('Geen fetch-implementatie beschikbaar voor StaticJsonRepository.');
    }

    const response = await this._fetchImpl(`${this._basePath}/${filename}`);
    if (!response.ok) {
      if (optional && response.status === 404) {
        return null;
      }
      throw new Error(`HTTP ${response.status} bij ophalen van ${filename}`);
    }

    return response.json();
  }

  /**
   * Sanitizes and normalizes an Article that has already passed `validateArticle`.
   *
   * @param {import('./articleRepository.js').Article} item
   */
  _normalizeArticle(item) {
    return {
      ...item,
      targets: [...item.targets],
      sourceUrl: sanitizeHttpsUrl(item.sourceUrl),
    };
  }

  /** @returns {Promise<import('./articleRepository.js').Article[]>} */
  async getPublishedArticles() {
    const raw = await this._fetchJson('published-articles.json');
    const baseList = Array.isArray(raw) ? raw : [];

    /** @type {Map<string, import('./articleRepository.js').Article>} */
    const byId = new Map();

    for (const item of baseList) {
      if (validateArticle(item).valid && item.editorialStatus === 'published') {
        const normalized = this._normalizeArticle(item);
        if (normalized.sourceUrl !== null) {
          byId.set(normalized.id, normalized);
        }
      }
    }

    const overlay = this._readOverlay();
    for (const approvedItem of overlay.approved) {
      if (!byId.has(approvedItem.id)) {
        byId.set(approvedItem.id, approvedItem);
      }
    }

    return Array.from(byId.values());
  }

  /** @returns {Promise<import('./articleRepository.js').Article[]>} */
  async getDraftArticles() {
    const raw = await this._fetchJson('draft-queue.json', { optional: true });
    if (!Array.isArray(raw)) return [];

    const overlay = this._readOverlay();
    const excludedIds = new Set([
      ...overlay.approved.map((item) => item.id),
      ...overlay.rejectedIds,
    ]);

    const drafts = [];
    for (const item of raw) {
      if (
        validateArticle(item).valid &&
        item.editorialStatus === 'concept' &&
        !excludedIds.has(item.id)
      ) {
        const normalized = this._normalizeArticle(item);
        if (normalized.sourceUrl !== null) {
          drafts.push(normalized);
        }
      }
    }

    this._lastDrafts = drafts;
    return drafts;
  }

  /** @returns {Promise<import('./articleRepository.js').Task[]>} */
  async getDefaultTasks() {
    const raw = await this._fetchJson('default-tasks.json');
    if (!Array.isArray(raw)) return [];

    return raw
      .filter((item) => validateTask(item).valid)
      .map((item) => ({
        ...item,
        targets: [...item.targets],
      }));
  }

  /** @returns {Promise<import('./articleRepository.js').SourceStatusReport>} */
  async getSourceStatus() {
    try {
      const raw = await this._fetchJson('source-status.json', { optional: true });
      if (!raw || !validateSourceStatusReport(raw).valid) {
        return {
          generatedAt: null,
          sources: [],
          error: DEFAULT_STATUS_ERROR,
        };
      }

      return {
        ...raw,
        sources: raw.sources.map((src) => ({
          ...src,
          url: sanitizeHttpsUrl(src.url),
        })),
      };
    } catch {
      return {
        generatedAt: null,
        sources: [],
        error: DEFAULT_STATUS_ERROR,
      };
    }
  }

  /**
   * Promotes a `concept` draft to `published` in the local editorial overlay.
   *
   * @param {string} id
   * @returns {Promise<import('./articleRepository.js').Article | null>}
   */
  async approveDraft(id) {
    if (typeof id !== 'string' || !id.trim()) return null;

    const drafts = Array.isArray(this._lastDrafts)
      ? this._lastDrafts
      : await this.getDraftArticles();
    const draft = drafts.find((item) => item.id === id);
    if (!draft) return null;

    const approvedArticle = {
      ...draft,
      targets: [...draft.targets],
      editorialStatus: 'published',
    };

    if (!validateArticle(approvedArticle).valid) {
      return null;
    }

    const overlay = this._readOverlay();
    const nextApproved = overlay.approved.filter((item) => item.id !== id);
    nextApproved.push(approvedArticle);

    const nextRejected = overlay.rejectedIds.filter((rejId) => rejId !== id);
    this._writeOverlay({ approved: nextApproved, rejectedIds: nextRejected });
    this._lastDrafts = drafts.filter((item) => item.id !== id);

    return approvedArticle;
  }

  /**
   * Marks a `concept` draft as rejected in the local editorial overlay.
   *
   * @param {string} id
   * @returns {Promise<boolean>}
   */
  async rejectDraft(id) {
    if (typeof id !== 'string' || !id.trim()) return false;

    const drafts = Array.isArray(this._lastDrafts)
      ? this._lastDrafts
      : await this.getDraftArticles();
    const exists = drafts.some((item) => item.id === id);
    if (!exists) return false;

    const overlay = this._readOverlay();
    const nextApproved = overlay.approved.filter((item) => item.id !== id);
    const nextRejected = overlay.rejectedIds.includes(id)
      ? overlay.rejectedIds
      : [...overlay.rejectedIds, id];

    this._writeOverlay({ approved: nextApproved, rejectedIds: nextRejected });
    this._lastDrafts = drafts.filter((item) => item.id !== id);
    return true;
  }

  /**
   * Exports the merged list of published articles as formatted JSON for static Git/Netlify workflow.
   *
   * @returns {Promise<string>}
   */
  async exportPublishedJson() {
    const published = await this.getPublishedArticles();
    return `${JSON.stringify(published, null, 2)}\n`;
  }
}
