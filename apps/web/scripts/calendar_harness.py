"""달력 브라우저 검사가 같이 쓰는 도구 — 데모 정적 빌드, 고정한 시계, 실제 터치 입력, 가상 자료, 큰 글자."""
import unittest

from playwright.sync_api import sync_playwright

from shots import open_route, serve

NOW = "2025-12-17T10:00:00+09:00"

# 데모 자료를 바꾸지 않고, 띄운 화면의 저장 함수로 가상 자료를 더한다
SEED_JS = """async ({ events, spendings }) => {
  const el = document.querySelector("main.canvas");
  let fiber = el[Object.keys(el).find((k) => k.startsWith("__reactFiber$"))];
  while (fiber && !(fiber.memoizedProps?.value?.upsert && fiber.memoizedProps.value.data)) fiber = fiber.return;
  const store = fiber.memoizedProps.value;
  const event = { note: "", end_date: null, repeat: "none", owner: "joint", dday: false, pin: false, remind_days: null, amount: null, todo: false, start_time: null, end_time: null };
  const spending = { ...store.data.spendings[0], owner: "joint", paid_by: "a", pay_kind: "account", installment_months: 1, created_at: "2025-12-01T00:00:00Z" };
  if (events.length) await store.upsert("events", events.map((e) => ({ ...event, ...e })));
  if (spendings.length) await store.upsert("spendings", spendings.map((s) => ({ ...spending, ...s })));
}"""

# 앱 글자는 px 라 브라우저 기본 글자 크기로는 커지지 않는다. 안드로이드 웹뷰의 글자 확대처럼 글자와 줄 높이를 함께 키운다
ZOOM_JS = """(k) => {
  const grow = (v) => v.replace(/(\\d*\\.?\\d+)(px|vw)/g, (_, n, u) => `${n * k}${u}`);
  const walk = (rules) => { for (const r of rules) {
    if (r.cssRules) walk(r.cssRules);
    if (!r.style) continue;
    for (const p of ["font", "font-size", "line-height"]) { const v = r.style.getPropertyValue(p); if (/\\d(px|vw)/.test(v)) r.style.setProperty(p, grow(v), r.style.getPropertyPriority(p)); }
    for (const p of r.style) if (/^--t-.*-(size|lh)$/.test(p)) r.style.setProperty(p, grow(r.style.getPropertyValue(p)));
  } };
  for (const s of document.styleSheets) { try { walk(s.cssRules); } catch {} }
}"""

EVENTS_JS = """() => {
  window.__seen = [];
  for (const n of ["pointermove", "pointerup", "pointercancel"]) document.addEventListener(n, (e) => window.__seen.push(e.type), true);
}"""


class Touch:
    """CDP 터치. PointerEvent 를 만들어 보내면 touch-action 을 건너뛰어 넘기기 버그가 있어도 통과한다."""

    def __init__(self, page):
        self.page = page
        self.cdp = page.context.new_cdp_session(page)

    def send(self, kind, *points):
        self.cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in enumerate(points)]})

    def drag(self, start, by, steps=20, gap=16, end="touchEnd"):
        (x, y), (dx, dy) = start, by
        self.page.evaluate(EVENTS_JS)
        self.send("touchStart", (x, y))
        for i in range(1, steps + 1):
            self.send("touchMove", (x + dx * i / steps, y + dy * i / steps))
            self.page.wait_for_timeout(gap)
        self.send(end)
        self.page.wait_for_timeout(700)
        return self.page.evaluate("window.__seen")


class CalendarCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        server = serve(0)
        cls.addClassCleanup(server.server_close)
        cls.addClassCleanup(server.shutdown)
        cls.base = f"http://127.0.0.1:{server.server_port}"
        pw = sync_playwright().start()
        cls.addClassCleanup(pw.stop)
        cls.browser = pw.chromium.launch()
        cls.addClassCleanup(cls.browser.close)

    def open(self, width=390, height=844, now=NOW, path="/calendar/", seen=True, zoom=1, events=(), spendings=(), theme="dark", motion="reduce", touch=True, scale=1):
        context = self.browser.new_context(viewport={"width": width, "height": height}, is_mobile=touch, has_touch=touch, locale="ko-KR", timezone_id="Asia/Seoul", reduced_motion=motion, device_scale_factor=scale)
        self.addCleanup(context.close)
        keep = {"our-money-theme": theme, **({"our-money-cal-more-seen": "1"} if seen else {})}
        context.add_init_script(f"try{{for(const [k,v] of Object.entries({keep!r}))if(localStorage.getItem(k)===null)localStorage.setItem(k,v)}}catch(e){{}}")
        page = context.new_page()
        page.clock.set_fixed_time(now)
        open_route(page, self.base + path)
        if events or spendings:
            page.evaluate(SEED_JS, {"events": list(events), "spendings": list(spendings)})
        if zoom != 1:
            page.evaluate(ZOOM_JS, zoom)
        page.wait_for_timeout(500)
        return page

    def month(self, page):
        return page.locator(".bar-month-btn").get_attribute("aria-label").split(",")[0]
