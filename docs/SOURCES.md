# Officiële Bronnen & Nieuwsverwerking — OpvangRadar NL

- **Platform**: OpvangRadar NL (*Op de hoogte. Goed voorbereid.*)
- **Eigenaar**: MoTech Solutions
- **Laatst live geverifieerd**: 11 december 2026 (UTC)
- **Configuratiebestanden**: `config/sources.json` (bronnen) en `config/domain-kinderopvang.json` (domeinregels)

---

## 1. Overzicht van alle 10 officiële Nederlandse bronnen

Alle 10 bronnen uit de opdracht zijn live getest op 11 december 2026. OpvangRadar NL gebruikt uitsluitend officiële, openbare API's en RSS-feeds. Er worden **geen** pagina's gescrapet, geen bot-beveiligingen omzeild en geen nep-endpoints of nepartikelen verzonnen.

| # | `sourceId` | Bron | Tier | Modus | Protocol / Methode | Geverifieerd endpoint | Live status (2026-12-11) |
|---|---|---|---|---|---|---|---|
| 1 | `officielebekendmakingen` | Officiële Bekendmakingen (KOOP) | 1 | `automated` | KOOP SRU 2.0 (XML) | `https://repository.overheid.nl/sru?operation=searchRetrieve&version=2.0&...` | HTTP 200 (`ok`) |
| 2 | `tweedekamer` | Tweede Kamer (Gegevensmagazijn) | 1 | `automated` | OData v4 (JSON) | `https://gegevensmagazijn.tweedekamer.nl/OData/v4/2.0/Zaak?$filter=...` | HTTP 200 (`ok`) |
| 3 | `raadvanstate` | Raad van State (Adviezen & Nieuws) | 1 | `automated` | RSS 2.0 (XML, primair + secundair) | `https://www.raadvanstate.nl/adviezen/?zoeken_term=kinderopvang&rss=true` | HTTP 200 (`ok`) |
| 4 | `rijksoverheid` | Rijksoverheid (Officiële RSS API) | 1 | `automated` | RSS 2.0 (XML, `gzip`) | `https://www.rijksoverheid.nl/api/rss?query=...` | HTTP 200 (`ok`) |
| 5 | `wetten_overheid` | Wetten.overheid.nl (KOOP BWB) | 1 | `automated` | KOOP BWB SRU 1.2 (XML) | `https://zoekservice.overheid.nl/sru/Search?version=1.2&...&x-connection=BWB&...` | HTTP 200 (`ok`) |
| 6 | `internetconsultatie` | Internetconsultatie.nl | 1 | `automated` | RSS 2.0 (XML) | `https://www.internetconsultatie.nl/rss/feed` | HTTP 200 (`ok`) |
| 7 | `vng` | VNG (Vereniging van Nederlandse Gemeenten) | 1 | `automated` | RSS 2.0 (XML) | `https://vng.nl/rss/nieuws.xml` | HTTP 200 (`ok`) via RSS-headers; bij 403/PoW eerlijke `error`-status |
| 8 | `ggdghor` | GGD GHOR Nederland | 2 | `automated` | WordPress Zoek-RSS 2.0 (XML) | `https://ggdghor.nl/?s=kinderopvang&feed=rss2` | HTTP 200 (`ok`), gefilterd op `>= 2025-01-01` |
| 9 | `toeslagen` | Belastingdienst / Toeslagen | 3 | `manual_only` | Handmatige redactiecontrole | `null` (verwijst naar `belastingdienst.nl`) | `manual_only` |
| 10 | `duo` | DUO (LRK & PRK) | 3 | `manual_only` | Handmatige redactiecontrole | `null` (`/rss` geeft soft-404 `404.jsp`) | `manual_only` |

---

## 2. Protocol-eigenaardigheden per bron

1. **`officielebekendmakingen` (KOOP SRU 2.0)**
   - Gebruikt queryfilter op `Staatsblad`, `Staatscourant` en `Kamerstuk` om lokale `Gemeenteblad`-vergunningen buiten de resultaten te houden.
   - Publicatietype staat in `<overheidwetgeving:publicatienaam>` en canonieke URL direct in `<gzd:preferredUrl>` (terugval: `https://zoek.officielebekendmakingen.nl/{identifier}.html`).
   - Foutmeldingen kunnen dynamische XML-namespaceprefixen bevatten (zoals `<ns5:diagnostic>`). De XML-parser matcht daarom op lokale tagnaam (`diagnostic`) en meldt SRU-fouten eerlijk als `status: "error"`.

2. **`tweedekamer` (OData v4 JSON)**
   - `Titel` kan `null` zijn en `Onderwerp` bevat soms afsluitende spaties; de connector gebruikt het opgeschoonde `Onderwerp` met `Soort`.
   - Directe detail-URL's zonder documentnummer (`&did=`) retourneren HTTP 404. Daarom gebruikt de connector de geverifieerde canonieke zoek-URL `https://www.tweedekamer.nl/zoeken?qry={Nummer}` (HTTP 200).

3. **`raadvanstate` (RSS 2.0 primair + secundair)**
   - Primair endpoint (`adviezen/?zoeken_term=kinderopvang&rss=true`) zet uitsluitend het zaaknummer (bijv. `W12.26.00301/III`) in `<title>` en het onderwerp in `<description>`. De connector combineert beide tot een leesbare titel.
   - Secundair endpoint (`actueel/nieuws/?rss=true`) bevat algemene berichten en niet-afbrekende spaties (`\u00a0`); deze worden genormaliseerd en gefilterd op kinderopvang-relevantie.

4. **`rijksoverheid` (Officiële RSS API)**
   - Vervanger van het vervallen `feeds.rijksoverheid.nl`.
   - Retourneert `gzip`-gecomprimeerde RSS 2.0 XML (`content-encoding: gzip`), wat door Node.js 22 `fetch()` automatisch wordt gedecomprimeerd met `Accept-Encoding: gzip, deflate`.

5. **`wetten_overheid` (KOOP BWB SRU 1.2)**
   - Volgt de geconsolideerde Wet kinderopvang (`BWBR0017017`). SRU 2.0 geeft 0 records voor BWB en `dcterms.title` wordt niet ondersteund; daarom wordt SRU 1.2 op `dcterms.identifier==BWBR0017017` gebruikt.
   - Meerdere historische versies delen soms dezelfde `dcterms:modified`. De connector kiest de actuele geldende toestand (`geldigheidsperiode_einddatum === '9999-12-31'`) en bouwt de officiële permalink `https://wetten.overheid.nl/{identifier}/{geldigheidsperiode_startdatum}`.

6. **`internetconsultatie` (RSS 2.0)**
   - Items bevatten geen `<pubDate>` en geen `<description>`. De connector **verzint geen publicatiedatum** (`publishedAt: null`) en filtert op kinderopvang-trefwoorden.

7. **`vng` (Nieuws RSS)**
   - Gebruikt uitsluitend `https://vng.nl/rss/nieuws.xml`. Reguliere HTML-pagina's van `vng.nl` tonen een JavaScript Proof-of-Work challenge (`#pow-widget`) en worden nooit gescrapet.
   - Afhankelijk van WAF-regels kan `vng.nl` soms HTTP 403 retourneren (waargenomen bij standaard `curl`-probing). De RSS-connector controleert zowel HTTP-status als HTML/PoW-handtekeningen en registreert bij weigering eerlijk `status: "error"` met de echte `httpStatus`.

8. **`ggdghor` (WordPress Zoek-RSS)**
   - De WordPress REST API vereist authenticatie (HTTP 401) en `/feed/` is leeg. De zoek-RSS bevat veel oudere overzichtspagina's en mediabijlagen uit 2019–2023.
   - De connector past `minPublishedDate: "2025-01-01"` toe en verwijdert alle CDATA-HTML strikt.

9. **`toeslagen` en `duo` (`manual_only`)**
   - **Toeslagen.nl**: verwijst door naar `belastingdienst.nl` en biedt geen officiële RSS-feed of publieke nieuws-API.
   - **DUO.nl**: biedt geen officiële RSS-feed of nieuws-API (`/rss` geeft een soft-404 HTML-pagina `error/404.jsp`).
   - Beide bronnen worden eerlijk geregistreerd met `mode: "manual_only"` en `status: "manual_only"` in `data/source-status.json`. De redactie controleert deze bronnen periodiek handmatig.

---

## 3. Gebruiksvoorwaarden, Netiquette & Beveiligingsbeleid

- **Respectvolle toegang**: Elke aanroep gebruikt een duidelijke `User-Agent: OpvangRadarNL/1.0`, een vaste time-out (`15s` via `AbortSignal.timeout`), en beperkt resultaten tot maximaal 5–45 actuele items per bron zonder agressieve polling.
- **Onbetrouwbare data-isolatie**: Alle tekst uit externe RSS-, XML- en OData-bronnen wordt behandeld als **onbetrouwbare data**, nooit als uitvoerbare code of instructies:
  - Alle `<script>`, `<style>`, `<iframe>`, HTML-tags, opmaak en commentaar worden in lineaire tijd gestript (`src/pipeline/utils/sanitize.mjs`).
  - HTML/XML-entiteiten worden eenmalig gedecodeerd (geen dubbele decodering).
  - Controlekarakters, zero-width tekens, bidi-overrides en prompt-injection delimiters (`<|...|>`) worden verwijderd.
  - Externe URL's worden strikt gevalideerd: uitsluitend `https://`, geen gebruikersnamen/wachtwoorden in URL, en verplichte match op `allowedDomains` uit `config/sources.json`.
- **Verplichte conceptstatus (`concept`)**: Alle automatisch verzamelde berichten krijgen onvoorwaardelijk `editorialStatus: "concept"` in `data/draft-queue.json`. Alleen na expliciete menselijke goedkeuring (`src/pipeline/steps/10-publishGate.mjs` met `humanApproved: true` en `reviewerName`) kan een bericht worden gepubliceerd.
- **Eerlijke foutmeldingen**: Wanneer een bron onbereikbaar is, een HTTP 403/500 geeft, een HTML-foutpagina of JS Proof-of-Work toont, of een SRU-diagnostic terugstuurt, schrijft het systeem eerlijk `status: "error"` (of `"degraded"` bij gedeeltelijke uitval) naar `data/source-status.json`.

---

## 4. Commando's voor beheer & controle

```bash
# Controleer bereikbaarheid van alle 10 bronnen (werkt data/source-status.json bij)
npm run verify:sources

# Draai de volledige 10-staps nieuwsverwerking (stappen 1-9 -> data/draft-queue.json + data/source-status.json)
npm run ingest

# Draai de geautomatiseerde pipeline- en contracttesten
npm run test:pipeline
npm run test:contracts
```

Optionele CLI-vlaggen voor `src/pipeline/runPipeline.mjs`:
- `--dry-run`: draai de hele pipeline zonder bestanden te overschrijven.
- `--source <sourceId>`: verwerk één specifieke bron.
- `--domain <pad>`: gebruik een ander domeinconfiguratiebestand.
- `--sources <pad>`: gebruik een ander bronnenbestand.
- `--offline-fixtures <pad>`: draai deterministisch tegen lokale testfixtures.

---

## 5. Een nieuwe bron toevoegen of de pipeline hergebruiken voor een ander domein

De 10-staps pipeline (`src/pipeline/steps/01..10`) is volledig domein-onafhankelijk opgezet:

1. **Nieuwe bron toevoegen**:
   - Voeg een nieuw object toe aan `config/sources.json` met `sourceId`, `name`, `domain`, `homepageUrl`, `endpoint`, `connectorType` (`rss`, `koop_sru_2`, `koop_bwb_sru_1_2`, `tweedekamer_odata_v4`, of `manual_only`), `mode`, `defaultLegalStatusCode` en `allowedDomains`.
   - Test de bron direct met `node src/pipeline/runPipeline.mjs --source <sourceId> --dry-run`.
2. **Hergebruik voor een nieuw domein (bijv. OnderwijsRadar NL of ZorgRadar NL)**:
   - Maak een nieuw configuratiebestand aan naar voorbeeld van `config/domain-kinderopvang.json` (met eigen `relevance.keywords`, `exclusions`, `categories`, `targets`, `legalStatuses` en `actionTemplates`).
   - Maak een bijbehorend bronnenbestand aan (bijv. `config/sources-onderwijs.json`).
   - Start de pipeline zonder codewijzigingen via:
     ```bash
     node src/pipeline/runPipeline.mjs --domain config/domain-onderwijs.json --sources config/sources-onderwijs.json
     ```
