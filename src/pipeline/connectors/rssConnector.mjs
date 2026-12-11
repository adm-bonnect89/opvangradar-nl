/**
 * OpvangRadar NL — RSS 2.0 & Atom Connector
 *
 * Handles: rijksoverheid (gzipped RSS), raadvanstate (primary + secondary RSS),
 * internetconsultatie (RSS without <pubDate>/<description>), vng (RSS only; honest 403/PoW error),
 * and ggdghor (WordPress search RSS with CDATA + minPublishedDate filter).
 */

import { parseToIsoDate, sanitizeUntrustedText, slugifyId } from '../utils/sanitize.mjs';
import { detectNonXmlResponse, parseRssOrAtomFeed } from '../utils/xmlParser.mjs';

const DEFAULT_USER_AGENT = 'OpvangRadarNL/1.0 (+https://opvangradar.nl; officiele-bronlezer)';

/**
 * Pure parser for an RSS/Atom XML payload for a given sourceConfig.
 *
 * @param {string} xml
 * @param {object} sourceConfig
 * @param {{ isSecondary?: boolean }} [opts]
 * @returns {{ ok: boolean, errorMessage: string | null, items: object[] }}
 */
export function parseRssPayload(xml, sourceConfig, opts = {}) {
  const isSecondary = Boolean(opts.isSecondary);
  const feed = parseRssOrAtomFeed(xml);

  if (feed.feedType === 'unknown') {
    return {
      ok: false,
      errorMessage: 'Geen geldige RSS 2.0- of Atom-structuur aangetroffen in bronrespons.',
      items: [],
    };
  }

  const requiresKeywordFilter = isSecondary
    ? Boolean(sourceConfig.secondaryRequiresKeywordFilter ?? sourceConfig.requiresKeywordFilter)
    : Boolean(sourceConfig.requiresKeywordFilter);

  const minDate = typeof sourceConfig.minPublishedDate === 'string' ? sourceConfig.minPublishedDate : null;
  const items = [];

  for (const rawItem of feed.items) {
    const rawTitle = sanitizeUntrustedText(rawItem.title, { maxLength: 280 });
    const rawDesc = sanitizeUntrustedText(rawItem.description || rawItem.contentEncoded || '', {
      maxLength: 2000,
    });
    const link = typeof rawItem.link === 'string' ? rawItem.link.trim() : '';

    if (!rawTitle && !rawDesc) continue;
    if (!link) continue;

    // Raad van State adviezen: <title> is only dossier code (e.g. W12.26.00301/III),
    // while <description> holds the actual subject ("Wet financiering kinderopvang.").
    let title = rawTitle;
    let description = rawDesc;
    let itemKeySource = rawItem.guid || link || rawTitle;

    if (
      sourceConfig.sourceId === 'raadvanstate' &&
      /^W\d{2}\.\d{2}\.\d+\//i.test(rawTitle) &&
      rawDesc
    ) {
      const cleanSubject = rawDesc.replace(/\.+$/, '');
      title = `${cleanSubject} (advies ${rawTitle})`;
      description = `Advies van de Raad van State (${rawTitle}): ${rawDesc}`;
      itemKeySource = rawTitle;
    }

    // Parse published date honestly — NEVER fabricate a date when missingPubDate is true or <pubDate> is absent.
    const publishedAt = sourceConfig.missingPubDate ? null : parseToIsoDate(rawItem.pubDate);

    // Apply minPublishedDate filter (e.g. ggdghor >= 2025-01-01)
    if (minDate) {
      if (!publishedAt || publishedAt < minDate) {
        continue;
      }
    }

    const itemKey = slugifyId(itemKeySource, 80);
    items.push({
      sourceConfigId: sourceConfig.sourceId,
      sourceId: `${sourceConfig.sourceId}:${itemKey}`,
      title: title || description.slice(0, 120),
      description,
      publishedAt,
      effectiveDate: null,
      sourceUrl: link,
      sourceName: sourceConfig.name,
      sourceDomain: sourceConfig.domain,
      defaultLegalStatusCode: sourceConfig.defaultLegalStatusCode,
      allowedDomains: sourceConfig.allowedDomains || [],
      requiresKeywordFilter,
      publicationType: rawItem.categories[0] || null,
      rawMeta: {
        guid: rawItem.guid,
        creator: rawItem.creator ? sanitizeUntrustedText(rawItem.creator, { maxLength: 120 }) : null,
        categories: rawItem.categories.map((c) => sanitizeUntrustedText(c, { maxLength: 80 })).filter(Boolean),
        isSecondary,
        feedLastBuildDate: feed.lastBuildDate ? parseToIsoDate(feed.lastBuildDate) : null,
      },
    });
  }

  return { ok: true, errorMessage: null, items };
}

async function fetchSingleFeed(url, sourceConfig, options, isSecondary) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const timeoutMs = options.timeoutMs || 15000;
  const userAgent = options.userAgent || DEFAULT_USER_AGENT;

  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.1',
        'Accept-Encoding': 'gzip, deflate',
        'User-Agent': userAgent,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    const httpStatus = res.status;
    const contentType = res.headers?.get?.('content-type') || '';
    const body = await res.text();

    if (!res.ok) {
      return {
        ok: false,
        httpStatus,
        errorMessage: `HTTP ${httpStatus} ontvangen van ${sourceConfig.domain} (bron niet bereikbaar of toegang geweigerd).`,
        items: [],
      };
    }

    const htmlCheck = detectNonXmlResponse(body, contentType);
    if (htmlCheck.isHtmlOrChallenge) {
      return {
        ok: false,
        httpStatus,
        errorMessage: htmlCheck.reason,
        items: [],
      };
    }

    const parsed = parseRssPayload(body, sourceConfig, { isSecondary });
    if (!parsed.ok) {
      return {
        ok: false,
        httpStatus,
        errorMessage: parsed.errorMessage,
        items: [],
      };
    }

    return {
      ok: true,
      httpStatus,
      errorMessage: null,
      items: parsed.items,
    };
  } catch (err) {
    const msg = err && err.name === 'TimeoutError'
      ? `Time-out na ${Math.round(timeoutMs / 1000)}s bij ophalen van ${sourceConfig.domain}.`
      : `Netwerkfout bij ophalen van ${sourceConfig.domain}: ${err?.message || 'onbekende fout'}.`;
    return {
      ok: false,
      httpStatus: null,
      errorMessage: msg,
      items: [],
    };
  }
}

/**
 * Fetches and parses RSS/Atom feeds (primary + optional secondaryEndpoints) for a source.
 *
 * @param {object} sourceConfig
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number, userAgent?: string, now?: Date }} [options]
 */
export async function fetchFromSource(sourceConfig, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const base = {
    sourceId: sourceConfig.sourceId,
    name: sourceConfig.name,
    domain: sourceConfig.domain,
    url: sourceConfig.homepageUrl,
    mode: sourceConfig.mode,
    lastCheckedAt: now.toISOString(),
    itemsQueuedAsConcept: 0,
  };

  if (!sourceConfig.endpoint) {
    return {
      ...base,
      status: 'error',
      httpStatus: null,
      itemsFetched: 0,
      errorMessage: 'Geen RSS-endpoint geconfigureerd voor deze bron.',
      items: [],
    };
  }

  const primary = await fetchSingleFeed(sourceConfig.endpoint, sourceConfig, options, false);
  const secondaryUrls = Array.isArray(sourceConfig.secondaryEndpoints)
    ? sourceConfig.secondaryEndpoints.filter((u) => typeof u === 'string' && u.trim())
    : [];

  const secondaryResults = [];
  for (const secUrl of secondaryUrls) {
    secondaryResults.push(await fetchSingleFeed(secUrl, sourceConfig, options, true));
  }

  const allResults = [primary, ...secondaryResults];
  const succeeded = allResults.filter((r) => r.ok);
  const failed = allResults.filter((r) => !r.ok);
  const combinedItems = succeeded.flatMap((r) => r.items);

  if (succeeded.length === allResults.length) {
    return {
      ...base,
      status: 'ok',
      httpStatus: primary.httpStatus,
      itemsFetched: combinedItems.length,
      errorMessage: null,
      items: combinedItems,
    };
  }

  if (succeeded.length > 0) {
    return {
      ...base,
      status: 'degraded',
      httpStatus: primary.httpStatus ?? succeeded[0].httpStatus,
      itemsFetched: combinedItems.length,
      errorMessage: failed.map((f) => f.errorMessage).filter(Boolean).join(' '),
      items: combinedItems,
    };
  }

  return {
    ...base,
    status: 'error',
    httpStatus: primary.httpStatus,
    itemsFetched: 0,
    errorMessage: primary.errorMessage || 'Bron kon niet worden opgehaald.',
    items: [],
  };
}
