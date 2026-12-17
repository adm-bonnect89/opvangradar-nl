# Takenlijst & Mijlpalen — OpvangRadar NL

- **Project**: OpvangRadar NL (MoTech Solutions · Pilot BSO AlShams)
- **Stand**: 11 december 2026

---

## 1. Afgeronde pilottaken (M1 t/m M5 + E2E)

| ID | Prioriteit | Onderdeel | Mijlpaal | Status |
|---|---|---|---|---|
| 01 | P0 | Git-herstelpunt van Pilot v0.1 (`index.html`, `README.txt`) en `fallback/index.html` | M1 | Gereed |
| 02 | P0 | Uniform `Article`- & `SourceStatus`-schema, `StaticJsonRepository`, `SupabaseRepository`-stub en `supabase/schema.sql` | M1 | Gereed |
| 03 | P0 | `netlify.toml` (publish `dist`, strikte CSP & security headers) en `package.json` (0 runtime deps) | M1 | Gereed |
| 04 | P0 | Nieuwsdashboard met 1-minuut-helderheid, leesduur, publicatie- en controledatum, *Belangrijke wijzigingen* | M2 | Gereed |
| 05 | P0 | Filters voor `Alles`/`BSO`/`KDV`/`Gastouders` (standaard `BSO`), 6 categorieën en 7 juridische statussen | M2 | Gereed |
| 06 | P0 | Directe zoekfunctie met wis-knop en lege-resultaatweergave | M2 | Gereed |
| 07 | P0 | `Wetgevingsagenda` gesorteerd op status & ingangsdatum + dynamische *Binnenkort*-zijbalk | M2 | Gereed |
| 08 | P0 | `Actiepunten`: 7 standaard taken + eigen lokale actiepunten (`Toevoegen`/`Verwijder`) + privacy-melding | M2 | Gereed |
| 09 | P0 | `Opgeslagen` berichten met live teller in navigatie (`or_saved`) | M2 | Gereed |
| 10 | P0 | `Bronnen`-overzicht met 7-niveau statuslegenda en `Feedback` met lokale opslag + `.txt`-export | M2 | Gereed |
| 11 | P0 | Responsief ontwerp voor 1440px, 390px en 360px zonder horizontale scroll, ≥44px aanraakdoelen, WCAG-toegankelijkheid | M2 | Gereed |
| 12 | P1 | Licht en donker thema (`[data-theme="dark"]` + `or_theme`) | M2 | Gereed |
| 13 | P0 | XSS-veilige DOM-constructie (0 `innerHTML`, 0 inline handlers) & deterministische build naar `dist/` | M2 | Gereed |
| 14 | P1 | 10 officiële NL-bronconnectoren (KOOP SRU 2.0, BWB SRU 1.2, TK OData v4, RSS, eerlijke `manual_only`) | M3 | Gereed |
| 15 | P1 | Herbruikbare 10-staps nieuwsverwerking (`src/pipeline/`), `data/draft-queue.json`, `data/source-status.json`, `netlify/functions/source-health.mjs` | M3 | Gereed |
| 16 | P1 | Redactionele wachtrij (`Redactie`-tabblad) met lokaal goedkeuren/afwijzen en export naar `published-articles.json` | M4 | Gereed |
| 17 | P1 | Live bronstatus & eerlijke foutmeldingen bij onbereikbare of handmatige bronnen in `Bronnen` | M2/M4 | Gereed |
| 18 | P1 | Installeerbare PWA (`manifest.webmanifest`, `sw.js`, SVG/PNG-iconen) | M4 | Gereed |
| 19 | P1 | 36 live-geverifieerde officiële conceptberichten in wachtrij (`data/draft-queue.json`) ter menselijke beoordeling | M3/M4 | Gereed |
| 20 | P0 | Volledige documentatieset in `docs/` (9 documenten) | M3/M4/M5 | Gereed |
| 21 | P0 | Onafhankelijke 4-laags Playwright E2E-testsuite over alle 14 QA-gebieden (`tests/e2e/`) | E2E | Gereed |
| 22 | P0 | Alle bugfixes doorgevoerd, 47/47 Node-tests en 33/33 E2E-tests geslaagd, lokaal getest en publicatiepakket `dist/` gereed | M5 | Gereed |

---

## 2. Backlog voor Fase 2 (P2 — bewust uitgesteld)

- [ ] **P2-01**: Supabase-project aanmaken (na goedkeuring) en `supabase/schema.sql` uitrollen.
- [x] **P2-02 (codeklaar)**: `SupabaseRepository` geïmplementeerd als zero-dependency PostgREST-adapter (`src/repositories/supabaseRepository.js`, zonder secrets; wacht op P2-01 om te activeren).
- [ ] **P2-03**: Gebruikersaccounts en rolgebaseerde toegang voor redactie & aangesloten kinderopvangorganisaties.
- [ ] **P2-04**: Organisatiedashboards (meerdere locaties, gedeelde team-actiepunten).
- [ ] **P2-05**: Web Push-meldingen voor vastgestelde wijzigingen per opvangtype.
- [ ] **P2-06**: Abonnementen / commerciële inrichting (alleen na afronding pilot en expliciete productkeuze).
- [x] **P2-07 (codeklaar)**: Geautomatiseerde dagelijkse bronimport via GitHub Actions (`.github/workflows/ingest-sources.yml` -> uitsluitend `concept`-wachtrij, nooit auto-publicatie).
- [ ] **P2-08**: Handmatige inhoudelijke beoordeling van de 46 conceptberichten in `Redactie` en periodieke controle van `toeslagen.nl` en `duo.nl`.
