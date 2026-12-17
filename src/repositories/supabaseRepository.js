import {
  ArticleRepository,
  sanitizeHttpsUrl,
  validateArticle,
  validateSourceStatusReport,
  validateTask,
} from './articleRepository.js';

const NOT_CONFIGURED_MESSAGE =
  'SupabaseRepository is een P2-stub en niet actief in Pilot v1.0 (not configured). Gebruik StaticJsonRepository.';

/**
 * Maps a snake_case `public.articles` row from Supabase/PostgREST to the canonical `Article` contract.
 *
 * @param {Record<string, any>} row
 */
function mapArticleRow(row) {
  return {
    id: row.id,
    sourceId: row.source_id,
    title: row.title,
    publishedAt: row.published_at ?? null,
    effectiveDate: row.effective_date ?? null,
    effectiveLabel: row.effective_label,
    legalStatus: row.legal_status,
    legalStatusCode: row.legal_status_code,
    category: row.category,
    targets: Array.isArray(row.targets) ? [...row.targets] : [],
    isMajorChange: Boolean(row.is_major_change),
    readingTimeMinutes: Number.isInteger(row.reading_time_minutes) ? row.reading_time_minutes : 1,
    whatChanged: row.what_changed,
    summary: row.summary,
    action: row.action,
    sourceName: row.source_name,
    sourceDomain: row.source_domain,
    sourceUrl: sanitizeHttpsUrl(row.source_url),
    sourceCheckedAt: row.source_checked_at,
    editorialStatus: row.editorial_status,
  };
}

/**
 * P2 Supabase PostgREST repository adapter (zero runtime dependencies, zero hardcoded secrets).
 *
 * - When `supabaseUrl` or `anonKey` is absent, `isConfigured()` is `false` and every method
 *   throws a descriptive `not configured` error (safe Pilot v1.0 behavior).
 * - When configured in P2, queries `supabase/schema.sql` tables via PostgREST `/rest/v1/*`.
 */
export class SupabaseRepository extends ArticleRepository {
  /**
   * @param {Object} [options]
   * @param {string | null} [options.supabaseUrl=null]
   * @param {string | null} [options.anonKey=null]
   * @param {string | null} [options.accessToken=null] Optional authenticated editor JWT for RLS writes
   * @param {typeof fetch | null} [options.fetchImpl]
   */
  constructor({
    supabaseUrl = null,
    anonKey = null,
    accessToken = null,
    fetchImpl = typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null,
  } = {}) {
    super();
    const safeUrl = sanitizeHttpsUrl(supabaseUrl);
    this._supabaseUrl = safeUrl ? safeUrl.replace(/\/+$/, '') : null;
    this._anonKey = typeof anonKey === 'string' && anonKey.trim() ? anonKey.trim() : null;
    this._accessToken =
      typeof accessToken === 'string' && accessToken.trim() ? accessToken.trim() : null;
    this._fetchImpl = fetchImpl;
    this._configured = Boolean(this._supabaseUrl && this._anonKey);
  }

  /** @returns {boolean} */
  isConfigured() {
    return this._configured;
  }

  _assertConfigured(methodName) {
    if (!this._configured) {
      throw new Error(`${NOT_CONFIGURED_MESSAGE} (Methode: ${methodName})`);
    }
    if (typeof this._fetchImpl !== 'function') {
      throw new Error(`Geen fetch-implementatie beschikbaar voor SupabaseRepository (${methodName}).`);
    }
  }

  async _request(path, { method = 'GET', body = null, prefer = null } = {}) {
    const headers = {
      apikey: this._anonKey,
      Authorization: `Bearer ${this._accessToken || this._anonKey}`,
      Accept: 'application/json',
    };
    if (body !== null) {
      headers['Content-Type'] = 'application/json';
    }
    if (prefer) {
      headers.Prefer = prefer;
    }

    const response = await this._fetchImpl(`${this._supabaseUrl}/rest/v1/${path}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      throw new Error(`Supabase HTTP ${response.status} bij ${method} ${path}`);
    }

    if (response.status === 204) return null;
    return response.json();
  }

  async getPublishedArticles() {
    this._assertConfigured('getPublishedArticles');
    const rows = await this._request(
      'articles?editorial_status=eq.published&order=published_at.desc.nullslast'
    );
    if (!Array.isArray(rows)) return [];
    return rows
      .map(mapArticleRow)
      .filter((item) => item.sourceUrl !== null && validateArticle(item).valid);
  }

  async getDraftArticles() {
    this._assertConfigured('getDraftArticles');
    const rows = await this._request(
      'articles?editorial_status=eq.concept&order=published_at.desc.nullslast'
    );
    if (!Array.isArray(rows)) return [];
    return rows
      .map(mapArticleRow)
      .filter((item) => item.sourceUrl !== null && validateArticle(item).valid);
  }

  async getDefaultTasks() {
    this._assertConfigured('getDefaultTasks');
    const rows = await this._request('action_templates?is_active=eq.true');
    if (!Array.isArray(rows)) return [];
    return rows
      .map((row) => ({
        id: row.id,
        articleId: row.article_id || row.id,
        title: row.template_text,
        targets: Array.isArray(row.targets) ? [...row.targets] : [],
      }))
      .filter((task) => validateTask(task).valid);
  }

  async getSourceStatus() {
    this._assertConfigured('getSourceStatus');
    const [sourcesRows, logRows] = await Promise.all([
      this._request('sources?enabled=eq.true&order=tier.asc'),
      this._request('source_fetch_logs?order=checked_at.desc&limit=50'),
    ]);

    const latestBySource = new Map();
    if (Array.isArray(logRows)) {
      for (const log of logRows) {
        if (log?.source_id && !latestBySource.has(log.source_id)) {
          latestBySource.set(log.source_id, log);
        }
      }
    }

    const sources = (Array.isArray(sourcesRows) ? sourcesRows : []).map((src) => {
      const latest = latestBySource.get(src.id);
      return {
        sourceId: src.id,
        name: src.name,
        domain: src.domain,
        url: sanitizeHttpsUrl(src.homepage_url),
        mode: src.mode,
        status: latest?.status || (src.mode === 'manual_only' ? 'manual_only' : 'error'),
        lastCheckedAt: latest?.checked_at || src.updated_at || new Date().toISOString(),
        httpStatus: latest?.http_status ?? null,
        itemsFetched: latest?.items_fetched ?? 0,
        itemsQueuedAsConcept: latest?.items_queued_as_concept ?? 0,
        errorMessage: latest?.error_message ?? null,
      };
    });

    const report = {
      generatedAt:
        Array.isArray(logRows) && logRows[0]?.checked_at ? logRows[0].checked_at : null,
      sources,
    };

    if (!validateSourceStatusReport(report).valid) {
      return {
        generatedAt: null,
        sources: [],
        error: 'Bronstatus uit Supabase kon niet worden gevalideerd.',
      };
    }

    return report;
  }

  async _reviewDraft(id, newStatus) {
    if (typeof id !== 'string' || !id.trim()) return null;
    const encodedId = encodeURIComponent(id.trim());
    const updated = await this._request(
      `articles?id=eq.${encodedId}&editorial_status=eq.concept`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: { editorial_status: newStatus },
      }
    );

    if (!Array.isArray(updated) || updated.length === 0) return null;

    await this._request('editorial_reviews', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        article_id: id.trim(),
        previous_status: 'concept',
        new_status: newStatus,
        reviewer_role: 'editor',
      },
    });

    return mapArticleRow(updated[0]);
  }

  async approveDraft(id) {
    this._assertConfigured('approveDraft');
    return this._reviewDraft(id, 'published');
  }

  async rejectDraft(id) {
    this._assertConfigured('rejectDraft');
    const updated = await this._reviewDraft(id, 'rejected');
    return Boolean(updated);
  }

  async exportPublishedJson() {
    this._assertConfigured('exportPublishedJson');
    const published = await this.getPublishedArticles();
    return `${JSON.stringify(published, null, 2)}\n`;
  }
}
