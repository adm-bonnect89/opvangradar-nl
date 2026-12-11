# Project: OpvangRadar NL

- **Owner**: MoTech Solutions
- **Pilot Organization**: BSO AlShams
- **Slogan**: Op de hoogte. Goed voorbereid.
- **Language**: Dutch (Nederlands)
- **Pilot Deadline**: 11 december 2026, 19:30 CET
- **Original Request**: `/home/antigravity/OpvangRadar_NL/.agents/teamwork/ORIGINAL_REQUEST.md`

---

## Architecture

Zero-runtime-dependency, modular **ES2022 + Modular CSS (Light/Dark tokens) + Node.js 22** static web application & reusable news ingestion pipeline:

- **Fallback Preservation**: Original Pilot v0.1 `index.html` (21,012 bytes) is committed to Git as a restore point and copied verbatim to `fallback/index.html` (and `dist/fallback/index.html`).
- **Frontend (`src/`)**: Pure ES2022 modules + safe DOM construction (`document.createElement` + `textContent`, zero `innerHTML` with untrusted data, zero inline `onclick`/`onchange` handlers, strict `https:` URL sanitization). Preserves `or_target`, `or_saved`, `or_done`, `or_feedback` `localStorage` keys with `try/catch` resilience.
- **Repository Layer (`src/repositories/`)**: Async repository abstraction (`articleRepository.js`) implemented by `staticJsonRepository.js` for Pilot v1.0, plus a documented `supabaseRepository.js` stub + `supabase/schema.sql` (RLS-ready PostgreSQL schema) for P2 migration at €0 cost and zero frontend secrets.
- **Reusable 10-Step News Processing Pipeline (`src/pipeline/`)**: Domain-configurable Node.js 22 pipeline (`config/domain-kinderopvang.json` + `config/sources.json`) implementing:
  1. Collect (verified official APIs/RSS + honest manual-only/error status)
  2. Relevance scoring
  3. Deduplication (`sourceId`, normalized URL, title+date)
  4. Plain-Dutch summary extraction (HTML/script-stripped)
  5. 7-tier legal status classification
  6. Target group identification (`BSO`, `KDV`, `Gastouders`)
  7. Practical action point suggestions
  8. Source URL, domain allowlist, publication date & reading time verification
  9. Editorial draft queue (`editorialStatus: "concept"` mandatory default)
  10. Human approval publish gate (`10-publishGate.mjs`)
- **Netlify Compatibility**: Deterministic static build (`scripts/build.mjs` → `dist/`), `netlify.toml` with strict CSP & security headers, optional read-only `netlify/functions/source-health.mjs`.
- **Dual Track Verification**: Independent opaque-box E2E Testing Track (Python Playwright 1.65.2 + preinstalled Chromium + Node `node:test`) testing 1440px, 390px, 360px and all 14 QA areas.

---

## Feature Inventory

Every Survey feature is assigned a milestone (none unassigned):

| # | Priority | Feature | Description | Milestone | Source |
|---|----------|---------|-------------|-----------|--------|
| 1 | P0 | Git Restore Point & Fallback | Initialize Git repo, baseline commit of Pilot v0.1, verbatim `fallback/index.html` | M1 | survey_1, survey_3 |
| 2 | P0 | Unified Data Schema & Repositories | Unified `Article` JSON schema (7 legal statuses, reading time, `sourceCheckedAt`, `editorialStatus`, `isMajorChange`), `StaticJsonRepository`, `SupabaseRepository` stub, `supabase/schema.sql`, migrated 7 baseline articles + 7 default tasks | M1 | survey_1, survey_3 |
| 3 | P0 | Netlify Config & Security Headers | `netlify.toml` (`publish = "dist"`, strict CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`), `package.json` (zero runtime deps) | M1 | survey_3 |
| 4 | P0 | News Dashboard (1-Min Clarity) | Calm, independent Dutch UI showing what changed, who it applies to, effective date, action, official source, publication date, verification date, reading time, and "Belangrijke wijzigingen" highlight/filter | M2 | survey_1, survey_3 |
| 5 | P0 | Audience, Category & Legal Status Filters | Filters for `Alles`/`BSO`/`KDV`/`Gastouders` (default `BSO`), 6 categories (`Wetgeving`, `Financiën`, `Personeel`, `Toezicht`, `Veiligheid`, `Kwaliteit`), and all 7 legal statuses | M2 | survey_1, survey_3 |
| 6 | P0 | Search Function | Instant search across title, summary, whatChanged, action, category, source, legal status + clear control + empty state | M2 | survey_1, survey_3 |
| 7 | P0 | Legislative Agenda (`Wetgevingsagenda`) | Sorted timeline of upcoming/proposed/active regulations + dynamic audience-aware "Binnenkort" sidebar | M2 | survey_1, survey_3 |
| 8 | P0 | Personal Action Items (`Actiepunten`) | 7 linked default checklist tasks + add/toggle/delete custom personal action items in `localStorage` (with non-PII notice) | M2 | survey_1, survey_3 |
| 9 | P0 | Saved Articles (`Opgeslagen`) | Bookmark/unbookmark articles persisted in `or_saved` with live tab counter | M2 | survey_1, survey_3 |
| 10 | P0 | Sources, Legal Legend & Feedback | Official sources view with verified HTTPS links (`rel="noopener noreferrer"`), 7 legal status definitions, feedback form with local save (`or_feedback`) and `.txt` export | M2 | survey_1, survey_3 |
| 11 | P0 | Responsive Mobile & Desktop Layout | Zero-overflow layout tested at 1440px, 390px, and 360px with ≥44px touch targets and accessible keyboard/focus/skip-link support | M2 | survey_1, survey_3 |
| 12 | P1 | Light & Dark Theme | Accessible `[data-theme="dark"]` + `prefers-color-scheme` + persisted toggle in `or_theme` | M2 | survey_3 |
| 13 | P0 | XSS-Safe DOM & Deterministic Build | Zero `innerHTML` on data, zero inline handlers, `sanitizeUrl()`, `scripts/build.mjs` producing `dist/` + `dist/fallback/index.html` | M2 | survey_1, survey_3 |
| 14 | P1 | Verified 10 Official NL Source Connectors | Live connectors for Tier 1 (`officielebekendmakingen` KOOP SRU 2.0, `tweedekamer` OData v4, `raadvanstate` filtered RSS, `rijksoverheid` `/api/rss`, `wetten.overheid.nl` BWB SRU 1.2, `internetconsultatie` RSS, `vng` RSS), Tier 2 (`ggdghor` search RSS with recency filter), Tier 3 (`toeslagen`, `duo` honest `manual_only`) | M3 | survey_2 |
| 15 | P1 | Reusable 10-Step News Pipeline | Modular `src/pipeline/steps/01..10` with domain config, safe XML parser, strict HTML sanitizer, `concept` default status, honest `data/source-status.json` & `data/draft-queue.json`, `netlify/functions/source-health.mjs`, unit tests, `docs/SOURCES.md` | M3 | survey_2, survey_3 |
| 16 | P1 | Editorial Review Queue UI (`Redactie`) | Inspect `concept` drafts, approve/reject locally (`localStorage` overlay), export updated `published-articles.json` for static Git/Netlify workflow | M4 | survey_3 |
| 17 | P1 | Live Source Health & Error Status UI | Display live `data/source-status.json` statuses (`ok`, `error`, `degraded`, `manual_only`) with honest Dutch error banners when sources are unreachable | M4 | survey_2, survey_3 |
| 18 | P1 | Installable PWA | `public/manifest.webmanifest`, `public/sw.js` (app shell + network-first JSON), SVG/PNG radar icons | M4 | survey_3 |
| 19 | P1 | Verified Additional Official Articles | Curate and include live-verified recent kinderopvang items from M3 connectors (exact titles, dates, HTTP 200 URLs) without risking P0 | M4 | survey_2, survey_3 |
| 20 | P0 | Core Documentation (`docs/` 5 files) | Author `docs/PROJECT.md`, `docs/ARCHITECTURE.md`, `docs/TASKS.md`, `docs/DECISIONS.md`, `docs/CHANGELOG.md` (with `docs/SOURCES.md` from M3) | M4 | survey_3 |
| 21 | P0 | Opaque-Box E2E Test Suite (Tiers 1–4) | Independent Playwright + Node test suite covering all 14 QA areas (1440/390/360px, search, filters, nav, agenda, actions, saved, external links, storage, error handling, a11y, security, build) | E2E Track | survey_1, survey_3 |
| 22 | P0 | Final E2E Pass, Tier 5 Hardening & Final Docs | Pass 100% E2E Tiers 1–4, run Tier 5 adversarial hardening, finalize `docs/GEMINI_REVIEW.md`, `docs/TEST_REPORT.md`, `docs/HANDOVER.md`, verify final `dist/` deploy package | M5 | survey_3 |

---

## Milestones

| # | Name | Scope | Dependencies | Status | Sub-Orch Conv ID |
|---|------|-------|--------------|--------|------------------|
| M1 | Foundation, Restore Point & Contracts | Git init + restore point commit, `fallback/index.html`, `package.json`, `netlify.toml`, `supabase/schema.sql`, `config/*`, `src/repositories/*`, migrated `data/published-articles.json` & `data/default-tasks.json` | none | DONE | `11f9289e16abff9152d22c2ebf43defb` |
| E2E | E2E Testing Track (Parallel) | `TEST_INFRA.md`, opaque-box Playwright + Node E2E suite (Tiers 1–4 across all 14 QA areas), `TEST_READY.md` | none | DONE | `721652acccde9f402c369f6809a55a34` |
| M2 | P0 Frontend App, Design System & Build | `src/index.html`, `src/styles/*` (Light/Dark), `src/app/*` (DOM-safe P0 views), `scripts/build.mjs` → `dist/` | M1 | DONE | `076c9b9fe252c3e4afc38b21092462c7` |
| M3 | 10 NL Sources & 10-Step Reusable Pipeline | `src/pipeline/*` (10 steps + safe XML/sanitizer), live connectors for all 10 official NL sources, `data/source-status.json`, `data/draft-queue.json`, `netlify/functions/source-health.mjs`, `tests/pipeline.test.mjs`, `docs/SOURCES.md` | M1 | DONE | `dbb6d250e9d6c328c5836047d0b0eba2` |
| M4 | P1 Enhancements & Core Documentation | `editorialView.js` (`Redactie` tab), live source health UI in `sourcesView.js`, PWA (`manifest.webmanifest`, `sw.js`, icons), verified additional official articles, `docs/PROJECT.md`, `docs/ARCHITECTURE.md`, `docs/TASKS.md`, `docs/DECISIONS.md`, `docs/CHANGELOG.md`, rebuild `dist/` | M2, M3 | DONE | — |
| M5 | Final Milestone: E2E Pass & Handover | Pass 100% E2E Tiers 1–4 (33/33) & Node suites (47/47); finalize `docs/GEMINI_REVIEW.md`, `docs/TEST_REPORT.md`, `docs/HANDOVER.md`; final `dist/` verification | M4, E2E | DONE | — |

---

## Interface Contracts

### 1. Unified `Article` JSON Schema (`data/published-articles.json` & `data/draft-queue.json`)
```json
{
  "id": "toeslag-2027",
  "sourceId": "officielebekendmakingen:stb-2026-391",
  "title": "Kinderopvangtoeslag gaat in 2027 omhoog",
  "publishedAt": "2026-11-19",
  "effectiveDate": "2027-01-01",
  "effectiveLabel": "1 januari 2027",
  "legalStatus": "Vastgestelde regelgeving met toekomstige ingangsdatum",
  "legalStatusCode": "scheduled_regulation",
  "category": "Financiën",
  "targets": ["BSO", "KDV", "Gastouders"],
  "isMajorChange": true,
  "readingTimeMinutes": 1,
  "whatChanged": "Vergoeding stijgt voor inkomens tot circa € 72.000 naar 96% van de maximumuurprijs.",
  "summary": "...",
  "action": "...",
  "sourceName": "Staatsblad 2026, 391",
  "sourceDomain": "officielebekendmakingen.nl",
  "sourceUrl": "https://zoek.officielebekendmakingen.nl/stb-2026-391.html",
  "sourceCheckedAt": "2026-12-11",
  "editorialStatus": "published"
}
```
- **7 Canonical `legalStatusCode` ↔ Dutch `legalStatus` values**:
  1. `internet_consultation` ↔ `Internetconsultatie`
  2. `bill` ↔ `Wetsvoorstel`
  3. `adopted_regulation` ↔ `Aangenomen regelgeving`
  4. `scheduled_regulation` ↔ `Vastgestelde regelgeving met toekomstige ingangsdatum`
  5. `active_regulation` ↔ `Geldende regelgeving`
  6. `government_info` ↔ `Overheidsinformatie`
  7. `sector_news` ↔ `Branchenieuws`
- **6 Canonical `category` values**: `Wetgeving`, `Financiën`, `Personeel`, `Toezicht`, `Veiligheid`, `Kwaliteit`.
- **3 Canonical `targets` values**: `BSO`, `KDV`, `Gastouders`.
- **Canonical `editorialStatus` values**: `concept` (mandatory default for imported items), `published`, `rejected`.

### 2. Source Status Schema (`data/source-status.json`)
```json
{
  "generatedAt": "2026-12-11T14:30:00Z",
  "sources": [
    {
      "sourceId": "tweedekamer",
      "name": "Tweede Kamer (OData API)",
      "domain": "tweedekamer.nl",
      "url": "https://www.tweedekamer.nl/",
      "mode": "automated",
      "status": "ok",
      "lastCheckedAt": "2026-12-11T14:30:00Z",
      "httpStatus": 200,
      "itemsFetched": 5,
      "itemsQueuedAsConcept": 3,
      "errorMessage": null
    }
  ]
}
```
Allowed `status`: `ok | error | degraded | manual_only`. Allowed `mode`: `automated | manual_only`.

### 3. Default Tasks Schema (`data/default-tasks.json`)
```json
[
  {
    "id": "a",
    "articleId": "toeslag",
    "title": "Informeer ouders over de kinderopvangtoeslag vanaf 1 januari 2027",
    "targets": ["BSO", "KDV", "Gastouders"]
  }
]
```

### 4. Repository Interface (`src/repositories/articleRepository.js`)
- `getPublishedArticles(): Promise<Article[]>`
- `getDraftArticles(): Promise<Article[]>`
- `getDefaultTasks(): Promise<Task[]>`
- `getSourceStatus(): Promise<SourceStatusReport>`
- `approveDraft(id: string): Promise<Article | null>`
- `rejectDraft(id: string): Promise<boolean>`
- `exportPublishedJson(): Promise<string>`

### 5. LocalStorage Key Compatibility
- `or_target` (`Alles` | `BSO` | `KDV` | `Gastouders`, default `BSO`)
- `or_saved` (array of article `id`s)
- `or_done` (array of task `id`s)
- `or_custom_tasks` (array of user-created local tasks `{ id, title, target, createdAt }`)
- `or_feedback` (`{ rating, text }`)
- `or_theme` (`light` | `dark` | `system`)
- `or_editorial_overlay` (`{ approved: Article[], rejectedIds: string[] }`)

---

## Code Layout (Exclusive Milestone Ownership)

- **M1**: `.git/`, `fallback/index.html`, `package.json`, `netlify.toml`, `supabase/schema.sql`, `config/domain-kinderopvang.json`, `config/sources.json`, `src/repositories/*`, `data/published-articles.json`, `data/default-tasks.json`, `tests/contracts.test.mjs`
- **M2**: `src/index.html`, `src/styles/*`, `src/app/*` (except `editorialView.js`), `scripts/build.mjs`, `dist/`
- **M3**: `src/pipeline/*`, `scripts/verify-sources.mjs`, `netlify/functions/source-health.mjs`, `data/source-status.json`, `data/draft-queue.json`, `tests/pipeline.test.mjs`, `docs/SOURCES.md`
- **M4**: `src/app/views/editorialView.js`, updates to `src/app/main.js` & `src/app/views/sourcesView.js`, `public/manifest.webmanifest`, `public/sw.js`, `public/icons/*`, verified additions to `data/published-articles.json`, `docs/PROJECT.md`, `docs/ARCHITECTURE.md`, `docs/TASKS.md`, `docs/DECISIONS.md`, `docs/CHANGELOG.md`
- **E2E Track**: `TEST_INFRA.md`, `TEST_READY.md`, `tests/e2e/*`
- **M5**: Bug fixes across `src/`/`data/`/`scripts/` as needed to pass 100% E2E Tiers 1–4 + Tier 5 adversarial tests (`tests/e2e/tier5_adversarial.py`), `docs/GEMINI_REVIEW.md`, `docs/TEST_REPORT.md`, `docs/HANDOVER.md`, final verified `dist/`
