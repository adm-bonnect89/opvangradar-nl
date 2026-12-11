/**
 * OpvangRadar NL — KOOP BWB SRU 1.2 Connector (wetten.overheid.nl)
 *
 * Parses zoekservice.overheid.nl BWB SRU 1.2 responses.
 * Prefers the currently active consolidated version (geldigheidsperiode_einddatum === '9999-12-31')
 * and constructs canonical `https://wetten.overheid.nl/{identifier}/{startDate}` permalinks.
 */

import { parseToIsoDate, sanitizeUntrustedText, slugifyId } from '../utils/sanitize.mjs';
import {
  detectNonXmlResponse,
  extractElementsByLocalName,
  extractFirstTextByLocalName,
  extractSruDiagnostics,
} from '../utils/xmlParser.mjs';

const DEFAULT_USER_AGENT = 'OpvangRadarNL/1.0 (+https://opvangradar.nl; officiele-bronlezer)';

/**
 * Pure parser for KOOP BWB SRU 1.2 XML payloads.
 *
 * @param {string} xml
 * @param {object} sourceConfig
 * @returns {{ ok: boolean, errorMessage: string | null, items: object[] }}
 */
export function parseKoopBwbSru12Payload(xml, sourceConfig) {
  const diagnostics = extractSruDiagnostics(xml);
  if (diagnostics.length > 0) {
    const details = diagnostics
      .map((d) => [d.message, d.details].filter(Boolean).join(': '))
      .filter(Boolean)
      .join('; ');
    return {
      ok: false,
      errorMessage: `KOOP BWB SRU 1.2 foutmelding: ${details || 'onbekende SRU-diagnose'}.`,
      items: [],
    };
  }

  if (!xml.toLowerCase().includes('searchretrieveresponse')) {
    return {
      ok: false,
      errorMessage: 'Geen geldige KOOP BWB SRU 1.2 searchRetrieveResponse aangetroffen.',
      items: [],
    };
  }

  const recordEls = extractElementsByLocalName(xml, 'record');
  const candidatesByBwbId = new Map();

  for (const rec of recordEls) {
    const inner = rec.innerXml;
    const identifier = extractFirstTextByLocalName(inner, 'identifier');
    const title = sanitizeUntrustedText(extractFirstTextByLocalName(inner, 'title') || '', {
      maxLength: 240,
    });
    const authority = sanitizeUntrustedText(extractFirstTextByLocalName(inner, 'authority') || '', {
      maxLength: 140,
    });
    const type = sanitizeUntrustedText(extractFirstTextByLocalName(inner, 'type') || 'regeling', {
      maxLength: 60,
    });
    const startDatumRaw = extractFirstTextByLocalName(inner, 'geldigheidsperiode_startdatum');
    const eindDatumRaw = extractFirstTextByLocalName(inner, 'geldigheidsperiode_einddatum');
    const modifiedRaw = extractFirstTextByLocalName(inner, 'modified');
    const createdRaw = extractFirstTextByLocalName(inner, 'created');
    const domein = sanitizeUntrustedText(extractFirstTextByLocalName(inner, 'overheidsdomein') || '', {
      maxLength: 120,
    });

    if (!identifier || !title) continue;

    const startDate = parseToIsoDate(startDatumRaw);
    const eindDate = parseToIsoDate(eindDatumRaw);
    const modifiedDate = parseToIsoDate(modifiedRaw) || parseToIsoDate(createdRaw) || startDate;
    const isActive = eindDatumRaw === '9999-12-31' || eindDate === '9999-12-31';

    const candidate = {
      identifier: identifier.trim(),
      title,
      authority,
      type,
      startDate,
      eindDate,
      isActive,
      modifiedDate,
      domein,
    };

    const existing = candidatesByBwbId.get(candidate.identifier);
    if (!existing) {
      candidatesByBwbId.set(candidate.identifier, candidate);
    } else {
      // Prefer active state (einddatum === 9999-12-31), then latest startDate
      const replace =
        (candidate.isActive && !existing.isActive) ||
        (candidate.isActive === existing.isActive &&
          (candidate.startDate || '') > (existing.startDate || ''));
      if (replace) {
        candidatesByBwbId.set(candidate.identifier, candidate);
      }
    }
  }

  const items = [];
  for (const c of candidatesByBwbId.values()) {
    const versionDate = c.startDate || c.modifiedDate;
    const sourceUrl = versionDate
      ? `https://wetten.overheid.nl/${encodeURIComponent(c.identifier)}/${versionDate}`
      : `https://wetten.overheid.nl/${encodeURIComponent(c.identifier)}`;

    const descParts = [
      `Geldende geconsolideerde ${c.type} (${c.identifier})`,
      c.startDate ? `geldig vanaf ${c.startDate}` : null,
      c.authority ? `verantwoordelijk ministerie: ${c.authority}` : null,
      c.domein ? `domein: ${c.domein}` : null,
    ].filter(Boolean);

    const itemKey = versionDate
      ? `${c.identifier.toLowerCase()}-${versionDate}`
      : slugifyId(c.identifier, 64);

    items.push({
      sourceConfigId: sourceConfig.sourceId,
      sourceId: `${sourceConfig.sourceId}:${itemKey}`,
      title: `${c.title} (${c.identifier})`,
      description: sanitizeUntrustedText(`${descParts.join('; ')}.`, { maxLength: 1200 }),
      publishedAt: c.modifiedDate,
      effectiveDate: c.startDate,
      sourceUrl,
      sourceName: `Wetten.overheid.nl (${c.identifier})`,
      sourceDomain: sourceConfig.domain,
      defaultLegalStatusCode: sourceConfig.defaultLegalStatusCode,
      allowedDomains: sourceConfig.allowedDomains || [],
      requiresKeywordFilter: Boolean(sourceConfig.requiresKeywordFilter),
      publicationType: c.type,
      rawMeta: {
        bwbId: c.identifier,
        geldigheidsperiodeStartdatum: c.startDate,
        geldigheidsperiodeEinddatum: c.eindDate,
        isActive: c.isActive,
      },
    });
  }

  return { ok: true, errorMessage: null, items };
}

/**
 * Fetches and parses BWB law states from KOOP BWB SRU 1.2.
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
      errorMessage: 'Geen KOOP BWB SRU 1.2 endpoint geconfigureerd.',
      items: [],
    };
  }

  try {
    const res = await fetchImpl(sourceConfig.endpoint, {
      method: 'GET',
      headers: {
        Accept: 'application/xml, text/xml;q=0.9, */*;q=0.1',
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
        ...base,
        status: 'error',
        httpStatus,
        itemsFetched: 0,
        errorMessage: `HTTP ${httpStatus} ontvangen van KOOP BWB SRU 1.2 (${sourceConfig.domain}).`,
        items: [],
      };
    }

    const htmlCheck = detectNonXmlResponse(body, contentType);
    if (htmlCheck.isHtmlOrChallenge) {
      return {
        ...base,
        status: 'error',
        httpStatus,
        itemsFetched: 0,
        errorMessage: htmlCheck.reason,
        items: [],
      };
    }

    const parsed = parseKoopBwbSru12Payload(body, sourceConfig);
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
          ? `Time-out bij ophalen van KOOP BWB SRU 1.2 (${sourceConfig.domain}).`
          : `Netwerkfout bij ophalen van KOOP BWB SRU 1.2: ${err?.message || 'onbekende fout'}.`,
      items: [],
    };
  }
}
