/**
 * OpvangRadar NL — Zero-Dependency Safe XML Parser (RSS 2.0, Atom, KOOP SRU 1.2 & 2.0)
 *
 * Design guarantees:
 * - Linear-time scanning using indexOf / character loops (zero catastrophic regex backtracking / ReDoS).
 * - Namespace-agnostic local-name matching (handles `<sru:record>`, `<record>`, `<ns5:diagnostic>`, `<diagnostic>`, etc.).
 * - Safe CDATA unwrapping and single-pass entity decoding.
 * - Explicit detection of HTML / soft-404 / JS Proof-of-Work bot-challenge responses.
 */

import { decodeHtmlEntities } from './sanitize.mjs';

/**
 * Detects whether an HTTP response body is an HTML page, soft-404, or JS Proof-of-Work
 * bot-challenge page rather than a valid XML/RSS/Atom/SRU payload.
 *
 * @param {string} body
 * @param {string} [contentType='']
 * @returns {{ isHtmlOrChallenge: boolean, reason: string | null }}
 */
export function detectNonXmlResponse(body, contentType = '') {
  if (typeof body !== 'string' || !body.trim()) {
    return { isHtmlOrChallenge: true, reason: 'Lege respons ontvangen van bron.' };
  }

  const trimmed = body.trim();
  const sample = trimmed.slice(0, 4096).toLowerCase();
  const ct = String(contentType || '').toLowerCase();

  // Specific bot-challenge / JS Proof-of-Work / soft-404 signatures
  if (sample.includes('pow-widget') || sample.includes('security verifications')) {
    return {
      isHtmlOrChallenge: true,
      reason: 'Bron toont een beveiligings- of Proof-of-Work-pagina in plaats van een XML/RSS-feed.',
    };
  }
  if (sample.includes('404.jsp') || sample.includes('pagina niet gevonden')) {
    return {
      isHtmlOrChallenge: true,
      reason: 'Bron retourneerde een soft-404 HTML-pagina in plaats van een XML/RSS-feed.',
    };
  }
  if (sample.includes('403 forbidden') || sample.includes('request forbidden')) {
    return {
      isHtmlOrChallenge: true,
      reason: 'Bron weigerde toegang (403 Forbidden HTML-respons).',
    };
  }

  const startsWithXmlLike =
    sample.startsWith('<?xml') ||
    sample.startsWith('<rss') ||
    sample.startsWith('<feed') ||
    sample.startsWith('<rdf:rdf') ||
    sample.includes('searchretrieveresponse');

  if (sample.startsWith('<!doctype html') || sample.startsWith('<html')) {
    return {
      isHtmlOrChallenge: true,
      reason: 'Bron retourneerde een HTML-pagina in plaats van een XML/RSS-feed.',
    };
  }

  if (ct.includes('text/html') && !startsWithXmlLike) {
    return {
      isHtmlOrChallenge: true,
      reason: `Onverwacht Content-Type (${contentType}) zonder geldige XML/RSS-structuur.`,
    };
  }

  return { isHtmlOrChallenge: false, reason: null };
}

/**
 * Unwraps all `<![CDATA[...]]>` blocks linearly without backtracking.
 *
 * @param {string} input
 * @returns {string}
 */
export function unwrapCdata(input) {
  if (typeof input !== 'string' || !input.includes('<![CDATA[')) {
    return typeof input === 'string' ? input : '';
  }

  let out = '';
  let idx = 0;
  while (idx < input.length) {
    const start = input.indexOf('<![CDATA[', idx);
    if (start === -1) {
      out += input.slice(idx);
      break;
    }
    out += input.slice(idx, start);
    const end = input.indexOf(']]>', start + 9);
    if (end === -1) {
      out += input.slice(start + 9);
      break;
    }
    out += input.slice(start + 9, end);
    idx = end + 3;
  }
  return out;
}

/**
 * Parses attributes from an XML opening tag's attribute substring.
 *
 * @param {string} attrStr
 * @returns {Record<string, string>}
 */
export function parseXmlAttributes(attrStr) {
  const attrs = {};
  if (typeof attrStr !== 'string' || !attrStr.trim()) return attrs;

  let i = 0;
  const len = attrStr.length;
  while (i < len) {
    while (i < len && /\s/.test(attrStr[i])) i++;
    if (i >= len) break;

    const nameStart = i;
    while (i < len && !/[\s=/>]/.test(attrStr[i])) i++;
    const name = attrStr.slice(nameStart, i);
    if (!name) {
      i++;
      continue;
    }

    while (i < len && /\s/.test(attrStr[i])) i++;
    if (attrStr[i] !== '=') {
      attrs[name] = '';
      continue;
    }
    i++; // skip '='
    while (i < len && /\s/.test(attrStr[i])) i++;

    const quote = attrStr[i];
    if (quote === '"' || quote === "'") {
      i++;
      const valStart = i;
      const valEnd = attrStr.indexOf(quote, valStart);
      if (valEnd === -1) {
        attrs[name] = decodeHtmlEntities(attrStr.slice(valStart));
        break;
      }
      attrs[name] = decodeHtmlEntities(attrStr.slice(valStart, valEnd));
      i = valEnd + 1;
    } else {
      const valStart = i;
      while (i < len && !/[\s/>]/.test(attrStr[i])) i++;
      attrs[name] = decodeHtmlEntities(attrStr.slice(valStart, i));
    }
  }

  return attrs;
}

function getLocalName(qualifiedTagName) {
  const colon = qualifiedTagName.indexOf(':');
  return colon === -1 ? qualifiedTagName : qualifiedTagName.slice(colon + 1);
}

/**
 * Linear-time XML element extractor matching by local tag name (ignoring namespace prefix).
 * Properly skips `<![CDATA[...]]>`, `<!--...-->`, and respects nesting depth for the target local name.
 *
 * @param {string} xml
 * @param {string} targetLocalName
 * @returns {Array<{ tagName: string, localName: string, attributes: Record<string, string>, innerXml: string, selfClosing: boolean }>}
 */
export function extractElementsByLocalName(xml, targetLocalName) {
  if (typeof xml !== 'string' || !xml || typeof targetLocalName !== 'string' || !targetLocalName) {
    return [];
  }

  const targetLower = targetLocalName.toLowerCase();
  const results = [];
  const stack = [];
  const len = xml.length;
  let i = 0;

  while (i < len) {
    const lt = xml.indexOf('<', i);
    if (lt === -1) break;

    // Skip CDATA
    if (xml.startsWith('<![CDATA[', lt)) {
      const cdataEnd = xml.indexOf(']]>', lt + 9);
      i = cdataEnd === -1 ? len : cdataEnd + 3;
      continue;
    }

    // Skip comments
    if (xml.startsWith('<!--', lt)) {
      const commentEnd = xml.indexOf('-->', lt + 4);
      i = commentEnd === -1 ? len : commentEnd + 3;
      continue;
    }

    const nextChar = xml[lt + 1];

    // Skip processing instructions (<?...?>)
    if (nextChar === '?') {
      const piEnd = xml.indexOf('?>', lt + 2);
      i = piEnd === -1 ? len : piEnd + 2;
      continue;
    }

    // Skip declarations (<!DOCTYPE ...>, etc.)
    if (nextChar === '!') {
      const declEnd = xml.indexOf('>', lt + 2);
      i = declEnd === -1 ? len : declEnd + 1;
      continue;
    }

    const isClosing = nextChar === '/';
    const nameStart = isClosing ? lt + 2 : lt + 1;

    // Parse tag name
    let nameEnd = nameStart;
    while (nameEnd < len) {
      const code = xml.charCodeAt(nameEnd);
      // Stop on whitespace (\t=9, \n=10, \f=12, \r=13, space=32), '/' (47), or '>' (62)
      if (code === 32 || code === 9 || code === 10 || code === 13 || code === 12 || code === 47 || code === 62) {
        break;
      }
      nameEnd++;
    }

    if (nameEnd === nameStart) {
      i = lt + 1;
      continue;
    }

    const tagName = xml.slice(nameStart, nameEnd);
    const localName = getLocalName(tagName);

    // Find closing '>' of this tag (respecting single and double quotes)
    let gt = nameEnd;
    let inQuote = 0;
    while (gt < len) {
      const code = xml.charCodeAt(gt);
      if (inQuote !== 0) {
        if (code === inQuote) inQuote = 0;
      } else if (code === 34 || code === 39) {
        inQuote = code;
      } else if (code === 62) {
        break;
      }
      gt++;
    }
    if (gt >= len) break;

    if (localName.toLowerCase() === targetLower) {
      if (isClosing) {
        if (stack.length > 0) {
          const opened = stack.pop();
          if (stack.length === 0) {
            results.push({
              tagName: opened.tagName,
              localName: opened.localName,
              attributes: parseXmlAttributes(opened.attrStr),
              innerXml: xml.slice(opened.innerStart, lt),
              selfClosing: false,
            });
          }
        }
      } else {
        const rawAttrPart = xml.slice(nameEnd, gt);
        const trimmedRaw = rawAttrPart.trimEnd();
        const selfClosing = trimmedRaw.endsWith('/');

        if (selfClosing) {
          if (stack.length === 0) {
            const attrStr = trimmedRaw.slice(0, -1);
            results.push({
              tagName,
              localName,
              attributes: parseXmlAttributes(attrStr),
              innerXml: '',
              selfClosing: true,
            });
          }
        } else {
          stack.push({
            tagName,
            localName,
            attrStr: stack.length === 0 ? rawAttrPart : '',
            innerStart: gt + 1,
          });
        }
      }
    }

    i = gt + 1;
  }

  // Any unclosed tags remaining on the stack at EOF are discarded in O(1).
  return results;
}

/**
 * Extracts and decodes the text content of the first element matching `localName`.
 *
 * @param {string} xml
 * @param {string} localName
 * @returns {string | null}
 */
export function extractFirstTextByLocalName(xml, localName) {
  const els = extractElementsByLocalName(xml, localName);
  if (els.length === 0) return null;
  const raw = unwrapCdata(els[0].innerXml);
  const decoded = decodeHtmlEntities(raw).trim();
  return decoded.length > 0 ? decoded : null;
}

/**
 * Extracts and decodes the text content of all elements matching `localName`.
 *
 * @param {string} xml
 * @param {string} localName
 * @returns {string[]}
 */
export function extractAllTextsByLocalName(xml, localName) {
  const els = extractElementsByLocalName(xml, localName);
  const out = [];
  for (const el of els) {
    const raw = unwrapCdata(el.innerXml);
    const decoded = decodeHtmlEntities(raw).trim();
    if (decoded.length > 0) {
      out.push(decoded);
    }
  }
  return out;
}

/**
 * Extracts SRU 1.2 or 2.0 diagnostics regardless of namespace prefix
 * (`<diagnostic>`, `<diag:diagnostic>`, `<ns5:diagnostic>`).
 *
 * @param {string} xml
 * @returns {Array<{ uri: string | null, message: string | null, details: string | null }>}
 */
export function extractSruDiagnostics(xml) {
  const diagEls = extractElementsByLocalName(xml, 'diagnostic');
  return diagEls.map((el) => ({
    uri: extractFirstTextByLocalName(el.innerXml, 'uri'),
    message: extractFirstTextByLocalName(el.innerXml, 'message'),
    details: extractFirstTextByLocalName(el.innerXml, 'details'),
  }));
}

/**
 * Parses an RSS 2.0 or Atom XML feed into a normalized structure.
 *
 * @param {string} xml
 * @returns {{
 *   feedType: 'rss' | 'atom' | 'unknown',
 *   channelTitle: string | null,
 *   lastBuildDate: string | null,
 *   items: Array<{
 *     title: string,
 *     link: string,
 *     guid: string | null,
 *     description: string,
 *     contentEncoded: string,
 *     pubDate: string | null,
 *     categories: string[],
 *     creator: string | null
 *   }>
 * }}
 */
export function parseRssOrAtomFeed(xml) {
  if (typeof xml !== 'string' || !xml.trim()) {
    return { feedType: 'unknown', channelTitle: null, lastBuildDate: null, items: [] };
  }

  const channels = extractElementsByLocalName(xml, 'channel');
  if (channels.length > 0 || extractElementsByLocalName(xml, 'item').length > 0) {
    const channelXml = channels.length > 0 ? channels[0].innerXml : xml;
    const itemEls = extractElementsByLocalName(channelXml, 'item');

    // Extract channel-level metadata by looking before the first <item>
    const firstItemIdx = channelXml.toLowerCase().indexOf('<item');
    const headerXml = firstItemIdx === -1 ? channelXml : channelXml.slice(0, firstItemIdx);

    const channelTitle = extractFirstTextByLocalName(headerXml, 'title');
    const lastBuildDate =
      extractFirstTextByLocalName(headerXml, 'lastBuildDate') ||
      extractFirstTextByLocalName(headerXml, 'pubDate');

    const items = itemEls.map((el) => {
      const inner = el.innerXml;
      const title = extractFirstTextByLocalName(inner, 'title') || '';
      const link = extractFirstTextByLocalName(inner, 'link') || '';
      const guid = extractFirstTextByLocalName(inner, 'guid');
      const description = extractFirstTextByLocalName(inner, 'description') || '';
      const contentEncoded = extractFirstTextByLocalName(inner, 'encoded') || '';
      const pubDate =
        extractFirstTextByLocalName(inner, 'pubDate') ||
        extractFirstTextByLocalName(inner, 'date');
      const categories = extractAllTextsByLocalName(inner, 'category');
      const creator =
        extractFirstTextByLocalName(inner, 'creator') ||
        extractFirstTextByLocalName(inner, 'author');

      return {
        title,
        link,
        guid,
        description,
        contentEncoded,
        pubDate,
        categories,
        creator,
      };
    });

    return { feedType: 'rss', channelTitle, lastBuildDate, items };
  }

  // Atom <feed>
  const feeds = extractElementsByLocalName(xml, 'feed');
  if (feeds.length > 0) {
    const feedXml = feeds[0].innerXml;
    const entryEls = extractElementsByLocalName(feedXml, 'entry');
    const firstEntryIdx = feedXml.toLowerCase().indexOf('<entry');
    const headerXml = firstEntryIdx === -1 ? feedXml : feedXml.slice(0, firstEntryIdx);

    const channelTitle = extractFirstTextByLocalName(headerXml, 'title');
    const lastBuildDate = extractFirstTextByLocalName(headerXml, 'updated');

    const items = entryEls.map((el) => {
      const inner = el.innerXml;
      const title = extractFirstTextByLocalName(inner, 'title') || '';
      const linkEls = extractElementsByLocalName(inner, 'link');
      const altLink =
        linkEls.find((l) => !l.attributes.rel || l.attributes.rel === 'alternate') || linkEls[0];
      const link = (altLink && altLink.attributes.href) || extractFirstTextByLocalName(inner, 'link') || '';
      const guid = extractFirstTextByLocalName(inner, 'id');
      const description = extractFirstTextByLocalName(inner, 'summary') || '';
      const contentEncoded = extractFirstTextByLocalName(inner, 'content') || '';
      const pubDate =
        extractFirstTextByLocalName(inner, 'published') ||
        extractFirstTextByLocalName(inner, 'updated');
      const categories = extractElementsByLocalName(inner, 'category')
        .map((c) => c.attributes.label || c.attributes.term || '')
        .filter(Boolean);
      const creator = extractFirstTextByLocalName(inner, 'name');

      return {
        title,
        link,
        guid,
        description,
        contentEncoded,
        pubDate,
        categories,
        creator,
      };
    });

    return { feedType: 'atom', channelTitle, lastBuildDate, items };
  }

  return { feedType: 'unknown', channelTitle: null, lastBuildDate: null, items: [] };
}
