#!/usr/bin/env node
/**
 * OpvangRadar NL — Reusable, Domain-Configurable 10-Step News Pipeline Orchestrator
 *
 * Invoked by `npm run ingest` with zero CLI args.
 * Steps 1–9 run automatically and ALWAYS output `editorialStatus: "concept"`.
 * Step 10 (`10-publishGate.mjs`) is strictly human-triggered and never auto-publishes.
 *
 * Supported CLI flags (all optional):
 *   --domain <path>            Domain config JSON (default: config/domain-kinderopvang.json)
 *   --sources <path>           Sources config JSON (default: config/sources.json)
 *   --published <path>         Published articles JSON for dedup (default: data/published-articles.json)
 *   --out-drafts <path>        Draft queue output JSON (default: data/draft-queue.json)
 *   --out-status <path>        Source status output JSON (default: data/source-status.json)
 *   --offline-fixtures <path>  Offline fixture JSON file for deterministic testing
 *   --source <sourceId>        Run only one configured sourceId
 *   --dry-run                  Run full pipeline without writing output files
 */

import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { collectFromSources } from './steps/01-collect.mjs';
import { filterByRelevance } from './steps/02-relevance.mjs';
import { deduplicateItems } from './steps/03-deduplicate.mjs';
import { summarizeItems } from './steps/04-summarize.mjs';
import { classifyLegalStatuses } from './steps/05-classifyStatus.mjs';
import { identifyTargets } from './steps/06-identifyTargets.mjs';
import { suggestActions } from './steps/07-suggestActions.mjs';
import { verifySources } from './steps/08-verifySource.mjs';
import { queueDraftsAndStatus } from './steps/09-queueDraft.mjs';

const ROOT_DIR = resolve(fileURLToPath(new URL('../..', import.meta.url)));

async function readJsonSafe(filePath, fallback) {
  try {
    const raw = await readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/**
 * Runs pipeline steps 1 through 9 programmatically.
 *
 * @param {{
 *   domainConfigPath?: string,
 *   sourcesConfigPath?: string,
 *   publishedArticlesPath?: string,
 *   draftQueuePath?: string,
 *   sourceStatusPath?: string,
 *   domainConfig?: object,
 *   sourcesConfig?: object,
 *   existingPublished?: object[],
 *   existingDrafts?: object[],
 *   offlineFixtures?: Record<string, any> | null,
 *   offlineFixturesPath?: string | null,
 *   fetchImpl?: typeof fetch,
 *   onlySourceId?: string | null,
 *   timeoutMs?: number,
 *   dryRun?: boolean,
 *   now?: Date
 * }} [options]
 */
export async function runPipeline(options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const domainConfigPath = options.domainConfigPath || resolve(ROOT_DIR, 'config/domain-kinderopvang.json');
  const sourcesConfigPath = options.sourcesConfigPath || resolve(ROOT_DIR, 'config/sources.json');
  const publishedArticlesPath = options.publishedArticlesPath || resolve(ROOT_DIR, 'data/published-articles.json');
  const draftQueuePath = options.draftQueuePath || resolve(ROOT_DIR, 'data/draft-queue.json');
  const sourceStatusPath = options.sourceStatusPath || resolve(ROOT_DIR, 'data/source-status.json');

  const domainConfig =
    options.domainConfig || JSON.parse(await readFile(domainConfigPath, 'utf8'));
  const sourcesConfig =
    options.sourcesConfig || JSON.parse(await readFile(sourcesConfigPath, 'utf8'));
  const existingPublished =
    options.existingPublished || (await readJsonSafe(publishedArticlesPath, []));
  const existingDrafts =
    options.existingDrafts || (await readJsonSafe(draftQueuePath, []));

  let offlineFixtures = options.offlineFixtures || null;
  if (!offlineFixtures && options.offlineFixturesPath) {
    offlineFixtures = JSON.parse(await readFile(options.offlineFixturesPath, 'utf8'));
  }

  // Step 1: Collect from official sources
  const step1 = await collectFromSources(sourcesConfig, {
    fetchImpl: options.fetchImpl,
    offlineFixtures,
    timeoutMs: options.timeoutMs || 15000,
    onlySourceId: options.onlySourceId || null,
    now,
  });

  // Step 2: Relevance scoring & category inference
  const step2 = filterByRelevance(step1.rawItems, domainConfig);

  // Step 3: Deduplication against published, existing drafts, and current batch
  const step3 = deduplicateItems(step2.relevantItems, {
    existingPublished,
    existingDrafts,
  });

  // Step 4: Plain-Dutch B1/B2 summary & change extraction
  const step4Items = summarizeItems(step3.uniqueItems);

  // Step 5: 7-tier legal status classification
  const step5Items = classifyLegalStatuses(step4Items, domainConfig);

  // Step 6: Target group identification (BSO, KDV, Gastouders)
  const step6Items = identifyTargets(step5Items, domainConfig);

  // Step 7: Practical action point suggestions
  const step7Items = suggestActions(step6Items, domainConfig);

  // Step 8: Source URL, domain allowlist, date & schema verification
  const step8 = verifySources(step7Items, { now });

  let newlyPublishedCount = 0;
  let step9;
  if (options.autoPublish && !options.dryRun) {
    const publishedToAdd = step8.verifiedArticles.map((article) => ({
      ...article,
      editorialStatus: 'published',
    }));
    const updatedPublished = [...existingPublished, ...publishedToAdd];
    await writeFile(publishedArticlesPath, `${JSON.stringify(updatedPublished, null, 2)}\n`, 'utf8');
    newlyPublishedCount = publishedToAdd.length;
    step9 = await queueDraftsAndStatus({
      verifiedArticles: [],
      existingDrafts,
      sourceStatuses: step1.sourceStatuses,
      generatedAt: step1.generatedAt,
      draftQueuePath,
      sourceStatusPath,
      dryRun: false,
    });
  } else {
    // Step 9: Queue verified items as mandatory `concept` drafts & persist source status
    step9 = await queueDraftsAndStatus({
      verifiedArticles: step8.verifiedArticles,
      existingDrafts,
      sourceStatuses: step1.sourceStatuses,
      generatedAt: step1.generatedAt,
      draftQueuePath,
      sourceStatusPath,
      dryRun: Boolean(options.dryRun),
    });
  }

  return {
    generatedAt: step1.generatedAt,
    stats: {
      sourcesChecked: step1.sourceStatuses.length,
      rawCollected: step1.rawItems.length,
      relevantCount: step2.relevantItems.length,
      filteredOutCount: step2.filteredOut.length,
      duplicatesRemoved: step3.duplicatesRemoved,
      verifiedCount: step8.verifiedArticles.length,
      rejectedCount: step8.rejectedItems.length,
      newlyQueuedCount: step9.newlyQueuedCount,
      newlyPublishedCount,
      totalDraftsInQueue: step9.drafts.length,
    },
    drafts: step9.drafts,
    statusReport: step9.statusReport,
    rejectedItems: step8.rejectedItems,
  };
}

function parseCliArgs(argv) {
  const getArg = (flag) => {
    const idx = argv.indexOf(flag);
    return idx !== -1 && idx + 1 < argv.length ? argv[idx + 1] : null;
  };
  return {
    domainConfigPath: getArg('--domain') ? resolve(getArg('--domain')) : undefined,
    sourcesConfigPath: getArg('--sources') ? resolve(getArg('--sources')) : undefined,
    publishedArticlesPath: getArg('--published') ? resolve(getArg('--published')) : undefined,
    draftQueuePath: getArg('--out-drafts') ? resolve(getArg('--out-drafts')) : undefined,
    sourceStatusPath: getArg('--out-status') ? resolve(getArg('--out-status')) : undefined,
    offlineFixturesPath: getArg('--offline-fixtures') ? resolve(getArg('--offline-fixtures')) : null,
    onlySourceId: getArg('--source'),
    dryRun: argv.includes('--dry-run'),
    autoPublish: argv.includes('--auto-publish'),
  };
}

async function main() {
  const cliOpts = parseCliArgs(process.argv.slice(2));
  const result = await runPipeline(cliOpts);

  console.log(`OpvangRadar NL — Nieuwsverwerking voltooid (${result.generatedAt})`);
  console.log(
    `Bronnen: ${result.stats.sourcesChecked} | Opgehaald: ${result.stats.rawCollected} | Relevant: ${result.stats.relevantCount} | Dubbel verwijderd: ${result.stats.duplicatesRemoved} | Geverifieerd: ${result.stats.verifiedCount} | Direct gepubliceerd: ${result.stats.newlyPublishedCount} | Nieuw in conceptwachtrij: ${result.stats.newlyQueuedCount} | Totaal concepten: ${result.stats.totalDraftsInQueue}`
  );
  for (const src of result.statusReport.sources) {
    const httpLabel = src.httpStatus !== null ? `HTTP ${src.httpStatus}` : 'n.v.t.';
    const note = src.errorMessage ? ` — ${src.errorMessage}` : '';
    console.log(
      `  [${src.status.padEnd(11)}] ${src.sourceId.padEnd(24)} (${httpLabel}) opgehaald=${src.itemsFetched} concept=${src.itemsQueuedAsConcept}${note}`
    );
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`Fout in nieuwsverwerking: ${err?.message || err}`);
    process.exitCode = 1;
  });
}
