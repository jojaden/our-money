#!/usr/bin/env python3
"""데모 정적 빌드의 화면 캡처 — 디자인 바꾸기 전후를 같은 조건으로 비교한다.

    NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npx next build   # apps/web, 데모 데이터로 빌드
    python3 scripts/shots.py <출력 폴더> [--port 3108] [--now 2026-12-11T10:00:00+09:00]

out/ 을 잠깐 정적 서버로 띄우고 탭마다 폭(390 @2x · 600 · 1024)과 테마(라이트·다크)별로 찍은 뒤 서버를 끈다.
390 에서는 겹 상태(시트·알림·달 고르기·펼침·지갑)도 찍고, 테마마다 :root CSS 변수의 실제 값을
tokens-<테마>.json 으로 남긴다 — 움직임·그림자처럼 정지 화면에 안 보이는 토큰 변화도 비교하려고.
Python Playwright 를 쓴다(이 저장소에 Node 용 Playwright 의존성이 없어서).
데모 데이터와 화면이 오늘 날짜를 따르므로, 전후 비교가 날짜 차이로 어긋나지 않게 시계를 --now 로 고정한다.
"""
import argparse
import functools
import http.server
import json
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

OUT = Path(__file__).resolve().parent.parent / "out"
ROUTES = [("home", "/"), ("plan", "/plan/"), ("check", "/check/"), ("ledger", "/ledger/"), ("calendar", "/calendar/"), ("settings", "/settings/")]
# (이름, 폭, 높이, 배율, 폰인가)
VIEWS = [("390", 390, 844, 2, True), ("600", 600, 960, 1, True), ("1024", 1024, 800, 1, False)]
THEME_KEY = "our-money-theme"  # lib/theme.ts
# (이름, 경로, 누를 것) — 누를 것이 없으면 건너뛰고 알린다(데모 데이터가 바뀌어도 나머지는 찍히게)
STATES = [
    ("sheet-record", "/", ".fab-btn"),
    ("bell", "/", "button.bell"),
    ("month-picker", "/", ".bar-month-btn"),
    ("check-expanded", "/check/", "main [aria-expanded='false']"),
    ("plan-item", "/plan/", "main button.row"),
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


def serve(port: int) -> http.server.ThreadingHTTPServer:
    handler = functools.partial(Quiet, directory=str(OUT))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def shoot(dest: Path, port: int, now: str) -> int:
    base = f"http://127.0.0.1:{port}"
    count = 0
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for theme in ("light", "dark"):
            for vname, w, h, dsf, mobile in VIEWS:
                if theme == "dark" and vname != "390":
                    continue
                ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=dsf, is_mobile=mobile,
                                          has_touch=mobile, locale="ko-KR", timezone_id="Asia/Seoul", reduced_motion="reduce")
                ctx.add_init_script(f"try{{localStorage.setItem('{THEME_KEY}','{theme}')}}catch(e){{}}")
                page = ctx.new_page()
                page.clock.set_fixed_time(now)
                for name, path in ROUTES:
                    page.goto(base + path, wait_until="networkidle")
                    page.wait_for_timeout(1200)
                    page.screenshot(path=str(dest / f"{vname}-{theme}-{name}.png"), full_page=True)
                    count += 1
                if vname == "390":
                    (dest / f"tokens-{theme}.json").write_text(json.dumps(page.evaluate(VARS_JS), ensure_ascii=False, indent=1), encoding="utf-8")
                    for name, path, target in STATES:
                        page.goto(base + path, wait_until="networkidle")
                        page.wait_for_timeout(1200)
                        hit = page.locator(target).filter(visible=True).first
                        if not hit.count():
                            print(f"건너뜀: {name} ({target} 없음)")
                            continue
                        hit.click(timeout=5000)
                        page.wait_for_timeout(900)
                        page.screenshot(path=str(dest / f"{vname}-{theme}-{name}.png"))
                        count += 1
                ctx.close()
        browser.close()
    return count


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
