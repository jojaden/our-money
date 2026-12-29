"""앱을 켜 둔 채 날이 바뀌었을 때 — 지출이 어제로 적히지 않고, 적던 것은 그대로다."""
import unittest

from calendar_harness import CalendarCase

NIGHT = "2025-12-31T23:50:00+09:00"
MORNING = "2026-01-01T09:00:00+09:00"
RECORD = "button[aria-label='지출 기록']"


class DayChange(CalendarCase):
    def screen(self):
        return self.open(path="/ledger/", now=NIGHT)

    def wake(self, page):
        page.clock.set_fixed_time(MORNING)
        page.evaluate("window.dispatchEvent(new Event('ourmoney-resume'))")
        page.wait_for_timeout(800)

    def record(self, page):
        page.locator(RECORD).filter(visible=True).first.click()
        page.locator(".preset").first.wait_for()

    def save(self, page):
        before = {s["id"] for s in self.data(page)["spendings"]}
        page.locator(".preset").first.click()
        page.get_by_role("button", name="기록하기").click()
        page.wait_for_timeout(600)
        [row] = [s for s in self.data(page)["spendings"] if s["id"] not in before]
        return row

    def test_new_spending_is_today(self):
        page = self.screen()
        self.wake(page)
        self.record(page)
        self.assertEqual(self.save(page)["date"], "2026-01-01")

    def test_month_starts_once(self):
        page = self.screen()
        self.wake(page)
        self.assertEqual([m["id"] for m in self.data(page)["months"] if m["id"] >= "2026-01"], ["2026-01"])
        self.assertIn("1월", page.locator("main.canvas").inner_text())

    def test_open_sheet_keeps_what_was_typed(self):
        page = self.screen()
        self.record(page)
        page.locator("#sp-amount").fill("12000")
        page.locator("#sp-memo").fill("야식")
        self.wake(page)
        self.assertEqual(page.locator("#sp-memo").input_value(), "야식")
        self.assertEqual(page.locator("#sp-amount").input_value().replace(",", ""), "12000")


if __name__ == "__main__":
    unittest.main()
