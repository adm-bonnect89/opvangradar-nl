# Projectdocumentatie — OpvangRadar NL

- **Naam**: OpvangRadar NL
- **Slogan**: Op de hoogte. Goed voorbereid.
- **Eigenaar**: MoTech Solutions
- **Eerste pilotorganisatie**: BSO AlShams
- **Pilotversie**: v1.0-pilot (met behoud van Pilot v0.1 als terugvalversie in `fallback/index.html`)
- **Datum**: 11 december 2026
- **Taal**: Nederlands

---

## 1. Doelstelling en 1-minuut-helderheidsmodel

OpvangRadar NL biedt Nederlandse kinderopvangorganisaties (BSO, kinderdagverblijf en gastouderopvang/gastouderbureaus) één rustig, onafhankelijk overzicht van overheidsnieuws, wet- en regelgeving, toezicht, financiën, personeel, veiligheid en kwaliteit.

Elk bericht op het dashboard is ingericht zodat een locatiemanager of houder binnen één minuut vijf vragen kan beantwoorden:

1. **Wat is er veranderd?** — Direct weergegeven onder *Wat is er veranderd?* en een beknopte samenvatting zonder ruis.
2. **Voor wie geldt het?** — Duidelijk gemarkeerd met de doelgroepen `BSO`, `KDV` en/of `Gastouders` plus de hoofdcategorie.
3. **Wanneer gaat het in?** — Zichtbare ingangsdatum (of beoogde datum / doorlopend) én de publicatiedatum van de bron.
4. **Welke actie moet mijn organisatie ondernemen?** — Concreet actieblok (*Wat kun je doen?*) en gekoppelde controlepunten in `Actiepunten`.
5. **Wat is de officiële bron?** — Rechtstreekse, geverifieerde `https://`-link naar de overheidsbron (`rel="noopener noreferrer"`), inclusief datum van broncontrole en een van de 7 juridische statussen.

---

## 2. Juridische statussen (7 niveaus)

Om voorstellen strikt te scheiden van geldende regels gebruikt het hele platform zeven vaste Nederlandse statussen (gedefinieerd in `src/repositories/articleRepository.js` en `config/domain-kinderopvang.json`):

1. `Internetconsultatie` (`internet_consultation`)
2. `Wetsvoorstel` (`bill`)
3. `Aangenomen regelgeving` (`adopted_regulation`)
4. `Vastgestelde regelgeving met toekomstige ingangsdatum` (`scheduled_regulation`)
5. `Geldende regelgeving` (`active_regulation`)
6. `Overheidsinformatie` (`government_info`)
7. `Branchenieuws` (`sector_news`)

---

## 3. Scope en realisatie per prioriteit

### P0 — Verplicht voor de pilot (volledig gerealiseerd)
- **Nieuwsdashboard** met 1-minuut-helderheid, *Belangrijke wijzigingen*-badge/filter en leesduur per artikel.
- **Doelgroep-, categorie- en statusfilters** voor `Alles`, `BSO` (standaard actief voor pilotorganisatie BSO AlShams), `KDV` en `Gastouders`, 6 categorieën en alle 7 juridische statussen.
- **Zoekfunctie** over titel, samenvatting, wijziging, actie, categorie, bron en status met wis-knop en lege-resultaatstatus.
- **Wetgevingsagenda** gesorteerd op statusprioriteit en ingangsdatum, aangevuld met een doelgroepgevoelige *Binnenkort*-zijbalk.
- **Persoonlijke actiepunten** met de 7 standaard controlepunten uit de pilot en ondersteuning voor eigen lokale actiepunten (`Toevoegen`/`Verwijder`, opgeslagen in `localStorage`).
- **Opgeslagen berichten** met live teller op het tabblad en persistente opslag (`or_saved`).
- **Bronnen, methodiek & feedback** met 7-niveau statuslegenda, live controleerbare `https://`-bronlinks, lokale feedbackopslag (`or_feedback`) en `.txt`-export.
- **Responsief ontwerp** (1440px desktop, 390px en 360px mobiel), WCAG-vriendelijk licht en donker thema (`or_theme`), strikte XSS/CSP-beveiliging en behoud van Pilot v0.1 in `fallback/index.html`.
- **Deploy-klaar pakket** in `dist/` met `netlify.toml`.

### P1 — Uitbreidingen voor de pilot (volledig gerealiseerd)
- **10 officiële bronconnectoren & herbruikbare 10-staps nieuwsverwerking** (`src/pipeline/`), met verplichte standaardstatus `concept` in `data/draft-queue.json` (36 live verzamelde conceptberichten van geverifieerde overheidsbronnen) en eerlijke statusrapportage in `data/source-status.json`.
- **Redactionele wachtrij (`Redactie`)** voor menselijke goedkeuring of afwijzing van conceptberichten (`or_editorial_overlay`) en JSON-export (`published-articles.json`).
- **Live bronstatus-overzicht** in `Bronnen` met duidelijke fout- en `manual_only`-meldingen wanneer een bron niet automatisch is bijgewerkt.
- **Installeerbare PWA** (`public/manifest.webmanifest`, `public/sw.js`, SVG/PNG-radariconen).

### P2 — Voor de volgende ontwikkelfase (architectuur voorbereid, €0 kosten)
- **Centrale database & redactionele opslag**: `src/repositories/supabaseRepository.js` (stub) en `supabase/schema.sql` (5 tabellen + RLS-beleid) zijn aanwezig zonder live sleutels of kosten.
- **Gebruikersaccounts & organisatiedashboards**: bewust uitgesteld naar P2; de pilot bewaart geen persoonsgegevens.
- **Pushmeldingen & abonnementen**: bewust uitgesteld naar P2.
- **Volledig geautomatiseerde AI-samenvatting**: bewust niet geactiveerd om €0 kosten en verplichte menselijke eindcontrole te garanderen.
