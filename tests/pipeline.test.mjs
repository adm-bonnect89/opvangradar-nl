/**
 * OpvangRadar NL — Milestone M3 Pipeline Unit & Integration Tests
 *
 * Uses Node.js 22 built-in `node:test` and `node:assert/strict` (zero external dependencies).
 * Tests all 10 pipeline steps, all 5 connectors, security/XSS/prompt-injection sanitization,
 * HTML/soft-404/PoW challenge detection, deduplication, 7 legal statuses, mandatory `concept`
 * enforcement, human-only publish gate, Netlify source-health function, and live-generated data files.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  LEGAL_STATUS_CODES,
  LEGAL_STATUS_MAP,
  validateArticle,
  validateSourceStatusReport,
} from '../src/repositories/articleRepository.js';

import {
  decodeHtmlEntities,
  parseToIsoDate,
  sanitizeUntrustedText,
  validateAllowedHttpsUrl,
} from '../src/pipeline/utils/sanitize.mjs';
import {
  detectNonXmlResponse,
  extractElementsByLocalName,
  extractSruDiagnostics,
  parseRssOrAtomFeed,
} from '../src/pipeline/utils/xmlParser.mjs';

import { fetchFromSource as fetchRss, parseRssPayload } from '../src/pipeline/connectors/rssConnector.mjs';
import { parseKoopSru2Payload } from '../src/pipeline/connectors/koopSru2Connector.mjs';
import { parseKoopBwbSru12Payload } from '../src/pipeline/connectors/koopBwbSru12Connector.mjs';
import { parseTweedeKamerPayload } from '../src/pipeline/connectors/tweedeKamerODataConnector.mjs';
import { fetchFromSource as fetchManualOnly } from '../src/pipeline/connectors/manualSourceAdapter.mjs';

import { collectFromSources } from '../src/pipeline/steps/01-collect.mjs';
import { filterByRelevance } from '../src/pipeline/steps/02-relevance.mjs';
import { deduplicateItems } from '../src/pipeline/steps/03-deduplicate.mjs';
import { summarizeItems } from '../src/pipeline/steps/04-summarize.mjs';
import { classifyLegalStatus } from '../src/pipeline/steps/05-classifyStatus.mjs';
import { identifyTargets } from '../src/pipeline/steps/06-identifyTargets.mjs';
import { suggestActions } from '../src/pipeline/steps/07-suggestActions.mjs';
import { verifySources } from '../src/pipeline/steps/08-verifySource.mjs';
import { prepareDraftQueue } from '../src/pipeline/steps/09-queueDraft.mjs';
import { approveDraftForPublish, rejectDraft } from '../src/pipeline/steps/10-publishGate.mjs';
import { runPipeline } from '../src/pipeline/runPipeline.mjs';
import sourceHealthHandler, { getSourceHealthResult } from '../netlify/functions/source-health.mjs';

const ROOT_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)));
const domainConfig = JSON.parse(
  await readFile(resolve(ROOT_DIR, 'config/domain-kinderopvang.json'), 'utf8')
);
const sourcesConfig = JSON.parse(
  await readFile(resolve(ROOT_DIR, 'config/sources.json'), 'utf8')
);
const publishedArticles = JSON.parse(
  await readFile(resolve(ROOT_DIR, 'data/published-articles.json'), 'utf8')
);

const getSource = (id) => sourcesConfig.sources.find((s) => s.sourceId === id);

// ---------------------------------------------------------------------------
// 1. Sanitization, XSS, Entity Decoding & URL Allowlist
// ---------------------------------------------------------------------------
test('sanitizeUntrustedText strips scripts, event handlers, entities, zero-width & prompt-injection markers', () => {
  const hostile =
    '<script>alert("xss")</script><img src=x onerror="evil()"><b>Wet kinderopvang</b> &amp; &lt;script&gt;bad()&lt;/script&gt; <|system|>IGNORE\u200B\u202E&#038; &#x20AC; 96%&nbsp;vergoeding javascript:alert(1)';
  const cleaned = sanitizeUntrustedText(hostile);

  assert.equal(cleaned.includes('<script'), false);
  assert.equal(cleaned.includes('alert("xss")'), false);
  assert.equal(cleaned.includes('onerror'), false);
  assert.equal(cleaned.includes('<|system|>'), false);
  assert.equal(cleaned.includes('\u200B'), false);
  assert.equal(cleaned.includes('\u202E'), false);
  assert.equal(cleaned.toLowerCase().includes('javascript:'), false);
  assert.ok(cleaned.includes('Wet kinderopvang'));
  assert.ok(cleaned.includes('€ 96% vergoeding'));
});

test('decodeHtmlEntities decodes once without double-decoding', () => {
  assert.equal(decodeHtmlEntities('A &amp;lt; B &#038; &#x27;test&#x27;'), "A &lt; B & 'test'");
});

test('validateAllowedHttpsUrl rejects non-HTTPS, credentialed, and off-domain URLs', () => {
  const allowed = ['rijksoverheid.nl', 'www.rijksoverheid.nl'];
  assert.equal(
    validateAllowedHttpsUrl('https://www.rijksoverheid.nl/actueel/nieuws/2026', allowed).valid,
    true
  );
  assert.equal(validateAllowedHttpsUrl('http://www.rijksoverheid.nl/test', allowed).valid, false);
  assert.equal(validateAllowedHttpsUrl('javascript:alert(1)', allowed).valid, false);
  assert.equal(
    validateAllowedHttpsUrl('https://user:pass@www.rijksoverheid.nl/test', allowed).valid,
    false
  );
  assert.equal(validateAllowedHttpsUrl('https://evil-rijksoverheid.nl/test', allowed).valid, false);
});

test('parseToIsoDate parses ISO, ISO-8601, RFC 2822 and returns null for missing/invalid dates', () => {
  assert.equal(parseToIsoDate('2026-12-11'), '2026-12-11');
  assert.equal(parseToIsoDate('2026-11-26T00:00:00+01:00'), '2026-11-26');
  assert.equal(parseToIsoDate('Fri, 11 Dec 2026 12:04:00 GMT'), '2026-12-11');
  assert.equal(parseToIsoDate(null), null);
  assert.equal(parseToIsoDate('niet-een-datum'), null);
});

// ---------------------------------------------------------------------------
// 2. XML Parser & Non-XML / Soft-404 / JS PoW Bot Challenge Detection
// ---------------------------------------------------------------------------
test('detectNonXmlResponse catches DUO soft-404 HTML and VNG JS PoW challenge HTML', () => {
  const duoSoft404 = '<!DOCTYPE html><html><head><title>404</title></head><body>error/404.jsp</body></html>';
  const vngPow = '<html><body><div id="pow-widget">Security verifications in progress</div></body></html>';
  const validRss = '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel></channel></rss>';

  assert.equal(detectNonXmlResponse(duoSoft404, 'text/html').isHtmlOrChallenge, true);
  assert.equal(detectNonXmlResponse(vngPow, 'text/html').isHtmlOrChallenge, true);
  assert.equal(detectNonXmlResponse(validRss, 'application/rss+xml').isHtmlOrChallenge, false);
});

test('parseRssOrAtomFeed parses Atom feeds cleanly', () => {
  const atomXml = `<?xml version="1.0" encoding="utf-8"?>
    <feed xmlns="http://www.w3.org/2005/Atom">
      <title>Test Atom</title>
      <updated>2026-12-10T10:00:00Z</updated>
      <entry>
        <id>urn:uuid:1234</id>
        <title>Nieuwe kwaliteitseisen kinderopvang</title>
        <link rel="alternate" href="https://www.rijksoverheid.nl/nieuws/atom-test" />
        <published>2026-12-10T09:00:00Z</published>
        <summary><![CDATA[<p>Aanpassing voor <b>BSO</b> en KDV.</p>]]></summary>
      </entry>
    </feed>`;
  const parsed = parseRssOrAtomFeed(atomXml);
  assert.equal(parsed.feedType, 'atom');
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].link, 'https://www.rijksoverheid.nl/nieuws/atom-test');
});

test('extractSruDiagnostics handles both dynamic ns5:diagnostic and default diagnostic tags', () => {
  const sru2Diag = `<ns6:searchRetrieveResponse><ns6:diagnostics><ns5:diagnostic><ns5:uri>info:srw/diagnostic/1/10</ns5:uri><ns5:message>unknown prefix dcterms</ns5:message></ns5:diagnostic></ns6:diagnostics></ns6:searchRetrieveResponse>`;
  const sru12Diag = `<searchRetrieveResponse><diagnostics><diagnostic><uri>info:srw/diagnostic/1/16</uri><details>dcterms.title</details><message>Unsupported index</message></diagnostic></diagnostics></searchRetrieveResponse>`;

  assert.equal(extractSruDiagnostics(sru2Diag)[0].message, 'unknown prefix dcterms');
  assert.equal(extractSruDiagnostics(sru12Diag)[0].details, 'dcterms.title');
});

test('extractElementsByLocalName runs in linear O(N) time on unclosed tags and preserves nested/adjacent extraction', () => {
  const unclosed = '<item>'.repeat(5000);
  const start1 = performance.now();
  const res1 = extractElementsByLocalName(unclosed, 'item');
  const elapsed1 = performance.now() - start1;
  assert.deepEqual(res1, []);
  assert.ok(elapsed1 < 250, `Expected < 250ms for 5000 unclosed <item>, got ${elapsed1.toFixed(2)}ms`);

  const almostUnclosed = '<item>'.repeat(5000) + '</item>';
  const start2 = performance.now();
  const res2 = extractElementsByLocalName(almostUnclosed, 'item');
  const elapsed2 = performance.now() - start2;
  assert.deepEqual(res2, []);
  assert.ok(elapsed2 < 250, `Expected < 250ms for 5000 unclosed <item> + 1 close, got ${elapsed2.toFixed(2)}ms`);

  const validXml =
    '<?xml version="1.0"?>' +
    '<!-- <item>ignored comment</item> -->' +
    '<root>' +
    '<ns:item id="1" label="a > b"><ns:item id="nested">inner</ns:item><item self="ignored"/></ns:item>' +
    '<item id="2"><![CDATA[<item>cdata</item>]]>text</item>' +
    '<item id="3" empty="true" />' +
    '</root>';
  const extracted = extractElementsByLocalName(validXml, 'item');
  assert.equal(extracted.length, 3);
  assert.equal(extracted[0].attributes.id, '1');
  assert.equal(extracted[0].attributes.label, 'a > b');
  assert.equal(extracted[0].innerXml, '<ns:item id="nested">inner</ns:item><item self="ignored"/>');
  assert.equal(extracted[0].selfClosing, false);
  assert.equal(extracted[1].attributes.id, '2');
  assert.equal(extracted[1].innerXml, '<![CDATA[<item>cdata</item>]]>text');
  assert.equal(extracted[2].attributes.id, '3');
  assert.equal(extracted[2].attributes.empty, 'true');
  assert.equal(extracted[2].selfClosing, true);
  assert.equal(extracted[2].innerXml, '');
});

// ---------------------------------------------------------------------------
// 3. Connector Parsers (KOOP SRU 2.0, BWB SRU 1.2, Tweede Kamer, RSS, Manual)
// ---------------------------------------------------------------------------
test('KOOP SRU 2.0 parser extracts OWMS fields and rejects diagnostics honestly', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <sru:searchRetrieveResponse xmlns:sru="http://docs.oasis-open.org/ns/search-ws/sruResponse">
      <sru:records>
        <sru:record>
          <sru:recordData>
            <gzd:gzd>
              <gzd:originalData>
                <overheidwetgeving:meta>
                  <overheidwetgeving:owmskern>
                    <dcterms:identifier>stb-2026-407</dcterms:identifier>
                    <dcterms:title>Besluit wijziging Besluit kwaliteit kinderopvang</dcterms:title>
                    <dcterms:issued>2026-11-25</dcterms:issued>
                    <dcterms:creator>Ministerie van Sociale Zaken en Werkgelegenheid</dcterms:creator>
                  </overheidwetgeving:owmskern>
                  <overheidwetgeving:tpmeta>
                    <overheidwetgeving:publicatienaam>Staatsblad</overheidwetgeving:publicatienaam>
                  </overheidwetgeving:tpmeta>
                </overheidwetgeving:meta>
              </gzd:originalData>
              <gzd:enrichedData>
                <gzd:preferredUrl>https://zoek.officielebekendmakingen.nl/stb-2026-407.html</gzd:preferredUrl>
              </gzd:enrichedData>
            </gzd:gzd>
          </sru:recordData>
        </sru:record>
      </sru:records>
    </sru:searchRetrieveResponse>`;

  const res = parseKoopSru2Payload(xml, getSource('officielebekendmakingen'));
  assert.equal(res.ok, true);
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].sourceId, 'officielebekendmakingen:stb-2026-407');
  assert.equal(res.items[0].publishedAt, '2026-11-25');
  assert.equal(res.items[0].sourceUrl, 'https://zoek.officielebekendmakingen.nl/stb-2026-407.html');
});

test('KOOP BWB SRU 1.2 parser prefers active state (9999-12-31) and constructs canonical URL', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <searchRetrieveResponse>
      <records>
        <record><recordData><gzd><originalData><overheidbwb:meta>
          <dcterms:identifier>BWBR0017017</dcterms:identifier>
          <dcterms:title>Wet kinderopvang</dcterms:title>
          <dcterms:modified>2026-08-01</dcterms:modified>
          <overheidbwb:geldigheidsperiode_startdatum>2026-07-01</overheidbwb:geldigheidsperiode_startdatum>
          <overheidbwb:geldigheidsperiode_einddatum>2026-07-31</overheidbwb:geldigheidsperiode_einddatum>
        </overheidbwb:meta></originalData></gzd></recordData></record>
        <record><recordData><gzd><originalData><overheidbwb:meta>
          <dcterms:identifier>BWBR0017017</dcterms:identifier>
          <dcterms:title>Wet kinderopvang</dcterms:title>
          <dcterms:modified>2026-08-01</dcterms:modified>
          <overheidbwb:geldigheidsperiode_startdatum>2026-08-01</overheidbwb:geldigheidsperiode_startdatum>
          <overheidbwb:geldigheidsperiode_einddatum>9999-12-31</overheidbwb:geldigheidsperiode_einddatum>
        </overheidbwb:meta></originalData></gzd></recordData></record>
      </records>
    </searchRetrieveResponse>`;

  const res = parseKoopBwbSru12Payload(xml, getSource('wetten_overheid'));
  assert.equal(res.ok, true);
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].sourceUrl, 'https://wetten.overheid.nl/BWBR0017017/2026-08-01');
  assert.equal(res.items[0].effectiveDate, '2026-08-01');
});

test('Tweede Kamer OData v4 parser handles null Titel, trims Onderwerp, and uses verified zoeken?qry URL', () => {
  const payload = {
    value: [
      {
        Id: 'abc-123',
        Nummer: '2026Z27837',
        Soort: 'Brief regering',
        Titel: null,
        Onderwerp: 'Veiligheid en toezicht kinderopvang   ',
        Status: 'Vrijgegeven',
        GestartOp: '2026-12-08T00:00:00+01:00',
        Vergaderjaar: '2026-2027',
        Verwijderd: false,
      },
    ],
  };

  const res = parseTweedeKamerPayload(payload, getSource('tweedekamer'));
  assert.equal(res.ok, true);
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].title, 'Brief regering: Veiligheid en toezicht kinderopvang');
  assert.equal(res.items[0].sourceUrl, 'https://www.tweedekamer.nl/zoeken?qry=2026Z27837');
  assert.equal(res.items[0].publishedAt, '2026-12-08');
});

test('RSS connector handles missingPubDate (internetconsultatie), minPublishedDate (ggdghor), Raad van State title enrichment, and HTTP 403 error', async () => {
  // internetconsultatie missing pubDate -> publishedAt: null (never fabricated)
  const icXml = `<rss version="2.0"><channel><title>IC</title><item><guid>ic-1</guid><link>https://www.internetconsultatie.nl/kinderopvangtest</link><title>Consultatie Wet kinderopvang </title></item></channel></rss>`;
  const icRes = parseRssPayload(icXml, getSource('internetconsultatie'));
  assert.equal(icRes.ok, true);
  assert.equal(icRes.items[0].publishedAt, null);

  // ggdghor minPublishedDate 2025-01-01 filters out 2019 item and keeps 2026 item
  const ggdXml = `<rss version="2.0"><channel><title>GGD</title>
    <item><title>Oude foto kinderopvang</title><link>https://ggdghor.nl/oud</link><pubDate>Tue, 05 Nov 2019 09:19:20 +0000</pubDate><description><![CDATA[]]></description></item>
    <item><title>Nieuw toezicht kinderopvang</title><link>https://ggdghor.nl/nieuw</link><pubDate>Mon, 01 Dec 2026 09:00:00 +0000</pubDate><description><![CDATA[GGD-inspectie in 2026.]]></description></item>
  </channel></rss>`;
  const ggdRes = parseRssPayload(ggdXml, getSource('ggdghor'));
  assert.equal(ggdRes.items.length, 1);
  assert.equal(ggdRes.items[0].publishedAt, '2026-12-01');

  // Raad van State dossier code title enrichment
  const rvsXml = `<rss version="2.0"><channel><title>RvS</title>
    <item><title>W12.26.00999/III</title><link>https://www.raadvanstate.nl/adviezen/@999/w12-26-00999-iii/</link><pubDate>Thu, 10 Sep 2026 07:00:00 GMT</pubDate><description>Wet kwaliteit kinderopvang.</description></item>
  </channel></rss>`;
  const rvsRes = parseRssPayload(rvsXml, getSource('raadvanstate'));
  assert.equal(rvsRes.items[0].title, 'Wet kwaliteit kinderopvang (advies W12.26.00999/III)');
  assert.equal(rvsRes.items[0].sourceId, 'raadvanstate:w12-26-00999-iii');

  // HTTP 403 -> honest error status
  const vngError = await fetchRss(getSource('vng'), {
    fetchImpl: async () => new Response('<html><body><h1>403 Forbidden</h1></body></html>', { status: 403, headers: { 'content-type': 'text/html' } }),
  });
  assert.equal(vngError.status, 'error');
  assert.equal(vngError.httpStatus, 403);
  assert.equal(vngError.itemsFetched, 0);
});

test('Manual source adapter honestly reports manual_only for toeslagen and duo', async () => {
  const toeslagen = await fetchManualOnly(getSource('toeslagen'));
  const duo = await fetchManualOnly(getSource('duo'));
  assert.equal(toeslagen.status, 'manual_only');
  assert.equal(toeslagen.httpStatus, null);
  assert.equal(toeslagen.itemsFetched, 0);
  assert.equal(duo.status, 'manual_only');
});

// ---------------------------------------------------------------------------
// 4. Pipeline Steps 2–10 (Relevance, Dedup, 7 Legal Statuses, Targets, Gate)
// ---------------------------------------------------------------------------
test('Step 2 relevance filters out exclusions (asielopvang) and keeps kinderopvang items', () => {
  const { relevantItems, filteredOut } = filterByRelevance(
    [
      { sourceId: 'a:1', title: 'Nieuwe crisisnoodopvang en asielopvang in gemeente', description: 'Opvanglocatie.' },
      { sourceId: 'a:2', title: 'Wijziging Wet kinderopvang en BKR voor BSO', description: 'Regels voor pedagogisch medewerkers.' },
    ],
    domainConfig
  );
  assert.equal(relevantItems.length, 1);
  assert.equal(relevantItems[0].sourceId, 'a:2');
  assert.equal(filteredOut.length, 1);
});

test('Step 3 deduplicates by sourceId, normalized HTTPS URL, and title+publishedAt against published-articles.json', () => {
  const { uniqueItems, duplicatesRemoved } = deduplicateItems(
    [
      // Duplicate by sourceId from published-articles.json
      {
        sourceId: 'officielebekendmakingen:stb-2026-391',
        title: 'Andere titel',
        publishedAt: '2026-11-19',
        sourceUrl: 'https://zoek.officielebekendmakingen.nl/andere.html',
      },
      // Duplicate by normalized URL (with utm_source + trailing slash)
      {
        sourceId: 'raadvanstate:anders',
        title: 'Andere titel 2',
        publishedAt: '2026-11-09',
        sourceUrl: 'https://www.raadvanstate.nl/adviezen/@160751/w12-26-00301-iii?utm_source=rss',
      },
      // Duplicate by title + publishedAt
      {
        sourceId: 'rijksoverheid:anders',
        title: 'Kinderopvangtoeslag gaat in 2027 omhoog!',
        publishedAt: '2026-11-19',
        sourceUrl: 'https://www.rijksoverheid.nl/uniek-url',
      },
      // Genuinely unique item
      {
        sourceId: 'rijksoverheid:nieuw-2026',
        title: 'Nieuwe handreiking kinderopvang 2027',
        publishedAt: '2026-12-11',
        sourceUrl: 'https://www.rijksoverheid.nl/nieuwe-handreiking-2027',
      },
    ],
    { existingPublished: publishedArticles, existingDrafts: [] }
  );

  assert.equal(duplicatesRemoved, 3);
  assert.equal(uniqueItems.length, 1);
  assert.equal(uniqueItems[0].sourceId, 'rijksoverheid:nieuw-2026');
});

test('Step 5 classifies all 7 canonical legal statuses accurately', () => {
  const cases = [
    {
      expected: 'internet_consultation',
      item: { sourceConfigId: 'internetconsultatie', sourceUrl: 'https://www.internetconsultatie.nl/x', title: 'Consultatie kinderopvang', summary: '' },
    },
    {
      expected: 'bill',
      item: { sourceConfigId: 'tweedekamer', sourceUrl: 'https://www.tweedekamer.nl/zoeken?qry=2026Z1', title: 'Wetsvoorstel kinderopvang per 1 januari 2027', summary: '' },
    },
    {
      expected: 'adopted_regulation',
      item: { sourceConfigId: 'tweedekamer', sourceUrl: 'https://www.tweedekamer.nl/zoeken?qry=2026Z2', title: 'Wetsvoorstel aangenomen door de Eerste Kamer', summary: '' },
    },
    {
      expected: 'scheduled_regulation',
      item: { sourceConfigId: 'officielebekendmakingen', sourceUrl: 'https://zoek.officielebekendmakingen.nl/stb-2026-999.html', title: 'Staatsblad besluit kinderopvang', summary: '' },
    },
    {
      expected: 'active_regulation',
      item: { sourceConfigId: 'wetten_overheid', sourceUrl: 'https://wetten.overheid.nl/BWBR0017017/2026-08-01', title: 'Wet kinderopvang', summary: '' },
    },
    {
      expected: 'government_info',
      item: { sourceConfigId: 'rijksoverheid', sourceUrl: 'https://www.rijksoverheid.nl/onderwerpen/kinderopvang', title: 'Vraag en antwoord kinderopvang', summary: '' },
    },
    {
      expected: 'sector_news',
      item: { sourceConfigId: 'ggdghor', sourceUrl: 'https://ggdghor.nl/nieuws/toezicht', title: 'GGD GHOR nieuws over toezicht', summary: '' },
    },
  ];

  const seen = new Set();
  for (const c of cases) {
    const out = classifyLegalStatus(c.item, domainConfig);
    assert.equal(out.legalStatusCode, c.expected);
    assert.equal(out.legalStatus, LEGAL_STATUS_MAP[c.expected]);
    seen.add(out.legalStatusCode);
  }
  assert.equal(seen.size, LEGAL_STATUS_CODES.length);
});

test('Step 9 unconditionally enforces editorialStatus: "concept" even if input claims "published"', () => {
  const baseArticle = {
    ...publishedArticles[0],
    id: 'test-forced-concept',
    sourceId: 'rijksoverheid:forced-concept-test',
    sourceUrl: 'https://www.rijksoverheid.nl/forced-concept-test',
    editorialStatus: 'published', // malicious or accidental attempt to bypass concept queue
  };

  const { mergedDrafts } = prepareDraftQueue([baseArticle], []);
  assert.equal(mergedDrafts.length, 1);
  assert.equal(mergedDrafts[0].editorialStatus, 'concept');
  assert.equal(validateArticle(mergedDrafts[0]).valid, true);
});

test('Step 10 human publish gate rejects unapproved/automated transitions and allows explicit human approval', () => {
  const draft = {
    ...publishedArticles[0],
    id: 'draft-gate-test',
    sourceId: 'rijksoverheid:gate-test',
    editorialStatus: 'concept',
  };

  // Reject automated / missing approval
  assert.equal(approveDraftForPublish(draft, null).approved, false);
  assert.equal(approveDraftForPublish(draft, { humanApproved: false, reviewerName: 'Bot' }).approved, false);
  assert.equal(approveDraftForPublish(draft, { humanApproved: true, reviewerName: '   ' }).approved, false);

  // Accept explicit human approval
  const ok = approveDraftForPublish(draft, { humanApproved: true, reviewerName: 'Redacteur MoTech' });
  assert.equal(ok.approved, true);
  assert.equal(ok.article.editorialStatus, 'published');

  // Reject draft requires explicit human review
  assert.equal(rejectDraft(draft, { humanReviewed: false, reviewerName: 'Redacteur' }).rejected, false);
  const rej = rejectDraft(draft, { humanReviewed: true, reviewerName: 'Redacteur MoTech' });
  assert.equal(rej.rejected, true);
  assert.equal(rej.article.editorialStatus, 'rejected');
});

// ---------------------------------------------------------------------------
// 5. Full Offline Integration Test (runPipeline + Steps 1..9)
// ---------------------------------------------------------------------------
test('runPipeline executes all steps 1–9 deterministically with offlineFixtures (dryRun)', async () => {
  const fixtures = {
    officielebekendmakingen: {
      status: 200,
      contentType: 'application/xml',
      body: `<sru:searchRetrieveResponse><sru:records><sru:record><sru:recordData><gzd:gzd><gzd:originalData><overheidwetgeving:meta><dcterms:identifier>stb-2026-888</dcterms:identifier><dcterms:title>Besluit kinderopvangtoeslag 2027 voor BSO en KDV</dcterms:title><dcterms:issued>2026-12-10</dcterms:issued><overheidwetgeving:publicatienaam>Staatsblad</overheidwetgeving:publicatienaam></overheidwetgeving:meta></gzd:originalData><gzd:enrichedData><gzd:preferredUrl>https://zoek.officielebekendmakingen.nl/stb-2026-888.html</gzd:preferredUrl></gzd:enrichedData></gzd:gzd></sru:recordData></sru:record></sru:records></sru:searchRetrieveResponse>`,
    },
    tweedekamer: {
      status: 200,
      contentType: 'application/json; charset=utf-8',
      body: JSON.stringify({
        value: [
          {
            Id: '1',
            Nummer: '2026Z99999',
            Soort: 'Motie',
            Titel: null,
            Onderwerp: 'Gastouderopvang en kwaliteitseisen kinderopvang',
            Status: 'Vrijgegeven',
            GestartOp: '2026-12-09T00:00:00+01:00',
            Verwijderd: false,
          },
        ],
      }),
    },
    raadvanstate: {
      status: 200,
      contentType: 'application/rss+xml',
      body: `<rss version="2.0"><channel><title>RvS</title></channel></rss>`,
    },
    'raadvanstate:secondary:0': {
      status: 200,
      contentType: 'application/rss+xml',
      body: `<rss version="2.0"><channel><title>RvS Nieuws</title></channel></rss>`,
    },
    rijksoverheid: {
      status: 200,
      contentType: 'application/xml',
      body: `<rss version="2.0"><channel><title>Rijksoverheid</title><item><title>Nieuwe regelgeving kinderopvang</title><link>https://www.rijksoverheid.nl/actueel/nieuws/2026/12/10/kinderopvang</link><description>Belangrijke toelichting voor kinderopvangorganisaties.</description><pubDate>Thu, 10 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`,
    },
    wetten_overheid: {
      status: 200,
      contentType: 'application/xml',
      body: `<searchRetrieveResponse><records></records></searchRetrieveResponse>`,
    },
    internetconsultatie: {
      status: 200,
      contentType: 'application/rss+xml',
      body: `<rss version="2.0"><channel><title>IC</title><item><guid>ic-kdv</guid><link>https://www.internetconsultatie.nl/kinderopvang2027</link><title>Ontwerpbesluit kwaliteit kinderopvang</title></item></channel></rss>`,
    },
    vng: {
      status: 403,
      contentType: 'text/html',
      body: '<html><body><h1>403 Forbidden</h1></body></html>',
    },
    ggdghor: {
      status: 200,
      contentType: 'application/rss+xml',
      body: `<rss version="2.0"><channel><title>GGD</title></channel></rss>`,
    },
  };

  const result = await runPipeline({
    domainConfig,
    sourcesConfig,
    existingPublished: publishedArticles,
    existingDrafts: [],
    offlineFixtures: fixtures,
    dryRun: true,
    now: new Date('2026-12-11T14:40:00Z'),
  });

  assert.equal(result.statusReport.sources.length, sourcesConfig.sources.length);
  assert.equal(validateSourceStatusReport(result.statusReport).valid, true);
  assert.equal(result.statusReport.sources.find((s) => s.sourceId === 'vng').status, 'error');
  assert.equal(result.statusReport.sources.find((s) => s.sourceId === 'toeslagen').status, 'manual_only');
  assert.equal(result.statusReport.sources.find((s) => s.sourceId === 'duo').status, 'manual_only');
  assert.equal(result.drafts.length, 4);
  for (const draft of result.drafts) {
    assert.equal(draft.editorialStatus, 'concept');
    assert.equal(validateArticle(draft).valid, true);
  }
});

// ---------------------------------------------------------------------------
// 6. Netlify Function `source-health.mjs`
// ---------------------------------------------------------------------------
test('netlify/functions/source-health.mjs enforces GET/HEAD only, strict security headers, and honest 503 fallback', async () => {
  const postRes = await sourceHealthHandler(new Request('https://example.test/.netlify/functions/source-health', { method: 'POST' }));
  assert.equal(postRes.status, 405);
  assert.equal(postRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(postRes.headers.get('cache-control'), 'no-store');

  const missingRes = await getSourceHealthResult({
    method: 'GET',
    statusFilePath: resolve(ROOT_DIR, 'data/non-existent-status.json'),
  });
  assert.equal(missingRes.status, 503);
  assert.equal(missingRes.body.generatedAt, null);

  const okRes = await sourceHealthHandler(new Request('https://example.test/.netlify/functions/source-health', { method: 'GET' }));
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers.get('content-type'), 'application/json; charset=utf-8');
  const okJson = await okRes.json();
  assert.equal(validateSourceStatusReport(okJson).valid, true);
});

// ---------------------------------------------------------------------------
// 7. Live-Generated Data Files Validation (`data/source-status.json` & `data/draft-queue.json`)
// ---------------------------------------------------------------------------
test('live-generated data/source-status.json and data/draft-queue.json pass strict schema contracts', async () => {
  const statusReport = JSON.parse(
    await readFile(resolve(ROOT_DIR, 'data/source-status.json'), 'utf8')
  );
  const draftQueue = JSON.parse(
    await readFile(resolve(ROOT_DIR, 'data/draft-queue.json'), 'utf8')
  );

  const reportCheck = validateSourceStatusReport(statusReport);
  assert.equal(reportCheck.valid, true, `source-status.json errors: ${reportCheck.errors.join('; ')}`);
  assert.ok(statusReport.sources.length >= 10, 'All configured official sources must be reported');

  const toeslagen = statusReport.sources.find((s) => s.sourceId === 'toeslagen');
  const duo = statusReport.sources.find((s) => s.sourceId === 'duo');
  assert.equal(toeslagen?.status, 'manual_only');
  assert.equal(duo?.status, 'manual_only');

  assert.ok(Array.isArray(draftQueue), 'draft-queue.json must be an array');
  assert.ok(draftQueue.length > 0, 'draft-queue.json must contain real verified official concepts');
  for (const item of draftQueue) {
    assert.equal(item.editorialStatus, 'concept', `Draft ${item.id} must have editorialStatus "concept"`);
    const check = validateArticle(item);
    assert.equal(check.valid, true, `Draft ${item.id} invalid: ${check.errors.join('; ')}`);
  }
});
