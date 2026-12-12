import {
  ArticleRepository,
  LEGAL_STATUS_MAP,
  sanitizeHttpsUrl,
  validateArticle,
} from './articleRepository.js';

const NOT_CONFIGURED_MESSAGE =
  'SupabaseRepository is een P2-stub en niet actief in Pilot v1.0 (not configured). Gebruik StaticJsonRepository.';

/**
 * Maps a snake_case `public.articles` row from PostgreSQL/PostgREST
 * to the canonical camelCase `Article` contract.
 *
 * @param {Record<string, any>} row
 * @returns {import('./articleRepository.js').Article}
 */
export function mapDbRowToArticle(row) {
  const legalStatusCode = String(row.legal_status_code || '');
  return {
    id: String(row.id || ''),
    sourceId: String(row.source_id || ''),
    title: String(row.title || ''),
    publishedAt: row.published_at ?? null,
    effectiveDate: row.effective_date ?? null,
    effectiveLabel: String(row.effective_label || ''),
    legalStatusCode: /** @type {any} */ (legalStatusCode),
    legalStatus: String(row.legal_status || LEGAL_STATUS_MAP[legalStatusCode] || ''),
    category: /** @type {any} */ (String(row.category || '')),
    targets: Array.isArray(row.targets) ? row.targets : [],
    isMajorChange: Boolean(row.is_major_change),
    readingTimeMinutes: Number.isInteger(row.reading_time_minutes)
      ? row.reading_time_minutes
      : 1,
    whatChanged: String(row.what_changed || ''),
    summary: String(row.summary || ''),
    action: String(row.action || ''),
    sourceName: String(row.source_name || ''),
    sourceDomain: String(row.source_domain || ''),
    sourceUrl: String(row.source_url || ''),
    sourceCheckedAt: String(row.source_checked_at || ''),
    editorialStatus: /** @type {any} */ (String(row.editorial_status || 'concept')),
  };
}

/**
 * P2 Supabase PostgREST repository adapter.
 *
 * Security & cost guarantees:
 * - Zero hardcoded API keys, JWT tokens, or live project URLs.
 * - Zero network requests or paid API calls unless explicitly configured with `supabaseUrl` and `anonKey`.
 * - Editor mutations (`approveDraft`, `rejectDraft`) require an authenticated editor JWT (`authToken`)
 *   enforced by PostgreSQL Row Level Security (RLS) in `supabase/schema.sql`.
 */
export class SupabaseRepository extends ArticleRepository {
  /**
   * @param {Object} [options]
   * @param {string | null} [options.supabaseUrl=null]
   * @param {string | null} [options.anonKey=null]
   * @param {string | null} [options.authToken=null]
   * @param {typeof fetch | null} [options.fetchImpl=null]
   */
  constructor({ supabaseUrl = null, anonKey = null, authToken = null, fetchImpl = null } = {}) {
    super();
    const safeUrl = sanitizeHttpsUrl(supabaseUrl);
    const trimmedKey = typeof anonKey === 'string' ? anonKey.trim() : '';
    this._baseUrl = safeUrl ? safeUrl.replace(/\/+$/, '') : null;
    this._anonKey = trimmedKey || null;
    this._authToken = typeof authToken === 'string' && authToken.trim() ? authToken.trim() : null;
    this._fetch = fetchImpl || (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);
    this._configured = Boolean(this._baseUrl && this._anonKey);
  }

  /** @returns {boolean} */
  isConfigured() {
    return this._configured;
  }

  /**
   * Updates the authenticated editor JWT (never stored in Git or hardcoded).
   * @param {string | null} token
   */
  setAuthToken(token) {
    this._authToken = typeof token === 'string' && token.trim() ? token.trim() : null;
  }

  _assertConfigured(methodName) {
    if (!this._configured) {
      throw new Error(`${NOT_CONFIGURED_MESSAGE} (Methode: ${methodName})`);
    }
    if (!this._fetch) {
      throw new Error(`Geen fetch-implementatie beschikbaar voor SupabaseRepository (${methodName})`);
    }
  }

  _assertEditorAuth(methodName) {
    if (!this._authToken) {
      throw new Error(`Redactie-authenticatie vereist voor ${methodName}(). Log eerst in als redacteur.`);
    }
  }

  /**
   * @param {string} path
   * @param {RequestInit} [init]
   */
  async _request(path, init = {}) {
    const headers = new Headers(init.headers || {});
    headers.set('apikey', /** @type {string} */ (this._anonKey));
    headers.set('Authorization', `Bearer ${this._authToken || this._anonKey}`);
    headers.set('Accept', 'application/json');
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const response = await /** @type {typeof fetch} */ (this._fetch)(`${this._baseUrl}/rest/v1/${path}`, {
      ...init,
      headers,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Supabase REST fout (HTTP ${response.status})${detail ? `: ${detail.slice(0, 200)}` : ''}`);
    }

    if (response.status === 204) return null;
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }

  async getPublishedArticles() {
    this._assertConfigured('getPublishedArticles');
    const rows = await this._request(
      'articles?editorial_status=eq.published&order=published_at.desc.nullslast,id.asc'
    );
    const articles = (Array.isArray(rows) ? rows : []).map(mapDbRowToArticle);
    return articles.filter((a) => validateArticle(a).valid);
  }

  async getDraftArticles() {
    this._assertConfigured('getDraftArticles');
    this._assertEditorAuth('getDraftArticles');
    const rows = await this._request(
      'articles?editorial_status=eq.concept&order=published_at.desc.nullslast,id.asc'
    );
    const articles = (Array.isArray(rows) ? rows : []).map(mapDbRowToArticle);
    return articles.filter((a) => validateArticle(a).valid);
  }

  async getDefaultTasks() {
    this._assertConfigured('getDefaultTasks');
    const articles = await this.getPublishedArticles();
    return articles.map((article) => ({
      id: `task-${article.id}`,
      articleId: article.id,
      title: article.action,
      targets: article.targets,
    }));
  }

  async getSourceStatus() {
    this._assertConfigured('getSourceStatus');
    const rows = await this._request(
      'sources?select=*,source_fetch_logs(status,checked_at,http_status,items_fetched,items_queued_as_concept,error_message)&order=tier.asc,name.asc'
    );
    const sources = (Array.isArray(rows) ? rows : []).map((row) => {
      const logs = Array.isArray(row.source_fetch_logs) ? [...row.source_fetch_logs] : [];
      logs.sort((a, b) => String(b.checked_at || '').localeCompare(String(a.checked_at || '')));
      const latest = logs[0] || null;
      return {
        sourceId: String(row.id || ''),
        name: String(row.name || ''),
        domain: String(row.domain || ''),
        url: String(row.homepage_url || ''),
        mode: row.mode === 'manual_only' ? 'manual_only' : 'automated',
        status: latest?.status || (row.mode === 'manual_only' ? 'manual_only' : 'degraded'),
        lastCheckedAt: latest?.checked_at ?? null,
        httpStatus: latest?.http_status ?? null,
        itemsFetched: latest?.items_fetched ?? 0,
        itemsQueuedAsConcept: latest?.items_queued_as_concept ?? 0,
        errorMessage: latest?.error_message ?? null,
      };
    });

    const latestTimestamp =
      sources
        .map((s) => s.lastCheckedAt)
        .filter(Boolean)
        .sort()
        .pop() || null;

    return {
      generatedAt: latestTimestamp,
      sources,
    };
  }

  /**
   * @param {string} id
   * @param {string} [reviewNotes]
   */
  async approveDraft(id, reviewNotes = 'Goedgekeurd via Redactie') {
    this._assertConfigured('approveDraft');
    this._assertEditorAuth('approveDraft');
    const encodedId = encodeURIComponent(String(id || ''));
    const updated = await this._request(`articles?id=eq.${encodedId}&editorial_status=eq.concept`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ editorial_status: 'published' }),
    });
    if (!Array.isArray(updated) || updated.length === 0) return null;

    await this._request('editorial_reviews', {
      method: 'POST',
      body: JSON.stringify({
        article_id: updated[0].id,
        previous_status: 'concept',
        new_status: 'published',
        reviewer_role: 'editor',
        review_notes: reviewNotes,
      }),
    });

    return mapDbRowToArticle(updated[0]);
  }

  /**
   * @param {string} id
   * @param {string} [reviewNotes]
   */
  async rejectDraft(id, reviewNotes = 'Afgewezen via Redactie') {
    this._assertConfigured('rejectDraft');
    this._assertEditorAuth('rejectDraft');
    const encodedId = encodeURIComponent(String(id || ''));
    const updated = await this._request(`articles?id=eq.${encodedId}&editorial_status=eq.concept`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ editorial_status: 'rejected' }),
    });
    if (!Array.isArray(updated) || updated.length === 0) return false;

    await this._request('editorial_reviews', {
      method: 'POST',
      body: JSON.stringify({
        article_id: updated[0].id,
        previous_status: 'concept',
        new_status: 'rejected',
        reviewer_role: 'editor',
        review_notes: reviewNotes,
      }),
    });

    return true;
  }

  async exportPublishedJson() {
    this._assertConfigured('exportPublishedJson');
    const articles = await this.getPublishedArticles();
    return JSON.stringify(articles, null, 2);
  }
}
