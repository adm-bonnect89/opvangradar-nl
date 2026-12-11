/**
 * OpvangRadar NL — Pipeline Step 1: Collect from Official Sources
 *
 * Orchestrates all configured connectors from `config/sources.json`, supporting
 * live HTTP requests, injectable `fetchImpl`, and `--offline-fixtures` for deterministic tests.
 * Emits honest per-source statuses (`ok | error | degraded | manual_only`).
 */

import { fetchFromSource as fetchKoopSru2 } from '../connectors/koopSru2Connector.mjs';
import { fetchFromSource as fetchKoopBwbSru12 } from '../connectors/koopBwbSru12Connector.mjs';
import { fetchFromSource as fetchTweedeKamer } from '../connectors/tweedeKamerODataConnector.mjs';
import { fetchFromSource as fetchRss } from '../connectors/rssConnector.mjs';
import { fetchFromSource as fetchManualOnly } from '../connectors/manualSourceAdapter.mjs';

const CONNECTOR_REGISTRY = Object.freeze({
  koop_sru_2: fetchKoopSru2,
  koop_bwb_sru_1_2: fetchKoopBwbSru12,
  tweedekamer_odata_v4: fetchTweedeKamer,
  rss: fetchRss,
  manual_only: fetchManualOnly,
});

/**
 * Builds an offline mock `fetchImpl` from a fixture map keyed by URL or sourceId.
 *
 * @param {Record<string, { status?: number, contentType?: string, body?: string, error?: string }>} fixtures
 * @param {object[]} sources
 * @returns {typeof fetch}
 */
export function createOfflineFixtureFetch(fixtures, sources = []) {
  const urlToFixture = new Map();
  for (const src of sources) {
    const f = fixtures[src.sourceId];
    if (f && src.endpoint) {
      urlToFixture.set(src.endpoint, f);
    }
    if (Array.isArray(src.secondaryEndpoints)) {
      src.secondaryEndpoints.forEach((secUrl, idx) => {
        const secKey = `${src.sourceId}:secondary:${idx}`;
        if (fixtures[secKey]) {
          urlToFixture.set(secUrl, fixtures[secKey]);
        } else if (fixtures[secUrl]) {
          urlToFixture.set(secUrl, fixtures[secUrl]);
        }
      });
    }
  }

  return async function offlineFetch(url) {
    const fixture = fixtures[url] || urlToFixture.get(url);
    if (!fixture) {
      return new Response('Fixture niet gevonden', {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }
    if (fixture.error) {
      throw new Error(fixture.error);
    }
    const status = typeof fixture.status === 'number' ? fixture.status : 200;
    const contentType = fixture.contentType || 'application/xml; charset=utf-8';
    const body = typeof fixture.body === 'string' ? fixture.body : JSON.stringify(fixture.body ?? {});
    return new Response(body, {
      status,
      headers: { 'content-type': contentType },
    });
  };
}

/**
 * Step 1: Collects raw items and honest source health statuses from all configured sources.
 *
 * @param {object} sourcesConfig - Parsed `config/sources.json`
 * @param {{
 *   fetchImpl?: typeof fetch,
 *   offlineFixtures?: Record<string, any> | null,
 *   timeoutMs?: number,
 *   onlySourceId?: string | null,
 *   now?: Date
 * }} [options]
 * @returns {Promise<{ generatedAt: string, rawItems: object[], sourceStatuses: object[] }>}
 */
export async function collectFromSources(sourcesConfig, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const sources = Array.isArray(sourcesConfig?.sources) ? sourcesConfig.sources : [];
  const selectedSources = options.onlySourceId
    ? sources.filter((s) => s.sourceId === options.onlySourceId)
    : sources;

  const fetchImpl = options.offlineFixtures
    ? createOfflineFixtureFetch(options.offlineFixtures, selectedSources)
    : options.fetchImpl || globalThis.fetch;

  const rawItems = [];
  const sourceStatuses = [];

  for (const src of selectedSources) {
    const connector = CONNECTOR_REGISTRY[src.connectorType];
    if (!connector) {
      sourceStatuses.push({
        sourceId: src.sourceId,
        name: src.name,
        domain: src.domain,
        url: src.homepageUrl,
        mode: src.mode === 'manual_only' ? 'manual_only' : 'automated',
        status: 'error',
        lastCheckedAt: now.toISOString(),
        httpStatus: null,
        itemsFetched: 0,
        itemsQueuedAsConcept: 0,
        errorMessage: `Onbekend connectortype: ${String(src.connectorType)}`,
      });
      continue;
    }

    const result = await connector(src, {
      fetchImpl,
      timeoutMs: options.timeoutMs || 15000,
      now,
    });

    const { items, ...statusEntry } = result;
    sourceStatuses.push(statusEntry);
    if (Array.isArray(items) && items.length > 0) {
      rawItems.push(...items);
    }
  }

  return {
    generatedAt: now.toISOString(),
    rawItems,
    sourceStatuses,
  };
}
