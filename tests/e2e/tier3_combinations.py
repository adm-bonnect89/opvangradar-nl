"""Tier 3 E2E tests — Cross-Feature Combinations & Persistence (5 test cases)."""

from __future__ import annotations

import json
import pathlib
import re

from playwright.sync_api import expect

from .helpers import (
    RunContext,
    TestSpec,
    assert_no_runtime_errors,
    get_article_cards,
    get_audience_button,
    get_nav_tab,
    get_search_input,
    get_theme_toggle,
    load_app,
    navigate_tab,
    read_local_storage,
    select_audience,
)


def _t3_01_filter_search_save_reload(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    select_audience(page, "KDV")
    get_search_input(page).fill("toeslag")

    cards = get_article_cards(page)
    assert cards.count() >= 1, "Expected 2027 toeslag article for KDV + 'toeslag'"
    save_btn = cards.first.get_by_role("button", name=re.compile(r"opslaan|opgeslagen", re.I)).first
    save_btn.click()

    expect(get_nav_tab(page, r"^Opgeslagen\s*\(?1\)?")).to_be_visible()

    # Reload and verify persistence
    page.reload(wait_until="domcontentloaded")
    page.locator("main article").first.wait_for(state="visible")

    assert get_audience_button(page, "KDV").get_attribute("aria-pressed") == "true", (
        "KDV audience filter did not persist across reload"
    )
    assert read_local_storage(page, "or_target") == "KDV"
    expect(get_nav_tab(page, r"^Opgeslagen\s*\(?1\)?")).to_be_visible()

    navigate_tab(page, r"^Opgeslagen")
    saved_cards = get_article_cards(page)
    expect(saved_cards).to_have_count(1)
    assert re.search(r"toeslag", saved_cards.first.inner_text(), re.I)
    assert_no_runtime_errors(ctx)


def _t3_02_audience_sync_across_tabs(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    select_audience(page, "Gastouders")

    # Wetgevingsagenda reflects Gastouders filter
    navigate_tab(page, r"^Wetgevingsagenda")
    assert get_audience_button(page, "Gastouders").get_attribute("aria-pressed") == "true", (
        "Gastouders filter not active on Wetgevingsagenda"
    )
    agenda_text = page.locator("main").inner_text()
    assert re.search(r"gastouderopvang", agenda_text, re.I), (
        "Gastouders item missing on Wetgevingsagenda"
    )
    assert not re.search(r"beroepskracht-kindratio", agenda_text, re.I), (
        "BSO-only BKR item leaked into Wetgevingsagenda under Gastouders"
    )

    # Actiepunten reflects Gastouders filter
    navigate_tab(page, r"^Actiepunten")
    assert get_audience_button(page, "Gastouders").get_attribute("aria-pressed") == "true", (
        "Gastouders filter not active on Actiepunten"
    )
    tasks_text = page.locator("main").inner_text()
    assert re.search(r"gastouder", tasks_text, re.I), (
        "Gastouders task missing on Actiepunten"
    )
    assert not re.search(r"BKR-berekening", tasks_text, re.I), (
        "BSO-only BKR task leaked into Actiepunten under Gastouders"
    )
    assert_no_runtime_errors(ctx)


def _t3_03_theme_persistence_reload(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    # Ensure we toggle to dark first
    current = page.evaluate("() => document.documentElement.getAttribute('data-theme') || 'light'")
    if current != "dark":
        get_theme_toggle(page).click()
    assert page.evaluate("() => document.documentElement.getAttribute('data-theme')") == "dark"

    page.reload(wait_until="domcontentloaded")
    page.locator("main").wait_for(state="visible")
    assert page.evaluate("() => document.documentElement.getAttribute('data-theme')") == "dark", (
        "Dark theme did not persist across reload"
    )

    # Toggle back to light and reload
    get_theme_toggle(page).click()
    assert page.evaluate("() => document.documentElement.getAttribute('data-theme')") == "light"

    page.reload(wait_until="domcontentloaded")
    page.locator("main").wait_for(state="visible")
    assert page.evaluate("() => document.documentElement.getAttribute('data-theme')") == "light", (
        "Light theme did not persist across reload"
    )
    assert_no_runtime_errors(ctx)


def _t3_04_editorial_approve_and_export(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None

    seeded_title = "Goedgekeurd E2E bericht pedagogisch beleid"
    seeded_id = "e2e-approve-item-1"
    seeded_draft = [
        {
            "id": seeded_id,
            "sourceId": "rijksoverheid:e2e-approve-1",
            "title": seeded_title,
            "publishedAt": "2026-12-11",
            "effectiveDate": "2027-03-01",
            "effectiveLabel": "1 maart 2027",
            "legalStatus": "Overheidsinformatie",
            "legalStatusCode": "government_info",
            "category": "Kwaliteit",
            "targets": ["BSO", "KDV", "Gastouders"],
            "isMajorChange": False,
            "readingTimeMinutes": 2,
            "whatChanged": "Nieuwe toelichting op pedagogisch beleidsplan.",
            "summary": "Toelichting voor kinderopvangorganisaties over het pedagogisch beleid.",
            "action": "Controleer het pedagogisch beleidsplan voor 1 maart 2027.",
            "sourceName": "Rijksoverheid",
            "sourceDomain": "rijksoverheid.nl",
            "sourceUrl": "https://www.rijksoverheid.nl/onderwerpen/kinderopvang",
            "sourceCheckedAt": "2026-12-11",
            "editorialStatus": "concept",
        }
    ]
    page.route(
        "**/data/draft-queue.json*",
        lambda route: route.fulfill(
            status=200,
            content_type="application/json; charset=utf-8",
            body=json.dumps(seeded_draft),
        ),
    )

    load_app(page, ctx.base_url)

    # Approve in Redactie
    navigate_tab(page, r"^Redactie")
    draft_card = get_article_cards(page).filter(has_text=seeded_title).first
    expect(draft_card).to_be_visible()
    draft_card.get_by_role("button", name=re.compile(r"goedkeur|publiceer", re.I)).first.click()
    expect(draft_card).not_to_be_visible()

    overlay = read_local_storage(page, "or_editorial_overlay")
    assert isinstance(overlay, dict) and any(
        item.get("id") == seeded_id for item in overlay.get("approved", [])
    ), f"Approved draft not stored in or_editorial_overlay: {overlay!r}"

    # Verify newly approved item appears in public Nieuws feed
    navigate_tab(page, r"^Nieuws")
    expect(page.locator("main")).to_contain_text(seeded_title)

    # Export published JSON from Redactie
    navigate_tab(page, r"^Redactie")
    with page.expect_download() as dl_info:
        page.locator("main").get_by_role("button", name=re.compile(r"exporteer", re.I)).first.click()
    download = dl_info.value
    assert download.suggested_filename.endswith(".json"), (
        f"Expected .json export from Redactie, got {download.suggested_filename!r}"
    )
    exported = json.loads(pathlib.Path(download.path()).read_text(encoding="utf-8"))
    assert isinstance(exported, list) and len(exported) >= 1, (
        "Exported published-articles JSON must be a non-empty array"
    )
    matched = [a for a in exported if a.get("id") == seeded_id]
    assert matched, f"Approved item {seeded_id!r} missing from exported JSON"
    assert matched[0].get("editorialStatus") == "published", (
        f"Expected approved item editorialStatus='published', got {matched[0].get('editorialStatus')!r}"
    )
    assert_no_runtime_errors(ctx)


def _t3_05_action_items_reload_persistence(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    navigate_tab(page, r"^Actiepunten")
    first_cb = page.locator('main input[type="checkbox"]').first
    if not first_cb.is_checked():
        first_cb.click()
    assert page.locator('main input[type="checkbox"]').first.is_checked()

    custom_title = "E2E blijvend actiepunt teamoverleg"
    custom_input = page.get_by_label(
        re.compile(r"nieuw actiepunt|eigen actiepunt|actiepunt toevoegen", re.I)
    ).first
    custom_input.fill(custom_title)
    page.get_by_role("button", name=re.compile(r"toevoegen", re.I)).first.click()
    expect(page.locator("main")).to_contain_text(custom_title)

    # Reload and return to Actiepunten
    page.reload(wait_until="domcontentloaded")
    page.locator("main").wait_for(state="visible")
    navigate_tab(page, r"^Actiepunten")

    assert page.locator('main input[type="checkbox"]').first.is_checked(), (
        "Completed default task checkbox did not persist after reload"
    )
    expect(page.locator("main")).to_contain_text(custom_title)
    assert_no_runtime_errors(ctx)


TIER3_TESTS: list[TestSpec] = [
    TestSpec(
        id="T3-01",
        tier=3,
        name="Filter + Search + Save + Reload persistence",
        qa_areas=["Doelgroepfilters", "Zoekfunctie", "Opgeslagen nieuws", "Browseropslag"],
        fn=_t3_01_filter_search_save_reload,
    ),
    TestSpec(
        id="T3-02",
        tier=3,
        name="Audience filter sync across Nieuws, Wetgevingsagenda, Actiepunten",
        qa_areas=["Doelgroepfilters", "Navigatie", "Agenda", "Actiepunten"],
        fn=_t3_02_audience_sync_across_tabs,
    ),
    TestSpec(
        id="T3-03",
        tier=3,
        name="Theme persistence across reload (dark & light)",
        qa_areas=["Browseropslag", "Toegankelijkheid"],
        fn=_t3_03_theme_persistence_reload,
    ),
    TestSpec(
        id="T3-04",
        tier=3,
        name="Editorial draft approval -> Nieuws + JSON export",
        qa_areas=["Navigatie", "Browseropslag"],
        fn=_t3_04_editorial_approve_and_export,
        block_service_workers=True,
    ),
    TestSpec(
        id="T3-05",
        tier=3,
        name="Action items & custom task reload persistence",
        qa_areas=["Actiepunten", "Browseropslag"],
        fn=_t3_05_action_items_reload_persistence,
    ),
]
