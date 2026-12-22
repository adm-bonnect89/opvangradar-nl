"""Shared semantic/accessible Playwright helpers for OpvangRadar NL E2E tests.

All locators rely exclusively on ARIA roles, accessible labels, Dutch text
patterns, and semantic HTML landmarks (zero CSS class selectors).
"""

from __future__ import annotations

import json
import os
import pathlib
import re
from dataclasses import dataclass, field
from typing import Any, Callable, Pattern

# Ensure Playwright finds preinstalled Chromium even in clean subshells.
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/ms-playwright")

from playwright.sync_api import Locator, Page  # noqa: E402

QA_AREAS: tuple[str, ...] = (
    "Desktop op 1440 pixels",
    "Mobiel op 390 en 360 pixels",
    "Zoekfunctie",
    "Doelgroepfilters",
    "Navigatie",
    "Agenda",
    "Actiepunten",
    "Opgeslagen nieuws",
    "Externe bronlinks",
    "Browseropslag",
    "Foutafhandeling",
    "Toegankelijkheid",
    "Beveiliging",
    "Buildproces",
)

CANONICAL_LEGAL_STATUSES: tuple[str, ...] = (
    "Internetconsultatie",
    "Wetsvoorstel",
    "Aangenomen regelgeving",
    "Vastgestelde regelgeving met toekomstige ingangsdatum",
    "Geldende regelgeving",
    "Overheidsinformatie",
    "Branchenieuws",
)

CANONICAL_CATEGORIES: tuple[str, ...] = (
    "Wetgeving",
    "Financiën",
    "Personeel",
    "Toezicht",
    "Veiligheid",
    "Kwaliteit",
)

CANONICAL_TARGETS: tuple[str, ...] = ("Alles", "BSO", "KDV", "Gastouders")


@dataclass
class TestResult:
    """Outcome of a single E2E test case."""

    id: str
    tier: int
    name: str
    qa_areas: list[str]
    passed: bool
    duration_ms: int
    message: str = ""


@dataclass
class TestSpec:
    """Definition of a single E2E test case."""

    id: str
    tier: int
    name: str
    qa_areas: list[str]
    fn: Callable[["RunContext"], None]
    viewport: tuple[int, int] = (1440, 900)
    block_service_workers: bool = False
    needs_browser: bool = True


@dataclass
class RunContext:
    """Per-test execution context passed into every test function."""

    base_url: str
    dist_dir: pathlib.Path
    project_root: pathlib.Path
    timeout_ms: int
    page: Page | None = None
    console_errors: list[str] = field(default_factory=list)
    page_errors: list[str] = field(default_factory=list)


def attach_error_listeners(page: Page, ctx: RunContext) -> None:
    """Record uncaught page errors and console.error messages on the RunContext."""

    def _on_console(msg: Any) -> None:
        if msg.type == "error":
            ctx.console_errors.append(msg.text)

    def _on_pageerror(err: Any) -> None:
        ctx.page_errors.append(str(err))

    page.on("console", _on_console)
    page.on("pageerror", _on_pageerror)


def assert_no_runtime_errors(ctx: RunContext, *, allow_console_errors: bool = False) -> None:
    """Assert zero uncaught page errors (and zero console errors unless explicitly allowed)."""
    assert not ctx.page_errors, f"Uncaught pageerror(s): {ctx.page_errors}"
    if not allow_console_errors:
        assert not ctx.console_errors, f"Console error(s): {ctx.console_errors}"


def load_app(page: Page, base_url: str, *, expect_articles: bool = True) -> None:
    """Open the OpvangRadar NL application and wait for initial render."""
    resp = page.goto(f"{base_url}/", wait_until="domcontentloaded")
    assert resp is not None and resp.status == 200, (
        f"Expected HTTP 200 for {base_url}/, got {resp.status if resp else None}"
    )
    page.locator("main").wait_for(state="visible")
    if expect_articles:
        page.locator("main article").first.wait_for(state="visible")


def get_primary_nav(page: Page) -> Locator:
    """Locate the primary navigation landmark."""
    nav_named = page.get_by_role("navigation", name=re.compile(r"hoofdnavigatie|navigatie", re.I))
    if nav_named.count() > 0:
        return nav_named.first
    return page.locator("nav").first


def get_nav_tab(page: Page, pattern: str | Pattern[str]) -> Locator:
    """Locate a tab button or link inside primary navigation by accessible name."""
    regex = re.compile(pattern, re.I) if isinstance(pattern, str) else pattern
    nav = get_primary_nav(page)
    btn = nav.get_by_role("button", name=regex)
    if btn.count() > 0:
        return btn.first
    link = nav.get_by_role("link", name=regex)
    if link.count() > 0:
        return link.first
    raise AssertionError(f"Navigation control matching {regex.pattern!r} not found inside <nav>")


def navigate_tab(page: Page, pattern: str | Pattern[str]) -> Locator:
    """Click a primary navigation tab and assert it becomes the active tab."""
    tab = get_nav_tab(page, pattern)
    tab.click()
    # Re-query because some implementations re-render the nav bar on state change
    active_tab = get_nav_tab(page, pattern)
    aria_current = active_tab.get_attribute("aria-current")
    assert aria_current == "page", (
        f"Expected active nav tab matching {pattern!r} to have aria-current='page', "
        f"got {aria_current!r}"
    )
    return active_tab


def get_audience_button(page: Page, label: str) -> Locator:
    """Locate an audience filter button (Alles / BSO / KDV / Gastouders)."""
    exact = re.compile(rf"^{re.escape(label)}$")
    group = page.locator('[aria-label*="opvang" i], [aria-label*="doelgroep" i]')
    if group.count() > 0:
        btn = group.first.get_by_role("button", name=exact)
        if btn.count() > 0:
            return btn.first
    btn = page.get_by_role("button", name=exact)
    assert btn.count() > 0, f"Audience filter button {label!r} not found"
    return btn.first


def select_audience(page: Page, label: str) -> Locator:
    """Select an audience filter and assert aria-pressed='true'."""
    btn = get_audience_button(page, label)
    btn.click()
    btn = get_audience_button(page, label)
    pressed = btn.get_attribute("aria-pressed")
    assert pressed == "true", (
        f"Expected audience button {label!r} to have aria-pressed='true' after click, "
        f"got {pressed!r}"
    )
    return btn


def get_article_cards(page: Page) -> Locator:
    """Return semantic <article> cards inside <main>."""
    return page.locator("main article")


def ensure_search_panel_open(page: Page) -> None:
    """Open the collapsible Zoeken/filter container if a toggle button is collapsed."""
    toggle = page.locator("main").get_by_role("button", name=re.compile(r"zoeken", re.I))
    if toggle.count() > 0:
        btn = toggle.first
        if btn.get_attribute("aria-expanded") == "false":
            btn.click()


def get_search_input(page: Page) -> Locator:
    """Locate the accessible search input on the Nieuws view."""
    ensure_search_panel_open(page)
    searchbox = page.get_by_role("searchbox", name=re.compile(r"zoek", re.I))
    if searchbox.count() > 0:
        return searchbox.first
    by_label = page.get_by_label(re.compile(r"zoek", re.I))
    if by_label.count() > 0:
        return by_label.first
    by_type = page.locator('input[type="search"]')
    assert by_type.count() > 0, "Search input (<input type='search'> / role='searchbox') not found"
    return by_type.first


def get_category_select(page: Page) -> Locator:
    """Locate the Category <select> by accessible label."""
    ensure_search_panel_open(page)
    sel = page.get_by_label(re.compile(r"categorie", re.I))
    assert sel.count() > 0, "Category <select> with accessible label matching /categorie/i not found"
    return sel.first


def get_legal_status_select(page: Page) -> Locator:
    """Locate the Legal Status <select> by accessible label."""
    ensure_search_panel_open(page)
    sel = page.get_by_label(re.compile(r"juridische status|status", re.I))
    assert sel.count() > 0, (
        "Legal status <select> with accessible label matching /juridische status|status/i not found"
    )
    return sel.first


def get_theme_toggle(page: Page) -> Locator:
    """Locate the light/dark theme toggle button."""
    btn = page.get_by_role("button", name=re.compile(r"thema|donker|licht", re.I))
    assert btn.count() > 0, "Theme toggle button matching /thema|donker|licht/i not found"
    return btn.first


def check_no_horizontal_overflow(page: Page, *, tolerance_px: int = 1) -> None:
    """Assert the rendered document has no horizontal overflow."""
    metrics = page.evaluate(
        """() => ({
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
            innerWidth: window.innerWidth,
        })"""
    )
    assert metrics["scrollWidth"] <= metrics["clientWidth"] + tolerance_px, (
        f"Horizontal overflow detected: scrollWidth={metrics['scrollWidth']}px > "
        f"clientWidth={metrics['clientWidth']}px (innerWidth={metrics['innerWidth']}px)"
    )


def check_touch_targets(page: Page, *, min_px: int = 44) -> None:
    """Assert visible primary interactive buttons in <nav> and <main> meet >= min_px touch height."""
    undersized = page.evaluate(
        """(minPx) => {
            const selectors = ['nav button', 'nav a', 'main button'];
            const seen = new Set();
            const bad = [];
            for (const sel of selectors) {
                for (const el of document.querySelectorAll(sel)) {
                    if (seen.has(el)) continue;
                    seen.add(el);
                    const style = window.getComputedStyle(el);
                    if (style.display === 'none' || style.visibility === 'hidden') continue;
                    const rect = el.getBoundingClientRect();
                    if (rect.width === 0 && rect.height === 0) continue;
                    if (rect.height < minPx - 1 || rect.width < minPx - 1) {
                        bad.push({
                            text: (el.textContent || '').trim().slice(0, 40),
                            width: Math.round(rect.width),
                            height: Math.round(rect.height),
                        });
                    }
                }
            }
            return bad;
        }""",
        min_px,
    )
    assert not undersized, (
        f"Found {len(undersized)} touch target(s) smaller than {min_px}px: {undersized[:5]}"
    )


def assert_no_xss_executed(page: Page) -> None:
    """Verify no injected XSS payload executed or created active script/onerror elements."""
    result = page.evaluate(
        """() => {
            const xssTriggered = typeof window.__xss !== 'undefined';
            const injectedScripts = Array.from(document.querySelectorAll('script')).filter(
                (s) => (s.textContent || '').includes('__xss')
            ).length;
            const injectedImgs = document.querySelectorAll('img[onerror]').length;
            const jsLinks = document.querySelectorAll('a[href^="javascript:" i]').length;
            return { xssTriggered, injectedScripts, injectedImgs, jsLinks };
        }"""
    )
    assert not result["xssTriggered"], "XSS payload executed: window.__xss was defined!"
    assert result["injectedScripts"] == 0, f"Injected <script> tags found: {result['injectedScripts']}"
    assert result["injectedImgs"] == 0, f"Injected <img onerror> tags found: {result['injectedImgs']}"
    assert result["jsLinks"] == 0, f"Unsafe javascript: href link found: {result['jsLinks']}"


def read_local_storage(page: Page, key: str) -> Any:
    """Read a key from localStorage, JSON-parsing if valid JSON, else returning raw value."""
    raw = page.evaluate("(k) => window.localStorage.getItem(k)", key)
    if raw is None:
        return None
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return raw
