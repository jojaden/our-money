"""달력 브라우저 검사가 같이 쓰는 도구 — 데모 정적 빌드, 고정한 시계, 실제 터치 입력, 가상 자료, 큰 글자."""
import unittest

from playwright.sync_api import sync_playwright

from shots import open_route, serve

NOW = "2025-12-17T10:00:00+09:00"

# 데모 자료를 바꾸지 않고, 띄운 화면의 저장 함수로 가상 자료를 더한다
SEED_JS = """async ({ events, spendings, settings }) => {
  const el = document.querySelector("main.canvas");
  let fiber = el[Object.keys(el).find((k) => k.startsWith("__reactFiber$"))];
  while (fiber && !(fiber.memoizedProps?.value?.upsert && fiber.memoizedProps.value.data)) fiber = fiber.return;
  const store = fiber.memoizedProps.value;
  const event = { note: "", end_date: null, repeat: "none", owner: "joint", dday: false, pin: false, remind_days: null, amount: null, todo: false, start_time: null, end_time: null };
  const spending = { ...store.data.spendings[0], owner: "joint", paid_by: "a", pay_kind: "account", installment_months: 1, created_at: "2025-12-01T00:00:00Z" };
  if (settings) await store.upsert("settings", [{ ...store.data.settings, ...settings }]);
  if (events.length) await store.upsert("events", events.map((e) => ({ ...event, ...e })));
  if (spendings.length) await store.upsert("spendings", spendings.map((s) => ({ ...spending, ...s })));
}"""

STORE_JS = """() => {
  const el = document.querySelector("main.canvas");
  let fiber = el[Object.keys(el).find((k) => k.startsWith("__reactFiber$"))];
  while (fiber && !(fiber.memoizedProps?.value?.upsert && fiber.memoizedProps.value.data)) fiber = fiber.return;
  return JSON.parse(JSON.stringify(fiber.memoizedProps.value.data));
}"""

WRITE_JS = """async ([table, rows]) => {
  const el = document.querySelector("main.canvas");
  let fiber = el[Object.keys(el).find((k) => k.startsWith("__reactFiber$"))];
  while (fiber && !(fiber.memoizedProps?.value?.upsert && fiber.memoizedProps.value.data)) fiber = fiber.return;
  await fiber.memoizedProps.value.upsert(table, rows);
}"""

# 앱 글자는 px 라 브라우저 기본 글자 크기로는 커지지 않는다. 안드로이드 웹뷰의 글자 확대처럼 글자와 줄 높이를 함께 키운다.
# CSSOM 은 var() 가 든 font 와 다른 글꼴 속성을 함께 쓴 규칙의 값을 돌려주지 않아서 스타일 원문을 바꾼다
ZOOM_JS = r"""async (k) => {
  const grow = (v) => v.replace(/(\d*\.?\d+)(px|vw)/g, (_, n, u) => `${n * k}${u}`);
  for (const link of document.querySelectorAll('link[rel="stylesheet"]')) {
    const css = await (await fetch(link.href)).text();
    const style = document.createElement("style");
    style.textContent = css
      .replace(/([{;])((?:font|font-size|line-height|--t-[\w-]+-(?:size|lh))\s*:)([^;}]+)/g, (_, a, name, v) => a + name + grow(v))
      .replace(/url\((["']?)(?!data:|\/|https?:|#)/g, (_, q) => `url(${q}${link.href.slice(0, link.href.lastIndexOf("/") + 1)}`);
    link.replaceWith(style);
  }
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

    def open(self, width=390, height=844, now=NOW, path="/calendar/", zoom=1, events=(), spendings=(), settings=None, theme="dark", motion="reduce", touch=True, scale=1, app=False):
        # 안드로이드 앱인지는 user agent 로 안다 (lib/native.ts)
        ua = {"user_agent": "Mozilla/5.0 (Linux; Android 15) Chrome/130.0 Mobile OurMoneyApp/1.0"} if app else {}
        context = self.browser.new_context(**ua, viewport={"width": width, "height": height}, is_mobile=touch, has_touch=touch, locale="ko-KR", timezone_id="Asia/Seoul", reduced_motion=motion, device_scale_factor=scale)
        self.addCleanup(context.close)
        context.add_init_script(f"try{{localStorage.setItem('our-money-theme',{theme!r})}}catch(e){{}}")
        page = context.new_page()
        page.set_default_timeout(8000)
        page.clock.set_fixed_time(now)
        open_route(page, self.base + path)
        if events or spendings or settings:
            page.evaluate(SEED_JS, {"events": list(events), "spendings": list(spendings), "settings": settings})
        if zoom != 1:
            page.evaluate(ZOOM_JS, zoom)
        page.wait_for_timeout(500)
        return page

    def data(self, page):
        return page.evaluate(STORE_JS)

    def write(self, page, table, rows):
        page.evaluate(WRITE_JS, [table, rows])
        page.wait_for_timeout(400)

    def month(self, page):
        return page.locator(".bar-month-btn").get_attribute("aria-label").split(",")[0]
