# OpvangRadar NL — E2E Testing Infrastructure (`TEST_INFRA.md`)

Opaque-box, requirement-driven Playwright + Python E2E test suite covering all 14 quality control areas from `ORIGINAL_REQUEST.md` and the Feature Inventory & Interface Contracts in `PROJECT.md`.

---

## 1. Runtime Prerequisites

| Component | Version / Requirement | Notes |
|---|---|---|
| Python | `python3` 3.12+ (verified: `3.12.16`) | Uses Python stdlib only (`argparse`, `http.server`, `json`, `re`, `tempfile`, `threading`, `tomllib`, `unittest`) — zero extra pip installs |
| Playwright | `playwright` (`1.65.2`) | Uses `playwright.sync_api` |
| Chromium | Preinstalled at `/opt/ms-playwright` | `tests/e2e/helpers.py` automatically sets `os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/ms-playwright")` so clean subshells find Chromium reliably |
| Target Build | `dist/` (built from `src/`) + `netlify.toml` | Served over an ephemeral `127.0.0.1:0` `ThreadingHTTPServer` |

---

## 2. CLI Invocation

```bash
python3 tests/e2e/run_e2e.py \
  --tier 1|2|3|4|all \
  --dist-dir dist \
  [--project-root .] \
  [--json-out report.json] \
  [--timeout-ms 10000] \
  [--headed]
```

### Arguments
- `--tier {1,2,3,4,all}` (default: `all`): Select a specific tier or run all 4 tiers (33 test cases).
- `--dist-dir <path>` (default: `dist`): Directory containing the built static site (`index.html`, `fallback/index.html`, `data/*.json`, `manifest.webmanifest`, `sw.js`, assets).
- `--project-root <path>` (default: `.`): Repository root containing `netlify.toml` and build artifacts.
- `--json-out <path>` (optional): Write a structured JSON report with `timestamp`, `dist_dir`, `project_root`, `tiers_run`, `summary`, `qa_area_coverage`, and `results[]`.
- `--timeout-ms <int>` (default: `10000`): Default Playwright action/assertion timeout in milliseconds.
- `--headed` (flag): Launch Chromium in headed mode for local debugging (default: headless).

### Exit Codes
- `0`: All executed test cases passed.
- `1`: One or more test cases failed, or `--dist-dir/index.html` is missing.

### Self-Test Validator
```bash
python3 tests/e2e/self_test.py
```
Creates two ephemeral fixtures inside `tempfile.TemporaryDirectory()` (cleaned up automatically):
1. A minimal compliant fixture (asserts **33/33 PASS**, exit code `0`).
2. A deliberately broken fixture with injected defects across layout, accessibility, security, Netlify CSP, and build artifacts (asserts expected tests genuinely **FAIL**, exit code `1`).

---

## 3. 4-Tier Test Matrix (33 Test Cases)

### Tier 1 — Feature Coverage (`tests/e2e/tier1_features.py`, 13 tests)
| ID | Name | QA Areas |
|---|---|---|
| `T1-01` | News dashboard 1-minute clarity | Desktop op 1440 pixels, Navigatie |
| `T1-02` | Audience filters (`Alles`, `BSO`, `KDV`, `Gastouders`) | Doelgroepfilters |
| `T1-03` | Category filter | Doelgroepfilters, Zoekfunctie |
| `T1-04` | Legal status filter (7 canonical Dutch statuses) | Doelgroepfilters, Zoekfunctie |
| `T1-05` | Search function & clear | Zoekfunctie |
| `T1-06` | Legislative agenda (`Wetgevingsagenda`) | Navigatie, Agenda |
| `T1-07` | Personal action items (`Actiepunten`, default + custom) | Navigatie, Actiepunten, Browseropslag |
| `T1-08` | Saved articles (`Opgeslagen`) | Navigatie, Opgeslagen nieuws, Browseropslag |
| `T1-09` | Official sources & 7-tier legal status legend (`Bronnen`) | Navigatie, Externe bronlinks |
| `T1-10` | Feedback (local save + `.txt` export) | Navigatie, Browseropslag |
| `T1-11` | Light & dark theme toggle | Toegankelijkheid, Browseropslag |
| `T1-12` | Editorial review queue (`Redactie`) | Navigatie, Foutafhandeling |
| `T1-13` | Fallback HTML (`dist/fallback/index.html`) | Buildproces, Foutafhandeling |

### Tier 2 — Boundary & Corner Cases (`tests/e2e/tier2_boundaries.py`, 9 tests)
| ID | Name | QA Areas |
|---|---|---|
| `T2-01` | Desktop 1440px layout (zero overflow, landmarks, 0 errors) | Desktop op 1440 pixels |
| `T2-02` | Mobile 390px layout (zero overflow, ≥44px touch targets) | Mobiel op 390 en 360 pixels, Toegankelijkheid |
| `T2-03` | Mobile 360px layout (zero overflow, ≥44px touch targets) | Mobiel op 390 en 360 pixels, Toegankelijkheid |
| `T2-04` | Empty search results state | Zoekfunctie, Foutafhandeling |
| `T2-05` | XSS payload resilience (Search, Custom Task, Feedback) | Beveiliging, Zoekfunctie, Actiepunten |
| `T2-06` | `localStorage` unavailable / `QuotaExceededError` resilience | Browseropslag, Foutafhandeling |
| `T2-07` | Unreachable / error source status in `Bronnen` | Foutafhandeling |
| `T2-08` | Article data fetch HTTP 500 error handling | Foutafhandeling |
| `T2-09` | External source link hardening (`https://`, `_blank`, `noopener noreferrer`) | Externe bronlinks, Beveiliging |

### Tier 3 — Cross-Feature Combinations (`tests/e2e/tier3_combinations.py`, 5 tests)
| ID | Name | QA Areas |
|---|---|---|
| `T3-01` | Audience filter + Search + Save + Reload persistence | Doelgroepfilters, Zoekfunctie, Opgeslagen nieuws, Browseropslag |
| `T3-02` | Audience filter synchronization across `Nieuws`, `Wetgevingsagenda`, `Actiepunten` | Doelgroepfilters, Navigatie, Agenda, Actiepunten |
| `T3-03` | Theme (`dark` / `light`) persistence across reload | Browseropslag, Toegankelijkheid |
| `T3-04` | Editorial draft approval → visible in `Nieuws` + JSON export | Navigatie, Browseropslag |
| `T3-05` | Action item completion + custom task reload persistence | Actiepunten, Browseropslag |

### Tier 4 — Real-World Scenario, A11y, Security & Build Audit (`tests/e2e/tier4_scenarios_audit.py`, 6 tests)
| ID | Name | QA Areas |
|---|---|---|
| `T4-01` | BSO AlShams director end-to-end workflow | Desktop op 1440 pixels, Navigatie, Agenda, Actiepunten, Opgeslagen nieuws, Browseropslag |
| `T4-02` | Accessibility audit (`lang="nl"`, single `h1`, landmarks, skip link, keyboard focus, ARIA) | Toegankelijkheid, Navigatie |
| `T4-03` | Security audit (no inline handlers, no `innerHTML =` in `dist/` JS, no leaked secret patterns) | Beveiliging |
| `T4-04` | Netlify config & CSP headers audit (`netlify.toml`) | Beveiliging, Buildproces |
| `T4-05` | Build artifacts & PWA audit (`dist/`, `fallback/`, `manifest.webmanifest`, icons, `sw.js`, `data/*.json`) | Buildproces |
| `T4-06` | Privacy & anti-clutter audit (non-PII Dutch notice, zero unsolicited popups/dialogs) | Beveiliging, Toegankelijkheid |

---

## 4. Mapping to All 14 QA Areas (`ORIGINAL_REQUEST.md`)

| # | QA Area (Dutch) | Test IDs |
|---|---|---|
| 1 | Desktop op 1440 pixels | `T1-01`, `T2-01`, `T4-01` |
| 2 | Mobiel op 390 en 360 pixels | `T2-02`, `T2-03` |
| 3 | Zoekfunctie | `T1-03`, `T1-04`, `T1-05`, `T2-04`, `T2-05`, `T3-01` |
| 4 | Doelgroepfilters | `T1-02`, `T1-03`, `T1-04`, `T3-01`, `T3-02` |
| 5 | Navigatie | `T1-01`, `T1-06`, `T1-07`, `T1-08`, `T1-09`, `T1-10`, `T1-12`, `T3-02`, `T3-04`, `T4-01`, `T4-02` |
| 6 | Agenda | `T1-06`, `T3-02`, `T4-01` |
| 7 | Actiepunten | `T1-07`, `T2-05`, `T3-02`, `T3-05`, `T4-01` |
| 8 | Opgeslagen nieuws | `T1-08`, `T3-01`, `T4-01` |
| 9 | Externe bronlinks | `T1-09`, `T2-09` |
| 10 | Browseropslag | `T1-07`, `T1-08`, `T1-10`, `T1-11`, `T2-06`, `T3-01`, `T3-03`, `T3-04`, `T3-05`, `T4-01` |
| 11 | Foutafhandeling | `T1-12`, `T1-13`, `T2-04`, `T2-06`, `T2-07`, `T2-08` |
| 12 | Toegankelijkheid | `T1-11`, `T2-02`, `T2-03`, `T3-03`, `T4-02`, `T4-06` |
| 13 | Beveiliging | `T2-05`, `T2-09`, `T4-03`, `T4-04`, `T4-06` |
| 14 | Buildproces | `T1-13`, `T4-04`, `T4-05` |

---

## 5. Accessible Selector Contract (Opaque-Box Interface)

The E2E suite uses **zero CSS class selectors** (`.card`, `.btn`, `.chip`, etc.) and **zero `data-testid` attributes**. Frontend implementations must satisfy these accessible, semantic HTML/ARIA contracts:

1. **Document & Landmarks**
   - `<html lang="nl">`
   - Semantic landmarks: `<header>`, `<nav aria-label="Hoofdnavigatie">` (or matching `/navigatie/i`), `<main id="maincontent">`, `<footer>`
   - Skip link as early focusable anchor: `<a href="#maincontent">` with accessible text matching `/ga naar.*inhoud|direct naar.*inhoud|skip/i`
   - Exactly one visible `<h1>` per view.
   - Brand `OpvangRadar NL` and slogan `Op de hoogte. Goed voorbereid.` visible.

2. **Primary Navigation (`<nav>`)**
   - `<button>` or `<a>` controls with accessible names matching:
     - `/^Nieuws/i`
     - `/^Wetgevingsagenda/i`
     - `/^Actiepunten/i`
     - `/^Opgeslagen(\s*\(?\d+\)?)?$/i` — when articles are saved (`count > 0`), displays a live numeric count (e.g. `Opgeslagen (1)` or `Opgeslagen 1`)
     - `/^Bronnen/i`
     - `/^Feedback/i`
     - `/^Redactie(\s*\(\d+\))?$/i`
   - Active tab carries `aria-current="page"`.

3. **Theme Toggle**
   - `<button>` with accessible name matching `/thema|donker|licht/i`.
   - Sets `document.documentElement.setAttribute("data-theme", "light" | "dark")` and persists in `localStorage["or_theme"]`.

4. **Audience Filters**
   - Container with `aria-label` matching `/type opvang|doelgroep/i` (or `role="group"`).
   - Buttons with exact accessible names `Alles`, `BSO`, `KDV`, `Gastouders`, using `aria-pressed="true" | "false"` (`BSO` active by default).

5. **Search, Category & Legal Status Controls (`Nieuws`)**
   - Search input: `<input type="search">` (or `role="searchbox"`) with accessible label matching `/zoek/i`.
   - Category `<select>` with accessible label matching `/categorie/i` (`Alles`, `Wetgeving`, `Financiën`, `Personeel`, `Toezicht`, `Veiligheid`, `Kwaliteit`).
   - Legal status `<select>` with accessible label matching `/juridische status|status/i` (`Alles` + the 7 canonical Dutch statuses: `Internetconsultatie`, `Wetsvoorstel`, `Aangenomen regelgeving`, `Vastgestelde regelgeving met toekomstige ingangsdatum`, `Geldende regelgeving`, `Overheidsinformatie`, `Branchenieuws`).

6. **Article Cards**
   - Rendered as `<article>` inside `<main>`.
   - Displays title (`<h2>` or `<h3>`), what changed / summary, target audience (`BSO`/`KDV`/`Gastouders`), effective date, action guidance, publication date, legal status, reading time (`min`), official source `<a target="_blank" rel="noopener noreferrer">` with `https://` href, and bookmark `<button aria-pressed="true|false">` matching `/opslaan|opgeslagen/i`.

7. **Personal Action Items (`Actiepunten`)**
   - Checklist items use `<input type="checkbox">` paired with `<label>`.
   - Custom action item input has accessible label matching `/nieuw actiepunt|eigen actiepunt|actiepunt toevoegen/i`, paired with submit `<button>` matching `/toevoegen/i`; custom items expose a delete `<button>` matching `/verwijder/i`.

8. **Feedback (`Feedback`)**
   - Rating `<select>` with accessible label matching `/bruikbaar|beoordeling/i`.
   - Comment `<textarea>` with accessible label matching `/opmerkingen|feedback/i`.
   - Save `<button>` matching `/bewaar/i`, export `<button>` matching `/exporteer/i`, status confirmation inside `role="status"`.

9. **Editorial Review Queue (`Redactie`)**
   - Concept drafts rendered as `<article>` with approve `<button>` matching `/goedkeur|publiceer/i` and reject `<button>` matching `/afwijz|verwerp/i`.
   - Export `<button>` matching `/exporteer/i` downloading valid JSON (`published-articles.json`) containing published items (`editorialStatus: "published"`).

10. **Error & Status Feedback**
    - Unreachable/error sources and data fetch failures render visible Dutch status/error messages (`role="alert"` or `role="status"`), never faking a successful update and never throwing uncaught runtime exceptions.

11. **`localStorage` Keys**
    - `or_target`: `"Alles" | "BSO" | "KDV" | "Gastouders"` (default `"BSO"`)
    - `or_saved`: `string[]` (article IDs)
    - `or_done`: `string[]` (task IDs)
    - `or_custom_tasks`: `Array<{ id, title, target, createdAt }>`
    - `or_feedback`: `{ rating, text }`
    - `or_theme`: `"light" | "dark" | "system"`
    - `or_editorial_overlay`: `{ approved: Article[], rejectedIds: string[] }`

12. **Expected Build & Deploy Artifacts**
    - `netlify.toml` (with `publish = "dist"`, strict `Content-Security-Policy`, `X-Frame-Options = "DENY"`, `X-Content-Type-Options = "nosniff"`, `Referrer-Policy`, `Permissions-Policy`)
    - `dist/index.html` (zero inline `on*=` handlers)
    - `dist/fallback/index.html` (Pilot v0.1 fallback preserved verbatim)
    - `dist/data/published-articles.json`
    - `dist/data/default-tasks.json`
    - `dist/manifest.webmanifest` (valid JSON, referenced icon files present in `dist/`)
    - `dist/sw.js` (non-empty service worker served with HTTP 200)
