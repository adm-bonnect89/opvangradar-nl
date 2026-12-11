"""Tier 4 E2E tests — Real-World Scenario, A11y, Security, Netlify CSP & Build Audit (6 test cases)."""

from __future__ import annotations

import json
import pathlib
import re
import tomllib
import urllib.request

from playwright.sync_api import expect

from .helpers import (
    RunContext,
    TestSpec,
    assert_no_runtime_errors,
    get_article_cards,
    get_audience_button,
    get_category_select,
    get_legal_status_select,
    get_nav_tab,
    get_search_input,
    load_app,
    navigate_tab,
    read_local_storage,
)


def _t4_01_bso_alshams_director_workflow(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    # 1. Inspect 2027 toeslag on default BSO and bookmark it
    assert get_audience_button(page, "BSO").get_attribute("aria-pressed") == "true"
    toeslag_card = get_article_cards(page).filter(
        has_text=re.compile(r"Kinderopvangtoeslag.*2027", re.I)
    ).first
    expect(toeslag_card).to_be_visible()
    toeslag_card.get_by_role("button", name=re.compile(r"opslaan|opgeslagen", re.I)).first.click()
    expect(get_nav_tab(page, r"^Opgeslagen\s*\(?1\)?")).to_be_visible()

    # 2. Check Wetgevingsagenda
    navigate_tab(page, r"^Wetgevingsagenda")
    assert re.search(r"1 januari 2027", page.locator("main").inner_text(), re.I)

    # 3. Complete 1 default task and add 1 custom task in Actiepunten
    navigate_tab(page, r"^Actiepunten")
    first_cb = page.locator('main input[type="checkbox"]').first
    first_cb.click()
    assert page.locator('main input[type="checkbox"]').first.is_checked()

    director_task = "Bespreek BKR-berekening met BSO AlShams team"
    page.get_by_label(
        re.compile(r"nieuw actiepunt|eigen actiepunt|actiepunt toevoegen", re.I)
    ).first.fill(director_task)
    page.get_by_role("button", name=re.compile(r"toevoegen", re.I)).first.click()
    expect(page.locator("main")).to_contain_text(director_task)

    # 4. Verify Opgeslagen
    navigate_tab(page, r"^Opgeslagen")
    expect(get_article_cards(page)).to_have_count(1)

    # 5. Inspect Bronnen
    navigate_tab(page, r"^Bronnen")
    assert page.locator('main a[href^="https://"]').count() >= 3

    # 6. Save local feedback
    navigate_tab(page, r"^Feedback")
    page.get_by_label(re.compile(r"opmerkingen|feedback", re.I)).first.fill(
        "BSO AlShams pilot werkt uitstekend."
    )
    page.get_by_role("button", name=re.compile(r"bewaar", re.I)).first.click()
    expect(page.locator("main").get_by_role("status").first).to_be_visible()

    # 7. Reload and confirm state intact
    page.reload(wait_until="domcontentloaded")
    page.locator("main").wait_for(state="visible")
    expect(get_nav_tab(page, r"^Opgeslagen\s*\(?1\)?")).to_be_visible()
    assert len(read_local_storage(page, "or_saved") or []) == 1
    assert len(read_local_storage(page, "or_done") or []) >= 1
    assert any(
        director_task in str(t) for t in (read_local_storage(page, "or_custom_tasks") or [])
    )
    assert "BSO AlShams" in str((read_local_storage(page, "or_feedback") or {}).get("text", ""))
    assert_no_runtime_errors(ctx)


def _t4_02_accessibility_audit(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    # <html lang="nl">
    lang = page.evaluate("() => document.documentElement.getAttribute('lang')")
    assert lang and lang.lower().startswith("nl"), f"Expected <html lang='nl'>, got {lang!r}"

    # Single visible <h1>
    h1_count = page.locator("h1").count()
    assert h1_count == 1, f"Expected exactly 1 <h1>, found {h1_count}"
    expect(page.locator("h1").first).to_be_visible()

    # Semantic landmarks
    for landmark in ("header", "nav", "main", "footer"):
        assert page.locator(landmark).count() >= 1, f"Missing semantic <{landmark}> landmark"

    # Skip link
    skip_link = page.locator('a[href^="#"]').filter(
        has_text=re.compile(r"ga naar.*inhoud|direct naar.*inhoud|skip", re.I)
    )
    assert skip_link.count() >= 1, "Missing skip-to-content link (<a href='#maincontent'>)"

    # Active nav tab has aria-current="page"
    active_tabs = page.locator('nav [aria-current="page"]')
    assert active_tabs.count() == 1, (
        f"Expected exactly 1 active nav tab with aria-current='page', found {active_tabs.count()}"
    )

    # Audience buttons use aria-pressed
    pressed_btns = page.locator('button[aria-pressed="true"], button[aria-pressed="false"]')
    assert pressed_btns.count() >= 4, "Expected >= 4 buttons exposing aria-pressed state"

    # Form controls have accessible labels
    expect(get_search_input(page)).to_be_visible()
    expect(get_category_select(page)).to_be_visible()
    expect(get_legal_status_select(page)).to_be_visible()

    # Keyboard Tab focus traversal works across interactive elements
    focused_tags: list[str] = []
    for _ in range(5):
        page.keyboard.press("Tab")
        tag = page.evaluate(
            "() => document.activeElement ? document.activeElement.tagName.toLowerCase() : ''"
        )
        if tag and tag != "body":
            focused_tags.append(tag)
    assert len(focused_tags) >= 3, (
        f"Keyboard Tab traversal did not move focus across interactive controls: {focused_tags}"
    )
    assert_no_runtime_errors(ctx)


def _t4_03_security_audit_static_dist(ctx: RunContext) -> None:
    dist_dir = ctx.dist_dir
    index_html = dist_dir / "index.html"
    assert index_html.is_file(), f"Missing {index_html}"

    fallback_dir = (dist_dir / "fallback").resolve()

    inline_handler_re = re.compile(
        r"\bon(click|change|input|submit|error|load|mouseover|focus|blur)\s*=", re.I
    )
    dom_sink_re = re.compile(
        r"\.\s*(innerHTML|outerHTML)\s*=|\binsertAdjacentHTML\s*\(|\bdocument\.write\s*\("
    )
    secret_patterns = [
        ("Google API key", re.compile(r"AIza[0-9A-Za-z_-]{20,}")),
        ("OpenAI/Stripe secret", re.compile(r"\bsk-[0-9A-Za-z]{16,}")),
        ("GitHub PAT", re.compile(r"\bghp_[0-9A-Za-z]{20,}")),
        ("Supabase service role", re.compile(r"SUPABASE_SERVICE_ROLE")),
        ("Hardcoded JWT", re.compile(r"eyJhbGciOi[0-9A-Za-z_-]{10,}")),
    ]

    violations: list[str] = []

    for path in sorted(dist_dir.rglob("*")):
        if not path.is_file():
            continue
        resolved = path.resolve()
        if fallback_dir in resolved.parents or resolved == fallback_dir:
            continue

        suffix = path.suffix.lower()
        if suffix not in {".html", ".htm", ".js", ".mjs", ".css", ".json"}:
            continue

        text = path.read_text(encoding="utf-8", errors="replace")
        rel_path = path.relative_to(dist_dir)

        if suffix in {".html", ".htm"}:
            if inline_handler_re.search(text):
                violations.append(f"Inline event handler in {rel_path}")

        if suffix in {".js", ".mjs"}:
            if dom_sink_re.search(text):
                violations.append(f"Unsafe DOM HTML sink (innerHTML/outerHTML/etc.) in {rel_path}")

        for label, pattern in secret_patterns:
            if pattern.search(text):
                violations.append(f"Potential secret ({label}) in {rel_path}")

    assert not violations, f"Security audit violations in dist/: {violations}"


def _t4_04_netlify_config_csp_audit(ctx: RunContext) -> None:
    netlify_path = ctx.project_root / "netlify.toml"
    assert netlify_path.is_file(), f"Missing netlify.toml at {netlify_path}"

    config = tomllib.loads(netlify_path.read_text(encoding="utf-8"))
    publish_dir = config.get("build", {}).get("publish")
    assert publish_dir == "dist", f"Expected [build].publish = 'dist', got {publish_dir!r}"

    # Aggregate header rules scoped specifically to global routes ("/*" or "/**")
    global_headers: dict[str, str] = {}
    global_rule_count = 0
    for entry in config.get("headers", []):
        if entry.get("for") not in ("/*", "/**"):
            continue
        global_rule_count += 1
        values = entry.get("values", {})
        if isinstance(values, dict):
            for k, v in values.items():
                global_headers[k.lower()] = str(v)

    assert global_rule_count >= 1, (
        "netlify.toml missing global [[headers]] rule with for = '/*' (or '/**')"
    )

    csp = global_headers.get("content-security-policy", "")
    assert csp, "netlify.toml global '/*' rule missing Content-Security-Policy header"
    assert "default-src" in csp, f"CSP missing default-src directive: {csp!r}"
    assert "unsafe-eval" not in csp.lower(), f"CSP must not allow 'unsafe-eval': {csp!r}"

    script_src_match = re.search(r"script-src\s+([^;]+)", csp, re.I)
    assert script_src_match, f"CSP missing explicit script-src directive: {csp!r}"
    assert "unsafe-inline" not in script_src_match.group(1).lower(), (
        f"CSP script-src must not allow 'unsafe-inline': {script_src_match.group(0)!r}"
    )

    xfo = global_headers.get("x-frame-options", "")
    assert xfo.upper() == "DENY", f"Expected X-Frame-Options = 'DENY', got {xfo!r}"

    xcto = global_headers.get("x-content-type-options", "")
    assert xcto.lower() == "nosniff", f"Expected X-Content-Type-Options = 'nosniff', got {xcto!r}"

    assert global_headers.get("referrer-policy"), "netlify.toml missing Referrer-Policy header"
    assert global_headers.get("permissions-policy"), "netlify.toml missing Permissions-Policy header"


def _t4_05_build_artifacts_pwa_audit(ctx: RunContext) -> None:
    dist_dir = ctx.dist_dir

    required_files = [
        dist_dir / "index.html",
        dist_dir / "fallback" / "index.html",
        dist_dir / "data" / "published-articles.json",
        dist_dir / "data" / "default-tasks.json",
        dist_dir / "manifest.webmanifest",
        dist_dir / "sw.js",
    ]
    for path in required_files:
        assert path.is_file() and path.stat().st_size > 0, (
            f"Required build artifact missing or empty: {path}"
        )

    articles = json.loads((dist_dir / "data" / "published-articles.json").read_text(encoding="utf-8"))
    assert isinstance(articles, list) and len(articles) >= 7, (
        f"Expected >= 7 published articles in dist/data/published-articles.json, got {len(articles) if isinstance(articles, list) else type(articles)}"
    )

    tasks = json.loads((dist_dir / "data" / "default-tasks.json").read_text(encoding="utf-8"))
    assert isinstance(tasks, list) and len(tasks) >= 7, (
        f"Expected >= 7 default tasks in dist/data/default-tasks.json, got {len(tasks) if isinstance(tasks, list) else type(tasks)}"
    )

    manifest = json.loads((dist_dir / "manifest.webmanifest").read_text(encoding="utf-8"))
    for key in ("name", "short_name", "start_url", "display", "icons"):
        assert manifest.get(key), f"manifest.webmanifest missing required field {key!r}"
    icons = manifest["icons"]
    assert isinstance(icons, list) and len(icons) >= 1, "manifest.webmanifest must list >= 1 icon"
    for icon in icons:
        src = str(icon.get("src", "")).lstrip("/")
        assert src, f"manifest icon missing src: {icon}"
        icon_file = dist_dir / src
        assert icon_file.is_file() and icon_file.stat().st_size > 0, (
            f"Manifest icon referenced at {src!r} does not exist in dist/"
        )

    # Verify HTTP serving of PWA assets via the running static server
    for url_path in ("/manifest.webmanifest", "/sw.js"):
        with urllib.request.urlopen(f"{ctx.base_url}{url_path}", timeout=5) as resp:
            assert resp.status == 200, f"Expected HTTP 200 for {url_path}, got {resp.status}"
            body = resp.read()
            assert len(body) > 0, f"Empty HTTP response for {url_path}"


def _t4_06_privacy_and_anti_clutter_audit(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    body_text = page.locator("body").inner_text()
    assert re.search(
        r"geen gegevens van kinderen|geen persoonsgegevens", body_text, re.I
    ), "Missing Dutch non-PII privacy notice on initial page"

    # Zero unsolicited modal/popup dialogs on initial load
    visible_dialogs = page.evaluate(
        """() => {
            const nodes = document.querySelectorAll('[role="dialog"], [aria-modal="true"], dialog[open]');
            return Array.from(nodes).filter((el) => {
                const st = window.getComputedStyle(el);
                const r = el.getBoundingClientRect();
                return st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0;
            }).length;
        }"""
    )
    assert visible_dialogs == 0, (
        f"Found {visible_dialogs} unsolicited modal/popup dialog(s) on initial load"
    )
    assert_no_runtime_errors(ctx)


TIER4_TESTS: list[TestSpec] = [
    TestSpec(
        id="T4-01",
        tier=4,
        name="BSO AlShams director end-to-end workflow",
        qa_areas=[
            "Desktop op 1440 pixels",
            "Navigatie",
            "Agenda",
            "Actiepunten",
            "Opgeslagen nieuws",
            "Browseropslag",
        ],
        fn=_t4_01_bso_alshams_director_workflow,
    ),
    TestSpec(
        id="T4-02",
        tier=4,
        name="Accessibility audit (lang=nl, landmarks, skip link, keyboard, ARIA)",
        qa_areas=["Toegankelijkheid", "Navigatie"],
        fn=_t4_02_accessibility_audit,
    ),
    TestSpec(
        id="T4-03",
        tier=4,
        name="Security audit (no inline handlers, no innerHTML, no secrets in dist/)",
        qa_areas=["Beveiliging"],
        fn=_t4_03_security_audit_static_dist,
        needs_browser=False,
    ),
    TestSpec(
        id="T4-04",
        tier=4,
        name="Netlify config & CSP headers audit (netlify.toml)",
        qa_areas=["Beveiliging", "Buildproces"],
        fn=_t4_04_netlify_config_csp_audit,
        needs_browser=False,
    ),
    TestSpec(
        id="T4-05",
        tier=4,
        name="Build artifacts & PWA audit (dist/, fallback, manifest, icons, sw.js)",
        qa_areas=["Buildproces"],
        fn=_t4_05_build_artifacts_pwa_audit,
        needs_browser=False,
    ),
    TestSpec(
        id="T4-06",
        tier=4,
        name="Privacy & anti-clutter audit (non-PII notice, zero popups)",
        qa_areas=["Beveiliging", "Toegankelijkheid"],
        fn=_t4_06_privacy_and_anti_clutter_audit,
    ),
]
