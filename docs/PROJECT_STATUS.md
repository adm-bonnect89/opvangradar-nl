# Projectstatus — OpvangRadar NL

- **Datum**: 17 december 2026
- **Eigenaar**: MoTech Solutions
- **Pilotorganisatie**: BSO AlShams
- **Huidige versie**: `1.0.0-pilot` (P0 + P1 voltooid en getest; P2-adapter & geplande ingest voorbereid)
- **GitHub-repository**: `https://github.com/adm-bonnect89/opvangradar-nl` (private, branch `main`)
- **Kosten tot nu toe**: **€ 0,00**

---

## 1. Huidige mijlpaalstatus

| Fase / Mijlpaal | Omschrijving | Status |
|---|---|---|
| **Baseline (v0.1)** | Herstelpunt originele pilot (`index.html` + `README.txt`) en `fallback/index.html` | **Voltooid** |
| **M1 — Fundament & Contracten** | Datamodel (7 juridische statussen), `StaticJsonRepository`, `SupabaseRepository`, `supabase/schema.sql`, `netlify.toml` | **Voltooid** |
| **M2 — P0 Frontend & Designsystem** | 1-minuut-helderheidsdashboard, filters (BSO/KDV/Gastouders, categorieën, 7 statussen), zoeken, agenda, actiepunten, opgeslagen, bronnen, feedback, light/dark thema, responsief 1440/390/360px | **Voltooid** |
| **M3 — 10 NL-bronnen & 10-staps Pipeline** | Geverifieerde connectoren voor 8 automatische bronnen + eerlijke `manual_only` voor `toeslagen` en `duo`; herbruikbare domeinconfiguratie; 46 conceptberichten in `data/draft-queue.json` | **Voltooid** |
| **M4 — P1 Redactie, PWA & Docs** | `Redactie`-wachtrij met goedkeuren/afwijzen & JSON-export, installeerbare PWA (`manifest.webmanifest`, `sw.js`, iconen), volledige `docs/`-set | **Voltooid** |
| **M5 — Kwaliteitscontrole & GitHub-koppeling** | 48/48 Node-tests, 33/33 Playwright E2E-tests (14/14 QA-gebieden), 0 open kritieke reviewbevindingen, gekoppeld aan private GitHub-repo | **Voltooid** |
| **Fase 2 (P2) — Voorbereiding** | Zero-dependency `SupabaseRepository` PostgREST-adapter (`src/repositories/supabaseRepository.js`) en dagelijkse GitHub Actions ingest (`.github/workflows/ingest-sources.yml`) toegevoegd | **Voorbereid (€0)** |

---

## 2. Geverifieerde kwaliteitscijfers

- **Build & CSP (`npm run build`)**: GESLAAGD (`dist/` met 12 geverifieerde app-JS modules, 0 `innerHTML`, 0 inline handlers, PWA-assets en byte-identieke `dist/fallback/index.html`).
- **Node contract-, frontend- & pipelinetests (`npm run test:all`)**: **48 / 48 GESLAAGD** (0 fouten).
- **Playwright E2E-suite (`tests/e2e/run_e2e.py`)**: **33 / 33 GESLAAGD** over alle **14 / 14 QA-gebieden** (1440px, 390px, 360px, toegankelijkheid, XSS/CSP-beveiliging, `QuotaExceededError`, HTTP 500 foutafhandeling, PWA & Netlify-config).
- **Onafhankelijke review (`docs/GEMINI_REVIEW.md`)**: **0 open kritieke bevindingen** — vrijgegeven voor pilot.
- **Live bronstatus (`data/source-status.json`, bijgewerkt 17 december 2026)**:
  - **8/10 geautomatiseerd met HTTP 200**: `officielebekendmakingen`, `tweedekamer`, `raadvanstate`, `rijksoverheid`, `wetten_overheid`, `internetconsultatie`, `vng`, `ggdghor`.
  - **2/10 eerlijk handmatig (`manual_only`)**: `toeslagen` en `duo` (geen officiële RSS/API beschikbaar).
- **Inhoud**:
  - `data/published-articles.json`: **7** menselijk gecontroleerde pilotartikelen.
  - `data/draft-queue.json`: **46** live geïmporteerde conceptberichten (`editorialStatus: "concept"`, wachten op menselijke goedkeuring via `Redactie`).

---

## 3. Online bereikbaarheid & publicatieopties

- **Repository**: `https://github.com/adm-bonnect89/opvangradar-nl` (private).
- **Aanbevolen gratis hosting voor private repo**: koppel `adm-bonnect89/opvangradar-nl` aan een gratis **Netlify**-account; `netlify.toml` bouwt automatisch met `npm run build`, publiceert `dist/`, activeert `netlify/functions/source-health.mjs` en past alle strikte CSP- en security-headers toe.
- **GitHub Pages-workflow**: `.github/workflows/deploy-pages.yml` is aanwezig voor automatische deploy van `dist/` (let op: op een gratis GitHub-account vereist GitHub Pages een publieke repository; voor een private repository is Netlify gratis).

---

## 4. Openstaande vervolgstappen voor Fase 2 (P2)

1. Pilot testen met **BSO AlShams** en feedback verzamelen via het tabblad `Feedback`.
2. Eerste selectie uit de **36 conceptberichten** beoordelen in het tabblad `Redactie`.
3. Nieuw schoon gesprek starten op basis van deze GitHub-repository (`docs/HANDOVER.md`, `docs/PROJECT_STATUS.md`, `supabase/schema.sql`) voor de gekozen P2-onderdelen (zoals Supabase-activering, automatische periodieke bronimport via GitHub Actions, gebruikersaccounts of organisatiedashboards).
