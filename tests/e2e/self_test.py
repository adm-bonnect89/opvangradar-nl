#!/usr/bin/env python3
"""Self-test validator for the OpvangRadar NL opaque-box E2E test suite.

Builds two ephemeral fixtures inside tempfile.TemporaryDirectory() (cleaned up
automatically):
  1. Compliant fixture -> asserts run_e2e.py --tier all exits 0 with 33/33 PASS.
  2. Broken fixture with deliberate defects -> asserts run_e2e.py --tier all
     exits 1 and that each targeted defect test genuinely fails.
"""

from __future__ import annotations

import json
import pathlib
import subprocess
import sys
import tempfile

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
RUN_E2E = REPO_ROOT / "tests" / "e2e" / "run_e2e.py"

SAMPLE_ARTICLES = [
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
        "isMajorChange": True,
        "readingTimeMinutes": 1,
        "whatChanged": "Vergoeding stijgt voor inkomens tot circa € 72.000 naar 96%.",
        "summary": "Kinderopvangtoeslag wordt in 2027 verhoogd voor middeninkomens.",
        "action": "Informeer ouders over de kinderopvangtoeslag vanaf 1 januari 2027.",
        "sourceName": "Staatsblad 2026, 391",
        "sourceDomain": "officielebekendmakingen.nl",
        "sourceUrl": "https://zoek.officielebekendmakingen.nl/stb-2026-391.html",
        "sourceCheckedAt": "2026-12-11",
        "editorialStatus": "published",
    },
    {
        "id": "financiering",
        "sourceId": "raadvanstate:2026-11-09",
        "title": "Directe financiering kinderopvang: advies Raad van State",
        "publishedAt": "2026-11-09",
        "effectiveDate": "2029-01-01",
        "effectiveLabel": "Beoogd: 1 januari 2029",
        "legalStatus": "Wetsvoorstel",
        "legalStatusCode": "bill",
        "category": "Wetgeving",
        "targets": ["BSO", "KDV", "Gastouders"],
        "isMajorChange": True,
        "readingTimeMinutes": 2,
        "whatChanged": "Raad van State adviseert over directe financiering kinderopvang.",
        "summary": "Het wetsvoorstel voor directe financiering is beoordeeld.",
        "action": "Volg de kamerbehandeling van het wetsvoorstel.",
        "sourceName": "Raad van State",
        "sourceDomain": "raadvanstate.nl",
        "sourceUrl": "https://www.raadvanstate.nl/",
        "sourceCheckedAt": "2026-12-11",
        "editorialStatus": "published",
    },
    {
        "id": "inspectie",
        "sourceId": "rijksoverheid:inspectie-2026",
        "title": "Inspectiemodellen kinderopvang vanaf juli 2026",
        "publishedAt": "2026-06-25",
        "effectiveDate": "2026-07-01",
        "effectiveLabel": "1 juli 2026",
        "legalStatus": "Overheidsinformatie",
        "legalStatusCode": "government_info",
        "category": "Toezicht",
        "targets": ["BSO", "KDV", "Gastouders"],
        "isMajorChange": False,
        "readingTimeMinutes": 1,
        "whatChanged": "Vernieuwde inspectiemodellen GGD.",
        "summary": "Overzicht van de vernieuwde inspectiemodellen.",
        "action": "Neem het inspectiemodel door met het team.",
        "sourceName": "Rijksoverheid",
        "sourceDomain": "rijksoverheid.nl",
        "sourceUrl": "https://www.rijksoverheid.nl/onderwerpen/kinderopvang",
        "sourceCheckedAt": "2026-12-11",
        "editorialStatus": "published",
    },
    {
        "id": "gastouder",
        "sourceId": "rijksoverheid:gastouder-2026",
        "title": "Kwaliteitseisen voor gastouderopvang aangescherpt",
        "publishedAt": "2026-05-10",
        "effectiveDate": "2026-07-01",
        "effectiveLabel": "1 juli 2026",
        "legalStatus": "Geldende regelgeving",
        "legalStatusCode": "active_regulation",
        "category": "Wetgeving",
        "targets": ["Gastouders"],
        "isMajorChange": False,
        "readingTimeMinutes": 2,
        "whatChanged": "Aangescherpte eisen voor gastouders en gastouderbureaus.",
        "summary": "Nieuwe kwaliteitseisen voor gastouderopvang.",
        "action": "Controleer de nieuwe kwaliteitseisen voor gastouderopvang.",
        "sourceName": "Rijksoverheid",
        "sourceDomain": "rijksoverheid.nl",
        "sourceUrl": "https://www.rijksoverheid.nl/onderwerpen/kinderopvang",
        "sourceCheckedAt": "2026-12-11",
        "editorialStatus": "published",
    },
    {
        "id": "taal",
        "sourceId": "rijksoverheid:taaleis-2025",
        "title": "Taaleis voor pedagogisch medewerkers",
        "publishedAt": "2024-11-01",
        "effectiveDate": "2025-01-01",
        "effectiveLabel": "1 januari 2025",
        "legalStatus": "Geldende regelgeving",
        "legalStatusCode": "active_regulation",
        "category": "Personeel",
        "targets": ["BSO", "KDV"],
        "isMajorChange": False,
        "readingTimeMinutes": 1,
        "whatChanged": "Taalniveau 3F voor mondelinge taalvaardigheid verplicht.",
        "summary": "Pedagogisch medewerkers moeten voldoen aan taalniveau 3F.",
        "action": "Controleer taalcertificaten in personeelsdossiers.",
        "sourceName": "Rijksoverheid",
        "sourceDomain": "rijksoverheid.nl",
        "sourceUrl": "https://www.rijksoverheid.nl/onderwerpen/kinderopvang",
        "sourceCheckedAt": "2026-12-11",
        "editorialStatus": "published",
    },
    {
        "id": "bkr",
        "sourceId": "rijksoverheid:bkr-2024",
        "title": "BSO: bereken de beroepskracht-kindratio op locatieniveau",
        "publishedAt": "2024-03-28",
        "effectiveDate": "2024-07-01",
        "effectiveLabel": "1 juli 2024",
        "legalStatus": "Geldende regelgeving",
        "legalStatusCode": "active_regulation",
        "category": "Personeel",
        "targets": ["BSO"],
        "isMajorChange": False,
        "readingTimeMinutes": 1,
        "whatChanged": "BKR-berekening op locatieniveau voor de BSO.",
        "summary": "BSO-locaties berekenen de BKR op locatieniveau.",
        "action": "Controleer de BKR-berekening van de BSO.",
        "sourceName": "Rijksoverheid",
        "sourceDomain": "rijksoverheid.nl",
        "sourceUrl": "https://www.rijksoverheid.nl/onderwerpen/kinderopvang",
        "sourceCheckedAt": "2026-12-11",
        "editorialStatus": "published",
    },
    {
        "id": "prk",
        "sourceId": "rijksoverheid:prk-2026",
        "title": "Personenregister: wie moet ingeschreven zijn?",
        "publishedAt": "2026-01-15",
        "effectiveDate": "2026-01-01",
        "effectiveLabel": "Doorlopend",
        "legalStatus": "Overheidsinformatie",
        "legalStatusCode": "government_info",
        "category": "Veiligheid",
        "targets": ["BSO", "KDV", "Gastouders"],
        "isMajorChange": False,
        "readingTimeMinutes": 1,
        "whatChanged": "Overzicht van inschrijfplicht in het Personenregister Kinderopvang.",
        "summary": "Controleer wie gekoppeld moet zijn in het PRK.",
        "action": "Loop de inschrijvings- en koppelprocedure PRK na.",
        "sourceName": "Rijksoverheid",
        "sourceDomain": "rijksoverheid.nl",
        "sourceUrl": "https://www.rijksoverheid.nl/onderwerpen/kinderopvang",
        "sourceCheckedAt": "2026-12-11",
        "editorialStatus": "published",
    },
]

SAMPLE_TASKS = [
    {"id": "a", "articleId": "toeslag-2027", "title": "Ouderinformatie over kinderopvangtoeslag 2027 voorbereiden", "targets": ["BSO", "KDV", "Gastouders"]},
    {"id": "b", "articleId": "inspectie", "title": "Inspectiemodel voor onze opvang doornemen", "targets": ["BSO", "KDV", "Gastouders"]},
    {"id": "c", "articleId": "taal", "title": "Taaleisen en bewijsstukken controleren", "targets": ["BSO", "KDV"]},
    {"id": "d", "articleId": "bkr", "title": "BKR-berekening van de BSO controleren", "targets": ["BSO"]},
    {"id": "e", "articleId": "prk", "title": "Inschrijvings- en koppelprocedure PRK nalopen", "targets": ["BSO", "KDV", "Gastouders"]},
    {"id": "f", "articleId": "financiering", "title": "Ontwikkelingen nieuwe financiering blijven volgen", "targets": ["BSO", "KDV", "Gastouders"]},
    {"id": "g", "articleId": "gastouder", "title": "Nieuwe kwaliteitseisen gastouderopvang nalopen", "targets": ["Gastouders"]},
]

SAMPLE_SOURCE_STATUS = {
    "generatedAt": "2026-12-11T14:30:00Z",
    "sources": [
        {
            "sourceId": "officielebekendmakingen",
            "name": "Officiële Bekendmakingen",
            "domain": "officielebekendmakingen.nl",
            "url": "https://zoek.officielebekendmakingen.nl/",
            "mode": "automated",
            "status": "ok",
            "lastCheckedAt": "2026-12-11T14:30:00Z",
            "httpStatus": 200,
            "itemsFetched": 3,
            "itemsQueuedAsConcept": 0,
            "errorMessage": None,
        },
        {
            "sourceId": "rijksoverheid",
            "name": "Rijksoverheid",
            "domain": "rijksoverheid.nl",
            "url": "https://www.rijksoverheid.nl/onderwerpen/kinderopvang",
            "mode": "automated",
            "status": "ok",
            "lastCheckedAt": "2026-12-11T14:30:00Z",
            "httpStatus": 200,
            "itemsFetched": 4,
            "itemsQueuedAsConcept": 0,
            "errorMessage": None,
        },
        {
            "sourceId": "raadvanstate",
            "name": "Raad van State",
            "domain": "raadvanstate.nl",
            "url": "https://www.raadvanstate.nl/",
            "mode": "automated",
            "status": "ok",
            "lastCheckedAt": "2026-12-11T14:30:00Z",
            "httpStatus": 200,
            "itemsFetched": 1,
            "itemsQueuedAsConcept": 0,
            "errorMessage": None,
        },
    ],
}

COMPLIANT_NETLIFY_TOML = """[build]
  publish = "dist"

[[headers]]
  for = "/*"
  [headers.values]
    Content-Security-Policy = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'"
    X-Frame-Options = "DENY"
    X-Content-Type-Options = "nosniff"
    Referrer-Policy = "strict-origin-when-cross-origin"
    Permissions-Policy = "camera=(), microphone=(), geolocation=()"

[[headers]]
  for = "/fallback/*"
  [headers.values]
    Content-Security-Policy = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'"
"""

COMPLIANT_CSS = """
:root { --bg: #f8fafc; --fg: #0f172a; --card: #ffffff; --border: #cbd5e1; }
html[data-theme="dark"] { --bg: #0f172a; --fg: #f8fafc; --card: #1e293b; --border: #334155; }
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, sans-serif; background: var(--bg); color: var(--fg); overflow-x: hidden; }
header, nav, main, footer { max-width: 1100px; margin: 0 auto; padding: 12px; }
nav { display: flex; flex-wrap: wrap; gap: 8px; }
button, a.skip { min-height: 44px; min-width: 44px; padding: 8px 12px; font-size: 14px; cursor: pointer; }
article { background: var(--card); border: 1px solid var(--border); padding: 12px; margin: 10px 0; border-radius: 8px; }
.controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
input, select, textarea { min-height: 44px; max-width: 100%; }
"""

COMPLIANT_HTML = """<!doctype html>
<html lang="nl" data-theme="light">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>OpvangRadar NL</title>
  <link rel="manifest" href="/manifest.webmanifest">
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <a class="skip" href="#maincontent">Ga naar inhoud</a>
  <header>
    <div><strong>OpvangRadar NL</strong> — Op de hoogte. Goed voorbereid.</div>
    <button id="theme-toggle" type="button">Donker thema</button>
    <nav aria-label="Hoofdnavigatie" id="main-nav"></nav>
  </header>
  <main id="maincontent" tabindex="-1"></main>
  <footer>
    <p>Geen gegevens van kinderen of medewerkers invoeren. Opgeslagen items blijven in deze browser. Geen overheidswebsite. <a href="fallback/index.html">Terugvalversie</a></p>
  </footer>
  <script type="module" src="/app.js"></script>
</body>
</html>
"""

COMPLIANT_APP_JS = """
const LEGAL_STATUSES = [
  "Internetconsultatie",
  "Wetsvoorstel",
  "Aangenomen regelgeving",
  "Vastgestelde regelgeving met toekomstige ingangsdatum",
  "Geldende regelgeving",
  "Overheidsinformatie",
  "Branchenieuws",
];
const CATEGORIES = ["Wetgeving", "Financiën", "Personeel", "Toezicht", "Veiligheid", "Kwaliteit"];
const TARGETS = ["Alles", "BSO", "KDV", "Gastouders"];

function safeGet(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    try { return JSON.parse(raw); } catch { return raw; }
  } catch {
    return fallback;
  }
}

function safeSet(key, val) {
  try {
    const str = typeof val === "string" ? val : JSON.stringify(val);
    window.localStorage.setItem(key, str);
  } catch {
    // Graceful degradation when storage is unavailable
  }
}

function safeUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.href : "https://www.rijksoverheid.nl/";
  } catch {
    return "https://www.rijksoverheid.nl/";
  }
}

const state = {
  tab: "nieuws",
  target: safeGet("or_target", "BSO"),
  category: "Alles",
  legalStatus: "Alles",
  search: "",
  saved: Array.isArray(safeGet("or_saved", [])) ? safeGet("or_saved", []) : [],
  done: Array.isArray(safeGet("or_done", [])) ? safeGet("or_done", []) : [],
  customTasks: Array.isArray(safeGet("or_custom_tasks", [])) ? safeGet("or_custom_tasks", []) : [],
  feedback: safeGet("or_feedback", { rating: "Goed", text: "" }),
  theme: safeGet("or_theme", "light"),
  overlay: safeGet("or_editorial_overlay", { approved: [], rejectedIds: [] }),
  articles: [],
  drafts: [],
  tasks: [],
  sourceStatus: { sources: [] },
  loadError: null,
  statusMsg: "",
};

function applyTheme() {
  const t = state.theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", t);
  const btn = document.getElementById("theme-toggle");
  if (btn) btn.textContent = t === "dark" ? "Licht thema" : "Donker thema";
}

function allPublishedArticles() {
  const approved = (state.overlay && Array.isArray(state.overlay.approved)) ? state.overlay.approved : [];
  const ids = new Set(state.articles.map((a) => a.id));
  return [...state.articles, ...approved.filter((a) => !ids.has(a.id))];
}

function pendingDrafts() {
  const approvedIds = new Set(((state.overlay && state.overlay.approved) || []).map((a) => a.id));
  const rejectedIds = new Set((state.overlay && state.overlay.rejectedIds) || []);
  return state.drafts.filter((d) => !approvedIds.has(d.id) && !rejectedIds.has(d.id));
}

function el(tag, attrs = {}, text = "") {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== null && v !== undefined) node.setAttribute(k, String(v));
  }
  if (text) node.textContent = text;
  return node;
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = el("a", { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function renderNav() {
  const nav = document.getElementById("main-nav");
  nav.replaceChildren();
  const savedLabel = state.saved.length > 0 ? `Opgeslagen (${state.saved.length})` : "Opgeslagen";
  const tabs = [
    ["nieuws", "Nieuws"],
    ["agenda", "Wetgevingsagenda"],
    ["acties", "Actiepunten"],
    ["opgeslagen", savedLabel],
    ["bronnen", "Bronnen"],
    ["feedback", "Feedback"],
    ["redactie", "Redactie"],
  ];
  for (const [id, label] of tabs) {
    const attrs = { type: "button" };
    if (state.tab === id) attrs["aria-current"] = "page";
    const btn = el("button", attrs, label);
    btn.addEventListener("click", () => {
      state.tab = id;
      state.statusMsg = "";
      render();
    });
    nav.appendChild(btn);
  }
}

function renderAudienceBar(container) {
  const group = el("div", { role: "group", "aria-label": "Type opvang", class: "controls" });
  for (const t of TARGETS) {
    const btn = el("button", { type: "button", "aria-pressed": String(state.target === t) }, t);
    btn.addEventListener("click", () => {
      state.target = t;
      safeSet("or_target", t);
      render();
    });
    group.appendChild(btn);
  }
  container.appendChild(group);
}

function renderArticleCard(a) {
  const card = el("article");
  card.appendChild(el("h2", {}, a.title));
  if (a.isMajorChange) card.appendChild(el("p", {}, "Belangrijke wijziging"));
  card.appendChild(el("p", {}, `${a.legalStatus} · ${a.category} · ${a.readingTimeMinutes} min · Gepubliceerd: ${a.publishedAt}`));
  card.appendChild(el("p", {}, `Ingangsdatum: ${a.effectiveLabel} · Doelgroep: ${(a.targets || []).join(", ")}`));
  card.appendChild(el("p", {}, a.whatChanged || a.summary));
  card.appendChild(el("p", {}, `Actie: ${a.action}`));

  const link = el("a", {
    href: safeUrl(a.sourceUrl),
    target: "_blank",
    rel: "noopener noreferrer",
  }, `Bron: ${a.sourceName}`);
  card.appendChild(link);

  const isSaved = state.saved.includes(a.id);
  const saveBtn = el("button", {
    type: "button",
    "aria-pressed": String(isSaved),
  }, isSaved ? "✓ Opgeslagen" : "+ Opslaan");
  saveBtn.addEventListener("click", () => {
    if (state.saved.includes(a.id)) {
      state.saved = state.saved.filter((id) => id !== a.id);
    } else {
      state.saved = [...state.saved, a.id];
    }
    safeSet("or_saved", state.saved);
    render();
  });
  card.appendChild(saveBtn);
  return card;
}

function filterArticles(list) {
  return list.filter((a) => {
    if (state.target !== "Alles" && !(a.targets || []).includes(state.target)) return false;
    if (state.category !== "Alles" && a.category !== state.category) return false;
    if (state.legalStatus !== "Alles" && a.legalStatus !== state.legalStatus) return false;
    if (state.search.trim()) {
      const q = state.search.trim().toLowerCase();
      const hay = `${a.title} ${a.whatChanged} ${a.summary} ${a.action} ${a.category} ${a.sourceName} ${a.legalStatus}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderNieuws(main) {
  main.appendChild(el("h1", {}, "Goed voorbereid op verandering."));
  renderAudienceBar(main);

  const controls = el("div", { class: "controls" });
  const searchLabel = el("label", { for: "search-input" }, "Zoek nieuws");
  const searchInput = el("input", { id: "search-input", type: "search", value: state.search });
  searchInput.addEventListener("input", (e) => {
    state.search = e.target.value;
    renderListOnly();
  });
  controls.append(searchLabel, searchInput);

  const catLabel = el("label", { for: "cat-select" }, "Categorie");
  const catSel = el("select", { id: "cat-select" });
  for (const c of ["Alles", ...CATEGORIES]) {
    const opt = el("option", { value: c }, c);
    if (state.category === c) opt.selected = true;
    catSel.appendChild(opt);
  }
  catSel.addEventListener("change", (e) => {
    state.category = e.target.value;
    render();
  });
  controls.append(catLabel, catSel);

  const stLabel = el("label", { for: "status-select" }, "Juridische status");
  const stSel = el("select", { id: "status-select" });
  for (const s of ["Alles", ...LEGAL_STATUSES]) {
    const opt = el("option", { value: s }, s);
    if (state.legalStatus === s) opt.selected = true;
    stSel.appendChild(opt);
  }
  stSel.addEventListener("change", (e) => {
    state.legalStatus = e.target.value;
    render();
  });
  controls.append(stLabel, stSel);
  main.appendChild(controls);

  if (state.loadError) {
    main.appendChild(el("div", { role: "alert" }, `Fout bij het laden van nieuwsberichten: ${state.loadError}`));
    return;
  }

  const listWrap = el("div", { id: "article-list" });
  main.appendChild(listWrap);
  renderListOnly();
}

function renderListOnly() {
  const wrap = document.getElementById("article-list");
  if (!wrap) return;
  wrap.replaceChildren();
  const filtered = filterArticles(allPublishedArticles());
  if (filtered.length === 0) {
    wrap.appendChild(el("p", {}, "Geen berichten gevonden. Probeer een andere zoekterm of filter."));
    return;
  }
  for (const a of filtered) {
    wrap.appendChild(renderArticleCard(a));
  }
}

function renderAgenda(main) {
  main.appendChild(el("h1", {}, "Wetgevingsagenda"));
  renderAudienceBar(main);
  const items = allPublishedArticles()
    .filter((a) => state.target === "Alles" || (a.targets || []).includes(state.target))
    .sort((a, b) => String(a.effectiveDate || "9999").localeCompare(String(b.effectiveDate || "9999")));
  for (const a of items) {
    const card = el("article");
    card.appendChild(el("h2", {}, a.title));
    card.appendChild(el("p", {}, `Ingangsdatum: ${a.effectiveLabel} · ${a.legalStatus}`));
    card.appendChild(el("a", { href: safeUrl(a.sourceUrl), target: "_blank", rel: "noopener noreferrer" }, a.sourceName));
    main.appendChild(card);
  }
}

function renderActiepunten(main) {
  main.appendChild(el("h1", {}, "Actiepunten"));
  renderAudienceBar(main);

  const visibleTasks = state.tasks.filter(
    (t) => state.target === "Alles" || (t.targets || []).includes(state.target)
  );
  for (const t of visibleTasks) {
    const row = el("div");
    const cb = el("input", { type: "checkbox", id: `task-${t.id}` });
    cb.checked = state.done.includes(t.id);
    cb.addEventListener("change", () => {
      if (cb.checked) state.done = [...new Set([...state.done, t.id])];
      else state.done = state.done.filter((x) => x !== t.id);
      safeSet("or_done", state.done);
    });
    row.append(cb, el("label", { for: `task-${t.id}` }, t.title));
    main.appendChild(row);
  }

  for (const ct of state.customTasks) {
    const row = el("div");
    const cb = el("input", { type: "checkbox", id: `ct-${ct.id}` });
    cb.checked = state.done.includes(ct.id);
    cb.addEventListener("change", () => {
      if (cb.checked) state.done = [...new Set([...state.done, ct.id])];
      else state.done = state.done.filter((x) => x !== ct.id);
      safeSet("or_done", state.done);
    });
    const delBtn = el("button", { type: "button" }, "Verwijder");
    delBtn.addEventListener("click", () => {
      state.customTasks = state.customTasks.filter((x) => x.id !== ct.id);
      safeSet("or_custom_tasks", state.customTasks);
      render();
    });
    row.append(cb, el("label", { for: `ct-${ct.id}` }, ct.title), delBtn);
    main.appendChild(row);
  }

  const form = el("form");
  const lbl = el("label", { for: "new-task" }, "Nieuw actiepunt toevoegen");
  const inp = el("input", { id: "new-task", type: "text" });
  const addBtn = el("button", { type: "submit" }, "Toevoegen");
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const title = inp.value.trim();
    if (!title) return;
    state.customTasks = [
      ...state.customTasks,
      { id: `custom-${Date.now()}-${Math.random()}`, title, target: state.target, createdAt: new Date().toISOString() },
    ];
    safeSet("or_custom_tasks", state.customTasks);
    inp.value = "";
    render();
  });
  form.append(lbl, inp, addBtn);
  main.appendChild(form);
}

function renderOpgeslagen(main) {
  main.appendChild(el("h1", {}, "Opgeslagen artikelen"));
  const savedItems = allPublishedArticles().filter((a) => state.saved.includes(a.id));
  if (savedItems.length === 0) {
    main.appendChild(el("p", {}, "Je hebt nog geen berichten opgeslagen."));
    return;
  }
  for (const a of savedItems) {
    main.appendChild(renderArticleCard(a));
  }
}

function renderBronnen(main) {
  main.appendChild(el("h1", {}, "Officiële bronnen & juridische statussen"));
  main.appendChild(el("h2", {}, "Bronstatus"));
  const sources = (state.sourceStatus && state.sourceStatus.sources) || [];
  for (const s of sources) {
    const p = el("p");
    const a = el("a", { href: safeUrl(s.url), target: "_blank", rel: "noopener noreferrer" }, s.name);
    p.append(a, document.createTextNode(` — status: ${s.status === "error" ? "Niet bereikbaar (fout)" : s.status}`));
    if (s.errorMessage) {
      p.append(el("span", { role: "alert" }, ` (${s.errorMessage})`));
    }
    main.appendChild(p);
  }
  main.appendChild(el("h2", {}, "Juridische statussen"));
  const ul = el("ul");
  for (const st of LEGAL_STATUSES) {
    ul.appendChild(el("li", {}, st));
  }
  main.appendChild(ul);
}

function renderFeedback(main) {
  main.appendChild(el("h1", {}, "Feedback"));
  const rLbl = el("label", { for: "rating" }, "Hoe bruikbaar is dit overzicht?");
  const rSel = el("select", { id: "rating" });
  for (const optVal of ["Zeer bruikbaar", "Goed", "Kan beter"]) {
    const opt = el("option", { value: optVal }, optVal);
    if ((state.feedback && state.feedback.rating) === optVal) opt.selected = true;
    rSel.appendChild(opt);
  }
  const tLbl = el("label", { for: "fb-text" }, "Jouw opmerkingen");
  const ta = el("textarea", { id: "fb-text" });
  ta.value = (state.feedback && state.feedback.text) || "";

  const saveBtn = el("button", { type: "button" }, "Bewaar lokaal");
  saveBtn.addEventListener("click", () => {
    state.feedback = { rating: rSel.value, text: ta.value };
    safeSet("or_feedback", state.feedback);
    state.statusMsg = "Feedback lokaal opgeslagen.";
    render();
  });

  const expBtn = el("button", { type: "button" }, "Exporteer feedback");
  expBtn.addEventListener("click", () => {
    const content = `Beoordeling: ${rSel.value}\\nOpmerkingen: ${ta.value}\\n`;
    downloadFile("opvangradar-feedback.txt", content, "text/plain;charset=utf-8");
  });

  main.append(rLbl, rSel, tLbl, ta, saveBtn, expBtn);
  if (state.statusMsg) {
    main.appendChild(el("p", { role: "status" }, state.statusMsg));
  }
}

function renderRedactie(main) {
  main.appendChild(el("h1", {}, "Redactionele wachtrij"));
  const drafts = pendingDrafts();
  if (drafts.length === 0) {
    main.appendChild(el("p", {}, "Geen openstaande conceptberichten."));
  } else {
    for (const d of drafts) {
      const card = el("article");
      card.appendChild(el("h2", {}, d.title));
      card.appendChild(el("p", {}, d.summary || d.whatChanged));
      const approveBtn = el("button", { type: "button" }, "Goedkeuren en publiceren");
      approveBtn.addEventListener("click", () => {
        const pub = { ...d, editorialStatus: "published" };
        state.overlay = {
          approved: [...((state.overlay && state.overlay.approved) || []), pub],
          rejectedIds: (state.overlay && state.overlay.rejectedIds) || [],
        };
        safeSet("or_editorial_overlay", state.overlay);
        render();
      });
      const rejectBtn = el("button", { type: "button" }, "Afwijzen");
      rejectBtn.addEventListener("click", () => {
        state.overlay = {
          approved: (state.overlay && state.overlay.approved) || [],
          rejectedIds: [...((state.overlay && state.overlay.rejectedIds) || []), d.id],
        };
        safeSet("or_editorial_overlay", state.overlay);
        render();
      });
      card.append(approveBtn, rejectBtn);
      main.appendChild(card);
    }
  }

  const expBtn = el("button", { type: "button" }, "Exporteer published-articles.json");
  expBtn.addEventListener("click", () => {
    downloadFile(
      "published-articles.json",
      JSON.stringify(allPublishedArticles(), null, 2),
      "application/json;charset=utf-8"
    );
  });
  main.appendChild(expBtn);
}

function render() {
  applyTheme();
  renderNav();
  const main = document.getElementById("maincontent");
  main.replaceChildren();
  if (state.tab === "nieuws") renderNieuws(main);
  else if (state.tab === "agenda") renderAgenda(main);
  else if (state.tab === "acties") renderActiepunten(main);
  else if (state.tab === "opgeslagen") renderOpgeslagen(main);
  else if (state.tab === "bronnen") renderBronnen(main);
  else if (state.tab === "feedback") renderFeedback(main);
  else if (state.tab === "redactie") renderRedactie(main);
}

async function init() {
  document.getElementById("theme-toggle").addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    safeSet("or_theme", state.theme);
    applyTheme();
  });

  try {
    const r = await fetch("/data/published-articles.json");
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    state.articles = await r.json();
  } catch (err) {
    state.loadError = String(err.message || err);
  }

  try {
    const r = await fetch("/data/default-tasks.json");
    if (r.ok) state.tasks = await r.json();
  } catch { /* ignore */ }

  try {
    const r = await fetch("/data/source-status.json");
    if (r.ok) state.sourceStatus = await r.json();
  } catch { /* ignore */ }

  try {
    const r = await fetch("/data/draft-queue.json");
    if (r.ok) state.drafts = await r.json();
  } catch { /* ignore */ }

  render();
}

init();
"""

FALLBACK_HTML = """<!doctype html>
<html lang="nl">
<head><meta charset="utf-8"><title>OpvangRadar NL — Pilot</title></head>
<body>
  <header><strong>OpvangRadar NL</strong> <span>PILOT · v0.1</span></header>
  <nav>
    <button type="button" id="fb-nieuws">Nieuws</button>
    <button type="button" id="fb-agenda">Wetgevingsagenda</button>
  </nav>
  <main id="fb-main">
    <h1>Goed voorbereid op verandering.</h1>
    <article><h2>Kinderopvangtoeslag gaat in 2027 omhoog</h2><p>1 januari 2027</p></article>
  </main>
  <script>
    document.getElementById("fb-agenda").addEventListener("click", function () {
      document.getElementById("fb-main").textContent = "Wetgevingsagenda: 1 januari 2027";
    });
  </script>
</body>
</html>
"""

MANIFEST_JSON = {
    "name": "OpvangRadar NL",
    "short_name": "OpvangRadar",
    "start_url": "/",
    "display": "standalone",
    "background_color": "#f8fafc",
    "theme_color": "#0f172a",
    "icons": [
        {"src": "/icons/icon.svg", "sizes": "any", "type": "image/svg+xml"}
    ],
}

ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#0f172a"/></svg>\n'
SW_JS = "self.addEventListener('install', () => self.skipWaiting());\nself.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));\n"


def write_compliant_fixture(root: pathlib.Path) -> pathlib.Path:
    dist = root / "dist"
    (dist / "data").mkdir(parents=True, exist_ok=True)
    (dist / "fallback").mkdir(parents=True, exist_ok=True)
    (dist / "icons").mkdir(parents=True, exist_ok=True)

    (root / "netlify.toml").write_text(COMPLIANT_NETLIFY_TOML, encoding="utf-8")
    (dist / "index.html").write_text(COMPLIANT_HTML, encoding="utf-8")
    (dist / "styles.css").write_text(COMPLIANT_CSS, encoding="utf-8")
    (dist / "app.js").write_text(COMPLIANT_APP_JS, encoding="utf-8")
    (dist / "fallback" / "index.html").write_text(FALLBACK_HTML, encoding="utf-8")
    (dist / "manifest.webmanifest").write_text(json.dumps(MANIFEST_JSON, indent=2), encoding="utf-8")
    (dist / "icons" / "icon.svg").write_text(ICON_SVG, encoding="utf-8")
    (dist / "sw.js").write_text(SW_JS, encoding="utf-8")

    (dist / "data" / "published-articles.json").write_text(
        json.dumps(SAMPLE_ARTICLES, indent=2), encoding="utf-8"
    )
    (dist / "data" / "default-tasks.json").write_text(
        json.dumps(SAMPLE_TASKS, indent=2), encoding="utf-8"
    )
    (dist / "data" / "source-status.json").write_text(
        json.dumps(SAMPLE_SOURCE_STATUS, indent=2), encoding="utf-8"
    )
    (dist / "data" / "draft-queue.json").write_text("[]", encoding="utf-8")
    return dist


def inject_defects(root: pathlib.Path) -> None:
    dist = root / "dist"
    # 1. Horizontal overflow at 390px and 360px -> fails T2-02, T2-03
    css = (dist / "styles.css").read_text(encoding="utf-8")
    (dist / "styles.css").write_text(css + "\nbody { min-width: 900px; overflow-x: visible; }\n", encoding="utf-8")

    # 2. Missing lang="nl" + inline onclick handler -> fails T4-02, T4-03
    html = (dist / "index.html").read_text(encoding="utf-8")
    html = html.replace('lang="nl"', "")
    html = html.replace("<footer>", '<footer onclick="void(0)">')
    (dist / "index.html").write_text(html, encoding="utf-8")

    # 3. Missing rel="noopener noreferrer" -> fails T2-09
    #    and unguarded localStorage.getItem() -> fails T2-06
    app_js = (dist / "app.js").read_text(encoding="utf-8")
    app_js = app_js.replace('rel: "noopener noreferrer"', 'rel: ""')
    app_js = app_js.replace(
        """function safeGet(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    try { return JSON.parse(raw); } catch { return raw; }
  } catch {
    return fallback;
  }
}""",
        """function safeGet(key, fallback) {
  const raw = window.localStorage.getItem(key);
  if (raw === null) return fallback;
  try { return JSON.parse(raw); } catch { return raw; }
}""",
    )
    (dist / "app.js").write_text(app_js, encoding="utf-8")

    # 4. Unsafe CSP script-src in global /* rule of netlify.toml -> fails T4-04
    toml = (root / "netlify.toml").read_text(encoding="utf-8")
    toml = toml.replace("script-src 'self';", "script-src 'self' 'unsafe-inline';", 1)
    (root / "netlify.toml").write_text(toml, encoding="utf-8")

    # 5. Missing dist/fallback/index.html -> fails T1-13, T4-05
    (dist / "fallback" / "index.html").unlink()


def run_cli(dist_dir: pathlib.Path, project_root: pathlib.Path, json_out: pathlib.Path) -> tuple[int, dict[str, object]]:
    proc = subprocess.run(
        [
            sys.executable,
            str(RUN_E2E),
            "--tier",
            "all",
            "--dist-dir",
            str(dist_dir),
            "--project-root",
            str(project_root),
            "--json-out",
            str(json_out),
            "--timeout-ms",
            "6000",
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    report = json.loads(json_out.read_text(encoding="utf-8")) if json_out.is_file() else {}
    if proc.returncode != 0:
        print(proc.stdout)
        if proc.stderr:
            print(proc.stderr, file=sys.stderr)
    return proc.returncode, report


def main() -> int:
    print("=== Self-Test 1: Compliant ephemeral fixture (expect 33/33 PASS) ===")
    with tempfile.TemporaryDirectory(prefix="opvangradar_e2e_good_") as tmp_good:
        root_good = pathlib.Path(tmp_good)
        dist_good = write_compliant_fixture(root_good)
        report_path = root_good / "report_good.json"
        rc_good, report_good = run_cli(dist_good, root_good, report_path)
        summary = report_good.get("summary", {})
        assert rc_good == 0, f"Expected exit code 0 on compliant fixture, got {rc_good}"
        assert summary.get("total") == 33, f"Expected 33 total tests, got {summary}"
        assert summary.get("passed") == 33, f"Expected 33 passed tests, got {summary}"
        assert summary.get("failed") == 0, f"Expected 0 failed tests, got {summary}"
        print(f"PASS: Compliant fixture passed {summary['passed']}/{summary['total']} tests (exit 0).")

    print("\n=== Self-Test 2: Broken ephemeral fixture (expect deliberate defects to FAIL) ===")
    with tempfile.TemporaryDirectory(prefix="opvangradar_e2e_bad_") as tmp_bad:
        root_bad = pathlib.Path(tmp_bad)
        dist_bad = write_compliant_fixture(root_bad)
        inject_defects(root_bad)
        report_path = root_bad / "report_bad.json"
        rc_bad, report_bad = run_cli(dist_bad, root_bad, report_path)
        assert rc_bad == 1, f"Expected exit code 1 on broken fixture, got {rc_bad}"
        failed_ids = {
            r["id"] for r in report_bad.get("results", []) if not r.get("passed", False)
        }
        expected_failures = {
            "T1-13",
            "T2-02",
            "T2-03",
            "T2-06",
            "T2-09",
            "T4-02",
            "T4-03",
            "T4-04",
            "T4-05",
        }
        missing = expected_failures - failed_ids
        assert not missing, (
            f"Broken fixture did not fail expected test(s): {sorted(missing)}. "
            f"Actual failures: {sorted(failed_ids)}"
        )
        print(
            f"PASS: Broken fixture exited 1 and caught all {len(expected_failures)} "
            f"injected defect tests: {sorted(expected_failures)}"
        )

    print("\nALL SELF-TESTS PASSED.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
