#!/usr/bin/env python3
"""데모 정적 빌드의 화면 캡처 — 디자인 바꾸기 전후를 같은 조건으로 비교한다.

    NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npx next build   # apps/web, 데모 데이터로 빌드
    python3 scripts/shots.py <출력 폴더> [--port 3108] [--now 2026-12-11T10:00:00+09:00]

out/ 을 잠깐 정적 서버로 띄우고 경로와 겹 상태를 폭(360 · 390 · 600 · 1024)과 테마별로 찍는다.
홈은 스크롤 0에서 첫 화면도 찍고, 390에서는 테마별 :root CSS 변수의 실제 값을 남긴다.
captures.json에 촬영 파일과 건너뛴 상태를 기록해 전후 목록을 비교할 수 있다.
Python Playwright 를 쓴다(이 저장소에 Node 용 Playwright 의존성이 없어서).
데모 데이터와 화면이 오늘 날짜를 따르므로, 전후 비교가 날짜 차이로 어긋나지 않게 시계를 --now 로 고정한다.
"""
import argparse
import functools
import http.server
import json
import threading
from pathlib import Path

from playwright.sync_api import TimeoutError as PlaywrightTimeoutError, sync_playwright

OUT = Path(__file__).resolve().parent.parent / "out"
ROUTES = [("home", "/"), ("plan", "/plan/"), ("check", "/check/"), ("ledger", "/ledger/"), ("calendar", "/calendar/"), ("settings", "/settings/")]
# (이름, 폭, 높이, 배율, 폰인가)
VIEWS = [("360", 360, 740, 2, True), ("390", 390, 844, 2, True), ("600", 600, 960, 1, True), ("1024", 1024, 800, 1, False)]
THEME_KEY = "our-money-theme"  # lib/theme.ts
PLAN_OWNER = 'main button[aria-controls="owner-joint"]'
PLAN_ITEM = '#owner-joint button.row'
PLAN_EDITOR = '[role="dialog"] .src-chips .chip[role="radio"]'

# (이름, 경로, 누를 것) — 누를 것이 없으면 건너뛰고 알린다(데모 데이터가 바뀌어도 나머지는 찍히게)
STATES = [
    ("sheet-record", "/", "button[aria-label='지출 기록'], button:text-is('지출 기록')"),
    ("bell", "/", "button.bell"),
    ("month-picker", "/", ".bar-month-btn"),
    ("check-expanded", "/check/", "main [aria-expanded='false']"),
    ("plan-owner", "/plan/", PLAN_OWNER),
    ("plan-item", "/plan/", PLAN_OWNER),
    ("house", "/", "button:text-is('우리 집')"),
    ("together-recap", "/", "button:has(.t:text-is('월간·연간 돌아보기'))"),
    ("simulation", "/plan/", "button:has(strong:text-is('가정 계산'))"),
    ("settings-wallet", "/settings/", "nav.set-list >> text=지갑"),
]
VARS_JS = """() => {
  const names = new Set();
  for (const sheet of document.styleSheets) {
    let rules; try { rules = sheet.cssRules; } catch { continue; }
    const walk = (list) => { for (const r of list) {
      if (r.cssRules) walk(r.cssRules);
      if (r.style && /:root/.test(r.selectorText || "")) for (const n of r.style) if (n.startsWith("--")) names.add(n);
    } };
    walk(rules);
  }
  const cs = getComputedStyle(document.documentElement);
  return Object.fromEntries([...names].sort().map((n) => [n, cs.getPropertyValue(n).trim()]));
}"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args) -> None:
        pass


class Server(http.server.ThreadingHTTPServer):
    # 기본 5칸은 화면이 파일을 한꺼번에 받을 때 넘쳐 연결이 끊기고, 앱이 로딩 화면에서 멈춘다
    request_queue_size = 128


def serve(port: int) -> http.server.ThreadingHTTPServer:
    handler = functools.partial(Quiet, directory=str(OUT))
    server = Server(("127.0.0.1", port), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def open_route(page, url: str) -> None:
    """데모 데이터가 준비되고 실제 화면의 서체가 로드된 뒤에 진행한다."""
    page.goto(url, wait_until="domcontentloaded")
    page.locator("main.canvas").wait_for(state="visible")
    page.locator(".stage-screen.loading").wait_for(state="hidden")
    # 홈 머리는 읽는 제목만 남아 크기가 0이라 보이는 것으로 치지 않는다 — 홈은 카드 칸(Arrange 슬롯)을 기다린다
    content = ".cal-grid" if url.split("?")[0].endswith("/calendar/") else ".page-head, .settings-wrap, .slot[data-card]"
    page.locator("main.canvas").locator(content).filter(visible=True).first.wait_for()
    page.evaluate("document.fonts.ready")


def shoot(dest: Path, port: int, now: str) -> int:
    base = f"http://127.0.0.1:{port}"
    captured = []
    skipped = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for theme in ("light", "dark"):
            for vname, w, h, dsf, mobile in VIEWS:
                ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=dsf, is_mobile=mobile,
                                          has_touch=mobile, locale="ko-KR", timezone_id="Asia/Seoul", reduced_motion="reduce")
                ctx.add_init_script(f"try{{localStorage.setItem('{THEME_KEY}','{theme}')}}catch(e){{}}")
                page = ctx.new_page()
                page.clock.set_fixed_time(now)
                for name, path in ROUTES:
                    filename = f"{vname}-{theme}-{name}.png"
                    try:
                        open_route(page, base + path)
                    except PlaywrightTimeoutError:
                        print(f"건너뜀: {filename} ({path} 본문 로딩 시간 초과)")
                        skipped.append({"file": filename, "target": path, "reason": "본문 로딩 시간 초과"})
                        if name == "home":
                            skipped.append({"file": f"{vname}-{theme}-home-viewport.png", "target": path, "reason": "본문 로딩 시간 초과"})
                        continue
                    page.wait_for_timeout(1200)
                    page.evaluate("document.fonts.ready")
                    if name == "home":
                        page.evaluate("window.scrollTo(0, 0)")
                        viewport_file = f"{vname}-{theme}-home-viewport.png"
                        page.screenshot(path=str(dest / viewport_file))
                        captured.append(viewport_file)
                    page.screenshot(path=str(dest / filename), full_page=True)
                    captured.append(filename)
                if vname == "390":
                    filename = f"tokens-{theme}.json"
                    (dest / filename).write_text(json.dumps(page.evaluate(VARS_JS), ensure_ascii=False, indent=1), encoding="utf-8")
                    captured.append(filename)
                for name, path, target in STATES:
                    filename = f"{vname}-{theme}-{name}.png"
                    try:
                        open_route(page, base + path)
                    except PlaywrightTimeoutError:
                        skipped.append({"file": filename, "target": path, "reason": "본문 로딩 시간 초과"})
                        print(f"건너뜀: {filename} ({path} 본문 로딩 시간 초과)")
                        continue
                    hit = page.locator(target).filter(visible=True).first
                    try:
                        if name == "settings-wallet" and not mobile:
                            page.locator("#acc-h").scroll_into_view_if_needed(timeout=5000)
                        else:
                            hit.click(timeout=5000)
                        if target == PLAN_OWNER:
                            item = page.locator(PLAN_ITEM).first
                            item.wait_for(timeout=5000)
                            if name == "plan-item":
                                item.click(timeout=5000)
                                page.locator(PLAN_EDITOR).first.wait_for(timeout=5000)
                    except PlaywrightTimeoutError:
                        skipped.append({"file": filename, "target": target, "reason": "상태 진입 시간 초과"})
                        print(f"건너뜀: {filename} ({target} 상태 진입 시간 초과)")
                        continue
                    page.wait_for_timeout(900)
                    page.evaluate("document.fonts.ready")
                    page.screenshot(path=str(dest / filename))
                    captured.append(filename)
                ctx.close()
        browser.close()
    manifest = {"now": now, "captured": sorted(captured), "skipped": sorted(skipped, key=lambda entry: entry["file"])}
    (dest / "captures.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return sum(filename.endswith(".png") for filename in captured)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("dest")
    ap.add_argument("--port", type=int, default=3108)
    ap.add_argument("--now", default="2026-12-11T10:00:00+09:00")
    args = ap.parse_args()
    if not (OUT / "index.html").exists():
        raise SystemExit("out/ 이 없습니다. 먼저 데모 데이터로 빌드하세요(이 파일 맨 위 참고).")
    dest = Path(args.dest)
    dest.mkdir(parents=True, exist_ok=True)
    server = serve(args.port)
    try:
        n = shoot(dest, args.port, args.now)
    finally:
        server.shutdown()
    print(f"{dest} — {n}장")


if __name__ == "__main__":
    main()
