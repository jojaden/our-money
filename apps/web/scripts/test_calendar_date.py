"""달력의 날짜 — 가계부 월과 따로, 달을 넘겨도 하나의 고른 날. 데모 정적 빌드에서 python3 scripts/test_calendar_date.py"""
import unittest

from calendar_harness import CalendarCase

AFTER_START = "2025-12-26T10:00:00+09:00"
# 지출 불러오기를 붙잡아 둔다: 화면이 쓰는 저장소를 찾아 응답을 바꾼다
HOLD_JS = """() => {
  const el = document.querySelector("main.canvas");
  let fiber = el[Object.keys(el).find((k) => k.startsWith("__reactFiber$"))];
  for (; fiber; fiber = fiber.return)
    for (let hook = fiber.memoizedState; hook && typeof hook === "object" && "next" in hook; hook = hook.next)
      for (const v of [hook.memoizedState].flat()) if (v?.loadSpendings) {
        v.loadSpendings = async (from, until) => {
          while (!window.__answer) await new Promise((r) => setTimeout(r, 20));
          if (window.__answer === "fail") throw new Error("끊김");
          return [window.__row].filter((x) => x.date >= from && x.date < until);
        };
        return true;
      }
  return false;
}"""


class CalendarDate(CalendarCase):
    def picked(self, page):
        return page.locator(".cal-grid-cell[aria-selected=true] .cal-day").get_attribute("aria-label")

    def tab(self, page, name):
        page.locator(".rail a", has_text=name).click()
        page.wait_for_timeout(400)

    def step(self, page, n):
        for _ in range(abs(n)):
            page.locator(".bar-step").nth(1 if n > 0 else 0).click()
            page.wait_for_timeout(100)

    def wide(self, **kw):
        return self.open(1280, 800, touch=False, **kw)

    def test_today_stays_in_its_calendar_month(self):
        page = self.wide(now=AFTER_START, path="/check/", settings={"cycle_start": 25})
        self.assertEqual(self.month(page), "2026년 1월")
        self.tab(page, "달력")
        self.assertEqual(self.month(page), "12월")
        self.assertIn("12월 26일", self.picked(page))
        self.step(page, 2)
        self.assertEqual(self.month(page), "2026년 2월")
        for tab in ("가계부", "홈"):
            self.tab(page, tab)
            self.assertEqual(self.month(page), "2026년 1월")
        self.tab(page, "달력")
        self.assertIn("2월 26일", self.picked(page))

    def test_budget_month_moves_calendar_only_one_way(self):
        page = self.wide(path="/ledger/")
        self.step(page, -1)
        self.tab(page, "달력")
        self.assertEqual(self.month(page), "11월")
        self.step(page, -1)
        self.tab(page, "가계부")
        self.assertEqual(self.month(page), "11월")
        page.locator(".to-now").click()
        page.wait_for_timeout(200)
        self.tab(page, "달력")
        self.assertIn("12월 17일", self.picked(page))

    def test_day_is_kept_or_clamped(self):
        page = self.wide(now="2026-01-17T10:00:00+09:00")
        page.locator(".cal-day:not(.out)").nth(30).click()
        page.keyboard.press("Escape")
        self.step(page, 1)
        self.assertIn("2월 28일", self.picked(page))
        self.step(page, 1)
        self.assertIn("3월 28일", self.picked(page))
        page.locator(".to-now").click()
        page.wait_for_timeout(200)
        self.assertIn("1월 17일", self.picked(page))

    def test_other_month_cell_and_budget_note(self):
        events = [{"id": "ny", "title": "해맞이", "start_date": "2026-01-02"}, {"id": "xm", "title": "저녁", "start_date": "2025-12-25"}]
        page = self.wide(settings={"cycle_start": 25}, events=events)
        page.locator(".cal-day.out", has_text="해맞이").click()
        panel = page.locator(".cal-panel")
        panel.wait_for()
        self.assertIn("1월 2일", panel.inner_text())
        self.assertNotIn("가계부", panel.locator(".cal-rel").inner_text())
        page.keyboard.press("Escape")
        panel.wait_for(state="detached")
        self.assertEqual(self.month(page), "2026년 1월")
        self.step(page, -1)
        page.locator(".cal-day:not(.out)").nth(24).click()
        panel.wait_for()
        self.assertIn("1월 가계부", panel.locator(".cal-rel").inner_text())
        self.assertEqual(self.month(page), "12월")

    def test_day_link(self):
        for path, day, opened in (("/calendar/?day=2025-11-21", "11월 21일", 1), ("/calendar/?day=2025-13-41", "12월 17일", 0)):
            with self.subTest(path=path):
                page = self.wide(path=path)
                self.assertIn(day, self.picked(page) if not opened else page.locator(".cal-panel").inner_text())
                self.assertEqual(page.locator(".cal-panel").count(), opened)

    def test_same_day_total_on_every_screen(self):
        rows = [{"id": f"s{i}", "date": "2025-12-17", "amount": a, "memo": "검산", "owner": o} for i, (a, o) in enumerate(((32600, "joint"), (4800, "b")))]
        home = self.wide(path="/", spendings=rows).locator(".week-day[aria-pressed=true]").get_attribute("aria-label")
        page = self.wide(spendings=rows)
        cell = self.picked(page)
        amount = home.split()[-1]
        self.assertIn(f"쓴 돈 {amount}", cell)
        page.locator(".cal-day.picked").click()
        self.assertIn(amount, page.locator(".cal-panel").inner_text().replace("\n", ""))

    def test_reload_keeps_day(self):
        page = self.wide()
        page.locator(".cal-day:not(.out)").nth(27).click()
        page.wait_for_timeout(300)
        page.reload()
        page.locator(".cal-grid").wait_for()
        page.wait_for_timeout(300)
        self.assertIn("12월 28일", self.picked(page))

    def test_unloaded_spending_is_not_zero(self):
        page = self.wide(now="2025-01-17T10:00:00+09:00")
        row = {"date": "2023-10-05", "amount": 43000, "memo": "옛 장보기", "id": "old", "owner": "joint", "paid_by": "a", "pay_kind": "account", "installment_months": 1, "created_at": "2023-10-05T00:00:00Z", "category": None}
        page.evaluate("(row) => { window.__row = row; }", row)
        self.assertTrue(page.evaluate(HOLD_JS))
        self.step(page, -15)
        self.assertEqual(self.month(page), "2023년 10월")
        summary = page.locator(".cal-sums")
        self.assertIn("불러오는 중", summary.inner_text())
        page.evaluate("window.__answer = 'fail'")
        summary.get_by_text("다시 불러오기").wait_for()
        page.locator(".cal-day:not(.out)").nth(4).click()
        page.evaluate("window.__answer = 'ok'")
        page.locator(".cal-panel").get_by_text("쓴 돈 다시 불러오기").click()
        page.locator(".cal-panel").get_by_text("옛 장보기").wait_for()
        self.assertIn("43,000", summary.inner_text())


if __name__ == "__main__":
    unittest.main()
