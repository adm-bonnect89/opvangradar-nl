#!/usr/bin/env python3
"""CLI runner for OpvangRadar NL opaque-box 4-tier Playwright E2E test suite."""

from __future__ import annotations

import argparse
import datetime
import json
import os
import pathlib
import sys
import time
import traceback
from typing import Sequence

# Ensure package imports work when executed directly: python3 tests/e2e/run_e2e.py
if __package__ in (None, ""):
    _repo_root = pathlib.Path(__file__).resolve().parents[2]
    if str(_repo_root) not in sys.path:
        sys.path.insert(0, str(_repo_root))

os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/ms-playwright")

from playwright.sync_api import sync_playwright  # noqa: E402

from tests.e2e.helpers import (  # noqa: E402
    QA_AREAS,
    RunContext,
    TestResult,
    TestSpec,
    attach_error_listeners,
)
from tests.e2e.server import StaticDistServer  # noqa: E402
from tests.e2e.tier1_features import TIER1_TESTS  # noqa: E402
from tests.e2e.tier2_boundaries import TIER2_TESTS  # noqa: E402
from tests.e2e.tier3_combinations import TIER3_TESTS  # noqa: E402
from tests.e2e.tier4_scenarios_audit import TIER4_TESTS  # noqa: E402

TIER_MAP: dict[int, list[TestSpec]] = {
    1: TIER1_TESTS,
    2: TIER2_TESTS,
    3: TIER3_TESTS,
    4: TIER4_TESTS,
}


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="run_e2e.py",
        description=(
            "Run the OpvangRadar NL opaque-box 4-tier Playwright E2E test suite "
            "across all 14 quality control areas."
        ),
    )
    parser.add_argument(
        "--tier",
        choices=["1", "2", "3", "4", "all"],
        default="all",
        help="Test tier to execute (1, 2, 3, 4, or all). Default: all.",
    )
    parser.add_argument(
        "--dist-dir",
        default="dist",
        help="Path to built static dist/ directory. Default: dist.",
    )
    parser.add_argument(
        "--project-root",
        default=".",
        help="Path to repository root containing netlify.toml. Default: .",
    )
    parser.add_argument(
        "--json-out",
        default=None,
        help="Optional path to write structured JSON E2E test report.",
    )
    parser.add_argument(
        "--timeout-ms",
        type=int,
        default=10000,
        help="Playwright default timeout in milliseconds. Default: 10000.",
    )
    parser.add_argument(
        "--headed",
        action="store_true",
        help="Run Chromium in headed mode (default: headless).",
    )
    return parser


def select_tests(tier_arg: str) -> tuple[list[int], list[TestSpec]]:
    if tier_arg == "all":
        tiers = [1, 2, 3, 4]
    else:
        tiers = [int(tier_arg)]
    specs: list[TestSpec] = []
    for t in tiers:
        specs.extend(TIER_MAP[t])
    return tiers, specs


def compute_qa_coverage(results: list[TestResult]) -> dict[str, dict[str, int]]:
    coverage: dict[str, dict[str, int]] = {
        area: {"total": 0, "passed": 0, "failed": 0} for area in QA_AREAS
    }
    for res in results:
        for area in res.qa_areas:
            if area not in coverage:
                coverage[area] = {"total": 0, "passed": 0, "failed": 0}
            coverage[area]["total"] += 1
            if res.passed:
                coverage[area]["passed"] += 1
            else:
                coverage[area]["failed"] += 1
    return coverage


def run_suite(
    *,
    tier: str = "all",
    dist_dir: str | pathlib.Path = "dist",
    project_root: str | pathlib.Path = ".",
    json_out: str | pathlib.Path | None = None,
    timeout_ms: int = 10000,
    headed: bool = False,
) -> tuple[int, dict[str, object]]:
    dist_path = pathlib.Path(dist_dir).resolve()
    root_path = pathlib.Path(project_root).resolve()

    index_file = dist_path / "index.html"
    if not index_file.is_file():
        print(
            f"ERROR: Built app entrypoint not found: {index_file}\n"
            "Build the project first or pass a valid --dist-dir.",
            file=sys.stderr,
        )
        return 1, {"error": f"Missing {index_file}"}

    tiers_run, specs = select_tests(tier)
    results: list[TestResult] = []
    suite_start = time.monotonic()

    print(
        f"OpvangRadar NL E2E Suite — Tiers: {tiers_run} | "
        f"dist: {dist_path} | tests: {len(specs)}"
    )
    print("-" * 76)

    with StaticDistServer(dist_path) as server:
        needs_any_browser = any(s.needs_browser for s in specs)
        playwright_cm = sync_playwright() if needs_any_browser else None
        p = playwright_cm.__enter__() if playwright_cm is not None else None
        browser = p.chromium.launch(headless=not headed) if p is not None else None

        try:
            for spec in specs:
                t0 = time.monotonic()
                ctx = RunContext(
                    base_url=server.base_url,
                    dist_dir=dist_path,
                    project_root=root_path,
                    timeout_ms=timeout_ms,
                )
                browser_ctx = None
                passed = False
                message = ""

                try:
                    if spec.needs_browser:
                        assert browser is not None
                        ctx_kwargs: dict[str, object] = {
                            "viewport": {
                                "width": spec.viewport[0],
                                "height": spec.viewport[1],
                            },
                            "accept_downloads": True,
                            "locale": "nl-NL",
                        }
                        if spec.block_service_workers:
                            ctx_kwargs["service_workers"] = "block"
                        browser_ctx = browser.new_context(**ctx_kwargs)
                        page = browser_ctx.new_page()
                        page.set_default_timeout(timeout_ms)
                        page.set_default_navigation_timeout(timeout_ms)
                        attach_error_listeners(page, ctx)
                        ctx.page = page

                    spec.fn(ctx)
                    passed = True
                except AssertionError as exc:
                    message = str(exc) or "Assertion failed"
                except Exception as exc:  # noqa: BLE001
                    tb_last = traceback.format_exc().strip().splitlines()[-1]
                    message = f"{type(exc).__name__}: {exc} ({tb_last})"
                finally:
                    if browser_ctx is not None:
                        browser_ctx.close()

                elapsed_ms = int((time.monotonic() - t0) * 1000)
                res = TestResult(
                    id=spec.id,
                    tier=spec.tier,
                    name=spec.name,
                    qa_areas=list(spec.qa_areas),
                    passed=passed,
                    duration_ms=elapsed_ms,
                    message=message,
                )
                results.append(res)
                status_str = "PASS" if passed else "FAIL"
                print(f"[{status_str}] {spec.id} (T{spec.tier}) {spec.name} ({elapsed_ms} ms)")
                if not passed and message:
                    print(f"       -> {message}")
        finally:
            if browser is not None:
                browser.close()
            if playwright_cm is not None:
                playwright_cm.__exit__(None, None, None)

    total_ms = int((time.monotonic() - suite_start) * 1000)
    passed_count = sum(1 for r in results if r.passed)
    failed_count = len(results) - passed_count
    qa_coverage = compute_qa_coverage(results)

    print("-" * 76)
    print(
        f"Summary: {passed_count}/{len(results)} passed, "
        f"{failed_count} failed in {total_ms} ms"
    )
    print("14 QA Area Coverage:")
    for area in QA_AREAS:
        stats = qa_coverage[area]
        marker = "OK" if stats["total"] > 0 and stats["failed"] == 0 else (
            "SKIP" if stats["total"] == 0 else "FAIL"
        )
        print(
            f"  - {area:<30} [{marker:<4}] "
            f"{stats['passed']}/{stats['total']} passed"
        )

    report: dict[str, object] = {
        "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "dist_dir": str(dist_path),
        "project_root": str(root_path),
        "tiers_run": tiers_run,
        "summary": {
            "total": len(results),
            "passed": passed_count,
            "failed": failed_count,
            "duration_ms": total_ms,
        },
        "qa_area_coverage": qa_coverage,
        "results": [
            {
                "id": r.id,
                "tier": r.tier,
                "qa_areas": r.qa_areas,
                "name": r.name,
                "passed": r.passed,
                "duration_ms": r.duration_ms,
                "message": r.message,
            }
            for r in results
        ],
    }

    if json_out is not None:
        out_path = pathlib.Path(json_out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"JSON report written to: {out_path}")

    return (0 if failed_count == 0 else 1), report


def main(argv: Sequence[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    exit_code, _ = run_suite(
        tier=args.tier,
        dist_dir=args.dist_dir,
        project_root=args.project_root,
        json_out=args.json_out,
        timeout_ms=args.timeout_ms,
        headed=args.headed,
    )
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
