"""Tier 1 E2E tests — Feature Coverage (13 test cases)."""

from __future__ import annotations

import json
import pathlib
import re

from playwright.sync_api import expect

from .helpers import (
    CANONICAL_LEGAL_STATUSES,
    RunContext,
    TestSpec,
    assert_no_runtime_errors,
    get_article_cards,
    get_audience_button,
    get_category_select,
    get_legal_status_select,
    get_nav_tab,
    get_search_input,
    get_theme_toggle,
    load_app,
    navigate_tab,
    read_local_storage,
    select_audience,
)


def _t1_01_news_dashboard_clarity(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    body_text = page.locator("body").inner_text()
    assert "OpvangRadar NL" in body_text, "Brand name 'OpvangRadar NL' missing"
    assert "Op de hoogte. Goed voorbereid." in body_text, "Slogan missing"

    h1 = page.locator("h1")
    expect(h1).to_have_count(1)
    expect(h1.first).to_be_visible()

    cards = get_article_cards(page)
    assert cards.count() >= 1, "Expected at least 1 visible article card on Nieuws"

    toeslag_card = cards.filter(has_text=re.compile(r"Kinderopvangtoeslag.*2027", re.I)).first
    expect(toeslag_card).to_be_visible()
    card_text = toeslag_card.inner_text()

    assert re.search(r"1 januari 2027", card_text, re.I), (
        "2027 toeslag card missing effective date '1 januari 2027'"
    )
    assert re.search(r"BSO|KDV|Gastouders", card_text), "Card missing target audience indicator"
    assert re.search(r"actie|informeer|bereid|controleer|ouders", card_text, re.I), (
        "Card missing practical action guidance"
    )
    assert re.search(r"\b\d+\s*min", card_text, re.I), "Card missing reading time (e.g. '1 min')"
    assert any(status.lower() in card_text.lower() for status in CANONICAL_LEGAL_STATUSES), (
        f"Card missing canonical 7-tier legal status. Text: {card_text[:250]!r}"
    )
    assert re.search(r"202[4-9]|19 november|gepubliceerd", card_text, re.I), (
        "Card missing publication date"
    )

    source_link = toeslag_card.locator('a[href^="https://"]').first
    expect(source_link).to_be_visible()

    # Verify major-change highlight/filter exists somewhere on dashboard
    assert re.search(r"belangrijke wijziging|uitgelicht|major", body_text, re.I), (
        "Dashboard missing 'Belangrijke wijzigingen' highlight or filter"
    )
    assert_no_runtime_errors(ctx)


def _t1_02_audience_filters(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    bso_btn = get_audience_button(page, "BSO")
    assert bso_btn.get_attribute("aria-pressed") == "true", (
        "Expected 'BSO' audience filter to be active by default"
    )
    bso_count = get_article_cards(page).count()
    assert bso_count >= 1, "Expected articles under default BSO filter"

    # Gastouders: shows Gastouders-only item, hides BSO-only BKR item
    select_audience(page, "Gastouders")
    main_text = page.locator("main").inner_text()
    assert re.search(r"Kwaliteitseisen voor gastouderopvang", main_text, re.I), (
        "Expected Gastouders-only article under 'Gastouders' filter"
    )
    assert not re.search(r"beroepskracht-kindratio", main_text, re.I), (
        "BSO-only BKR article must not be visible under 'Gastouders' filter"
    )

    # KDV: hides both Gastouders-only and BSO-only items
    select_audience(page, "KDV")
    kdv_text = page.locator("main").inner_text()
    assert not re.search(r"Kwaliteitseisen voor gastouderopvang", kdv_text, re.I), (
        "Gastouders-only article must be hidden under 'KDV' filter"
    )
    assert not re.search(r"beroepskracht-kindratio", kdv_text, re.I), (
        "BSO-only BKR article must be hidden under 'KDV' filter"
    )

    # Alles: shows both Gastouders-only and BSO-only items
    select_audience(page, "Alles")
    all_cards = get_article_cards(page)
    all_text = page.locator("main").inner_text()
    assert all_cards.count() >= bso_count, "Expected 'Alles' to show at least as many items as 'BSO'"
    assert re.search(r"Kwaliteitseisen voor gastouderopvang", all_text, re.I)
    assert re.search(r"beroepskracht-kindratio", all_text, re.I)
    assert_no_runtime_errors(ctx)


def _t1_03_category_filter(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    initial_count = get_article_cards(page).count()
    cat_select = get_category_select(page)
    cat_select.select_option(label="Financiën")

    filtered_cards = get_article_cards(page)
    filtered_count = filtered_cards.count()
    assert 1 <= filtered_count < initial_count, (
        f"Expected 'Financiën' to narrow results (got {filtered_count} vs initial {initial_count})"
    )
    main_text = page.locator("main").inner_text()
    assert re.search(r"Kinderopvangtoeslag.*2027", main_text, re.I)
    assert not re.search(r"Inspectiemodellen kinderopvang", main_text, re.I), (
        "Toezicht article should be excluded when Financiën category is selected"
    )

    cat_select.select_option(label="Alles")
    assert get_article_cards(page).count() == initial_count, (
        "Resetting category to 'Alles' did not restore full article count"
    )
    assert_no_runtime_errors(ctx)


def _t1_04_legal_status_filter(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    initial_count = get_article_cards(page).count()
    status_select = get_legal_status_select(page)
    option_labels = [
        opt.inner_text().strip().lower() for opt in status_select.locator("option").all()
    ]
    missing_options = [
        status for status in CANONICAL_LEGAL_STATUSES if status.lower() not in option_labels
    ]
    assert not missing_options, (
        f"Legal status <select> missing canonical Dutch status option(s): {missing_options}"
    )
    status_select.select_option(label="Wetsvoorstel")

    filtered_cards = get_article_cards(page)
    filtered_count = filtered_cards.count()
    assert 1 <= filtered_count < initial_count, (
        f"Expected 'Wetsvoorstel' to narrow results (got {filtered_count} vs initial {initial_count})"
    )
    main_text = page.locator("main").inner_text()
    assert re.search(r"Directe financiering", main_text, re.I), (
        "Expected 'Directe financiering' (Wetsvoorstel) to remain visible"
    )
    assert not re.search(r"Kinderopvangtoeslag gaat in 2027 omhoog", main_text, re.I), (
        "Scheduled regulation should be excluded when 'Wetsvoorstel' is selected"
    )

    status_select.select_option(label="Alles")
    assert get_article_cards(page).count() == initial_count, (
        "Resetting legal status to 'Alles' did not restore full article count"
    )
    assert_no_runtime_errors(ctx)


def _t1_05_search_function(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    initial_count = get_article_cards(page).count()
    search = get_search_input(page)
    search.fill("toeslag")

    matched = get_article_cards(page)
    assert 1 <= matched.count() < initial_count, (
        f"Expected search 'toeslag' to narrow results (got {matched.count()} vs {initial_count})"
    )
    assert re.search(r"Kinderopvangtoeslag.*2027", page.locator("main").inner_text(), re.I)

    search.fill("")
    assert get_article_cards(page).count() == initial_count, (
        "Clearing search input did not restore full article list"
    )
    assert_no_runtime_errors(ctx)


def _t1_06_wetgevingsagenda(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    navigate_tab(page, r"^Wetgevingsagenda")
    main_text = page.locator("main").inner_text()

    assert re.search(r"1 januari 2027", main_text, re.I), (
        "Wetgevingsagenda missing '1 januari 2027' effective date"
    )
    assert re.search(r"1 januari 2029", main_text, re.I), (
        "Wetgevingsagenda missing '1 januari 2029' effective date"
    )
    idx_2027 = main_text.lower().find("1 januari 2027")
    idx_2029 = main_text.lower().find("1 januari 2029")
    assert idx_2027 < idx_2029, (
        "Expected 1 januari 2027 to appear before 1 januari 2029 in Wetgevingsagenda"
    )
    assert_no_runtime_errors(ctx)


def _t1_07_actiepunten(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    navigate_tab(page, r"^Actiepunten")
    checkboxes = page.locator('main input[type="checkbox"]')
    assert checkboxes.count() >= 1, "Expected default checklist tasks with checkboxes in Actiepunten"

    first_cb = checkboxes.first
    was_checked = first_cb.is_checked()
    first_cb.click()
    assert page.locator('main input[type="checkbox"]').first.is_checked() != was_checked, (
        "Clicking default task checkbox did not toggle its checked state"
    )
    or_done = read_local_storage(page, "or_done")
    assert isinstance(or_done, list) and len(or_done) >= 1, (
        f"Expected or_done in localStorage to record completed task, got {or_done!r}"
    )

    # Add custom personal action item
    custom_input = page.get_by_label(
        re.compile(r"nieuw actiepunt|eigen actiepunt|actiepunt toevoegen", re.I)
    ).first
    expect(custom_input).to_be_visible()
    custom_title = "Controleer ouderbrief voor 2027"
    custom_input.fill(custom_title)
    page.get_by_role("button", name=re.compile(r"toevoegen", re.I)).first.click()

    expect(page.locator("main")).to_contain_text(custom_title)
    custom_tasks = read_local_storage(page, "or_custom_tasks")
    assert isinstance(custom_tasks, list) and any(
        custom_title in str(item) for item in custom_tasks
    ), f"Expected custom task persisted in or_custom_tasks, got {custom_tasks!r}"

    # Delete the custom action item
    delete_btn = page.locator("main").get_by_role("button", name=re.compile(r"verwijder", re.I)).first
    expect(delete_btn).to_be_visible()
    delete_btn.click()
    expect(page.locator("main")).not_to_contain_text(custom_title)

    # Non-PII notice visible
    page_text = page.locator("body").inner_text()
    assert re.search(r"geen gegevens van kinderen|geen persoonsgegevens", page_text, re.I), (
        "Missing Dutch non-PII privacy notice"
    )
    assert_no_runtime_errors(ctx)


def _t1_08_opgeslagen_artikelen(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    first_card = get_article_cards(page).first
    save_btn = first_card.get_by_role("button", name=re.compile(r"opslaan|opgeslagen", re.I)).first
    assert save_btn.get_attribute("aria-pressed") == "false", (
        "Expected initial bookmark button aria-pressed='false'"
    )
    save_btn.click()

    # Verify aria-pressed flipped, nav tab updated to (1), and localStorage updated
    saved_btn = get_article_cards(page).first.get_by_role(
        "button", name=re.compile(r"opslaan|opgeslagen", re.I)
    ).first
    assert saved_btn.get_attribute("aria-pressed") == "true", (
        "Expected bookmark button aria-pressed='true' after clicking Opslaan"
    )
    saved_tab = get_nav_tab(page, r"^Opgeslagen\s*\(?1\)?")
    expect(saved_tab).to_be_visible()

    or_saved = read_local_storage(page, "or_saved")
    assert isinstance(or_saved, list) and len(or_saved) == 1, (
        f"Expected or_saved to contain 1 article ID, got {or_saved!r}"
    )

    # Navigate to Opgeslagen and verify card appears
    navigate_tab(page, r"^Opgeslagen")
    saved_cards = get_article_cards(page)
    expect(saved_cards).to_have_count(1)

    # Unbookmark and verify empty state
    unsave_btn = saved_cards.first.get_by_role(
        "button", name=re.compile(r"opslaan|opgeslagen|verwijder", re.I)
    ).first
    unsave_btn.click()
    expect(get_article_cards(page)).to_have_count(0)
    assert re.search(r"nog geen|geen berichten opgeslagen|geen opgeslagen", page.locator("main").inner_text(), re.I), (
        "Expected Dutch empty state after removing last saved article"
    )
    or_saved_after = read_local_storage(page, "or_saved")
    assert or_saved_after == [] or or_saved_after is None, (
        f"Expected empty or_saved after unbookmarking, got {or_saved_after!r}"
    )
    assert_no_runtime_errors(ctx)


def _t1_09_bronnen_and_legal_legend(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    navigate_tab(page, r"^Bronnen")
    main = page.locator("main")
    main_text = main.inner_text()

    https_links = main.locator('a[href^="https://"]')
    assert https_links.count() >= 3, (
        f"Expected at least 3 official https:// source links on Bronnen, got {https_links.count()}"
    )

    # Verify all 7 canonical legal statuses are documented
    missing_statuses = [
        status for status in CANONICAL_LEGAL_STATUSES if status.lower() not in main_text.lower()
    ]
    assert not missing_statuses, (
        f"Bronnen view missing canonical legal status legend items: {missing_statuses}"
    )

    # Verify source status section is present
    assert re.search(r"bronstatus|status van bronnen|gecontroleerd|handmatig|automatisch", main_text, re.I), (
        "Bronnen view missing source status section"
    )
    assert_no_runtime_errors(ctx)


def _t1_10_feedback_save_and_export(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    navigate_tab(page, r"^Feedback")
    rating_select = page.get_by_label(re.compile(r"bruikbaar|beoordeling", re.I)).first
    comment_box = page.get_by_label(re.compile(r"opmerkingen|feedback", re.I)).first

    # Select first non-empty rating option
    options = rating_select.locator("option").all()
    chosen_val = None
    for opt in options:
        val = opt.get_attribute("value") or opt.inner_text().strip()
        if val:
            chosen_val = val
            break
    assert chosen_val, "Feedback rating select has no selectable options"
    rating_select.select_option(chosen_val)

    sample_note = "Helder overzicht voor BSO AlShams pilot."
    comment_box.fill(sample_note)

    page.get_by_role("button", name=re.compile(r"bewaar", re.I)).first.click()
    status_el = page.locator("main").get_by_role("status").first
    expect(status_el).to_be_visible()
    assert status_el.inner_text().strip(), "Feedback role='status' confirmation was empty"

    stored = read_local_storage(page, "or_feedback")
    assert isinstance(stored, dict) and sample_note in str(stored.get("text", "")), (
        f"Expected feedback persisted in or_feedback, got {stored!r}"
    )

    # Export feedback as .txt download
    with page.expect_download() as dl_info:
        page.get_by_role("button", name=re.compile(r"exporteer", re.I)).first.click()
    download = dl_info.value
    assert download.suggested_filename.endswith(".txt"), (
        f"Expected .txt feedback export, got {download.suggested_filename!r}"
    )
    dl_path = pathlib.Path(download.path())
    content = dl_path.read_text(encoding="utf-8")
    assert sample_note in content, "Exported feedback .txt file does not contain entered comment"
    assert_no_runtime_errors(ctx)


def _t1_11_theme_toggle(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    toggle = get_theme_toggle(page)
    before_theme = page.evaluate("() => document.documentElement.getAttribute('data-theme') || 'light'")
    before_bg = page.evaluate("() => window.getComputedStyle(document.body).backgroundColor")

    toggle.click()

    after_theme = page.evaluate("() => document.documentElement.getAttribute('data-theme')")
    after_bg = page.evaluate("() => window.getComputedStyle(document.body).backgroundColor")
    stored_theme = read_local_storage(page, "or_theme")

    assert after_theme in ("light", "dark"), f"Expected data-theme 'light' or 'dark', got {after_theme!r}"
    assert after_theme != before_theme, (
        f"Theme toggle did not flip data-theme (remained {before_theme!r})"
    )
    assert stored_theme == after_theme, (
        f"Expected localStorage or_theme={after_theme!r}, got {stored_theme!r}"
    )
    assert after_bg != before_bg, (
        f"Body background color did not change on theme toggle ({before_bg} -> {after_bg})"
    )
    assert_no_runtime_errors(ctx)


def _t1_12_editorial_review_queue(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None

    # Seed a deterministic concept draft via route interception to verify editorial isolation
    seeded_draft = [
        {
            "id": "e2e-concept-draft-1",
            "sourceId": "rijksoverheid:e2e-concept-1",
            "title": "Conceptbericht E2E kwaliteitskader BSO",
            "publishedAt": "2026-12-10",
            "effectiveDate": "2027-07-01",
            "effectiveLabel": "1 juli 2027",
            "legalStatus": "Internetconsultatie",
            "legalStatusCode": "internet_consultation",
            "category": "Kwaliteit",
            "targets": ["BSO", "KDV"],
            "isMajorChange": False,
            "readingTimeMinutes": 2,
            "whatChanged": "Concepttekst voor redactionele beoordeling.",
            "summary": "Dit conceptbericht mag niet zonder goedkeuring in Nieuws verschijnen.",
            "action": "Beoordeel dit concept in de redactiewachtrij.",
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

    # Concept draft MUST NOT appear in public Nieuws feed before approval
    assert "Conceptbericht E2E kwaliteitskader BSO" not in page.locator("main").inner_text(), (
        "Unapproved concept draft leaked into public Nieuws feed!"
    )

    # Navigate to Redactie and verify concept draft appears with approve/reject controls
    navigate_tab(page, r"^Redactie")
    main = page.locator("main")
    expect(main).to_contain_text("Conceptbericht E2E kwaliteitskader BSO")
    draft_card = get_article_cards(page).filter(has_text="Conceptbericht E2E kwaliteitskader BSO").first
    expect(draft_card).to_be_visible()
    expect(draft_card.get_by_role("button", name=re.compile(r"goedkeur|publiceer", re.I)).first).to_be_visible()
    expect(draft_card.get_by_role("button", name=re.compile(r"afwijz|verwerp", re.I)).first).to_be_visible()
    assert_no_runtime_errors(ctx)


def _t1_13_fallback_html(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None

    resp = page.goto(f"{ctx.base_url}/fallback/index.html", wait_until="domcontentloaded")
    assert resp is not None and resp.status == 200, (
        f"Expected HTTP 200 for /fallback/index.html, got {resp.status if resp else None}"
    )

    body_text = page.locator("body").inner_text()
    assert "OpvangRadar NL" in body_text, "Fallback HTML missing 'OpvangRadar NL'"
    assert "PILOT" in body_text, "Fallback HTML missing Pilot v0.1 badge"
    assert re.search(r"Kinderopvangtoeslag.*2027", body_text, re.I), (
        "Fallback HTML missing baseline 2027 kinderopvangtoeslag article"
    )

    # Verify basic tab navigation works in fallback HTML
    agenda_btn = page.get_by_role("button", name=re.compile(r"Wetgevingsagenda", re.I)).first
    agenda_btn.click()
    assert re.search(r"1 januari 2027", page.locator("main").inner_text(), re.I)
    assert_no_runtime_errors(ctx)


TIER1_TESTS: list[TestSpec] = [
    TestSpec(
        id="T1-01",
        tier=1,
        name="News dashboard 1-minute clarity",
        qa_areas=["Desktop op 1440 pixels", "Navigatie"],
        fn=_t1_01_news_dashboard_clarity,
    ),
    TestSpec(
        id="T1-02",
        tier=1,
        name="Audience filters (Alles, BSO, KDV, Gastouders)",
        qa_areas=["Doelgroepfilters"],
        fn=_t1_02_audience_filters,
    ),
    TestSpec(
        id="T1-03",
        tier=1,
        name="Category filter",
        qa_areas=["Doelgroepfilters", "Zoekfunctie"],
        fn=_t1_03_category_filter,
    ),
    TestSpec(
        id="T1-04",
        tier=1,
        name="Legal status filter (7 canonical Dutch statuses)",
        qa_areas=["Doelgroepfilters", "Zoekfunctie"],
        fn=_t1_04_legal_status_filter,
    ),
    TestSpec(
        id="T1-05",
        tier=1,
        name="Search function & clear",
        qa_areas=["Zoekfunctie"],
        fn=_t1_05_search_function,
    ),
    TestSpec(
        id="T1-06",
        tier=1,
        name="Legislative agenda (Wetgevingsagenda)",
        qa_areas=["Navigatie", "Agenda"],
        fn=_t1_06_wetgevingsagenda,
    ),
    TestSpec(
        id="T1-07",
        tier=1,
        name="Personal action items (Actiepunten default + custom)",
        qa_areas=["Navigatie", "Actiepunten", "Browseropslag"],
        fn=_t1_07_actiepunten,
    ),
    TestSpec(
        id="T1-08",
        tier=1,
        name="Saved articles (Opgeslagen)",
        qa_areas=["Navigatie", "Opgeslagen nieuws", "Browseropslag"],
        fn=_t1_08_opgeslagen_artikelen,
    ),
    TestSpec(
        id="T1-09",
        tier=1,
        name="Official sources & 7-tier legal status legend (Bronnen)",
        qa_areas=["Navigatie", "Externe bronlinks"],
        fn=_t1_09_bronnen_and_legal_legend,
    ),
    TestSpec(
        id="T1-10",
        tier=1,
        name="Feedback local save & .txt export",
        qa_areas=["Navigatie", "Browseropslag"],
        fn=_t1_10_feedback_save_and_export,
    ),
    TestSpec(
        id="T1-11",
        tier=1,
        name="Light & dark theme toggle",
        qa_areas=["Toegankelijkheid", "Browseropslag"],
        fn=_t1_11_theme_toggle,
    ),
    TestSpec(
        id="T1-12",
        tier=1,
        name="Editorial review queue (Redactie) & concept isolation",
        qa_areas=["Navigatie", "Foutafhandeling"],
        fn=_t1_12_editorial_review_queue,
        block_service_workers=True,
    ),
    TestSpec(
        id="T1-13",
        tier=1,
        name="Fallback HTML (dist/fallback/index.html)",
        qa_areas=["Buildproces", "Foutafhandeling"],
        fn=_t1_13_fallback_html,
    ),
]
