/**
 * OpvangRadar NL — Manual-Only Source Adapter (toeslagen.nl & duo.nl)
 *
 * Honestly reports sources without an official RSS feed or public news API
 * as `mode: "manual_only"`, `status: "manual_only"`, `itemsFetched: 0`,
 * without fabricating endpoints, scrapes, or fake updates.
 */

/**
 * Produces an honest `manual_only` status record with zero fetched items.
 *
 * @param {object} sourceConfig
 * @param {{ now?: Date }} [options]
 */
export async function fetchFromSource(sourceConfig, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  return {
    sourceId: sourceConfig.sourceId,
    name: sourceConfig.name,
    domain: sourceConfig.domain,
    url: sourceConfig.homepageUrl,
    mode: 'manual_only',
    status: 'manual_only',
    lastCheckedAt: now.toISOString(),
    httpStatus: null,
    itemsFetched: 0,
    itemsQueuedAsConcept: 0,
    errorMessage:
      typeof sourceConfig.manualReason === 'string' && sourceConfig.manualReason.trim()
        ? sourceConfig.manualReason.trim()
        : 'Geen officiële RSS-feed of nieuws-API beschikbaar. Handmatige redactiecontrole vereist.',
    items: [],
  };
}
