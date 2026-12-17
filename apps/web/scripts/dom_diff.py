#!/usr/bin/env python3
"""두 데모 정적 빌드에서 같은 화면·시트를 열어 렌더된 DOM이 같은지 본다 — 화면이 바뀌면 안 되는 부품 전환의 관문.

    python3 scripts/dom_diff.py <전 out 폴더> <후 out 폴더> [--dump <폴더>]

빌드는 shots.py 와 같은 데모 빌드를 쓰고, 전 빌드의 out/ 은 다른 곳에 복사해 둔다.
속성 순서와 class 공백, React useId 번호는 화면에 영향이 없어 정리한 뒤 비교한다.
한쪽만 열리면 차이, 양쪽 모두 열리지 않으면 미검증으로 집계한다. 차이나 미검증이 있으면 종료 코드 1이다.
--dump 를 주면 후 빌드의 정리된 DOM을 화면별로 남긴다(어느 부품이 실제로 그려졌는지 확인용).
"""
from __future__ import annotations

import difflib
import functools
import http.server
import re
import sys
import threading
from pathlib import Path

from playwright.sync_api import TimeoutError as PlaywrightTimeoutError, sync_playwright

from shots import PLAN_EDITOR, PLAN_ITEM, PLAN_OWNER

NOW = "2026-12-11T10:00:00+09:00"

SERIALIZE = """() => {
  const ids = new Map();
  const normalize = (value) => value.replace(/_[rR]_[0-9a-zA-Z]+_|«r[0-9a-zA-Z]+»|:r[0-9a-zA-Z]+:/g, id => {
    if (!ids.has(id)) ids.set(id, 'react-id-' + ids.size);
    return ids.get(id);
  });
  const ser = (n) => {
    if (n.nodeType === 3) return n.nodeValue;
    if (n.nodeType !== 1) return '';
    const attrs = [...n.attributes]
      .sort((x, y) => (x.name < y.name ? -1 : 1))
      .map((a) => [a.name, a.name === 'class' ? a.value.trim().split(/\\s+/).join(' ') : normalize(a.value)])
      .filter(([k, v]) => !(k === 'class' && v === ''));
    const tag = n.tagName.toLowerCase();
    return '<' + tag + attrs.map(([k, v]) => ' ' + k + '="' + v + '"').join('') + '>' + [...n.childNodes].map(ser).join('') + '</' + tag + '>';
  };
  const parts = [ser(document.querySelector('main'))];
  for (const el of document.querySelectorAll('.sheet, .zoom-pop, .center-pop, [role=dialog]')) parts.push(ser(el));
  return parts.join('\\n<!--layer-->\\n');
}"""

CALENDAR_CHECKS = {
    'button[aria-label^="달력 보기: 일정과 체크"]': 'button[aria-label^="달력 보기: 체크만"]',
    'button[aria-haspopup="dialog"]:has-text("일정")': '[role=dialog] h2:has-text("월 일정")',
    'button[aria-label^="이번 달 쓴 돈"]': '[role=dialog] h2:has-text("월 쓴 돈")',
}

ACTION_CHECKS = {**CALENDAR_CHECKS, PLAN_OWNER: PLAN_ITEM, PLAN_ITEM: PLAN_EDITOR}

ROUTES = ["/", "/plan/", "/check/", "/ledger/", "/ledger/all/", "/calendar/", "/settings/"]
# (폭, 경로, 차례로 누를 선택자 — " ;; " 로 잇는다)
CASES = [(w, r, None) for w in (360, 1024) for r in ROUTES] + [
    (360, "/plan/", "button.import-row >> nth=0"),
    (360, "/plan/", "button.import-row >> nth=1"),
    (360, "/plan/", PLAN_OWNER),
    *((w, "/plan/", f"{PLAN_OWNER} ;; {PLAN_ITEM}") for w in (360, 1024)),
    (360, "/plan/", "[aria-label='항목 추가'], button:has-text('항목 추가')"),
    (360, "/ledger/all/", "main button.row"),
    (360, "/", "button.bell"),
    (360, "/", "button.aside:text-is('돌아보기')"),
    (360, "/", "button:text-is('월간·연간 돌아보기')"),
    (360, "/", "button:text-is('월간·연간 돌아보기') ;; .sheet [role=radio]:text-is('연간')"),
    *((360, "/calendar/", action) for action in CALENDAR_CHECKS),
    (360, "/calendar/", ".cal-grid-cell button >> nth=9"),
    (360, "/calendar/", ".cal-grid-cell button >> nth=24"),
    (360, "/calendar/", "[role=radio]:text-is('D-day')"),
    (360, "/calendar/?from=2026-11-01&to=2026-12-11", None),
    (1024, "/calendar/?from=2026-11-25&to=2026-12-24", None),
    (360, "/settings/", "button.row:has-text('변경 이력')"),
] + [(360, f"/settings/?s={sec}", None) for sec in "people split cycle wallet categories display notify account".split()]


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve(directory: str, port: int) -> None:
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Quiet, directory=directory))
    threading.Thread(target=server.serve_forever, daemon=True).start()


def grab(browser, port: int, width: int, route: str, actions: str | None) -> str | None:
    ctx = browser.new_context(viewport={"width": width, "height": 800}, reduced_motion="reduce")
    try:
        return capture(ctx, port, route, actions)
    except PlaywrightTimeoutError as error:
        print(f"{port} {route} 시간 초과: {error}")
        return None
    finally:
        ctx.close()


def capture(ctx, port: int, route: str, actions: str | None) -> str | None:
    ctx.add_init_script("for (const k of ['arrange','hold','hold-pass']) localStorage.setItem('our-money-hint:'+k,'1');")
    page = ctx.new_page()
    page.clock.install(time=NOW)
    page.set_default_timeout(30000)
    page.goto(f"http://127.0.0.1:{port}{route}")
    page.locator("main.canvas").wait_for(state="visible")
    page.locator(".stage-screen.loading").wait_for(state="hidden")
    page.locator("main .route-page").first.wait_for(state="attached")
    page.wait_for_timeout(1200)
    for action in actions.split(" ;; ") if actions else []:
        target = page.locator(action).filter(visible=True).first
        if not target.count():
            return None
        target.click()
        page.wait_for_timeout(1500)
        expected = ACTION_CHECKS.get(action)
        if expected and not page.locator(expected).first.is_visible():
            return None
    # 기기가 바쁘면 늦게 그려지는 부분이 있어, 0.5초 간격으로 두 번 읽어 같아질 때까지 기다린다
    html = page.evaluate(SERIALIZE)
    for _ in range(10):
        page.wait_for_timeout(500)
        again = page.evaluate(SERIALIZE)
        if again == html:
            break
        html = again
    return html.replace("><", ">\n<")


def main() -> int:
    before, after = sys.argv[1:3]
    dump = Path(sys.argv[sys.argv.index("--dump") + 1]) if "--dump" in sys.argv else None
    if dump:
        dump.mkdir(parents=True, exist_ok=True)
    serve(before, 3160)
    serve(after, 3161)
    differ = 0
    missing = 0
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for width, route, actions in CASES:
            a = grab(browser, 3160, width, route, actions)
            b = grab(browser, 3161, width, route, actions)
            tag = f"{width} {route} {actions or ''}".strip()
            if a is None or b is None:
                if a is None and b is None:
                    missing += 1
                else:
                    differ += 1
                print(f"{tag:60} 열지 못함(전 {a is not None}, 후 {b is not None})")
                continue
            if dump:
                (dump / (re.sub(r"[^0-9a-zA-Z가-힣]+", "_", tag)[:80] + ".html")).write_text(b)
            if a == b:
                print(f"{tag:60} 같음")
                continue
            differ += 1
            lines = list(difflib.unified_diff(a.splitlines(), b.splitlines(), lineterm="", n=1))
            print(f"{tag:60} 다름")
            for line in lines[2:14]:
                print("    ", line[:180])
        browser.close()
    print(f"전체 {len(CASES)} · 같음 {len(CASES) - differ - missing} · 다름 {differ} · 미검증 {missing}")
    return 1 if differ or missing else 0


if __name__ == "__main__":
    sys.exit(main())
