/**
 * OpvangRadar NL — Pipeline Step 9: Editorial Draft Queue & Source Status Persistence
 *
 * Security & Editorial Invariant:
 * - ALL automatically ingested items are unconditionally forced to `editorialStatus: "concept"`.
 * - Merges new valid drafts into `data/draft-queue.json` without duplicating existing drafts.
 * - Updates `itemsQueuedAsConcept` per source and writes validated `data/source-status.json`.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import {
  validateArticle,
  validateSourceStatusReport,
} from '../../repositories/articleRepository.js';
import { normalizeUrlForDedup } from '../utils/sanitize.mjs';

/**
 * Forces `editorialStatus: "concept"` on every incoming article and validates it.
 *
 * @param {object[]} incomingItems - Either raw Article objects or `{ article, sourceConfigId }` entries
 * @param {object[]} [existingDrafts=[]]
 * @returns {{ mergedDrafts: object[], newlyQueuedCount: number, queuedCountBySource: Map<string, number> }}
 */
export function prepareDraftQueue(incomingItems, existingDrafts = []) {
  const validExisting = [];
  const seenSourceIds = new Set();
  const seenUrls = new Set();

  for (const draft of Array.isArray(existingDrafts) ? existingDrafts : []) {
    const enforced = { ...draft, editorialStatus: 'concept' };
    if (!validateArticle(enforced).valid) continue;
    const sid = enforced.sourceId.trim().toLowerCase();
    const urlKey = normalizeUrlForDedup(enforced.sourceUrl);
    if (seenSourceIds.has(sid) || (urlKey && seenUrls.has(urlKey))) continue;
    seenSourceIds.add(sid);
    if (urlKey) seenUrls.add(urlKey);
    validExisting.push(enforced);
  }

  const newlyQueued = [];
  const queuedCountBySource = new Map();

  for (const entry of Array.isArray(incomingItems) ? incomingItems : []) {
    const rawArticle = entry && entry.article ? entry.article : entry;
    const sourceConfigId =
      (entry && entry.sourceConfigId) ||
      (typeof rawArticle?.sourceId === 'string' ? rawArticle.sourceId.split(':')[0] : null);

    if (!rawArticle || typeof rawArticle !== 'object') continue;

    // MANDATORY: Unconditionally force editorialStatus to "concept"
    const conceptArticle = {
      ...rawArticle,
      editorialStatus: 'concept',
    };

    const validation = validateArticle(conceptArticle);
    if (!validation.valid) continue;

    const sid = conceptArticle.sourceId.trim().toLowerCase();
    const urlKey = normalizeUrlForDedup(conceptArticle.sourceUrl);
    if (seenSourceIds.has(sid) || (urlKey && seenUrls.has(urlKey))) continue;

    seenSourceIds.add(sid);
    if (urlKey) seenUrls.add(urlKey);
    newlyQueued.push(conceptArticle);

    if (sourceConfigId) {
      queuedCountBySource.set(sourceConfigId, (queuedCountBySource.get(sourceConfigId) || 0) + 1);
    }
  }

  // Sort drafts newest publishedAt first (null dates last), then by sourceId for determinism
  const mergedDrafts = [...newlyQueued, ...validExisting].sort((a, b) => {
    const da = a.publishedAt || '0000-00-00';
    const db = b.publishedAt || '0000-00-00';
    if (db !== da) return db.localeCompare(da);
    return a.sourceId.localeCompare(b.sourceId);
  });

  return {
    mergedDrafts,
    newlyQueuedCount: newlyQueued.length,
    queuedCountBySource,
  };
}

/**
 * Step 9: Prepares and optionally writes `data/draft-queue.json` and `data/source-status.json`.
 *
 * @param {{
 *   verifiedArticles: object[],
 *   existingDrafts?: object[],
 *   sourceStatuses: object[],
 *   generatedAt: string,
 *   draftQueuePath?: string,
 *   sourceStatusPath?: string,
 *   dryRun?: boolean
 * }} params
 */
export async function queueDraftsAndStatus(params) {
  const {
    verifiedArticles,
    existingDrafts = [],
    sourceStatuses,
    generatedAt,
    draftQueuePath,
    sourceStatusPath,
    dryRun = false,
  } = params;

  const { mergedDrafts, newlyQueuedCount, queuedCountBySource } = prepareDraftQueue(
    verifiedArticles,
    existingDrafts
  );

  const enrichedSources = sourceStatuses.map((src) => ({
    ...src,
    itemsQueuedAsConcept: queuedCountBySource.get(src.sourceId) || 0,
  }));

  const statusReport = {
    generatedAt,
    sources: enrichedSources,
  };

  const reportCheck = validateSourceStatusReport(statusReport);
  if (!reportCheck.valid) {
    throw new Error(`Ongeldig bronstatusrapport: ${reportCheck.errors.join('; ')}`);
  }

  if (!dryRun) {
    if (draftQueuePath) {
      await mkdir(dirname(draftQueuePath), { recursive: true });
      await writeFile(draftQueuePath, `${JSON.stringify(mergedDrafts, null, 2)}\n`, 'utf8');
    }
    if (sourceStatusPath) {
      await mkdir(dirname(sourceStatusPath), { recursive: true });
      await writeFile(sourceStatusPath, `${JSON.stringify(statusReport, null, 2)}\n`, 'utf8');
    }
  }

  return {
    drafts: mergedDrafts,
    newlyQueuedCount,
    statusReport,
  };
}
