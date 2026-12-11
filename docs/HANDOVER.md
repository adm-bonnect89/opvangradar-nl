# Technische Overdracht — OpvangRadar NL (voor ChatGPT & Gemini)

- **Eigenaar**: MoTech Solutions
- **Pilotorganisatie**: BSO AlShams
- **Versie**: 1.0.0-pilot (11 december 2026)

---

## 1. Lokale installatie en dagelijks gebruik

Er zijn **geen** externe npm-pakketten nodig (`dependencies: {}`). Vereisten zijn uitsluitend **Node.js ≥ 22** en (voor de Playwright E2E-suite) **Python 3.12 + Playwright**.

```bash
# 1. Bouw het deploy-klare pakket naar dist/ (incl. CSP/XSS-verificatie en fallback)
npm run build

# 2. Draai alle Node contract-, frontend- en pipelinetests (47 tests)
npm run test:all

# 3. Controleer bereikbaarheid van alle 10 officiële bronnen (werkt data/source-status.json bij)
npm run verify:sources

# 4. Haal nieuw overheidsnieuws op (stappen 1–9 -> concepten in data/draft-queue.json)
npm run ingest

# 5. Start lokale previewserver op poort 8080
npm run serve

# 6. Draai de volledige Playwright E2E-suite (33 tests over 14 QA-gebieden)
python3 tests/e2e/run_e2e.py --tier all --dist-dir dist --project-root .
```

---

## 2. Redactionele workflow (menselijke goedkeuring)

1. Draai `npm run ingest` om nieuwe berichten van de 8 geautomatiseerde overheidsbronnen op te halen. Alle gevonden items komen met `editorialStatus: "concept"` in `data/draft-queue.json`.
2. Open het tabblad **Redactie** in OpvangRadar NL om elk conceptbericht inhoudelijk te controleren op juistheid, doelgroep (`BSO`, `KDV`, `Gastouders`), ingangsdatum en actieadvies.
3. Klik op **Goedkeuren & publiceren** of **Afwijzen** (lokaal bewaard in `or_editorial_overlay`).
4. Klik in **Redactie** op **Exporteer published-articles.json** en vervang `data/published-articles.json` in de repository. Verwijder beoordeelde items desgewenst uit `data/draft-queue.json`, bouw opnieuw met `npm run build` en publiceer `dist/`.
5. Controleer de bronnen `toeslagen` en `duo` periodiek handmatig (staan eerlijk als `manual_only` in `Bronnen`).

---

## 3. Instructies voor publicatie op Netlify (zonder kosten)

Er is tijdens dit traject bewust **niets** extern of publiek gepubliceerd. Publiceren kan op twee manieren:

### Optie A — Netlify Drop (snelst voor een pilot)
1. Voer `npm run build` uit zodat `dist/` volledig actueel is.
2. Sleep uitsluitend de map **`dist/`** (waar `index.html`, `manifest.webmanifest`, `sw.js`, `data/` en `fallback/` direct op hoofdniveau staan) naar [app.netlify.com/drop](https://app.netlify.com/drop).
3. Controleer de gegenereerde URL en test zowel `/` als `/fallback/index.html` op een telefoon.

### Optie B — Git-koppeling met Netlify (aanbevolen voor vervolgfase)
1. Koppel de Git-repository aan een nieuw Netlify-project (Starter/Free plan = €0/maand).
2. Netlify leest `netlify.toml` automatisch in:
   - Build command: `npm run build`
   - Publish directory: `dist`
   - Functions directory: `netlify/functions` (read-only `source-health.mjs`)
   - Beveiligingsheaders (`Content-Security-Policy`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`) en cache-regels voor `/sw.js`, `/manifest.webmanifest` en `/data/*.json` worden automatisch toegepast.
3. Tip: beveilig een niet-publieke pilot-URL eventueel met een wachtwoord of beperkte toegang als de testomgeving besloten moet blijven.

---

## 4. Kostenoverzicht

| Onderdeel | Kosten in Pilot v1.0 | Opmerking |
|---|---|---|
| Runtime libraries / bundlers | **€ 0** | Zero-dependency ES2022 + Node.js 22 |
| Overheids-API's en RSS-feeds | **€ 0** | Uitsluitend openbare overheidsdata |
| AI-API-aanroepen | **€ 0** | Deterministische parser + menselijke redactie |
| Hosting (Netlify Free / Drop) | **€ 0** | Binnen gratis statische hosting-limieten |
| Database (Supabase voorbereiding) | **€ 0** | Alleen schema + stub aanwezig; niets aangemaakt |
| **Totaal** | **€ 0** | Geen verborgen of terugkerende kosten |

---

## 5. Vervolgstappen voor P2 (overdrachtspakket)

1. **Pilot evalueren met BSO AlShams**: verzamel opmerkingen via het tabblad *Feedback* (`opvangradar-feedback.txt`).
2. **Eerste lichting concepten beoordelen**: keur relevante items uit `data/draft-queue.json` (36 items) goed via *Redactie*.
3. **Supabase activeren (optioneel voor P2)**:
   - Maak na goedkeuring een gratis Supabase-project aan.
   - Draai `supabase/schema.sql` in de SQL Editor.
   - Implementeer `src/repositories/supabaseRepository.js` met uitsluitend de publieke `anon` key voor read-only gepubliceerde data en echte Supabase Auth + RLS voor redacteuren (plaats `service_role` nooit in frontendcode).
4. **Geplande verversing**: configureer eventueel een gratis GitHub Actions workflow die periodiek `npm run ingest` draait en een Pull Request opent met vernieuwde `data/draft-queue.json` en `data/source-status.json`.
5. **Hergebruik voor zusterplatforms**: kopieer `config/domain-kinderopvang.json` en `config/sources.json` en roep `node src/pipeline/runPipeline.mjs --domain ... --sources ...` aan.
