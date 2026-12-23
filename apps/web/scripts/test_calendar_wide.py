"""넓은 화면의 두 칸과 키보드. 데모 정적 빌드에서 python3 scripts/test_calendar_wide.py"""
import unittest

from calendar_harness import CalendarCase

EVENTS = [{"id": "wed", "title": "치과 예약", "start_date": "2025-12-17", "end_date": "2025-12-17", "start_time": "10:30", "owner": "b"}]


class CalendarWide(CalendarCase):
    def wide(self, width=1280, height=800, **kw):
        page = self.open(width, height, touch=False, events=EVENTS, **kw)
        page.locator(".cal-side").wait_for()
        return page

    def active(self, page):
        return page.evaluate("(document.activeElement.getAttribute('aria-label') || document.activeElement.textContent).trim().split(' (')[0]")

    def adds(self, page):
        return page.locator("button:visible", has_text="일정 추가").count()

    def test_columns_fit_and_left_stays(self):
        for width, height in ((1024, 768), (1280, 800), (1440, 900)):
            for view in ("월간", "주간"):
                with self.subTest(width=width, view=view):
                    page = self.wide(width, height)
                    page.get_by_role("radio", name=view).click()
                    page.wait_for_timeout(200)
                    self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"), width)
                    self.assertFalse(page.locator(".topbar").evaluate("el => el.classList.contains('glass')"))
                    left = page.locator(".cal-grid").bounding_box()
                    side = page.locator(".cal-side").bounding_box()
                    self.assertLess(left["x"] + left["width"], side["x"])
                    for day in ("10", "18", "17"):
                        if page.locator(".cal-day:not(.out) .n", has_text=day).count():
                            page.locator(".cal-day:not(.out) .n", has_text=day).first.click()
                            page.wait_for_timeout(100)
                            self.assertEqual(page.locator(".cal-grid").bounding_box(), left)
                            self.assertEqual(page.locator("[role=dialog]").count(), 0)
                            self.assertEqual(self.adds(page), 1)

    def test_keyboard_selects_and_adds_on_empty_day(self):
        page = self.wide()
        page.locator(".cal-day.picked").focus()
        page.keyboard.press("ArrowRight")
        self.assertEqual(self.active(page), "12월 18일")
        self.assertIn("12월 17일", page.locator(".cal-side h2").inner_text())
        page.keyboard.press("Enter")
        self.assertIn("12월 18일", page.locator(".cal-side h2").inner_text())
        self.assertEqual(self.active(page), "12월 18일")
        page.keyboard.press("Tab")
        self.assertEqual(self.active(page), "12월 18일에 일정 추가")
        page.keyboard.press("Enter")
        sheet = page.get_by_role("dialog")
        sheet.wait_for()
        page.wait_for_timeout(500)
        page.keyboard.press("Escape")
        sheet.wait_for(state="detached")
        self.assertEqual(self.active(page), "12월 18일에 일정 추가")
        self.assertIn("/calendar/", page.url)

    def test_edit_returns_focus_to_row(self):
        page = self.wide()
        row = page.locator(".cal-side .ev-open")
        row.focus()
        page.keyboard.press("Enter")
        page.get_by_role("dialog").wait_for()
        page.wait_for_timeout(500)
        page.keyboard.press("Escape")
        page.get_by_role("dialog").wait_for(state="detached")
        self.assertIn("치과 예약", self.active(page))

    def test_resize_keeps_day_filter_and_draft(self):
        page = self.wide(1024, 800)
        page.get_by_role("button", name="표시 항목").click()
        page.get_by_role("radio", name="일정만").click()
        page.keyboard.press("Escape")
        page.wait_for_timeout(500)
        page.locator(".cal-day:not(.out) .n", has_text="18").click()
        page.locator(".cal-side .cal-add").click()
        title = page.get_by_role("dialog").locator("input, textarea").first
        title.fill("도서관")
        for width in (1023, 1024, 1023):
            page.set_viewport_size({"width": width, "height": 800})
            page.wait_for_timeout(300)
            self.assertEqual(title.input_value(), "도서관")
            self.assertEqual(page.get_by_role("dialog").count(), 1)
        page.keyboard.press("Escape")
        page.wait_for_timeout(600)
        self.assertEqual(page.get_by_role("dialog").count(), 0)
        self.assertEqual(page.locator(".cal-side").count(), 0)
        self.assertIn("12월 18일", page.locator(".cal-day.picked").get_attribute("aria-label"))
        page.get_by_role("button", name="표시 항목, 일정만").wait_for()
        page.set_viewport_size({"width": 600, "height": 800})
        self.assertEqual(page.locator(".cal-side").count(), 0)

    def test_open_day_panel_moves_to_side(self):
        page = self.open(1023, 800, touch=False, events=EVENTS)
        page.locator(".cal-day.picked").click()
        page.locator(".cal-panel").wait_for()
        page.set_viewport_size({"width": 1024, "height": 800})
        page.locator(".cal-panel").wait_for(state="detached")
        self.assertIn("치과 예약", page.locator(".cal-side").inner_text())
        page.wait_for_timeout(300)
        self.assertIn("/calendar/", page.url)

    def test_range_view_keeps_its_button(self):
        page = self.open(1280, 800, touch=False, path="/ledger/")
        self.assertTrue(page.locator(".head-action").is_visible())


if __name__ == "__main__":
    unittest.main()
