# TEST_READY — OpvangRadar NL Opaque-Box E2E Test Suite

- **Status**: **READY FOR FINAL MILESTONE (M5)**
- **Track**: E2E Testing Track (`sub_orch_e2e`)
- **Verified Date**: 2026-12-11
- **Test Infrastructure & Accessible Contract**: `/home/antigravity/OpvangRadar_NL/TEST_INFRA.md`
- **Test Suite Location**: `/home/antigravity/OpvangRadar_NL/tests/e2e/`

## Canonical Run Commands

```bash
# Run all 4 tiers (33 opaque-box E2E tests across all 14 QA areas) against dist/
python3 tests/e2e/run_e2e.py --tier all --dist-dir dist --project-root . --json-out /tmp/e2e-report.json

# Run individual tiers
python3 tests/e2e/run_e2e.py --tier 1 --dist-dir dist
python3 tests/e2e/run_e2e.py --tier 2 --dist-dir dist
python3 tests/e2e/run_e2e.py --tier 3 --dist-dir dist
python3 tests/e2e/run_e2e.py --tier 4 --dist-dir dist --project-root .

# Validate the E2E harness itself (ephemeral /tmp compliant + broken fixtures)
python3 tests/e2e/self_test.py
```

## Suite Summary (33 Tests · 4 Tiers · 14/14 QA Areas)

| Tier | File | Tests | Focus |
|---|---|---|---|
| Tier 1 | `tests/e2e/tier1_features.py` | 13 (`T1-01`..`T1-13`) | Core P0/P1 feature coverage: 1-min clarity news dashboard, audience/category/7-tier legal status filters, search, Wetgevingsagenda, Actiepunten (default + custom), Opgeslagen, Bronnen, Feedback (local save + `.txt` export), Light/Dark theme, Redactie queue, `dist/fallback/index.html` |
| Tier 2 | `tests/e2e/tier2_boundaries.py` | 9 (`T2-01`..`T2-09`) | 1440px / 390px / 360px zero horizontal overflow + ≥44px touch targets, empty search, XSS payload resilience, `localStorage` quota/unavailable fallback (IIFE verified), unreachable/error source status, article fetch HTTP 500 error handling, external link `https://` + `target="_blank"` + `rel="noopener noreferrer"` hardening |
| Tier 3 | `tests/e2e/tier3_combinations.py` | 5 (`T3-01`..`T3-05`) | Filter + Search + Save + Reload persistence, audience filter syncing across News/Agenda/Actiepunten, theme reload persistence, editorial draft approve → published view + JSON export validity, action items + custom task reload persistence |
| Tier 4 | `tests/e2e/tier4_scenarios_audit.py` | 6 (`T4-01`..`T4-06`) | Complete BSO AlShams director workflow, Accessibility audit (`lang="nl"`, landmarks, skip link, keyboard `Tab`, ARIA, 0 console/page errors), Security static `dist/` audit (zero inline handlers, zero `innerHTML` sinks, zero API keys/secrets), `netlify.toml` global `for = "/*"` CSP & security headers audit, Build & PWA (`manifest.webmanifest`, `sw.js`, icons, fallback) audit, Privacy & anti-clutter audit |

## Independent Verification Gate (Wave 2 — UNANIMOUS PASS)
- **Forensic Auditor**: `CLEAN` (zero integrity violations; genuine Playwright Chromium tests)
- **Reviewer 1 (Full-Suite)**: `APPROVE` (`py_compile` exit 0, `--help` exit 0, missing `--dist-dir` exit 1, `self_test.py` 33/33 PASS + 9/9 broken fixture defects caught)
- **Reviewer 2 (Contract & Resilience)**: `APPROVE` (100% alignment with `TEST_INFRA.md`, zero CSS-class/`data-testid` coupling)
- **Adversarial Challenger**: `CONFIRMED` (all adversarial probes in isolated `/tmp` verified and cleaned up)
