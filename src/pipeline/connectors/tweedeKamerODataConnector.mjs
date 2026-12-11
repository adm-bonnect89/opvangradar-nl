/**
 * OpvangRadar NL — Tweede Kamer OData v4 JSON Connector
 *
 * Parses gegevensmagazijn.tweedekamer.nl OData v4 `Zaak` payloads.
 * Uses verified HTTP 200 canonical search URL `https://www.tweedekamer.nl/zoeken?qry={Nummer}`
 * because direct detail URLs without `did` return HTTP 404.
 */

import { parseToIsoDate, sanitizeUntrustedText, slugifyId } from '../utils/sanitize.mjs';

const DEFAULT_USER_AGENT = 'OpvangRadarNL/1.0 (+https://opvangradar.nl; officiele-bronlezer)';

/**
 * Pure parser for Tweede Kamer OData v4 JSON payloads.
 *
 * @param {unknown} payload
 * @param {object} sourceConfig
 * @returns {{ ok: boolean, errorMessage: string | null, items: object[] }}
 */
export function parseTweedeKamerPayload(payload, sourceConfig) {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.value)) {
    return {
      ok: false,
      errorMessage: 'Ongeldige Tweede Kamer OData v4 respons: veld "value" ontbreekt of is geen lijst.',
      items: [],
    };
  }

  const items = [];
  for (const zaak of payload.value) {
    if (!zaak || typeof zaak !== 'object') continue;
    if (zaak.Verwijderd === true) continue;

    const nummer = sanitizeUntrustedText(String(zaak.Nummer || ''), { maxLength: 64 });
    const soort = sanitizeUntrustedText(String(zaak.Soort || 'Kamerstuk'), { maxLength: 80 });
    const onderwerp = sanitizeUntrustedText(String(zaak.Onderwerp || ''), { maxLength: 260 });
    const titel =
      typeof zaak.Titel === 'string' ? sanitizeUntrustedText(zaak.Titel, { maxLength: 180 }) : '';
    const status = sanitizeUntrustedText(String(zaak.Status || ''), { maxLength: 80 });
    const vergaderjaar = sanitizeUntrustedText(String(zaak.Vergaderjaar || ''), { maxLength: 32 });

    if (!nummer || !onderwerp) continue;

    const headline = onderwerp.toLowerCase().startsWith(soort.toLowerCase())
      ? onderwerp
      : `${soort}: ${onderwerp}`;

    const descParts = [
      `${soort} (${nummer}) in de Tweede Kamer`,
      vergaderjaar ? `vergaderjaar ${vergaderjaar}` : null,
      titel && titel.toLowerCase() !== onderwerp.toLowerCase() ? `dossier: ${titel}` : null,
      status ? `status: ${status}` : null,
      `onderwerp: ${onderwerp}`,
    ].filter(Boolean);

    const publishedAt = parseToIsoDate(zaak.GestartOp) || parseToIsoDate(zaak.GewijzigdOp);
    const sourceUrl = `https://www.tweedekamer.nl/zoeken?qry=${encodeURIComponent(nummer)}`;
    const itemKey = slugifyId(nummer || String(zaak.Id || onderwerp), 64);

    items.push({
      sourceConfigId: sourceConfig.sourceId,
      sourceId: `${sourceConfig.sourceId}:${itemKey}`,
      title: headline,
      description: sanitizeUntrustedText(`${descParts.join('; ')}.`, { maxLength: 1400 }),
      publishedAt,
      effectiveDate: null,
      sourceUrl,
      sourceName: `Tweede Kamer (${nummer})`,
      sourceDomain: sourceConfig.domain,
      defaultLegalStatusCode: sourceConfig.defaultLegalStatusCode,
      allowedDomains: sourceConfig.allowedDomains || [],
      requiresKeywordFilter: Boolean(sourceConfig.requiresKeywordFilter),
      publicationType: soort,
      rawMeta: {
        nummer,
        soort,
        vergaderjaar: vergaderjaar || null,
        afgedaan: Boolean(zaak.Afgedaan),
      },
    });
  }

  return { ok: true, errorMessage: null, items };
}

/**
 * Fetches and parses Tweede Kamer OData v4 JSON.
 *
 * @param {object} sourceConfig
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number, userAgent?: string, now?: Date }} [options]
 */
export async function fetchFromSource(sourceConfig, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const timeoutMs = options.timeoutMs || 15000;
  const userAgent = options.userAgent || DEFAULT_USER_AGENT;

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
      errorMessage: 'Geen Tweede Kamer OData v4 endpoint geconfigureerd.',
      items: [],
    };
  }

  try {
    const res = await fetchImpl(sourceConfig.endpoint, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, deflate',
        'User-Agent': userAgent,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    const httpStatus = res.status;
    const contentType = (res.headers?.get?.('content-type') || '').toLowerCase();
    const rawBody = await res.text();

    if (!res.ok) {
      return {
        ...base,
        status: 'error',
        httpStatus,
        itemsFetched: 0,
        errorMessage: `HTTP ${httpStatus} ontvangen van Tweede Kamer OData API.`,
        items: [],
      };
    }

    if (contentType && !contentType.includes('json')) {
      return {
        ...base,
        status: 'error',
        httpStatus,
        itemsFetched: 0,
        errorMessage: `Onverwacht Content-Type (${contentType}) ontvangen van Tweede Kamer OData API.`,
        items: [],
      };
    }

    let data;
    try {
      data = JSON.parse(rawBody);
    } catch {
      return {
        ...base,
        status: 'error',
        httpStatus,
        itemsFetched: 0,
        errorMessage: 'Respons van Tweede Kamer OData API is geen geldige JSON.',
        items: [],
      };
    }

    const parsed = parseTweedeKamerPayload(data, sourceConfig);
    if (!parsed.ok) {
      return {
        ...base,
        status: 'error',
        httpStatus,
        itemsFetched: 0,
        errorMessage: parsed.errorMessage,
        items: [],
      };
    }

    return {
      ...base,
      status: 'ok',
      httpStatus,
      itemsFetched: parsed.items.length,
      errorMessage: null,
      items: parsed.items,
    };
  } catch (err) {
    return {
      ...base,
      status: 'error',
      httpStatus: null,
      itemsFetched: 0,
      errorMessage:
        err && err.name === 'TimeoutError'
          ? 'Time-out bij ophalen van Tweede Kamer OData API.'
          : `Netwerkfout bij ophalen van Tweede Kamer OData API: ${err?.message || 'onbekende fout'}.`,
      items: [],
    };
  }
}
