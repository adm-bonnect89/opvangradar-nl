/**
 * OpvangRadar NL — KOOP SRU 2.0 Connector (officielebekendmakingen.nl)
 *
 * Parses repository.overheid.nl SRU 2.0 XML responses using namespace-agnostic
 * local-name matching (handles dynamic JAXB prefixes like <ns5:diagnostic>,
 * <overheidwetgeving:publicatienaam>, <gzd:preferredUrl>, etc.).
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
 * Pure parser for KOOP SRU 2.0 XML payloads.
 *
 * @param {string} xml
 * @param {object} sourceConfig
 * @returns {{ ok: boolean, errorMessage: string | null, items: object[] }}
 */
export function parseKoopSru2Payload(xml, sourceConfig) {
  const diagnostics = extractSruDiagnostics(xml);
  if (diagnostics.length > 0) {
    const details = diagnostics
      .map((d) => [d.message, d.details].filter(Boolean).join(': '))
      .filter(Boolean)
      .join('; ');
    return {
      ok: false,
      errorMessage: `KOOP SRU 2.0 foutmelding: ${details || 'onbekende SRU-diagnose'}.`,
      items: [],
    };
  }

  if (!xml.toLowerCase().includes('searchretrieveresponse')) {
    return {
      ok: false,
      errorMessage: 'Geen geldige KOOP SRU 2.0 searchRetrieveResponse aangetroffen.',
      items: [],
    };
  }

  const recordEls = extractElementsByLocalName(xml, 'record');
  const items = [];

  for (const rec of recordEls) {
    const inner = rec.innerXml;
    const identifier = extractFirstTextByLocalName(inner, 'identifier');
    const docTitle = extractFirstTextByLocalName(inner, 'documenttitel');
    const dcTitle = extractFirstTextByLocalName(inner, 'title');
    const dossierTitle = extractFirstTextByLocalName(inner, 'dossiertitel');
    const publicatienaam = extractFirstTextByLocalName(inner, 'publicatienaam');
    const subrubriek = extractFirstTextByLocalName(inner, 'subrubriek');
    const creator = extractFirstTextByLocalName(inner, 'creator');
    const subject = extractFirstTextByLocalName(inner, 'subject');
    const preferredUrl = extractFirstTextByLocalName(inner, 'preferredUrl');

    const issued = extractFirstTextByLocalName(inner, 'issued');
    const available = extractFirstTextByLocalName(inner, 'available');
    const modified = extractFirstTextByLocalName(inner, 'modified');
    const dcDate = extractFirstTextByLocalName(inner, 'date');

    const title = sanitizeUntrustedText(docTitle || dcTitle || '', { maxLength: 280 });
    if (!title) continue;

    let sourceUrl = preferredUrl ? preferredUrl.trim() : '';
    if (!sourceUrl && identifier && typeof sourceConfig.canonicalItemUrlTemplate === 'string') {
      sourceUrl = sourceConfig.canonicalItemUrlTemplate.replace(
        '{identifier}',
        encodeURIComponent(identifier.trim())
      );
    }
    if (!sourceUrl) continue;

    const publishedAt =
      parseToIsoDate(issued) ||
      parseToIsoDate(available) ||
      parseToIsoDate(modified) ||
      parseToIsoDate(dcDate);

    // Build informative plain-Dutch description from verified OWMS metadata fields
    const pubLabel = publicatienaam
      ? subrubriek
        ? `${publicatienaam} (${subrubriek})`
        : publicatienaam
      : 'Officiële bekendmaking';
    const leadParts = [pubLabel];
    if (creator) {
      leadParts.push(`van ${creator}`);
    }
    const leadSentence = `${leadParts.join(' ')}: ${title}.`;

    const extraParts = [];
    if (dossierTitle && dossierTitle !== title) {
      extraParts.push(`Dossier: ${dossierTitle}.`);
    } else if (dcTitle && dcTitle !== title) {
      extraParts.push(`${dcTitle}.`);
    }
    if (subject) {
      extraParts.push(`Onderwerp: ${subject}.`);
    }

    const description =
      sanitizeUntrustedText([leadSentence, ...extraParts].join(' '), { maxLength: 1600 }) || title;
    const itemKey = identifier ? identifier.trim().toLowerCase() : slugifyId(title, 64);
    const sourceName =
      publicatienaam && identifier
        ? sanitizeUntrustedText(`${publicatienaam} (${identifier})`, { maxLength: 120 })
        : sourceConfig.name;

    items.push({
      sourceConfigId: sourceConfig.sourceId,
      sourceId: `${sourceConfig.sourceId}:${itemKey}`,
      title,
      description,
      publishedAt,
      effectiveDate: null,
      sourceUrl,
      sourceName,
      sourceDomain: sourceConfig.domain,
      defaultLegalStatusCode: sourceConfig.defaultLegalStatusCode,
      allowedDomains: sourceConfig.allowedDomains || [],
      requiresKeywordFilter: Boolean(sourceConfig.requiresKeywordFilter),
      publicationType: publicatienaam ? sanitizeUntrustedText(publicatienaam, { maxLength: 60 }) : null,
      rawMeta: {
        identifier: identifier || null,
        publicatienaam: publicatienaam || null,
        subrubriek: subrubriek || null,
        creator: creator ? sanitizeUntrustedText(creator, { maxLength: 120 }) : null,
      },
    });
  }

  return { ok: true, errorMessage: null, items };
}

/**
 * Fetches and parses official publications from KOOP SRU 2.0.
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
      errorMessage: 'Geen KOOP SRU 2.0 endpoint geconfigureerd.',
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
        errorMessage: `HTTP ${httpStatus} ontvangen van KOOP SRU 2.0 (${sourceConfig.domain}).`,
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

    const parsed = parseKoopSru2Payload(body, sourceConfig);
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
          ? `Time-out bij ophalen van KOOP SRU 2.0 (${sourceConfig.domain}).`
          : `Netwerkfout bij ophalen van KOOP SRU 2.0: ${err?.message || 'onbekende fout'}.`,
      items: [],
    };
  }
}
