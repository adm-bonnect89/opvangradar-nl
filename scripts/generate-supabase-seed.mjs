import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

function sqlString(value) {
  if (value === null || value === undefined) return 'null';
  return `'${String(value).replace(/'/g, "''")}'`;
}

function sqlTextArray(arr) {
  if (!Array.isArray(arr) || arr.length === 0) return "array[]::text[]";
  return `array[${arr.map((v) => sqlString(v)).join(', ')}]::text[]`;
}

export function buildSupabaseSeedSql({
  sourcesConfig,
  publishedArticles,
  draftArticles,
}) {
  const lines = [
    '-- ============================================================================',
    '-- OpvangRadar NL — Deterministic Supabase Seed (Generated, Zero Secrets)',
    '-- ============================================================================',
    'begin;',
    '',
    '-- 1. Verified official Dutch sources',
  ];

  for (const src of sourcesConfig.sources || []) {
    lines.push(
      `insert into public.sources (id, name, domain, homepage_url, endpoint_url, connector_type, tier, mode, default_legal_status_code, enabled, notes) values (${[
        sqlString(src.sourceId),
        sqlString(src.name),
        sqlString(src.domain),
        sqlString(src.homepageUrl),
        sqlString(src.endpoint || null),
        sqlString(src.connectorType),
        Number(src.tier || 1),
        sqlString(src.mode || 'automated'),
        sqlString(src.defaultLegalStatusCode || 'government_info'),
        'true',
        sqlString(src.notes || null),
      ].join(', ')}) on conflict (id) do update set name = excluded.name, domain = excluded.domain, homepage_url = excluded.homepage_url, endpoint_url = excluded.endpoint_url, connector_type = excluded.connector_type, tier = excluded.tier, mode = excluded.mode, default_legal_status_code = excluded.default_legal_status_code, notes = excluded.notes;`
    );
  }

  lines.push('', '-- 2. Published & Concept articles');
  const allArticles = [...(publishedArticles || []), ...(draftArticles || [])];
  for (const art of allArticles) {
    const sourceRegistryId = String(art.sourceId || '').split(':')[0] || null;
    lines.push(
      `insert into public.articles (id, source_id, source_registry_id, title, published_at, effective_date, effective_label, legal_status_code, legal_status, category, targets, is_major_change, reading_time_minutes, what_changed, summary, action, source_name, source_domain, source_url, source_checked_at, editorial_status) values (${[
        sqlString(art.id),
        sqlString(art.sourceId),
        sqlString(sourceRegistryId),
        sqlString(art.title),
        sqlString(art.publishedAt),
        sqlString(art.effectiveDate),
        sqlString(art.effectiveLabel),
        sqlString(art.legalStatusCode),
        sqlString(art.legalStatus),
        sqlString(art.category),
        sqlTextArray(art.targets),
        art.isMajorChange ? 'true' : 'false',
        Number.isInteger(art.readingTimeMinutes) ? art.readingTimeMinutes : 1,
        sqlString(art.whatChanged),
        sqlString(art.summary),
        sqlString(art.action),
        sqlString(art.sourceName),
        sqlString(art.sourceDomain),
        sqlString(art.sourceUrl),
        sqlString(art.sourceCheckedAt),
        sqlString(art.editorialStatus || 'concept'),
      ].join(', ')}) on conflict (id) do update set title = excluded.title, editorial_status = excluded.editorial_status, legal_status_code = excluded.legal_status_code, legal_status = excluded.legal_status, summary = excluded.summary, action = excluded.action;`
    );
  }

  lines.push('', 'commit;', '');
  return lines.join('\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const sourcesConfig = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'config/sources.json'), 'utf8'));
  const publishedArticles = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'data/published-articles.json'), 'utf8'));
  const draftArticles = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'data/draft-queue.json'), 'utf8'));
  const sql = buildSupabaseSeedSql({ sourcesConfig, publishedArticles, draftArticles });
  const outPath = path.join(ROOT_DIR, 'supabase/seed.sql');
  fs.writeFileSync(outPath, sql, 'utf8');
  console.log(`Generated ${outPath} (${sourcesConfig.sources.length} sources, ${publishedArticles.length} published, ${draftArticles.length} concept).`);
}
