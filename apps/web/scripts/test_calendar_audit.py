"""통합 검토에서 찾은 달력 회귀. 데모 정적 빌드에서 python3 scripts/test_calendar_audit.py"""
import unittest

from calendar_harness import CalendarCase, Touch

STAGE = ".cal-stage:not(.cal-ghost)"


class CalendarAudit(CalendarCase):
    def week(self, page):
        page.get_by_role("radio", name="주간").click()
        page.locator(".cal-weekly").wait_for()
        page.wait_for_timeout(500)

    def to_month(self, page):
        page.get_by_role("radio", name="월간").click()
        page.locator(STAGE).wait_for(timeout=3000)

    def widget(self, page):
        page.evaluate("window.dispatchEvent(new CustomEvent('ourmoney-open', { detail: 'calendar' }))")
        page.wait_for_timeout(700)

    def test_widget_keeps_the_open_sheet_and_history(self):
        """시트가 열린 채 위젯으로 돌아와도 뒤로 가기 기록이 남아, 시트가 닫히고 월간·주간이 계속 바뀐다"""
        for week in (True, False):
            with self.subTest(week=week):
                page = self.open(app=True)
                if week:
                    self.week(page)
                page.locator(".bar-month-btn").click()
                page.get_by_role("dialog").wait_for()
                page.wait_for_timeout(500)
                before = page.evaluate("history.state.layers.length")
                self.widget(page)
                state = page.evaluate("({ week: !!history.state.calWeek, sheet: !!history.state.sheet, layers: (history.state.layers || []).length })")
                self.assertEqual(state, {"week": week, "sheet": True, "layers": before})
                page.go_back()
                page.get_by_role("dialog").wait_for(state="detached")
                page.wait_for_timeout(300)
                if not week:
                    self.week(page)
                self.to_month(page)

    def test_widget_from_week_opens_month(self):
        page = self.open(app=True)
        self.week(page)
        self.widget(page)
        page.locator(STAGE).wait_for(timeout=3000)
        self.week(page)
        self.to_month(page)

    def test_check_opens_its_month_in_calendar(self):
        """종의 1월 월급날 → 1월 체크 → 달력에서 보기는 1월. 돌아오면 1월 체크 그대로"""
        page = self.open(path="/", now="2025-12-23T10:00:00+09:00", settings={"payday_a": 25, "payday_next_a": True})
        page.locator(".bell:visible").click()
        page.get_by_role("dialog").get_by_text("현빈 월급날").click()
        page.wait_for_url("**/check/")
        page.get_by_role("button", name="12월 플랜 가져오기").click()
        page.wait_for_timeout(500)
        self.assertIn("1월", page.locator(".bar-month-n").inner_text())
        page.get_by_role("link", name="달력에서 보기").click()
        page.locator(STAGE).wait_for()
        page.wait_for_timeout(500)
        self.assertIn("1월", page.locator(".bar-month-n").inner_text())
        page.go_back()
        page.wait_for_url("**/check/")
        page.wait_for_timeout(500)
        self.assertIn("1월", page.locator(".bar-month-n").inner_text())

    def test_check_keeps_a_day_of_the_same_period(self):
        """그 가계부 달의 날을 이미 골라 두었으면 그날 그대로. 시작일 25일의 1월 가계부에는 12월 26일이 들어 있다"""
        page = self.open(now="2025-12-26T10:00:00+09:00", settings={"cycle_start": 25})
        for day in ("12월 26일", "12월 28일"):
            if day == "12월 28일":
                page.locator(f".cal-day[aria-label^='{day}']").click()
                page.wait_for_timeout(300)
            page.locator(".nav-peek").click()
            page.wait_for_timeout(400)
            page.locator(".tabbar a", has_text="체크").click()
            page.wait_for_url("**/check/")
            page.get_by_role("link", name="달력에서 보기").click()
            page.locator(STAGE).wait_for()
            page.wait_for_timeout(500)
            self.assertTrue(page.locator(".cal-day.picked").last.get_attribute("aria-label").startswith(day))

    def test_swipe_on_other_tabs_changes_their_month(self):
        """주간 보기에서 다른 탭으로 가도 그 화면의 밀기는 달을 넘긴다"""
        page = self.open()
        self.week(page)
        page.locator(".tabbar a", has_text="체크").click()
        page.wait_for_url("**/check/")
        page.wait_for_timeout(700)
        before = page.locator(".bar-month-n").inner_text()
        Touch(page).drag((330, 420), (-200, 6))
        self.assertNotEqual(page.locator(".bar-month-n").inner_text(), before)

    def test_page_scroll_is_not_tied_to_the_main_thread(self):
        """preventDefault 할 수 있는 touchmove 는 띠·격자를 끄는 동안에만 붙는다 — 늘 있으면 모든 스크롤이 메인 스레드를 기다린다"""
        page = self.open()
        cdp = page.context.new_cdp_session(page)

        def blocking():
            node = cdp.send("Runtime.evaluate", {"expression": "document.querySelector('.cal-view')"})["result"]["objectId"]
            found = cdp.send("DOMDebugger.getEventListeners", {"objectId": node})["listeners"]
            return [x["type"] for x in found if x["type"] in ("touchmove", "touchstart") and not x["passive"]]

        self.assertEqual(blocking(), [], "월간")
        self.week(page)
        self.assertEqual(blocking(), [], "주간")
        box = page.locator(".cal-day.picked").last.bounding_box()
        at = (box["x"] + 20, box["y"] + 20)
        touch = Touch(page)
        for name, by, end in (("조금 당김", (0, 30), "touchEnd"), ("옆으로", (-150, 5), "touchEnd"), ("위로", (0, -60), "touchEnd"), ("끊김", (0, 120), "touchCancel"), ("누르기만", (0, 0), "touchEnd")):
            touch.drag(at, by, end=end)
            self.assertEqual(blocking(), [], name)

    def test_lost_back_does_not_lock_the_views(self):
        """뒤로 가기가 아무 일도 하지 않아도 잠시 뒤 다시 누르면 월간으로 간다"""
        page = self.open()
        self.week(page)
        page.evaluate("() => { window.__back = history.back; history.back = () => {} }")
        page.get_by_role("radio", name="월간").click()
        page.wait_for_timeout(1300)
        page.evaluate("() => { history.back = window.__back }")
        self.to_month(page)


if __name__ == "__main__":
    unittest.main()
