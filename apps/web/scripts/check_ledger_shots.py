#!/usr/bin/env python3
"""체크·가계부·기록 창만 찍는다 — 개편 전후를 같은 조건으로 비교한다 (docs/design-system/check-ledger-stages.md).

    NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npx next build   # apps/web, 데모 데이터로 빌드
    python3 scripts/check_ledger_shots.py <출력 폴더> [--out 빌드 폴더] [--now 시각]

빠진 화면이 있으면 실패로 끝난다. 폭마다 가로 넘침도 잰다.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from playwright.sync_api import sync_playwright

import shots

WIDTHS = [(320, 640, 2), (390, 844, 2), (600, 960, 1), (1024, 800, 1)]
RECORD = "button[aria-label='지출 기록'], button:text-is('지출 기록')"
SCREENS = [("check", "/check/", None), ("ledger", "/ledger/", None), ("review", "/ledger/review/", None), ("record", "/ledger/", RECORD)]
OVERFLOW_JS = "() => document.documentElement.scrollWidth - document.documentElement.clientWidth"


def shoot(theme: str, base: str, dest: Path, now: str) -> list[str]:
    failed = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for width, height, scale in WIDTHS:
            phone = width < 1024
            context = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=scale, is_mobile=phone, has_touch=phone,
                                          locale="ko-KR", timezone_id="Asia/Seoul", reduced_motion="reduce")
            context.add_init_script(f"try{{localStorage.setItem('{shots.THEME_KEY}','{theme}')}}catch(e){{}}")
            page = context.new_page()
            page.clock.set_fixed_time(now)
            for name, path, target in SCREENS:
                shots.open_route(page, base + path)
                if target:
                    page.locator(target).filter(visible=True).first.click()
                    page.locator("#sp-amount").wait_for()
                page.wait_for_timeout(900)
                page.screenshot(path=str(dest / f"{width}-{theme}-{name}.png"), full_page=target is None)
                over = page.evaluate(OVERFLOW_JS)
                if over > 0:
                    failed.append(f"{width}-{theme}-{name}: 가로 넘침 {over}px")
            context.close()
        browser.close()
    return failed


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("dest", type=Path)
    ap.add_argument("--out", type=Path, default=shots.OUT)
    ap.add_argument("--now", default="2025-12-17T10:00:00+09:00")
    args = ap.parse_args()
    args.dest.mkdir(parents=True, exist_ok=True)
    shots.OUT = args.out
    server = shots.serve(0)
    base = f"http://127.0.0.1:{server.server_port}"
    try:
        with ThreadPoolExecutor() as pool:
            failed = sum(pool.map(lambda theme: shoot(theme, base, args.dest, args.now), ["light", "dark"]), [])
    finally:
        server.shutdown()
    print("\n".join(failed) or f"{args.dest} — {len(list(args.dest.glob('*.png')))}장, 가로 넘침 없음")
    raise SystemExit(bool(failed))


if __name__ == "__main__":
    main()
