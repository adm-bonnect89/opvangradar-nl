import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { SupabaseRepository, mapDbRowToArticle } from '../src/repositories/supabaseRepository.js';
import { buildSupabaseSeedSql } from '../scripts/generate-supabase-seed.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

describe('P2 SupabaseRepository Configured Mode (Mocked PostgREST)', () => {
  const sampleDbRow = {
    id: 'test-bso-1',
    source_id: 'tweedekamer:2026z99999',
    title: 'Testkamerstuk BSO AlShams',
    published_at: '2026-12-10',
    effective_date: null,
    effective_label: 'Zie officiële bron',
    legal_status_code: 'bill',
    legal_status: 'Wetsvoorstel',
    category: 'Toezicht',
    targets: ['BSO', 'KDV'],
    is_major_change: true,
    reading_time_minutes: 2,
    what_changed: 'Testwijziging voor BSO.',
    summary: 'Samenvatting van testwijziging.',
    action: 'Controleer roosterplanning.',
    source_name: 'Tweede Kamer',
    source_domain: 'tweedekamer.nl',
    source_url: 'https://www.tweedekamer.nl/zoeken?qry=2026Z99999',
    source_checked_at: '2026-12-11',
    editorial_status: 'published',
  };

  it('maps PostgreSQL rows and queries published articles, tasks, and source status', async () => {
    const calls = [];
    const mockFetch = async (url, init) => {
      calls.push({ url, method: init?.method || 'GET', headers: init?.headers });
      if (url.includes('/rest/v1/articles?editorial_status=eq.published')) {
        return new Response(JSON.stringify([sampleDbRow]), { status: 200 });
      }
      if (url.includes('/rest/v1/sources?')) {
        return new Response(
          JSON.stringify([
            {
              id: 'tweedekamer',
              name: 'Tweede Kamer',
              domain: 'tweedekamer.nl',
              homepage_url: 'https://www.tweedekamer.nl/',
              mode: 'automated',
              source_fetch_logs: [
                {
                  status: 'ok',
                  checked_at: '2026-12-11T14:00:00Z',
                  http_status: 200,
                  items_fetched: 5,
                  items_queued_as_concept: 2,
                  error_message: null,
                },
              ],
            },
          ]),
          { status: 200 }
        );
      }
      return new Response('Not found', { status: 404 });
    };

    const repo = new SupabaseRepository({
      supabaseUrl: 'https://example-project.invalid',
      anonKey: 'anon-test-key',
      fetchImpl: mockFetch,
    });

    assert.equal(repo.isConfigured(), true);
    const articles = await repo.getPublishedArticles();
    assert.equal(articles.length, 1);
    assert.equal(articles[0].id, 'test-bso-1');
    assert.equal(articles[0].editorialStatus, 'published');

    const tasks = await repo.getDefaultTasks();
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].title, 'Controleer roosterplanning.');

    const report = await repo.getSourceStatus();
    assert.equal(report.sources.length, 1);
    assert.equal(report.sources[0].status, 'ok');
    assert.equal(report.sources[0].httpStatus, 200);
    assert.equal(calls.length, 3);
  });

  it('requires editor authToken for draft access and approve/reject mutations, and logs editorial_reviews', async () => {
    const mutations = [];
    const mockFetch = async (url, init) => {
      mutations.push({ url, method: init?.method || 'GET', body: init?.body || null });
      if (url.includes('/rest/v1/articles?id=eq.draft-1') && init?.method === 'PATCH') {
        return new Response(
          JSON.stringify([{ ...sampleDbRow, id: 'draft-1', editorial_status: 'published' }]),
          { status: 200 }
        );
      }
      if (url.includes('/rest/v1/editorial_reviews') && init?.method === 'POST') {
        return new Response(null, { status: 204 });
      }
      return new Response('[]', { status: 200 });
    };

    const repo = new SupabaseRepository({
      supabaseUrl: 'https://example-project.invalid',
      anonKey: 'anon-test-key',
      fetchImpl: mockFetch,
    });

    await assert.rejects(() => repo.getDraftArticles(), /Redactie-authenticatie vereist/);
    await assert.rejects(() => repo.approveDraft('draft-1'), /Redactie-authenticatie vereist/);

    repo.setAuthToken('editor-session-token');
    const approved = await repo.approveDraft('draft-1', 'Akkoord voor BSO AlShams');
    assert.ok(approved);
    assert.equal(approved.editorialStatus, 'published');
    assert.equal(mutations.length, 2);
    assert.ok(mutations[1].url.includes('/rest/v1/editorial_reviews'));
  });

  it('mapDbRowToArticle maps snake_case DB columns cleanly', () => {
    const mapped = mapDbRowToArticle(sampleDbRow);
    assert.equal(mapped.legalStatusCode, 'bill');
    assert.equal(mapped.legalStatus, 'Wetsvoorstel');
    assert.equal(mapped.isMajorChange, true);
  });
});

describe('P2 Supabase Seed Generator & Scheduled Ingest Workflow', () => {
  it('generates deterministic SQL seed with zero secrets', () => {
    const sourcesConfig = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'config/sources.json'), 'utf8'));
    const publishedArticles = JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, 'data/published-articles.json'), 'utf8')
    );
    const draftArticles = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'data/draft-queue.json'), 'utf8'));

    const sql = buildSupabaseSeedSql({ sourcesConfig, publishedArticles, draftArticles });
    assert.ok(sql.includes('insert into public.sources'));
    assert.ok(sql.includes('insert into public.articles'));
    assert.equal(publishedArticles.length, 10);
    assert.equal(draftArticles.length, 33);
    assert.equal(/eyJ[A-Za-z0-9_-]{10,}/.test(sql), false);
  });

  it('scheduled-ingest.yml exists and creates PRs without auto-publishing to main', () => {
    const workflow = fs.readFileSync(
      path.join(ROOT_DIR, '.github/workflows/scheduled-ingest.yml'),
      'utf8'
    );
    assert.match(workflow, /schedule:/);
    assert.match(workflow, /npm run verify:sources/);
    assert.match(workflow, /npm run ingest/);
    assert.match(workflow, /gh pr create/);
  });
});
