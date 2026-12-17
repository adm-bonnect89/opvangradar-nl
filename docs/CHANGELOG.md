# Changelog — OpvangRadar NL

Alle opmerkelijke wijzigingen van Pilot v0.1 naar Pilot v1.0 en de voorbereiding op Fase 2 (P2) worden hier vastgelegd.

---

## [1.1.0-p2-prep] — 17 december 2026

### Toegevoegd / Bijgewerkt
- **Live bronimport bijgewerkt (`npm run ingest`)**: 10 nieuwe geverifieerde overheidsberichten opgehaald (totaal **46** conceptberichten in `data/draft-queue.json`, waarvan 5 Officiële Bekendmakingen, 4 Tweede Kamer, 1 Rijksoverheid; 8/10 bronnen HTTP 200 en 2/10 `manual_only`).
- **P2-07 Geplande bronimport**: `.github/workflows/ingest-sources.yml` toegevoegd voor automatische dagelijkse `npm run ingest` (schrijft uitsluitend naar de `concept`-wachtrij).
- **P2-02 `SupabaseRepository` PostgREST-adapter**: zero-dependency REST-koppeling in `src/repositories/supabaseRepository.js` gereedgemaakt voor `supabase/schema.sql` (0 secrets, gooit veilig `not configured` zolang niet geactiveerd), met unit-testdekking (`48/48` Node-tests geslaagd).

---

## [1.0.0-pilot] — 11 december 2026

### Toegevoegd
- **Herstelpunt & Terugvalversie (M1)**:
  - Git-repository geïnitialiseerd met baseline commit `08b97c9` (*Pilot v0.1*).
  - Ongewijzigde `index.html` bewaard in `fallback/index.html` en meegeleverd naar `dist/fallback/index.html`.
- **Datamodel, Repositories & Infrastructuur (M1)**:
  - Canoniek `Article`-, `Task`- en `SourceStatusReport`-contract (`src/repositories/articleRepository.js`).
  - `StaticJsonRepository` (`src/repositories/staticJsonRepository.js`) met veerkrachtige `localStorage`-redactie-overlay (`or_editorial_overlay`).
  - `SupabaseRepository`-stub (`src/repositories/supabaseRepository.js`) en RLS-klaar schema (`supabase/schema.sql`) voor P2 (€0).
  - Gemigreerde pilotdata: 7 gecontroleerde artikelen (`data/published-articles.json`) en 7 gekoppelde taken (`data/default-tasks.json`).
  - `netlify.toml` met strikte CSP en security headers + `package.json` (0 runtime-afhankelijkheden).
- **Professioneel Frontend & UX/UI (M2)**:
  - 1-minuut-helderheidskaarten met *Wat is er veranderd?*, doelgroep, ingangsdatum, publicatiedatum, broncontroledatum, leesduur en *Belangrijke wijzigingen*-badge/filter.
  - Filters voor `Alles`/`BSO`/`KDV`/`Gastouders` (standaard `BSO`), 6 categorieën, alle 7 canonieke juridische statussen en directe zoekfunctie.
  - `Wetgevingsagenda` met doelgroepgevoelige *Binnenkort*-zijbalk, `Actiepunten` (standaard + eigen lokale taken), `Opgeslagen` (met live teller), `Bronnen` (7-niveau statuslegenda + live bronstatus) en `Feedback` (lokale opslag + `.txt`-export).
  - Licht en donker thema (`or_theme`) met `prefers-color-scheme`-ondersteuning.
  - Volledig responsieve weergave getest op 1440px, 390px en 360px.
- **10 Officiële Bronnen & 10-staps Nieuwsverwerking (M3)**:
  - Herbruikbare domeinconfiguratie (`config/domain-kinderopvang.json`) en 10 bronnen (`config/sources.json`).
  - Geverifieerde connectoren voor KOOP SRU 2.0, KOOP BWB SRU 1.2, Tweede Kamer OData v4, Raad van State RSS, Rijksoverheid RSS API, Internetconsultatie RSS, VNG RSS, GGD GHOR RSS en eerlijke `manual_only`-registratie voor Toeslagen en DUO.
  - 10-staps pipeline (`src/pipeline/steps/01..10`) die automatisch geïmporteerde items verplicht op `concept` zet (`data/draft-queue.json`, 36 geverifieerde conceptberichten) en status rapporteert (`data/source-status.json`).
  - Read-only Netlify Function (`netlify/functions/source-health.mjs`).
- **Redactionele Wachtrij, PWA & Documentatie (M4/M5)**:
  - Tabblad `Redactie` (`src/app/views/editorialView.js`) voor menselijke goedkeuring, afwijzing en JSON-export (`published-articles.json`).
  - Installeerbare PWA (`public/manifest.webmanifest`, `public/sw.js`, `public/icons/icon.svg`, `icon-192.png`, `icon-512.png`).
  - Volledige documentatieset in `docs/` (9 bestanden) en onafhankelijke Playwright E2E-testsuite (`tests/e2e/`).

### Opgelost tijdens kwaliteitsborging
- Verharding van `sanitizeHttpsUrl` (blokkeren van credentials in URL's en niet-HTTPS-schema's) en `QuotaExceededError`-terugval in `StaticJsonRepository` (`c0d5900`).
- Toegankelijke labels hersteld voor *Opslaan*-knoppen (`aria-label` bevat altijd `Opslaan`/`Opgeslagen`), `<select>` standaardoptie `Alles`, stabiele volgorde in `Actiepunten`, expliciete NL-fouttitel bij HTTP 500 (*Fout: laden van gegevens mislukt*) en spelfout (`overzichtsplatform`) in `Bronnen`.

---

## [0.1.0-pilot] — 11 december 2026 (Baseline)
- Oorspronkelijke statische single-file HTML-pilot (`index.html`, 21.012 bytes, 7 artikelen, 7 actiepunten) en `README.txt`.
