# Testrapport — OpvangRadar NL

- **Geteste versie**: Pilot v1.0 (`dist/` gebouwd vanuit `src/` en `public/` op 11 december 2026)
- **Testomgeving**: Linux x64, Node.js 22, Python 3.12, Playwright 1.65.2 + Chromium headless, lokale `ThreadingHTTPServer` (`127.0.0.1`)
- **Eindstatus**: **ALLE TESTSUITES 100% GESLAAGD (0 fouten)**

---

## 1. Samenvatting testresultaten

| Testsuite | Commando | Resultaat | Opmerking |
|---|---|---|---|
| **Deterministische build & CSP-check** | `npm run build` | **GESLAAGD** | `dist/` opgebouwd incl. 12 app-JS modules, `manifest.webmanifest`, `sw.js`, iconen en byte-identieke `dist/fallback/index.html`. |
| **Node Contract-, Frontend- & Pipeline-tests** | `npm run test:all` | **47 / 47 GESLAAGD** | 7 suites, 0 gefaald (1054 ms): schema-contracten, `StaticJsonRepository`, `SupabaseRepository`-stub, `netlify.toml`, `schema.sql`, `security.js`, `formatters.js`, `state.js`, `build.mjs`, XML-parser, sanitatie, alle 10 pipeline-stappen en `source-health.mjs`. |
| **Playwright E2E Suite (Tiers 1–4)** | `python3 tests/e2e/run_e2e.py --tier all --dist-dir dist --project-root . --json-out /tmp/e2e-report.json` | **33 / 33 GESLAAGD** | 0 gefaald in 21.394 ms; **14 / 14 QA-gebieden volledig gedekt** zonder console- of pagina-fouten. |

---

## 2. Dekking van alle 14 verplichte kwaliteitsgebieden (Playwright E2E)

| # | Kwaliteitsgebied | Resultaat | Tests |
|---|---|---|---|
| 1 | Desktop op 1440 pixels | **OK (3/3)** | `T1-01`, `T2-01`, `T4-01` |
| 2 | Mobiel op 390 en 360 pixels | **OK (2/2)** | `T2-02`, `T2-03` |
| 3 | Zoekfunctie | **OK (6/6)** | `T1-03`, `T1-04`, `T1-05`, `T2-04`, `T2-05`, `T3-01` |
| 4 | Doelgroepfilters | **OK (5/5)** | `T1-02`, `T1-03`, `T1-04`, `T3-01`, `T3-02` |
| 5 | Navigatie | **OK (11/11)** | `T1-01`, `T1-06`..`T1-10`, `T1-12`, `T3-02`, `T3-04`, `T4-01`, `T4-02` |
| 6 | Agenda | **OK (3/3)** | `T1-06`, `T3-02`, `T4-01` |
| 7 | Actiepunten | **OK (5/5)** | `T1-07`, `T2-05`, `T3-02`, `T3-05`, `T4-01` |
| 8 | Opgeslagen nieuws | **OK (3/3)** | `T1-08`, `T3-01`, `T4-01` |
| 9 | Externe bronlinks | **OK (2/2)** | `T1-09`, `T2-09` |
| 10 | Browseropslag | **OK (10/10)** | `T1-07`, `T1-08`, `T1-10`, `T1-11`, `T2-06`, `T3-01`, `T3-03`..`T3-05`, `T4-01` |
| 11 | Foutafhandeling | **OK (6/6)** | `T1-12`, `T1-13`, `T2-04`, `T2-06`, `T2-07`, `T2-08` |
| 12 | Toegankelijkheid | **OK (6/6)** | `T1-11`, `T2-02`, `T2-03`, `T3-03`, `T4-02`, `T4-06` |
| 13 | Beveiliging | **OK (5/5)** | `T2-05`, `T2-09`, `T4-03`, `T4-04`, `T4-06` |
| 14 | Buildproces | **OK (3/3)** | `T1-13`, `T4-04`, `T4-05` |

---

## 3. Gedetailleerde E2E-resultaten per test (33/33)

### Tier 1 — Functionele dekking (13/13)
- `T1-01` News dashboard 1-minute clarity: **PASS** (1044 ms)
- `T1-02` Audience filters (`Alles`, `BSO`, `KDV`, `Gastouders`): **PASS** (788 ms)
- `T1-03` Category filter: **PASS** (515 ms)
- `T1-04` Legal status filter (7 canonical Dutch statuses): **PASS** (590 ms)
- `T1-05` Search function & clear: **PASS** (495 ms)
- `T1-06` Legislative agenda (`Wetgevingsagenda`): **PASS** (454 ms)
- `T1-07` Personal action items (`Actiepunten` default + custom): **PASS** (663 ms)
- `T1-08` Saved articles (`Opgeslagen`): **PASS** (692 ms)
- `T1-09` Official sources & 7-tier legal status legend (`Bronnen`): **PASS** (543 ms)
- `T1-10` Feedback local save & `.txt` export: **PASS** (584 ms)
- `T1-11` Light & dark theme toggle: **PASS** (444 ms)
- `T1-12` Editorial review queue (`Redactie`) & concept isolation: **PASS** (479 ms)
- `T1-13` Fallback HTML (`dist/fallback/index.html`): **PASS** (287 ms)

### Tier 2 — Randgevallen, responsive & foutafhandeling (9/9)
- `T2-01` Desktop 1440px layout (zero overflow, landmarks): **PASS** (430 ms)
- `T2-02` Mobile 390px layout (zero overflow, ≥44px touch targets): **PASS** (375 ms)
- `T2-03` Mobile 360px layout (zero overflow, ≥44px touch targets): **PASS** (357 ms)
- `T2-04` Empty search results state: **PASS** (414 ms)
- `T2-05` XSS payload resilience (Search, Custom Task, Feedback): **PASS** (1136 ms)
- `T2-06` `localStorage` unavailable / `QuotaExceededError` resilience: **PASS** (675 ms)
- `T2-07` Unreachable / error source status in `Bronnen`: **PASS** (471 ms)
- `T2-08` Article data fetch HTTP 500 error handling: **PASS** (371 ms)
- `T2-09` External source link hardening (`https`, `_blank`, `noopener noreferrer`): **PASS** (760 ms)

### Tier 3 — Combinaties & persistentie over herladen (5/5)
- `T3-01` Filter + Search + Save + Reload persistence: **PASS** (920 ms)
- `T3-02` Audience filter sync across `Nieuws`, `Wetgevingsagenda`, `Actiepunten`: **PASS** (743 ms)
- `T3-03` Theme persistence across reload (`dark` & `light`): **PASS** (1021 ms)
- `T3-04` Editorial draft approval -> `Nieuws` + JSON export: **PASS** (782 ms)
- `T3-05` Action items & custom task reload persistence: **PASS** (985 ms)

### Tier 4 — Praktijkscenario, toegankelijkheid, security, Netlify & PWA (6/6)
- `T4-01` BSO AlShams director end-to-end workflow: **PASS** (1337 ms)
- `T4-02` Accessibility audit (`lang=nl`, landmarks, skip link, keyboard, ARIA): **PASS** (485 ms)
- `T4-03` Security audit (no inline handlers, no `innerHTML`, no secrets in `dist/`): **PASS** (37 ms)
- `T4-04` Netlify config & CSP headers audit (`netlify.toml`): **PASS** (0 ms)
- `T4-05` Build artifacts & PWA audit (`dist/`, fallback, manifest, icons, `sw.js`): **PASS** (44 ms)
- `T4-06` Privacy & anti-clutter audit (non-PII notice, zero popups): **PASS** (427 ms)

---

## 4. Live bronverificatie (`data/source-status.json`)

- **Geautomatiseerde bronnen (8/10)**: alle 8 bereikbaar met HTTP 200 bij de live ingest-run (`14:38 UTC`, 11 december 2026); leverde **36** relevante, gedupliceerde conceptberichten op in `data/draft-queue.json` (5 Officiële Bekendmakingen, 3 Tweede Kamer, 9 Raad van State, 18 Rijksoverheid, 1 Wetten.overheid.nl).
- **Handmatige bronnen (2/10)**: `toeslagen` en `duo` eerlijk vastgelegd met `status: "manual_only"` (geen openbare RSS/API beschikbaar).
- **Gepubliceerde pilotartikelen (`data/published-articles.json`)**: alle 7 officiële bronlinks eerder geverifieerd met HTTP 200.
