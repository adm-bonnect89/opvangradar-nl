#!/usr/bin/env node
/**
 * OpvangRadar NL — Live Source Health Verification Script
 *
 * Invoked by `npm run verify:sources` (zero CLI args required).
 * Probes all 10 official Dutch sources in `config/sources.json` honestly:
 * - Automated sources via real HTTP + XML/JSON payload validation
 * - Manual-only sources (`toeslagen`, `duo`) reported as `manual_only`
 * - Updates `data/source-status.json` validated against `validateSourceStatusReport`
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { validateSourceStatusReport } from '../src/repositories/articleRepository.js';
import { collectFromSources } from '../src/pipeline/steps/01-collect.mjs';

const ROOT_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)));

export async function verifyAllSources(options = {}) {
  const sourcesPath = options.sourcesPath || resolve(ROOT_DIR, 'config/sources.json');
  const statusPath = options.statusPath || resolve(ROOT_DIR, 'data/source-status.json');
  const now = options.now instanceof Date ? options.now : new Date();

  const sourcesConfig = JSON.parse(await readFile(sourcesPath, 'utf8'));
  const collected = await collectFromSources(sourcesConfig, {
    fetchImpl: options.fetchImpl,
    timeoutMs: options.timeoutMs || 15000,
    now,
  });

  const report = {
    generatedAt: collected.generatedAt,
    sources: collected.sourceStatuses,
  };

  const validation = validateSourceStatusReport(report);
  if (!validation.valid) {
    throw new Error(`Bronstatusrapport ongeldig: ${validation.errors.join('; ')}`);
  }

  if (!options.dryRun) {
    await mkdir(dirname(statusPath), { recursive: true });
    await writeFile(statusPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  }

  return report;
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const report = await verifyAllSources({ dryRun });

  console.log(`OpvangRadar NL — Broncontrole voltooid (${report.generatedAt})`);
  let okCount = 0;
  let errorCount = 0;
  let manualCount = 0;

  for (const src of report.sources) {
    if (src.status === 'ok' || src.status === 'degraded') okCount++;
    else if (src.status === 'manual_only') manualCount++;
    else errorCount++;

    const httpStr = src.httpStatus !== null ? `HTTP ${src.httpStatus}` : 'n.v.t.';
    const detail = src.errorMessage ? ` — ${src.errorMessage}` : '';
    console.log(
      `  [${src.status.padEnd(11)}] ${src.sourceId.padEnd(24)} ${httpStr.padEnd(8)} items=${src.itemsFetched}${detail}`
    );
  }

  console.log(
    `Samenvatting: ${okCount} bereikbaar, ${errorCount} foutstatus, ${manualCount} handmatige bronnen (totaal ${report.sources.length}).`
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`Fout tijdens broncontrole: ${err?.message || err}`);
    process.exitCode = 1;
  });
}
