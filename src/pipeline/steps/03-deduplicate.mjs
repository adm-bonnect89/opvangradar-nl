/**
 * OpvangRadar NL — Pipeline Step 3: Deduplication
 *
 * Deduplicates incoming items against:
 * 1. Existing published articles (`data/published-articles.json`)
 * 2. Existing draft queue items (`data/draft-queue.json`)
 * 3. Other items within the same ingestion batch
 *
 * Keys checked:
 * - Normalized `sourceId`
 * - Normalized HTTPS `sourceUrl` (lowercase host, stripped trailing slash & tracking params)
 * - Normalized `title` + `publishedAt` fingerprint
 */

import { normalizeUrlForDedup } from '../utils/sanitize.mjs';

/**
 * Normalizes a title into a punctuation-stripped lowercase fingerprint.
 *
 * @param {unknown} title
 * @returns {string}
 */
export function normalizeTitleFingerprint(title) {
  if (typeof title !== 'string') return '';
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function buildDedupKeys(item) {
  const sourceIdKey =
    typeof item?.sourceId === 'string' && item.sourceId.trim()
      ? item.sourceId.trim().toLowerCase()
      : null;

  const urlKey = normalizeUrlForDedup(item?.sourceUrl) || null;
  const titleNorm = normalizeTitleFingerprint(item?.title);
  const datePart = typeof item?.publishedAt === 'string' && item.publishedAt ? item.publishedAt : 'null';
  const titleDateKey = titleNorm ? `${titleNorm}|${datePart}` : null;

  return { sourceIdKey, urlKey, titleDateKey };
}

/**
 * Step 3: Removes duplicates against existing articles/drafts and within the current batch.
 *
 * @param {object[]} items
 * @param {{ existingPublished?: object[], existingDrafts?: object[] }} [context]
 * @returns {{ uniqueItems: object[], duplicatesRemoved: number, duplicateReasons: Array<{ sourceId: string, reason: string }> }}
 */
export function deduplicateItems(items, context = {}) {
  const existingPublished = Array.isArray(context.existingPublished) ? context.existingPublished : [];
  const existingDrafts = Array.isArray(context.existingDrafts) ? context.existingDrafts : [];

  const seenSourceIds = new Set();
  const seenUrls = new Set();
  const seenTitleDates = new Set();

  const registerExisting = (existingList) => {
    for (const existing of existingList) {
      const { sourceIdKey, urlKey, titleDateKey } = buildDedupKeys(existing);
      if (sourceIdKey) seenSourceIds.add(sourceIdKey);
      if (urlKey) seenUrls.add(urlKey);
      if (titleDateKey) seenTitleDates.add(titleDateKey);
    }
  };

  registerExisting(existingPublished);
  registerExisting(existingDrafts);

  const uniqueItems = [];
  const duplicateReasons = [];

  for (const item of items) {
    const { sourceIdKey, urlKey, titleDateKey } = buildDedupKeys(item);

    let reason = null;
    if (sourceIdKey && seenSourceIds.has(sourceIdKey)) {
      reason = 'sourceId';
    } else if (urlKey && seenUrls.has(urlKey)) {
      reason = 'sourceUrl';
    } else if (titleDateKey && seenTitleDates.has(titleDateKey)) {
      reason = 'title+publishedAt';
    }

    if (reason) {
      duplicateReasons.push({ sourceId: item.sourceId || '', reason });
      continue;
    }

    if (sourceIdKey) seenSourceIds.add(sourceIdKey);
    if (urlKey) seenUrls.add(urlKey);
    if (titleDateKey) seenTitleDates.add(titleDateKey);
    uniqueItems.push(item);
  }

  return {
    uniqueItems,
    duplicatesRemoved: duplicateReasons.length,
    duplicateReasons,
  };
}
