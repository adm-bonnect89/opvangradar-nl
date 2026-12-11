import { ArticleRepository } from './articleRepository.js';

const NOT_CONFIGURED_MESSAGE =
  'SupabaseRepository is een P2-stub en niet actief in Pilot v1.0 (not configured). Gebruik StaticJsonRepository.';

/**
 * P2-ready Supabase repository adapter stub.
 *
 * Security & cost guarantees:
 * - Zero hardcoded API keys, JWT tokens, or live Supabase project URLs.
 * - Zero network requests or paid API calls in Pilot v1.0.
 * - Maps 1-to-1 to `supabase/schema.sql` for future P2 activation:
 *   - getPublishedArticles() -> SELECT * FROM public.articles WHERE editorial_status = 'published'
 *   - getDraftArticles()     -> SELECT * FROM public.articles WHERE editorial_status = 'concept'
 *   - getDefaultTasks()      -> SELECT * FROM public.action_templates WHERE is_active = true
 *   - getSourceStatus()      -> SELECT * FROM public.sources JOIN latest public.source_fetch_logs
 *   - approveDraft(id)       -> UPDATE public.articles SET editorial_status = 'published' + INSERT public.editorial_reviews
 *   - rejectDraft(id)        -> UPDATE public.articles SET editorial_status = 'rejected' + INSERT public.editorial_reviews
 *   - exportPublishedJson()  -> JSON.stringify(await getPublishedArticles(), null, 2)
 */
export class SupabaseRepository extends ArticleRepository {
  /**
   * @param {Object} [options]
   * @param {string | null} [options.supabaseUrl=null]
   * @param {string | null} [options.anonKey=null]
   */
  constructor({ supabaseUrl = null, anonKey = null } = {}) {
    super();
    this._configured = Boolean(supabaseUrl && anonKey);
  }

  /** @returns {boolean} */
  isConfigured() {
    return this._configured;
  }

  _throwNotConfigured(methodName) {
    throw new Error(`${NOT_CONFIGURED_MESSAGE} (Methode: ${methodName})`);
  }

  async getPublishedArticles() {
    this._throwNotConfigured('getPublishedArticles');
  }

  async getDraftArticles() {
    this._throwNotConfigured('getDraftArticles');
  }

  async getDefaultTasks() {
    this._throwNotConfigured('getDefaultTasks');
  }

  async getSourceStatus() {
    this._throwNotConfigured('getSourceStatus');
  }

  async approveDraft(_id) {
    this._throwNotConfigured('approveDraft');
  }

  async rejectDraft(_id) {
    this._throwNotConfigured('rejectDraft');
  }

  async exportPublishedJson() {
    this._throwNotConfigured('exportPublishedJson');
  }
}
