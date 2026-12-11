# Softwarearchitectuur — OpvangRadar NL

- **Eigenaar**: MoTech Solutions
- **Stack**: Zero-runtime-dependency ES2022 modules + Modulaire CSS (Light/Dark tokens) + Node.js 22 + statische build (`scripts/build.mjs` → `dist/`)
- **Compatibiliteit**: Netlify (`netlify.toml` + `netlify/functions/source-health.mjs`) en P2-migratiepad naar Supabase (`supabase/schema.sql`)

---

## 1. Overzicht van lagen

```
OpvangRadar_NL/
├── src/
│   ├── index.html                  # CSP-veilige shell + PWA manifest/icon links
│   ├── styles/
│   │   ├── tokens.css              # Design tokens voor licht & donker thema
│   │   ├── base.css                # Typografie, skip-link, focus-ring, reset
│   │   └── components.css          # Responsieve kaarten, filters, banners, redactie
│   ├── app/
│   │   ├── main.js                 # View registry, navigatie, SW-registratie, boot
│   │   ├── state.js                # Centrale store + veerkrachtige localStorage-wrapper
│   │   ├── security.js             # Veilige DOM-bouw (el/text/clearChildren) + URL-check
│   │   ├── formatters.js           # NL-datums, leesduur, meervoud, statuslegenda
│   │   ├── theme.js                # Licht/donker thema met prefers-color-scheme
│   │   └── views/                  # newsView, agendaView, actionsView, savedView,
│   │                               # sourcesView, editorialView, feedbackView
│   ├── repositories/
│   │   ├── articleRepository.js    # Abstracte interface + schema-validatie & URL-sanitatie
│   │   ├── staticJsonRepository.js # Pilot v1.0 opslag + localStorage-redactie-overlay
│   │   └── supabaseRepository.js   # P2-stub (0 secrets, gooit not-configured fout)
│   └── pipeline/                   # Server-side/CLI 10-staps nieuwsverwerking (buiten dist/)
│       ├── runPipeline.mjs
│       ├── connectors/             # KOOP SRU 2.0, BWB SRU 1.2, TK OData v4, RSS, manual
│       ├── steps/                  # 01-collect t/m 10-publishGate
│       └── utils/                  # Lineaire XML-parser + strikte tekst/URL-sanitatie
├── config/
│   ├── domain-kinderopvang.json    # Domeinregels (herbruikbaar voor andere sectoren)
│   └── sources.json                # 10 officiële NL-bronnen met protocol & allowlist
├── data/
│   ├── published-articles.json     # 7 menselijk gecontroleerde pilotberichten
│   ├── default-tasks.json          # 7 standaard actiepunten gekoppeld aan artikelen
│   ├── draft-queue.json            # Geïmporteerde berichten (uitsluitend status `concept`)
│   └── source-status.json          # Eerlijk bereikbaarheidsrapport per bron
├── public/                         # PWA-assets (manifest.webmanifest, sw.js, icons/)
├── fallback/index.html             # Ongewijzigde Pilot v0.1 als terugvalversie
├── netlify/functions/
│   └── source-health.mjs           # Read-only endpoint voor bronstatus (GET/HEAD)
├── supabase/schema.sql             # P2 PostgreSQL-schema met RLS (ongebruikt in pilot)
└── scripts/
    ├── build.mjs                   # Bouwt en verifieert deterministische dist/
    └── verify-sources.mjs          # Probeert bronnen live en werkt source-status.json bij
```

---

## 2. Frontendarchitectuur & datastroom

1. **`ArticleRepository`-abstractie** (`src/repositories/articleRepository.js`):
   - Definieert het contract (`getPublishedArticles`, `getDraftArticles`, `getDefaultTasks`, `getSourceStatus`, `approveDraft`, `rejectDraft`, `exportPublishedJson`) en de canonieke schema-validatoren (`validateArticle`, `validateTask`, `validateSourceStatusReport`).
   - In Pilot v1.0 gebruikt `bootApp()` standaard `StaticJsonRepository` met `./data/*.json`.
   - Bij dataverlies of HTTP 500 op `published-articles.json` toont `main.js` direct een foutbanner (*Fout: laden van gegevens mislukt*) met knop *Opnieuw proberen* en een directe link naar `./fallback/index.html`.
   - `getDraftArticles()` heeft een geïsoleerde `.catch(() => [])`, zodat een ontbrekende wachtrij nooit de P0-nieuwsapp blokkeert.

2. **Veerkrachtige browseropslag** (`src/app/state.js`):
   - Gebruikt `createResilientStorage` rondom `localStorage` met `try/catch` en in-memory `Map`-terugvaloptie. Bij `QuotaExceededError` of geblokkeerde cookies blijft de app bruikbaar en toont een `role="status"`-melding.
   - Behoudt de originele sleutels van Pilot v0.1 (`or_target`, `or_saved`, `or_done`, `or_feedback`) en voegt `or_custom_tasks`, `or_theme` en `or_editorial_overlay` toe.

---

## 3. Herbruikbare 10-staps nieuwsverwerking (`src/pipeline/`)

De backend-pijplijn wordt nooit meegebundeld in `dist/` (gecontroleerd door `scripts/build.mjs`), draait lokaal of in CI via `npm run ingest`, en is volledig gedreven door JSON-configuratie (`config/domain-kinderopvang.json` + `config/sources.json`):

1. `01-collect.mjs`: Haalt feeds/API's op via geverifieerde connectoren; `manual_only`-bronnen en netwerk-/HTTP-fouten worden eerlijk vastgelegd.
2. `02-relevance.mjs`: Scoret relevantie en sluit niet-kinderopvangthema's uit (zoals *asielopvang* of *omgevingsvergunning*).
3. `03-deduplicate.mjs`: Dedupliceert op `sourceId`, genormaliseerde HTTPS-URL en `(title, publishedAt)` tegen zowel `published-articles.json` als `draft-queue.json`.
4. `04-summarize.mjs`: Extraheert een leesbare Nederlandse samenvatting en kernwijziging na volledige HTML/script-stripping.
5. `05-classifyStatus.mjs`: Classificeert elk bericht in een van de 7 canonieke juridische statussen.
6. `06-identifyTargets.mjs`: Herkent doelgroepen (`BSO`, `KDV`, `Gastouders`).
7. `07-suggestActions.mjs`: Koppelt praktische actieadviezen op basis van status en categorie.
8. `08-verifySource.mjs`: Controleert HTTPS, domein-allowlist uit `config/sources.json`, datumformaat (`sourceCheckedAt`), verplichte velden en berekent leesduur.
9. `09-queueDraft.mjs`: Zet `editorialStatus` onvoorwaardelijk op `'concept'` en schrijft `data/draft-queue.json` en `data/source-status.json`.
10. `10-publishGate.mjs`: Afzonderlijke menselijke goedkeuringspoort; weigert geautomatiseerde publicatie (`humanApproved !== true`).

---

## 4. Beveiliging, privacy en PWA

- **Geen `innerHTML` en geen inline handlers**: alle DOM-elementen in `src/app/` worden opgebouwd met `document.createElement` en `textContent` (`src/app/security.js`), afgedwongen door `scripts/build.mjs` en E2E-audit `T4-03`.
- **URL-sanitatie**: `sanitizeHttpsUrl()` blokkeert `javascript:`, `http://`, embedded credentials en ongeldige URL's. Alle externe links openen met `target="_blank" rel="noopener noreferrer"`.
- **Strikte Content Security Policy**: gedefinieerd in `netlify.toml` (`for = "/*"`) én als `<meta>`-tag in `src/index.html` (`default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; frame-ancestors 'none'`).
- **Onbetrouwbare invoerbehandeling**: externe XML/RSS/OData-data wordt ontdaan van scripts, HTML-tags, bidi-overrides, zero-width tekens en prompt-injection-delimiters zonder dubbele entiteitsdecodering.
- **PWA (`public/manifest.webmanifest` & `public/sw.js`)**: App-shell caching voor snelle laadtijd; JSON-bestanden onder `/data/` gebruiken **network-first** zodat actuele data en HTTP-fouten nooit worden gemaskeerd door verouderde cache.
- **Geen PII & geen geheimen**: geen accounts, geen tracking, geen API-sleutels in frontend- of servercode.

---

## 5. Voorbereiding op P2 (Supabase)

`supabase/schema.sql` bevat het volledige PostgreSQL-schema voor fase 2 (`sources`, `articles`, `source_fetch_logs`, `editorial_reviews`, `action_templates`) inclusief Row Level Security (RLS) waarbij anonieme lezers uitsluitend `editorial_status = 'published'` mogen inzien en alleen geauthenticeerde redacteuren of `service_role` concepten mogen verwerken.
