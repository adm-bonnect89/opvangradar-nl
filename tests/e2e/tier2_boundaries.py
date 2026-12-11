"""Tier 2 E2E tests — Boundary & Corner Cases (9 test cases)."""

from __future__ import annotations

import json
import re

from playwright.sync_api import expect

from .helpers import (
    RunContext,
    TestSpec,
    assert_no_runtime_errors,
    assert_no_xss_executed,
    check_no_horizontal_overflow,
    check_touch_targets,
    get_article_cards,
    get_search_input,
    load_app,
    navigate_tab,
    select_audience,
)


def _t2_01_desktop_1440_layout(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    check_no_horizontal_overflow(page)
    expect(page.locator("header").first).to_be_visible()
    expect(page.locator("nav").first).to_be_visible()
    expect(page.locator("main").first).to_be_visible()
    expect(page.locator("footer").first).to_be_visible()
    assert get_article_cards(page).count() >= 1
    assert_no_runtime_errors(ctx)


def _t2_02_mobile_390_layout(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    check_no_horizontal_overflow(page)
    expect(page.locator("nav").first).to_be_visible()
    expect(get_article_cards(page).first).to_be_visible()
    check_touch_targets(page, min_px=44)
    assert_no_runtime_errors(ctx)


def _t2_03_mobile_360_layout(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    check_no_horizontal_overflow(page)
    expect(page.locator("nav").first).to_be_visible()
    expect(get_article_cards(page).first).to_be_visible()
    check_touch_targets(page, min_px=44)
    assert_no_runtime_errors(ctx)


def _t2_04_empty_search_results(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    search = get_search_input(page)
    search.fill("zzz-onbestaand-9999")

    expect(get_article_cards(page)).to_have_count(0)
    main_text = page.locator("main").inner_text()
    assert re.search(r"geen berichten|geen resultaten|niet gevonden", main_text, re.I), (
        f"Expected clear Dutch empty-state message, got: {main_text[:200]!r}"
    )
    assert_no_runtime_errors(ctx)


def _t2_05_xss_payload_resilience(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    payloads = [
        '<img src=x onerror="window.__xss=1">',
        "<script>window.__xss=1</script>",
        "javascript:alert(1)",
    ]

    # 1. Search input
    search = get_search_input(page)
    for payload in payloads:
        search.fill(payload)
        assert_no_xss_executed(page)
    search.fill("")

    # 2. Custom Action Item input
    navigate_tab(page, r"^Actiepunten")
    custom_input = page.get_by_label(
        re.compile(r"nieuw actiepunt|eigen actiepunt|actiepunt toevoegen", re.I)
    ).first
    add_btn = page.get_by_role("button", name=re.compile(r"toevoegen", re.I)).first
    for payload in payloads:
        custom_input.fill(payload)
        add_btn.click()
        assert_no_xss_executed(page)

    # 3. Feedback textarea
    navigate_tab(page, r"^Feedback")
    comment_box = page.get_by_label(re.compile(r"opmerkingen|feedback", re.I)).first
    save_btn = page.get_by_role("button", name=re.compile(r"bewaar", re.I)).first
    for payload in payloads:
        comment_box.fill(payload)
        save_btn.click()
        assert_no_xss_executed(page)

    assert_no_runtime_errors(ctx)


def _t2_06_localstorage_unavailable(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None

    page.add_init_script(
        """(() => {
            const throwQuota = () => {
                throw new DOMException('QuotaExceededError (simulated)', 'QuotaExceededError');
            };
            Object.defineProperty(Storage.prototype, 'getItem', {
                configurable: true,
                value: throwQuota,
            });
            Object.defineProperty(Storage.prototype, 'setItem', {
                configurable: true,
                value: throwQuota,
            });
            Object.defineProperty(Storage.prototype, 'removeItem', {
                configurable: true,
                value: throwQuota,
            });
        })();"""
    )

    load_app(page, ctx.base_url)

    storage_err_name = page.evaluate(
        """() => {
            try {
                window.localStorage.getItem('or_target');
                return null;
            } catch (err) {
                return err && err.name ? err.name : String(err);
            }
        }"""
    )
    assert storage_err_name == "QuotaExceededError", (
        f"Expected simulated localStorage.getItem('or_target') to throw QuotaExceededError, got {storage_err_name!r}"
    )

    # Verify core interactions still work without uncaught exceptions
    select_audience(page, "KDV")
    get_search_input(page).fill("toeslag")
    expect(get_article_cards(page).first).to_be_visible()
    navigate_tab(page, r"^Wetgevingsagenda")
    navigate_tab(page, r"^Actiepunten")
    assert not ctx.page_errors, f"App crashed when localStorage threw QuotaExceededError: {ctx.page_errors}"


def _t2_07_unreachable_source_status(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None

    error_report = {
        "generatedAt": "2026-12-11T14:30:00Z",
        "sources": [
            {
                "sourceId": "rijksoverheid",
                "name": "Rijksoverheid",
                "domain": "rijksoverheid.nl",
                "url": "https://www.rijksoverheid.nl/onderwerpen/kinderopvang",
                "mode": "automated",
                "status": "error",
                "lastCheckedAt": "2026-12-11T14:30:00Z",
                "httpStatus": 503,
                "itemsFetched": 0,
                "itemsQueuedAsConcept": 0,
                "errorMessage": "Timeout bij ophalen van bron (HTTP 503)",
            }
        ],
    }
    page.route(
        "**/data/source-status.json*",
        lambda route: route.fulfill(
            status=200,
            content_type="application/json; charset=utf-8",
            body=json.dumps(error_report),
        ),
    )

    load_app(page, ctx.base_url)
    navigate_tab(page, r"^Bronnen")

    expect(page.locator("main")).to_contain_text(
        re.compile(r"niet bereikbaar|fout|error|timeout|storing", re.I)
    )
    assert not ctx.page_errors, f"Uncaught pageerror on error source status: {ctx.page_errors}"


def _t2_08_article_fetch_failure(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None

    page.route(
        "**/data/published-articles.json*",
        lambda route: route.fulfill(
            status=500,
            content_type="application/json; charset=utf-8",
            body='{"error":"Internal Server Error"}',
        ),
    )

    load_app(page, ctx.base_url, expect_articles=False)

    # Auto-wait for async fetch error state to render visibly in Dutch
    error_re = re.compile(r"fout|niet laden|mislukt|niet beschikbaar|onbereikbaar", re.I)
    expect(page.locator("main")).to_contain_text(error_re)
    assert not ctx.page_errors, f"Uncaught crash on HTTP 500 article fetch: {ctx.page_errors}"


def _t2_09_external_link_hardening(ctx: RunContext) -> None:
    page = ctx.page
    assert page is not None
    load_app(page, ctx.base_url)

    tabs = [r"^Nieuws", r"^Wetgevingsagenda", r"^Actiepunten", r"^Bronnen"]
    total_external_links = 0

    for tab_pattern in tabs:
        navigate_tab(page, tab_pattern)
        links = page.evaluate(
            """() => {
                const origin = window.location.origin;
                const result = [];
                for (const a of document.querySelectorAll('a[href]')) {
                    const rawHref = (a.getAttribute('href') || '').trim();
                    if (!rawHref || rawHref.startsWith('#')) {
                        continue;
                    }
                    let isExternal = true;
                    try {
                        const resolved = new URL(rawHref, window.location.href);
                        isExternal = resolved.origin !== origin;
                    } catch {
                        isExternal = true;
                    }
                    if (isExternal) {
                        result.push({
                            href: rawHref,
                            target: a.getAttribute('target') || '',
                            rel: a.getAttribute('rel') || '',
                            text: (a.textContent || '').trim(),
                        });
                    }
                }
                return result;
            }"""
        )
        for link in links:
            total_external_links += 1
            assert link["href"].startswith("https://"), (
                f"External link does not use https:// on tab {tab_pattern}: {link}"
            )
            assert link["target"] == "_blank", (
                f"External link missing target='_blank' on tab {tab_pattern}: {link}"
            )
            rel_tokens = set(link["rel"].lower().split())
            assert {"noopener", "noreferrer"}.issubset(rel_tokens), (
                f"External link missing rel='noopener noreferrer' on tab {tab_pattern}: {link}"
            )

    assert total_external_links >= 5, (
        f"Expected at least 5 external official source links across tabs, found {total_external_links}"
    )
    assert_no_runtime_errors(ctx)


TIER2_TESTS: list[TestSpec] = [
    TestSpec(
        id="T2-01",
        tier=2,
        name="Desktop 1440px layout (zero overflow, landmarks)",
        qa_areas=["Desktop op 1440 pixels"],
        fn=_t2_01_desktop_1440_layout,
        viewport=(1440, 900),
    ),
    TestSpec(
        id="T2-02",
        tier=2,
        name="Mobile 390px layout (zero overflow, >=44px touch targets)",
        qa_areas=["Mobiel op 390 en 360 pixels", "Toegankelijkheid"],
        fn=_t2_02_mobile_390_layout,
        viewport=(390, 844),
    ),
    TestSpec(
        id="T2-03",
        tier=2,
        name="Mobile 360px layout (zero overflow, >=44px touch targets)",
        qa_areas=["Mobiel op 390 en 360 pixels", "Toegankelijkheid"],
        fn=_t2_03_mobile_360_layout,
        viewport=(360, 800),
    ),
    TestSpec(
        id="T2-04",
        tier=2,
        name="Empty search results state",
        qa_areas=["Zoekfunctie", "Foutafhandeling"],
        fn=_t2_04_empty_search_results,
    ),
    TestSpec(
        id="T2-05",
        tier=2,
        name="XSS payload resilience (Search, Custom Task, Feedback)",
        qa_areas=["Beveiliging", "Zoekfunctie", "Actiepunten"],
        fn=_t2_05_xss_payload_resilience,
    ),
    TestSpec(
        id="T2-06",
        tier=2,
        name="localStorage unavailable / QuotaExceededError resilience",
        qa_areas=["Browseropslag", "Foutafhandeling"],
        fn=_t2_06_localstorage_unavailable,
    ),
    TestSpec(
        id="T2-07",
        tier=2,
        name="Unreachable / error source status in Bronnen",
        qa_areas=["Foutafhandeling"],
        fn=_t2_07_unreachable_source_status,
        block_service_workers=True,
    ),
    TestSpec(
        id="T2-08",
        tier=2,
        name="Article data fetch HTTP 500 error handling",
        qa_areas=["Foutafhandeling"],
        fn=_t2_08_article_fetch_failure,
        block_service_workers=True,
    ),
    TestSpec(
        id="T2-09",
        tier=2,
        name="External source link hardening (https, _blank, noopener noreferrer)",
        qa_areas=["Externe bronlinks", "Beveiliging"],
        fn=_t2_09_external_link_hardening,
    ),
]
