"""코드 리뷰에서 찾은 달력 회귀. 데모 정적 빌드에서 python3 scripts/test_calendar_review.py"""
import unittest

from calendar_harness import CalendarCase, Touch

STAGE = ".cal-stage:not(.cal-ghost)"


class CalendarReview(CalendarCase):
    def month(self, page):
        return page.locator(".bar-month-n").inner_text().replace("\n", " ").strip()

    def picked(self, page):
        return page.locator(".cal-day.picked").last.get_attribute("aria-label").split(" (")[0]

    def step(self, page, n):
        """달력의 달을 n 만큼 (넓은 화면의 화살표)"""
        for _ in range(abs(n)):
            page.get_by_role("button", name="다음 달" if n > 0 else "이전 달").click()
            page.wait_for_timeout(120)

    def week(self, page):
        page.get_by_role("radio", name="주간").click()
        page.locator(".cal-weekly").wait_for()
        page.wait_for_timeout(500)

    def test_stale_more_count_is_cleared(self):
        events = [{"id": f"e{i}", "title": f"일정 {i}", "start_date": "2025-12-17"} for i in range(6)]
        page = self.open(events=events)
        over = page.locator(".cal-grid-cell[aria-selected=true] .cal-over")
        self.assertTrue(over.is_visible())
        page.get_by_role("button", name="표시 항목").click()
        page.get_by_role("radio", name="체크만").click()
        page.keyboard.press("Escape")
        page.wait_for_timeout(500)
        self.assertFalse(over.is_visible())

    def test_check_opens_the_items_month(self):
        """다음 달의 나갈 돈을 누르면 그 달의 체크가 열리고, 돌아오면 가계부 월은 그대로"""
        for where in ("side", "hold", "panel"):
            with self.subTest(where=where):
                page = self.open(1280, 800, touch=False)
                self.step(page, 1)
                if where == "panel":
                    page.set_viewport_size({"width": 390, "height": 844})
                    page.wait_for_timeout(300)
                page.locator(".cal-day:not(.out)", has=page.locator(".cal-pay, .cal-due")).first.click()
                row = page.locator(".cal-panel .cal-mark" if where == "panel" else ".cal-side .cal-mark").first
                if where != "hold":
                    row.locator("a").first.click()
                else:
                    row.click(button="right")
                    page.get_by_role("menuitem", name="체크에서 보기").click()
                page.wait_for_url("**/check/")
                page.wait_for_timeout(400)
                self.assertIn("1월", self.month(page))
                page.go_back()
                page.locator(".cal-grid").wait_for()
                page.wait_for_timeout(300)
                page.goto(self.base + "/ledger/")
                page.locator(".page-head").first.wait_for()
                self.assertEqual(self.month(page), "12월")

    def test_day_link_applies_once(self):
        page = self.open(1280, 800, touch=False, path="/calendar/?day=2025-12-20")
        self.assertEqual(self.picked(page), "12월 20일")
        self.assertTrue(page.evaluate("history.state.__NA === true"))
        self.step(page, 1)
        page.locator(".rail a", has_text="체크").click()
        page.wait_for_url("**/check/")
        page.go_back()
        page.locator(".cal-grid").wait_for()
        page.wait_for_timeout(300)
        self.assertEqual(self.month(page).split(" ")[-1], "1월")

    def test_day_link_applies_once_on_phone(self):
        """창을 닫고 다른 날을 고른 뒤 다른 탭에 다녀와도 창이 다시 열리거나 날짜가 되돌아가지 않는다"""
        for week in (False, True):
            with self.subTest(week=week):
                page = self.open(path="/calendar/?day=2025-12-20")
                page.locator(".cal-panel").wait_for()
                page.wait_for_timeout(400)
                page.keyboard.press("Escape")
                page.locator(".cal-panel").wait_for(state="detached")
                page.wait_for_timeout(300)
                if week:
                    self.week(page)
                page.locator(".cal-day[aria-label^='12월 18일']").click()
                page.wait_for_timeout(400)
                if not week:
                    page.locator(".nav-peek").click()
                    page.wait_for_timeout(400)
                page.locator(".tabbar a", has_text="체크").click()
                page.wait_for_url("**/check/")
                page.wait_for_timeout(400)
                page.go_back()
                page.locator(".cal-grid").wait_for()
                page.wait_for_timeout(600)
                self.assertEqual(page.locator(".cal-panel").count(), 0)
                self.assertEqual(self.picked(page), "12월 18일")
                self.assertEqual(page.locator(".cal-weekly").count(), int(week))

    def test_same_bell_day_opens_again(self):
        page = self.open(events=[{"id": "soon", "title": "치과 예약", "start_date": "2025-12-19", "remind_days": 7}])
        for _ in range(2):
            self.week(page)
            page.locator(".bell:visible").click()
            page.get_by_role("dialog").get_by_text("치과 예약").first.click()
            page.locator(".cal-panel").wait_for()
            page.wait_for_timeout(500)
            self.assertEqual(self.picked(page), "12월 19일")
            self.assertEqual(page.locator("[role=radio][aria-checked=true]", has_text="월간").count(), 1)
            page.keyboard.press("Escape")
            page.locator(".cal-panel").wait_for(state="detached")
            page.wait_for_timeout(300)
            page.locator(".cal-day[aria-label^='12월 5일']").click()
            page.wait_for_timeout(400)
            page.keyboard.press("Escape")
            page.wait_for_timeout(500)

    def test_same_tab_from_week_goes_to_month(self):
        page = self.open(1280, 800, touch=False)
        self.week(page)
        page.locator(".rail a", has_text="달력").click()
        page.locator(STAGE).wait_for(timeout=3000)
        self.week(page)
        page.get_by_role("radio", name="월간").click()
        page.locator(STAGE).wait_for(timeout=3000)

    def test_more_sheet_covers_today_after_start_day(self):
        page = self.open(now="2025-12-26T10:00:00+09:00", settings={"cycle_start": 25})
        page.get_by_role("button", name="모아 보기").click()
        page.get_by_role("dialog").get_by_text("12/25 – 1/24").wait_for(timeout=3000)

    def test_fast_week_steps_add_up(self):
        page = self.open(motion="no-preference")
        self.week(page)
        page.get_by_role("button", name="다음 주").evaluate("(el) => { el.click(); setTimeout(() => el.click(), 60); }")
        page.wait_for_timeout(900)
        self.assertEqual(self.picked(page), "12월 31일")

    def test_tap_during_month_change_leaves_no_drag(self):
        page = self.open(motion="no-preference")
        touch = Touch(page)
        grid = page.locator(".cal-grid").bounding_box()
        y = grid["y"] + grid["height"] / 2
        page.evaluate("""() => addEventListener("pointerup", () => setTimeout(() => document.querySelector(".cal-day[aria-label^='12월 5일']").click(), 40), { once: true })""")
        touch.drag((300, y), (-140, 0))
        page.wait_for_timeout(500)
        style = page.locator(".cal-grid").evaluate("(el) => [el.style.transform, el.style.opacity].join('')")
        self.assertIn(style.replace("translateX(0)", "").replace("translateX(0px)", ""), ("", "1"))

    def test_pull_works_with_sticky_toast(self):
        page = self.open()
        page.evaluate("""() => { const t = document.createElement("div"); t.className = "toast sticky"; t.style.position = "fixed"; document.body.append(t); }""")
        page.wait_for_timeout(300)
        self.assertLessEqual(page.evaluate("document.documentElement.scrollHeight - innerHeight"), 1)
        box = page.locator(".cal-day[aria-label^='12월 24일']").bounding_box()
        Touch(page).drag((box["x"] + 20, box["y"] + 20), (0, -200))
        self.assertEqual(page.locator(".cal-weekly").count(), 1)

    def test_paused_pull_is_not_a_fling(self):
        page = self.open()
        box = page.locator(".cal-day[aria-label^='12월 24일']").bounding_box()
        x, y = box["x"] + 20, box["y"] + 20
        touch = Touch(page)
        touch.send("touchStart", (x, y))
        for d in (15, 30, 45):
            touch.send("touchMove", (x, y - d))
        page.wait_for_timeout(400)
        touch.send("touchEnd")
        page.wait_for_timeout(500)
        self.assertEqual(page.locator(".cal-weekly").count(), 0)


if __name__ == "__main__":
    unittest.main()
