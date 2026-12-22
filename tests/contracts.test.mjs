import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  ArticleRepository,
  CATEGORIES,
  EDITORIAL_STATUSES,
  LEGAL_STATUS_CODES,
  LEGAL_STATUS_MAP,
  SOURCE_MODES,
  SOURCE_STATUSES,
  STORAGE_KEYS,
  TARGETS,
  assertArticleRepository,
  sanitizeHttpsUrl,
  validateArticle,
  validateSourceStatusReport,
  validateTask,
} from '../src/repositories/articleRepository.js';
import { StaticJsonRepository } from '../src/repositories/staticJsonRepository.js';
import { SupabaseRepository } from '../src/repositories/supabaseRepository.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
}

function createThrowingStorage() {
  return {
    getItem() {
      throw new Error('QuotaExceededError / SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError / SecurityError');
    },
    removeItem() {
      throw new Error('SecurityError');
    },
  };
}

function createFileFetch(dataDir, overrides = {}) {
  return async (url) => {
    const filename = path.basename(String(url));
    if (Object.prototype.hasOwnProperty.call(overrides, filename)) {
      const override = overrides[filename];
      if (override instanceof Error) throw override;
      if (override === null) {
        return { ok: false, status: 404, async json() { return null; } };
      }
      return {
        ok: true,
        status: 200,
        async json() {
          return structuredClone(override);
        },
      };
    }

    try {
      const content = await readFile(path.join(dataDir, filename), 'utf8');
      return {
        ok: true,
        status: 200,
        async json() {
          return JSON.parse(content);
        },
      };
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        return { ok: false, status: 404, async json() { return null; } };
      }
      throw err;
    }
  };
}

function makeSampleDraft(overrides = {}) {
  return {
    id: 'concept-test-1',
    sourceId: 'tweedekamer:2026Z99999',
    title: 'Conceptbericht: motie over kinderopvangtoeslag',
    publishedAt: '2026-12-10',
    effectiveDate: null,
    effectiveLabel: 'Nog niet bekend',
    legalStatus: 'Wetsvoorstel',
    legalStatusCode: 'bill',
    category: 'Wetgeving',
    targets: ['BSO', 'KDV'],
    isMajorChange: false,
    readingTimeMinutes: 1,
    whatChanged: 'Tweede Kamer behandelt een motie over de bekostiging van kinderopvang.',
    summary: 'Samenvatting van het conceptbericht voor redactionele beoordeling.',
    action: 'Volg de verdere behandeling in de Tweede Kamer.',
    sourceName: 'Tweede Kamer',
    sourceDomain: 'tweedekamer.nl',
    sourceUrl: 'https://www.tweedekamer.nl/kamerstukken/moties',
    sourceCheckedAt: '2026-12-11',
    editorialStatus: 'concept',
    ...overrides,
  };
}

describe('Restore Point & Fallback Preservation', () => {
  it('fallback/index.html matches original index.html byte-for-byte with expected SHA-256', async () => {
    const [originalBuf, fallbackBuf] = await Promise.all([
      readFile(path.join(ROOT_DIR, 'index.html')),
      readFile(path.join(ROOT_DIR, 'fallback', 'index.html')),
    ]);

    assert.equal(fallbackBuf.length, 21012);
    assert.equal(originalBuf.length, 21012);
    assert.equal(Buffer.compare(originalBuf, fallbackBuf), 0);
    assert.equal(
      sha256(fallbackBuf),
      'dd3659005a11e7d45d982c2e4c00c885c4d1a900c2978f011156743c24b1a538'
    );
  });

  it('git history contains baseline restore point commit & tag with index.html and README.txt', () => {
    const tagCommit = execFileSync('git', ['rev-list', '-n', '1', 'pilot-v0.1-baseline'], {
      cwd: ROOT_DIR,
      encoding: 'utf8',
    }).trim();
    assert.ok(tagCommit.length >= 7, 'pilot-v0.1-baseline tag must exist');

    const filesInBaseline = execFileSync(
      'git',
      ['diff-tree', '--no-commit-id', '--name-only', '-r', '--root', tagCommit],
      { cwd: ROOT_DIR, encoding: 'utf8' }
    )
      .trim()
      .split('\n')
      .sort();

    assert.deepEqual(filesInBaseline, ['README.txt', 'index.html']);
  });
});

describe('Unified Article & Task Data Contracts', () => {
  it('data/published-articles.json contains all 7 migrated Pilot 0.1 articles plus verified published articles matching schema', async () => {
    const raw = await readFile(path.join(ROOT_DIR, 'data', 'published-articles.json'), 'utf8');
    const articles = JSON.parse(raw);

    assert.ok(Array.isArray(articles));
    assert.ok(articles.length >= 7);

    const expectedIds = ['toeslag', 'financiering', 'inspectie', 'gastouder', 'taal', 'bkr', 'prk'];
    const byId = Object.fromEntries(articles.map((a) => [a.id, a]));
    for (const id of expectedIds) {
      assert.ok(byId[id], `Missing baseline article: ${id}`);
    }

    const sourceIds = new Set();
    for (const article of articles) {
      const result = validateArticle(article);
      assert.equal(result.valid, true, `Article ${article.id} errors: ${result.errors.join('; ')}`);
      assert.equal(article.editorialStatus, 'published');
      assert.match(String(article.sourceCheckedAt || ''), /^\d{4}-\d{2}-\d{2}$/, `Invalid sourceCheckedAt for ${article.id}`);
      assert.ok(sanitizeHttpsUrl(article.sourceUrl), `Invalid URL for ${article.id}`);
      assert.equal(sourceIds.has(article.sourceId), false, `Duplicate sourceId: ${article.sourceId}`);
      sourceIds.add(article.sourceId);
    }

    assert.equal(byId.gastouder.publishedAt, null);
    assert.equal(byId.taal.publishedAt, null);
    assert.equal(byId.prk.publishedAt, null);
    assert.equal(byId.prk.effectiveDate, null);
  });

  it('data/default-tasks.json contains all 7 linked tasks a-g matching published articles', async () => {
    const [articlesRaw, tasksRaw] = await Promise.all([
      readFile(path.join(ROOT_DIR, 'data', 'published-articles.json'), 'utf8'),
      readFile(path.join(ROOT_DIR, 'data', 'default-tasks.json'), 'utf8'),
    ]);

    const articles = JSON.parse(articlesRaw);
    const tasks = JSON.parse(tasksRaw);
    const articlesById = new Map(articles.map((a) => [a.id, a]));

    assert.ok(Array.isArray(tasks));
    assert.ok(tasks.length >= 7);
    const taskIds = new Set(tasks.map((t) => t.id));
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) {
      assert.ok(taskIds.has(id), `Missing baseline task ${id}`);
    }

    for (const task of tasks) {
      const result = validateTask(task);
      assert.equal(result.valid, true, `Task ${task.id} errors: ${result.errors.join('; ')}`);
      assert.ok(articlesById.has(task.articleId), `Task ${task.id} references unknown articleId`);
      assert.deepEqual(task.targets, articlesById.get(task.articleId).targets);
    }
  });
});

describe('Config Contracts (sources.json & domain-kinderopvang.json)', () => {
  it('config/sources.json registers all 10 official Dutch sources with valid modes and HTTPS URLs', async () => {
    const raw = await readFile(path.join(ROOT_DIR, 'config', 'sources.json'), 'utf8');
    const config = JSON.parse(raw);

    assert.ok(Array.isArray(config.sources));
    assert.ok(config.sources.length >= 10);

    const expectedDomains = [
      'officielebekendmakingen.nl',
      'tweedekamer.nl',
      'raadvanstate.nl',
      'rijksoverheid.nl',
      'wetten.overheid.nl',
      'internetconsultatie.nl',
      'vng.nl',
      'ggdghor.nl',
      'toeslagen.nl',
      'duo.nl',
    ];

    const domains = config.sources.map((s) => s.domain);
    for (const domain of expectedDomains) {
      assert.ok(domains.includes(domain), `Missing official source domain: ${domain}`);
    }

    for (const src of config.sources) {
      assert.ok(SOURCE_MODES.includes(src.mode), `Invalid mode for ${src.sourceId}`);
      assert.ok(sanitizeHttpsUrl(src.homepageUrl), `Invalid homepageUrl for ${src.sourceId}`);
      assert.ok(
        LEGAL_STATUS_CODES.includes(src.defaultLegalStatusCode),
        `Invalid defaultLegalStatusCode for ${src.sourceId}`
      );
      if (src.mode === 'automated') {
        assert.ok(sanitizeHttpsUrl(src.endpoint), `Automated source ${src.sourceId} must have HTTPS endpoint`);
      } else {
        assert.equal(src.endpoint, null, `manual_only source ${src.sourceId} must have null endpoint`);
      }
      for (const sec of src.secondaryEndpoints ?? []) {
        assert.ok(sanitizeHttpsUrl(sec), `Invalid secondaryEndpoint for ${src.sourceId}`);
      }
    }

    const byId = Object.fromEntries(config.sources.map((s) => [s.sourceId, s]));
    assert.equal(byId.toeslagen.mode, 'manual_only');
    assert.equal(byId.duo.mode, 'manual_only');
    assert.equal(byId.rijksoverheid.requiresGzip, true);
    assert.equal(byId.internetconsultatie.missingPubDate, true);
  });

  it('config/domain-kinderopvang.json defines all 6 categories, 3 targets, 7 legal statuses, keywords, and action templates', async () => {
    const raw = await readFile(path.join(ROOT_DIR, 'config', 'domain-kinderopvang.json'), 'utf8');
    const domain = JSON.parse(raw);

    assert.equal(domain.domainId, 'kinderopvang-nl');
    assert.ok(Array.isArray(domain.relevance.keywords) && domain.relevance.keywords.length > 0);
    assert.ok(Array.isArray(domain.relevance.exclusions) && domain.relevance.exclusions.length > 0);

    assert.deepEqual(
      domain.categories.map((c) => c.id),
      [...CATEGORIES]
    );
    assert.deepEqual(
      domain.targets.map((t) => t.id),
      [...TARGETS]
    );
    assert.equal(domain.legalStatuses.length, 7);
    for (const ls of domain.legalStatuses) {
      assert.equal(LEGAL_STATUS_MAP[ls.code], ls.label);
    }

    assert.ok(domain.actionTemplates.default);
    for (const cat of CATEGORIES) {
      assert.ok(domain.actionTemplates.byCategory[cat], `Missing action template for category ${cat}`);
    }
  });
});

describe('URL Sanitization & Schema Validators', () => {
  it('sanitizeHttpsUrl accepts valid https URLs and rejects unsafe schemes', () => {
    assert.equal(
      sanitizeHttpsUrl('  https://www.rijksoverheid.nl/onderwerpen/kinderopvang  '),
      'https://www.rijksoverheid.nl/onderwerpen/kinderopvang'
    );

    const rejected = [
      'javascript:alert(1)',
      'JAVASCRIPT:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'http://www.rijksoverheid.nl/',
      'file:///etc/passwd',
      '',
      '   ',
      null,
      undefined,
      123,
    ];

    for (const bad of rejected) {
      assert.equal(sanitizeHttpsUrl(bad), null, `Expected null for ${String(bad)}`);
    }
  });

  it('sanitizeHttpsUrl rejects embedded credentials and ASCII control characters', () => {
    const rejected = [
      'https://user:pass@evil.test',
      'https://www.rijksoverheid.nl@evil.test/fake',
      'https://:secret@evil.test/path',
      'https://example.com/\x00evil',
      'https://example.com/a\nb',
      'https://example.com/a\r\nb',
      'https://example.com/a\tb',
      'https://example.com/a\x1fb',
      'https://example.com/a\x7fb',
    ];

    for (const bad of rejected) {
      assert.equal(sanitizeHttpsUrl(bad), null, `Expected null for ${JSON.stringify(bad)}`);
    }
  });

  it('validateArticle rejects invalid legalStatus mismatch, category, targets, URL, and editorialStatus', () => {
    const badArticle = makeSampleDraft({
      legalStatusCode: 'bill',
      legalStatus: 'Geldende regelgeving',
      category: 'Onbekend',
      targets: ['InvalidTarget'],
      sourceUrl: 'javascript:alert(1)',
      editorialStatus: 'archived',
      isMajorChange: 'yes',
      readingTimeMinutes: 0,
    });

    const result = validateArticle(badArticle);
    assert.equal(result.valid, false);
    assert.ok(result.errors.length >= 6);
  });

  it('assertArticleRepository validates implementations and rejects incomplete objects', () => {
    assert.doesNotThrow(() => assertArticleRepository(new StaticJsonRepository()));
    assert.doesNotThrow(() => assertArticleRepository(new SupabaseRepository()));
    assert.throws(() => assertArticleRepository({}), TypeError);
    assert.throws(() => assertArticleRepository(null), TypeError);
    assert.equal(EDITORIAL_STATUSES.includes('concept'), true);
    assert.equal(SOURCE_STATUSES.includes('manual_only'), true);
    assert.equal(STORAGE_KEYS.editorialOverlay, 'or_editorial_overlay');
  });
});

describe('StaticJsonRepository', () => {
  const dataDir = path.join(ROOT_DIR, 'data');

  it('loads all 7 published articles and 7 default tasks from data/', async () => {
    const repo = new StaticJsonRepository({
      basePath: './data',
      fetchImpl: createFileFetch(dataDir),
      storage: createMemoryStorage(),
    });

    const articles = await repo.getPublishedArticles();
    const tasks = await repo.getDefaultTasks();

    assert.ok(articles.length >= 7);
    assert.ok(tasks.length >= 7);
    assert.equal(articles[0].id, 'toeslag');
  });

  it('filters out articles with javascript:, data:, or http: URLs without crashing', async () => {
    const maliciousList = [
      makeSampleDraft({ id: 'ok-1', editorialStatus: 'published' }),
      makeSampleDraft({ id: 'bad-js', editorialStatus: 'published', sourceUrl: 'javascript:alert(1)' }),
      makeSampleDraft({ id: 'bad-data', editorialStatus: 'published', sourceUrl: 'data:text/html,hi' }),
      makeSampleDraft({ id: 'bad-http', editorialStatus: 'published', sourceUrl: 'http://rijksoverheid.nl' }),
    ];

    const repo = new StaticJsonRepository({
      fetchImpl: createFileFetch(dataDir, { 'published-articles.json': maliciousList }),
      storage: createMemoryStorage(),
    });

    const articles = await repo.getPublishedArticles();
    assert.deepEqual(
      articles.map((a) => a.id),
      ['ok-1']
    );
  });

  it('filters out published and draft articles with credential-embedded or control-char URLs', async () => {
    const maliciousPublished = [
      makeSampleDraft({ id: 'pub-ok', editorialStatus: 'published' }),
      makeSampleDraft({
        id: 'pub-cred',
        editorialStatus: 'published',
        sourceUrl: 'https://www.rijksoverheid.nl@evil.test/fake',
      }),
      makeSampleDraft({
        id: 'pub-ctrl',
        editorialStatus: 'published',
        sourceUrl: 'https://www.rijksoverheid.nl/a\nb',
      }),
    ];
    const maliciousDrafts = [
      makeSampleDraft({ id: 'draft-ok', editorialStatus: 'concept' }),
      makeSampleDraft({
        id: 'draft-cred',
        editorialStatus: 'concept',
        sourceUrl: 'https://user:pass@evil.test/doc',
      }),
      makeSampleDraft({
        id: 'draft-ctrl',
        editorialStatus: 'concept',
        sourceUrl: 'https://www.rijksoverheid.nl/\x00evil',
      }),
    ];

    const repo = new StaticJsonRepository({
      fetchImpl: createFileFetch(dataDir, {
        'published-articles.json': maliciousPublished,
        'draft-queue.json': maliciousDrafts,
      }),
      storage: createMemoryStorage(),
    });

    assert.deepEqual(
      (await repo.getPublishedArticles()).map((a) => a.id),
      ['pub-ok']
    );
    assert.deepEqual(
      (await repo.getDraftArticles()).map((a) => a.id),
      ['draft-ok']
    );
  });

  it('handles missing draft-queue.json (404) cleanly and supports approveDraft, rejectDraft, exportPublishedJson', async () => {
    const emptyRepo = new StaticJsonRepository({
      fetchImpl: createFileFetch(dataDir, { 'draft-queue.json': null }),
      storage: createMemoryStorage(),
    });
    assert.deepEqual(await emptyRepo.getDraftArticles(), []);

    const draft1 = makeSampleDraft({ id: 'draft-1' });
    const draft2 = makeSampleDraft({ id: 'draft-2', sourceId: 'tweedekamer:2026Z99998' });
    const storage = createMemoryStorage();

    const repo = new StaticJsonRepository({
      fetchImpl: createFileFetch(dataDir, { 'draft-queue.json': [draft1, draft2] }),
      storage,
    });

    assert.equal((await repo.getDraftArticles()).length, 2);
    assert.equal(await repo.approveDraft('does-not-exist'), null);
    assert.equal(await repo.rejectDraft('does-not-exist'), false);

    const approved = await repo.approveDraft('draft-1');
    assert.ok(approved);
    assert.equal(approved.editorialStatus, 'published');

    const rejected = await repo.rejectDraft('draft-2');
    assert.equal(rejected, true);

    const baseArticles = JSON.parse(await readFile(path.join(dataDir, 'published-articles.json'), 'utf8'));
    const baseCount = baseArticles.length;

    assert.deepEqual(await repo.getDraftArticles(), []);
    const published = await repo.getPublishedArticles();
    assert.equal(published.length, baseCount + 1);
    assert.ok(published.some((a) => a.id === 'draft-1' && a.editorialStatus === 'published'));

    const exportedJson = await repo.exportPublishedJson();
    const parsedExport = JSON.parse(exportedJson);
    assert.equal(parsedExport.length, baseCount + 1);
    assert.ok(storage.getItem(STORAGE_KEYS.editorialOverlay));
  });

  it('falls back to in-memory overlay when localStorage throws or contains corrupt JSON', async () => {
    const baseCount = JSON.parse(await readFile(path.join(dataDir, 'published-articles.json'), 'utf8')).length;
    const draft = makeSampleDraft({ id: 'draft-fallback' });
    const throwingRepo = new StaticJsonRepository({
      fetchImpl: createFileFetch(dataDir, { 'draft-queue.json': [draft] }),
      storage: createThrowingStorage(),
    });

    const approved = await throwingRepo.approveDraft('draft-fallback');
    assert.ok(approved);
    assert.equal((await throwingRepo.getDraftArticles()).length, 0);
    assert.equal((await throwingRepo.getPublishedArticles()).length, baseCount + 1);

    const corruptStorage = createMemoryStorage();
    corruptStorage.setItem(STORAGE_KEYS.editorialOverlay, '{not-valid-json');
    const corruptRepo = new StaticJsonRepository({
      fetchImpl: createFileFetch(dataDir),
      storage: corruptStorage,
    });
    assert.equal((await corruptRepo.getPublishedArticles()).length, baseCount);
  });

  it('preserves approveDraft and rejectDraft in memory when storage.setItem throws QuotaExceededError while getItem succeeds', async () => {
    const baseCount = JSON.parse(await readFile(path.join(dataDir, 'published-articles.json'), 'utf8')).length;
    const draft1 = makeSampleDraft({ id: 'quota-draft-1', sourceId: 'tk:quota-1' });
    const draft2 = makeSampleDraft({ id: 'quota-draft-2', sourceId: 'tk:quota-2' });

    const quotaStorageNull = {
      getItem() {
        return null;
      },
      setItem() {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      },
    };

    const repoNull = new StaticJsonRepository({
      fetchImpl: createFileFetch(dataDir, { 'draft-queue.json': [draft1, draft2] }),
      storage: quotaStorageNull,
    });

    const approved = await repoNull.approveDraft('quota-draft-1');
    assert.ok(approved);
    assert.equal(approved.editorialStatus, 'published');

    const rejected = await repoNull.rejectDraft('quota-draft-2');
    assert.equal(rejected, true);

    const publishedAfter = await repoNull.getPublishedArticles();
    const draftsAfter = await repoNull.getDraftArticles();
    assert.equal(publishedAfter.length, baseCount + 1);
    assert.ok(publishedAfter.some((a) => a.id === 'quota-draft-1' && a.editorialStatus === 'published'));
    assert.deepEqual(draftsAfter, []);

    const quotaStorageStale = {
      getItem() {
        return JSON.stringify({ approved: [], rejectedIds: [] });
      },
      setItem() {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      },
    };

    const repoStale = new StaticJsonRepository({
      fetchImpl: createFileFetch(dataDir, { 'draft-queue.json': [draft1, draft2] }),
      storage: quotaStorageStale,
    });

    assert.ok(await repoStale.approveDraft('quota-draft-1'));
    assert.equal(await repoStale.rejectDraft('quota-draft-2'), true);
    assert.equal((await repoStale.getPublishedArticles()).length, baseCount + 1);
    assert.deepEqual(await repoStale.getDraftArticles(), []);
  });

  it('returns valid SourceStatusReport when present and honest error fallback when missing or unreachable', async () => {
    const validStatus = {
      generatedAt: '2026-12-11T14:30:00Z',
      sources: [
        {
          sourceId: 'tweedekamer',
          name: 'Tweede Kamer (OData API)',
          domain: 'tweedekamer.nl',
          url: 'https://www.tweedekamer.nl/',
          mode: 'automated',
          status: 'ok',
          lastCheckedAt: '2026-12-11T14:30:00Z',
          httpStatus: 200,
          itemsFetched: 5,
          itemsQueuedAsConcept: 3,
          errorMessage: null,
        },
      ],
    };

    assert.equal(validateSourceStatusReport(validStatus).valid, true);

    const okRepo = new StaticJsonRepository({
      fetchImpl: createFileFetch(dataDir, { 'source-status.json': validStatus }),
      storage: createMemoryStorage(),
    });
    const okReport = await okRepo.getSourceStatus();
    assert.equal(okReport.generatedAt, '2026-12-11T14:30:00Z');
    assert.equal(okReport.sources.length, 1);

    const missingRepo = new StaticJsonRepository({
      fetchImpl: createFileFetch(dataDir, { 'source-status.json': null }),
      storage: createMemoryStorage(),
    });
    const fallbackReport = await missingRepo.getSourceStatus();
    assert.equal(fallbackReport.generatedAt, null);
    assert.deepEqual(fallbackReport.sources, []);
    assert.ok(typeof fallbackReport.error === 'string' && fallbackReport.error.length > 0);
  });
});

describe('SupabaseRepository P2 Stub & Zero-Secret Hygiene', () => {
  it('throws descriptive not-configured errors on all 7 methods and contains zero secrets', async () => {
    const repo = new SupabaseRepository();
    assert.ok(repo instanceof ArticleRepository);
    assert.equal(repo.isConfigured(), false);

    await assert.rejects(() => repo.getPublishedArticles(), /P2-stub|not configured/i);
    await assert.rejects(() => repo.getDraftArticles(), /P2-stub|not configured/i);
    await assert.rejects(() => repo.getDefaultTasks(), /P2-stub|not configured/i);
    await assert.rejects(() => repo.getSourceStatus(), /P2-stub|not configured/i);
    await assert.rejects(() => repo.approveDraft('x'), /P2-stub|not configured/i);
    await assert.rejects(() => repo.rejectDraft('x'), /P2-stub|not configured/i);
    await assert.rejects(() => repo.exportPublishedJson(), /P2-stub|not configured/i);

    const sourceCode = await readFile(
      path.join(ROOT_DIR, 'src', 'repositories', 'supabaseRepository.js'),
      'utf8'
    );
    assert.equal(/eyJ[A-Za-z0-9_-]{10,}/.test(sourceCode), false, 'Must not contain JWTs');
    assert.equal(/\.supabase\.co/i.test(sourceCode), false, 'Must not contain live Supabase URLs');
    assert.equal(/sbp_|service_role/i.test(sourceCode), false, 'Must not contain service role keys');
  });

  it('maps PostgREST rows to canonical Article/Task/SourceStatus contracts when configured with mock fetchImpl', async () => {
    const calls = [];
    const sampleRow = {
      id: 'supa-1',
      source_id: 'rijksoverheid:supa-1',
      title: 'Supabase testbericht kinderopvang',
      published_at: '2026-12-17',
      effective_date: '2027-01-01',
      effective_label: '1 januari 2027',
      legal_status: 'Overheidsinformatie',
      legal_status_code: 'government_info',
      category: 'Kwaliteit',
      targets: ['BSO', 'KDV'],
      is_major_change: false,
      reading_time_minutes: 2,
      what_changed: 'Testwijziging.',
      summary: 'Samenvatting.',
      action: 'Controleer beleid.',
      source_name: 'Rijksoverheid',
      source_domain: 'rijksoverheid.nl',
      source_url: 'https://www.rijksoverheid.nl/onderwerpen/kinderopvang',
      source_checked_at: '2026-12-17',
      editorial_status: 'published',
    };

    const mockFetch = async (url, init = {}) => {
      calls.push({ url, method: init.method || 'GET' });
      const u = String(url);
      if (u.includes('/rest/v1/articles?editorial_status=eq.published')) {
        return { ok: true, status: 200, async json() { return [sampleRow]; } };
      }
      if (u.includes('/rest/v1/articles?editorial_status=eq.concept')) {
        return { ok: true, status: 200, async json() { return [{ ...sampleRow, id: 'supa-draft', editorial_status: 'concept' }]; } };
      }
      if (u.includes('/rest/v1/action_templates')) {
        return { ok: true, status: 200, async json() { return [{ id: 't1', template_text: 'Controleer', targets: ['BSO'] }]; } };
      }
      if (u.includes('/rest/v1/sources')) {
        return { ok: true, status: 200, async json() { return [{ id: 'rijksoverheid', name: 'Rijksoverheid', domain: 'rijksoverheid.nl', homepage_url: 'https://www.rijksoverheid.nl/', mode: 'automated' }]; } };
      }
      if (u.includes('/rest/v1/source_fetch_logs')) {
        return { ok: true, status: 200, async json() { return [{ source_id: 'rijksoverheid', status: 'ok', checked_at: '2026-12-17T12:00:00Z', http_status: 200, items_fetched: 1, items_queued_as_concept: 1, error_message: null }]; } };
      }
      if (u.includes('/rest/v1/articles?id=eq.supa-draft')) {
        return { ok: true, status: 200, async json() { return [{ ...sampleRow, id: 'supa-draft', editorial_status: 'published' }]; } };
      }
      if (u.includes('/rest/v1/editorial_reviews')) {
        return { ok: true, status: 204, async json() { return null; } };
      }
      return { ok: false, status: 404, async json() { return {}; } };
    };

    const repo = new SupabaseRepository({
      supabaseUrl: 'https://example.invalid',
      anonKey: 'anon-placeholder-key',
      accessToken: 'editor-placeholder-token',
      fetchImpl: mockFetch,
    });
    assert.equal(repo.isConfigured(), true);

    const published = await repo.getPublishedArticles();
    assert.equal(published.length, 1);
    assert.equal(published[0].sourceId, 'rijksoverheid:supa-1');

    const drafts = await repo.getDraftArticles();
    assert.equal(drafts.length, 1);
    assert.equal(drafts[0].editorialStatus, 'concept');

    const tasks = await repo.getDefaultTasks();
    assert.equal(tasks.length, 1);

    const status = await repo.getSourceStatus();
    assert.equal(status.sources.length, 1);
    assert.equal(status.sources[0].status, 'ok');

    const approved = await repo.approveDraft('supa-draft');
    assert.equal(approved?.editorialStatus, 'published');
    assert.ok(calls.some((c) => c.method === 'PATCH'));
    assert.ok(calls.some((c) => c.method === 'POST' && c.url.includes('editorial_reviews')));
  });
});

describe('Infrastructure Contracts (package.json, netlify.toml, supabase/schema.sql)', () => {
  it('package.json uses ESM, zero runtime dependencies, and defines all required scripts', async () => {
    const pkg = JSON.parse(await readFile(path.join(ROOT_DIR, 'package.json'), 'utf8'));
    assert.equal(pkg.type, 'module');
    assert.deepEqual(pkg.dependencies, {});
    assert.equal(pkg.devDependencies, undefined);

    for (const script of [
      'build',
      'ingest',
      'verify:sources',
      'test:contracts',
      'test:pipeline',
      'test:all',
      'serve',
    ]) {
      assert.ok(typeof pkg.scripts[script] === 'string' && pkg.scripts[script].length > 0, `Missing script ${script}`);
    }
  });

  it('netlify.toml defines publish/functions dirs, strict CSP, security headers, and cache headers', async () => {
    const toml = await readFile(path.join(ROOT_DIR, 'netlify.toml'), 'utf8');
    assert.match(toml, /publish\s*=\s*"dist"/);
    assert.match(toml, /functions\s*=\s*"netlify\/functions"/);
    assert.match(toml, /script-src 'self'/);
    assert.equal(toml.includes('unsafe-inline'), false, 'CSP must not contain unsafe-inline');
    assert.match(toml, /X-Frame-Options\s*=\s*"DENY"/);
    assert.match(toml, /X-Content-Type-Options\s*=\s*"nosniff"/);
    assert.match(toml, /Referrer-Policy\s*=\s*"strict-origin-when-cross-origin"/);
    assert.match(toml, /Permissions-Policy\s*=/);
    assert.match(toml, /for\s*=\s*"\/sw\.js"/);
    assert.match(toml, /for\s*=\s*"\/data\/\*\.json"/);
    assert.match(toml, /for\s*=\s*"\/manifest\.webmanifest"/);
  });

  it('supabase/schema.sql defines all 5 tables, 7 legal statuses, concept default, RLS, and zero secrets', async () => {
    const sql = await readFile(path.join(ROOT_DIR, 'supabase', 'schema.sql'), 'utf8');
    for (const table of [
      'public.sources',
      'public.articles',
      'public.source_fetch_logs',
      'public.editorial_reviews',
      'public.action_templates',
    ]) {
      assert.ok(sql.includes(`create table if not exists ${table}`), `Missing table ${table}`);
      assert.ok(sql.includes(`alter table ${table} enable row level security`), `Missing RLS on ${table}`);
    }

    for (const code of LEGAL_STATUS_CODES) {
      assert.ok(sql.includes(`'${code}'`), `Missing legal_status_code '${code}' in schema.sql`);
      assert.ok(sql.includes(`'${LEGAL_STATUS_MAP[code]}'`), `Missing legal_status '${LEGAL_STATUS_MAP[code]}' in schema.sql`);
    }

    assert.match(sql, /editorial_status\s+text\s+not\s+null\s+default\s+'concept'/);
    assert.equal(/eyJ[A-Za-z0-9_-]{10,}/.test(sql), false, 'Must not contain JWTs');
    assert.equal(/\.supabase\.co/i.test(sql), false, 'Must not contain live Supabase URLs');
  });
});
