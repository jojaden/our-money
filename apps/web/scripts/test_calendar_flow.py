"""달력의 버튼 길 — 요약·표시 항목·모아 보기·기간. 데모 정적 빌드에서 python3 scripts/test_calendar_flow.py"""
import unittest

from calendar_harness import CalendarCase

BIG = [{"id": "big", "date": "2025-12-31", "amount": 123456789, "memo": "이사 잔금"}]


class CalendarFlow(CalendarCase):
    def focused(self, page):
        return page.evaluate("document.activeElement.textContent.trim() || document.activeElement.getAttribute('aria-label')")

    def test_summary_opens_list_then_edit_and_returns_focus(self):
        page = self.open(touch=False)
        events = page.locator(".cal-sum", has_text="일정")
        events.focus()
        page.keyboard.press("Enter")
        page.locator(".zoom-panel .ev-open").first.click()
        page.get_by_role("dialog").last.locator("input").first.wait_for()
        page.go_back()
        page.wait_for_timeout(700)
        self.assertEqual(page.locator(".zoom-panel").count(), 1)
        page.go_back()
        page.locator(".zoom-panel").wait_for(state="detached")
        self.assertIn("일정", self.focused(page))

    def test_layer_is_chosen_directly_and_kept(self):
        page = self.open()
        page.get_by_role("button", name="표시 항목").click()
        page.get_by_role("radio", name="일정만").click()
        page.go_back()
        page.wait_for_timeout(500)
        self.assertEqual(page.evaluate("localStorage.getItem('our-money-cal-layer')"), "event")
        page.reload()
        page.get_by_role("button", name="표시 항목, 일정만").wait_for()

    def test_summary_fits_long_amount(self):
        for width in (320, 360, 390):
            for zoom in (1, 1.5, 2):
                with self.subTest(width=width, zoom=zoom):
                    page = self.open(width=width, zoom=zoom, spendings=BIG)
                    self.assertIn("원", page.locator(".cal-sum", has_text="쓴 돈").inner_text())
                    self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"), width)
                    self.assertTrue(page.locator(".cal-sum").evaluate_all("els => els.every((e) => e.scrollWidth <= e.clientWidth && e.getBoundingClientRect().right <= innerWidth)"))

    def test_more_and_range_return(self):
        page = self.open()
        page.get_by_role("button", name="모아 보기", exact=True).click()
        page.get_by_role("dialog", name="모아 보기").get_by_role("radio", name="D-day").click()
        page.locator(".cal-ddays").wait_for()
        page.go_back()
        page.get_by_role("dialog", name="모아 보기").wait_for(state="detached")
        self.assertIn("모아 보기", self.focused(page))
        page.locator(".bar-month-btn").click()
        page.get_by_role("radio", name="기간").click()
        page.locator(".center-foot button").click()
        page.wait_for_url("**/calendar/?from=*")
        page.go_back()
        page.locator(".cal-grid").wait_for()
        self.assertEqual(self.month(page), "12월")


if __name__ == "__main__":
    unittest.main()
