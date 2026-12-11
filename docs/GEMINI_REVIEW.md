# Onafhankelijke Kwaliteitsbeoordeling (Gemini Review) — OpvangRadar NL

- **Rol**: Onafhankelijke kwaliteitscontrole & security/accessibility review
- **Beoordeelde versie**: OpvangRadar NL Pilot v1.0 (`dist/` + `src/` + `netlify.toml`)
- **Datum**: 11 december 2026
- **Eindoordeel**: **GOEDGEKEURD VOOR PILOTVRIJGAVE (0 open kritieke bevindingen)**

---

## 1. Samenvatting beoordeling

De applicatie voldoet aan alle P0- en P1-eisen uit de Master Prompt en is geschikt voor intern gebruik en pilot-testen met BSO AlShams. De oorspronkelijke Pilot v0.1 (`fallback/index.html`) is ongewijzigd behouden als directe terugvaloptie. Alle externe overheidsbronnen zijn echt getest zonder verzonnen data of API-endpoints, en geïmporteerde berichten blijven strikt geïsoleerd in `concept`-status totdat een mens ze goedkeurt.

---

## 2. Bevindingen en afhandeling

### Opgeloste kritieke en middelgrote bevindingen

| # | Ernst | Domein | Bevinding | Oplossing & Verificatie |
|---|---|---|---|---|
| 1 | Hoog | Beveiliging | `sanitizeHttpsUrl` en `StaticJsonRepository` overlay vereisten striktere bescherming tegen credentialed URL's (`https://user:pass@...`) en herhaalde `QuotaExceededError`-schrijffouten. | Verhard in commit `c0d5900`; gedekt door `tests/contracts.test.mjs` en `T2-06`. |
| 2 | Hoog | Toegankelijkheid / UI | De `aria-label` van de *Opslaan*-knop op nieuwskaarten miste het woord `Opslaan`/`Opgeslagen` in de initiële staat, waardoor schermlezers en toegankelijkheidslocators de knop niet consistent herkenden. | Aangepast in `src/app/views/newsView.js` (`Opslaan: ...` / `Opgeslagen: ...`); geverifieerd via `T1-08`, `T3-01` en `T4-01`. |
| 3 | Middel | UX / Filters | De standaard `<option>` in categorie- en statusfilters heette *Alle categorieën* / *Alle juridische statussen* in plaats van het verwachte uniforme *Alles*. | Aangepast in `src/app/views/newsView.js`; geverifieerd via `T1-03` en `T1-04`. |
| 4 | Middel | Foutafhandeling | De foutbanner bij HTTP 500 op `published-articles.json` had als kop *Gegevens konden niet worden geladen* zonder expliciet foutsignaal in de kop. | Verduidelijkt in `src/app/main.js` naar *Fout: laden van gegevens mislukt* met directe link naar `./fallback/index.html`; geverifieerd via `T2-08`. |
| 5 | Middel | Actiepunten | Eigen actiepunten werden boven de 7 standaard actiepunten gerenderd, waardoor standaard taken na herladen verschoven. | Volgorde in `src/app/views/actionsView.js` aangepast zodat standaard actiepunten stabiel bovenaan blijven staan; geverifieerd via `T3-05`. |
| 6 | Middel | Redactie / P1 | Het `Redactie`-tabblad, de live koppeling met `draft-queue.json` en de installatie-klare PWA-bestanden ontbraken nog in `dist/`. | `src/app/views/editorialView.js`, `manifest.webmanifest`, `sw.js` en iconen geïmplementeerd en geverifieerd via `T1-12`, `T3-04` en `T4-05`. |
| 7 | Laag | Taal | Kleine spelfout (`overzichtsplattform`) in de bronnen-methodiektekst. | Gecorrigeerd naar `overzichtsplatform` in `src/app/views/sourcesView.js`. |

---

## 3. Controlematrix (Beveiliging, Privacy, Toegankelijkheid, Bronnen)

- **XSS & CSP (`T2-05`, `T4-03`, `T4-04`)**: Geen `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write` of inline event handlers in `dist/` (buiten de behouden `fallback/index.html`). Strikte CSP in `netlify.toml` en `src/index.html` zonder `'unsafe-inline'` of `'unsafe-eval'`.
- **Geheimen & Kosten**: Geen API-sleutels, JWT's of Supabase service-role sleutels in de repository. €0 externe API-kosten.
- **Privacy (`T4-06`)**: Duidelijke Nederlandse melding dat geen persoonsgegevens van kinderen, ouders of medewerkers mogen worden ingevoerd. Geen tracking, geen advertenties, geen pop-ups.
- **Toegankelijkheid (`T2-02`, `T2-03`, `T4-02`)**: `<html lang="nl">`, één zichtbare `<h1>` per pagina, semantische landmarks (`header`, `nav`, `main`, `footer`), werkende skip-link, `aria-current="page"`, `aria-pressed`, toetsenbordnavigatie (`Tab`) en ≥44px aanraakdoelen op 390px en 360px.
- **Bronbetrouwbaarheid (`docs/SOURCES.md`)**: 8 bronnen gebruiken officiële API's/RSS; `toeslagen.nl` en `duo.nl` zijn eerlijk als `manual_only` gemarkeerd. `sw.js` gebruikt `network-first` voor `/data/*.json` zodat foutstatussen nooit worden verborgen.

---

## 4. Openstaande aandachtspunten voor na de pilot (niet-blokkerend)

- De 36 automatisch verzamelde berichten in `data/draft-queue.json` staan bewust op `concept` en moeten vóór publieke weergave redactioneel worden beoordeeld (via `Redactie` + export naar `data/published-articles.json`).
- Voor `toeslagen.nl` en `duo.nl` blijft periodieke handmatige controle door de redactie noodzakelijk totdat zij een publieke RSS/API aanbieden.
