"""데모 정적 빌드에서 실행한다. python3 scripts/test_calendar_hints.py"""
import unittest

from playwright.sync_api import sync_playwright

from shots import open_route, serve


class CalendarAndHints(unittest.TestCase):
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

    def setUp(self):
        self.page = self.browser.new_page(viewport={"width": 360, "height": 740}, is_mobile=True, reduced_motion="reduce")
        self.addCleanup(self.page.close)
        self.page.clock.set_fixed_time("2026-12-11T10:00:00+09:00")

    def test_amounts_fit(self):
        p = self.page
        open_route(p, self.base + "/calendar/")
        p.locator(".cal-day .amt.in + .amt").first.wait_for()
        for width, height, scale in [(320, 568, 1), (360, 568, 1), (320, 640, 2), (375, 667, 2)]:
            with self.subTest(width=width, height=height, scale=scale):
                p.set_viewport_size({"width": width, "height": height})
                p.add_style_tag(content=f".cal-day .amt {{font-size:{10.5 * scale}px}} .sum-chip {{font-size:{13.5 * scale}px}}")
                p.locator(".cal-summary").wait_for()
                self.assertTrue(p.locator(".cal-day .amt").evaluate_all("""items => items.every(el =>
                    el.getBoundingClientRect().bottom <= el.closest('.cal-day').getBoundingClientRect().bottom)"""))

    def test_summary_focus_after_resize(self):
        p = self.page
        open_route(p, self.base + "/calendar/")
        for width, index in [(740, 0), (360, 1)]:
            button = p.locator('.sum-chip[aria-haspopup="dialog"]').nth(index)
            button.click()
            p.locator(".zoom-panel").wait_for()
            p.set_viewport_size({"width": width, "height": 740})
            p.keyboard.press("Escape")
            p.locator(".zoom-panel").wait_for(state="detached")
            self.assertTrue(button.evaluate("el => el === document.activeElement"))

    def test_arrange_before_hint_returns(self):
        p = self.page
        open_route(p, self.base + "/")
        hint = p.get_by_text("카드를 꾹 누르면 순서를 옮길 수 있어요")
        hint.wait_for()
        p.locator(".fab-btn").click()
        hint.wait_for(state="hidden")
        p.keyboard.press("Escape")
        p.locator("[data-card]").first.hover(position={"x": 40, "y": 12})
        p.mouse.down()
        p.locator(".arrange-bar").wait_for(timeout=1100)
        p.mouse.up()
        p.keyboard.press("Escape")
        p.wait_for_timeout(1500)
        self.assertFalse(hint.is_visible())
        self.assertEqual(p.evaluate("localStorage.getItem('our-money-hint:arrange')"), "1")


if __name__ == "__main__":
    unittest.main()
