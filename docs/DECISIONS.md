# Architectuur- en Projectbeslissingen (ADR) — OpvangRadar NL

- **Eigenaar**: MoTech Solutions
- **Datum**: 11 december 2026

---

## ADR-01: Zero-runtime-dependency ES2022 + Node.js 22
- **Keuze**: Geen npm-runtimebibliotheken (zoals React, Vite of externe XML/UI-packages) installeren; bouwen met native browser ES2022-modules, CSS Custom Properties en Node.js 22 built-ins (`fetch`, `node:test`, `node:fs/promises`).
- **Reden**: Maximale stabiliteit binnen de pilotdeadline, nul supply-chain-risico's, deterministische builds onder €0, en directe compatibiliteit met Netlify Drop en eenvoudige statische hosting.
- **Gevolg**: De frontend laadt razendsnel zonder bundelstap en blijft onderhoudbaar zonder afhankelijkheidsupdates.

## ADR-02: Pilot v0.1 behouden als ongewijzigde terugvalversie
- **Keuze**: De oorspronkelijke `index.html` (21.012 bytes) is als Git-herstelpunt (`08b97c9`) vastgelegd en byte-identiek gekopieerd naar `fallback/index.html` en `dist/fallback/index.html`.
- **Reden**: Garandeert dat bij een eventuele netwerk-, JSON- of browserfout de geteste Pilot v0.1 altijd direct bereikbaar blijft voor BSO AlShams.

## ADR-03: Verplichte `concept`-status en menselijke publicatiepoort
- **Keuze**: Stappen 1–9 van `src/pipeline/` schrijven uitsluitend naar `data/draft-queue.json` met `editorialStatus: "concept"`. Stap 10 (`10-publishGate.mjs`) weigert elke geautomatiseerde overgang en accepteert alleen expliciete menselijke goedkeuring (`humanApproved: true`).
- **Reden**: Kinderopvangorganisaties mogen nooit misleid worden door ruwe of verkeerd geïnterpreteerde overheidsberichten. De 7 gepubliceerde pilotitems blijven onaangetast totdat de redactie concepten goedkeurt en `published-articles.json` bijwerkt.

## ADR-04: Eerlijke bronstatus inclusief `manual_only` (geen schijnautomatisering)
- **Keuze**: Van de 10 onderzochte bronnen worden er 8 via geverifieerde officiële API's/RSS-feeds bevraagd (`officielebekendmakingen`, `tweedekamer`, `raadvanstate`, `rijksoverheid`, `wetten_overheid`, `internetconsultatie`, `vng`, `ggdghor`). `toeslagen.nl` en `duo.nl` hebben geen officiële RSS/API (`/rss` bij DUO geeft een soft-404 naar `error/404.jsp`) en staan eerlijk als `manual_only` in `config/sources.json` en `data/source-status.json`.
- **Reden**: We omzeilen geen bot-checks (zoals de Proof-of-Work op `vng.nl` HTML-pagina's) en verzinnen geen endpoints. Als een bron faalt, toont `Bronnen` direct een foutmelding.

## ADR-05: Strikte XSS- en CSP-hygiëne (0 `innerHTML`, 0 inline scripts)
- **Keuze**: Alle dynamische UI wordt gebouwd met `document.createElement` en `textContent` (`src/app/security.js`). Inline event handlers en inline `<script>`/`<style>` zijn verboden in `src/index.html` en geblokkeerd via `netlify.toml` CSP. `scripts/build.mjs` faalt de build als een overtreding in `dist/` voorkomt.
- **Reden**: Externe overheidsfeeds worden behandeld als onbetrouwbare invoer; zelfs kwaadaardige payloads in zoekvelden, actiepunten of RSS-samenvattingen kunnen geen script uitvoeren.

## ADR-06: Configuratiegedreven herbruikbare pipeline
- **Keuze**: Domeinspecifieke trefwoorden, uitsluitingen, categorieën, doelgroepen, statusregels en actiesjablonen staan in `config/domain-kinderopvang.json`, los van de generieke code in `src/pipeline/steps/`.
- **Reden**: Door enkel een nieuw domein- en bronnenbestand mee te geven (`--domain`, `--sources`), is dezelfde pijplijn direct herbruikbaar voor toekomstige platforms (zoals onderwijs of zorg).

## ADR-07: Repository-abstractie met P2-voorbereiding voor Supabase (€0 nu)
- **Keuze**: De UI communiceert via `ArticleRepository` (`StaticJsonRepository` in de pilot). `SupabaseRepository` en `supabase/schema.sql` (5 tabellen + RLS) liggen klaar voor fase 2 zonder dat er nu betaalde diensten, accounts of sleutels worden aangemaakt.

## ADR-08: LocalStorage-sleutelcompatibiliteit en fouttolerantie
- **Keuze**: Bestaande sleutels (`or_target`, `or_saved`, `or_done`, `or_feedback`) blijven behouden naast de nieuwe sleutels (`or_custom_tasks`, `or_theme`, `or_editorial_overlay`). Alle lees-/schrijfacties zitten in `try/catch` met in-memory terugval.
- **Reden**: Bestaande gebruikers van Pilot v0.1 behouden hun voorkeuren en de app crasht nooit bij `QuotaExceededError` of privémodus.
