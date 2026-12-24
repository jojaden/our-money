"""월간·주간 전환과 복귀 순서. 데모 정적 빌드에서 python3 scripts/test_calendar_views.py"""
import re
import unittest
from itertools import combinations

from calendar_harness import CalendarCase

EVENTS = [
    {"id": "e31", "title": "송년회", "start_date": "2025-12-31", "end_date": "2025-12-31", "start_time": "19:00", "owner": "a"},
    {"id": "wed", "title": "치과 예약", "start_date": "2025-12-17", "end_date": "2025-12-17", "start_time": "10:30", "owner": "b"},
    {"id": "trip", "title": "제주 여행", "start_date": "2025-12-19", "end_date": "2025-12-21", "owner": "joint"},
    {"id": "next", "title": "다음 주 약속", "start_date": "2025-12-22", "end_date": "2025-12-22", "owner": "a"},
]

# 보이는 네모와, 위아래로 넓힌 자리(::after)까지 더한 누를 높이
BOXES = """els => els.filter((e) => e.offsetWidth).map((e) => {
  const r = e.getBoundingClientRect();
  const grow = e.matches('.seg button, .to-now') ? -parseFloat(getComputedStyle(e, '::after').top) || 0 : 0;
  return [r.left, r.top, r.right, r.bottom, r.height + grow * 2, e.textContent || e.ariaLabel];
})"""


class CalendarViews(CalendarCase):
    def start(self, **kw):
        page = self.open(events=EVENTS, **kw)
        page.locator(".cal-grid").wait_for()
        return page

    def view(self, page, name):
        page.get_by_role("radio", name=name).click()
        page.wait_for_function("(week) => Boolean(document.querySelector('.cal-weekly')) === week", arg=name == "주간")

    def picked(self, page):
        return page.locator(".cal-grid-cell[aria-selected=true] .cal-day").get_attribute("aria-label").split(" (")[0]

    def day(self, page, n):
        return page.locator(".cal-day:not(.out)", has=page.locator(f"xpath=.//span[starts-with(@class,'n')][starts-with(normalize-space(.),'{n}')]")).first

    def settle(self, page):
        page.wait_for_timeout(700)

    def dialogs(self, page):
        return page.locator("[role=dialog][data-state=open]").count()

    def picked_label(self, page):
        return page.locator(".cal-day.picked").get_attribute("aria-label")

    def test_day_is_carried_between_views(self):
        page = self.start()
        self.day(page, 31).click()
        page.locator(".cal-panel").wait_for()
        page.get_by_role("button", name="달력 패널 닫기").click()
        self.settle(page)
        self.view(page, "주간")
        self.assertEqual(self.picked(page), "12월 31일")
        self.assertIn("송년회", page.locator(".cal-detail").inner_text())
        page.get_by_role("button", name="다음 주").click()
        self.settle(page)
        self.assertEqual(self.month(page), "2026년 1월")
        self.view(page, "월간")
        self.assertIn("1월 7일", self.picked(page))
        self.assertEqual(page.locator(".cal-day").count(), 35)

    def test_quick_add_details_cancel_and_save(self):
        page = self.start()
        self.day(page, 23).click()
        self.settle(page)
        self.assertEqual(self.dialogs(page), 0)
        for save in (False, True):
            page.locator(".fab-prompt").click()
            title = page.get_by_label("일정 제목")
            title.fill("도서관")
            page.locator(".fab-compose").get_by_role("button", name="자세히").click()
            sheet = page.get_by_role("dialog").last
            sheet.wait_for()
            self.settle(page)
            self.assertIn("도서관", sheet.locator("input, textarea").evaluate_all("els => els.map((e) => e.value)"))
            if save:
                sheet.get_by_role("button", name="저장", exact=True).click()
            else:
                page.go_back()
            self.settle(page)
            self.assertEqual(self.dialogs(page), 0)
            self.assertEqual(self.picked(page), "12월 23일")
            self.assertEqual(page.locator(".cal-item", has_text="도서관").count(), int(save))

    def test_back_returns_to_same_day_in_month(self):
        page = self.start()
        self.view(page, "주간")
        length = page.evaluate("history.length")
        for _ in range(3):
            page.get_by_role("button", name="다음 주", exact=True).click()
            page.wait_for_timeout(100)
        for _ in range(3):
            page.get_by_role("button", name="이전 주").click()
            page.wait_for_timeout(100)
        self.settle(page)
        self.assertEqual(page.evaluate("history.length"), length)
        page.locator(".cal-detail .ev-open", has_text="치과").click()
        page.get_by_role("dialog").last.wait_for()
        self.settle(page)
        page.go_back()
        self.settle(page)
        self.assertEqual(self.dialogs(page), 0)
        self.assertEqual(page.locator(".cal-weekly").count(), 1)
        page.go_back()
        page.locator(".cal-weekly").wait_for(state="detached")
        self.assertEqual(self.picked(page), "12월 17일")
        page.go_forward()
        page.locator(".cal-weekly").wait_for()

    def test_edit_updates_every_total(self):
        """지출을 고치고 지우면 주 합계·날짜 칸·그날 합계가 함께 바뀌고, 화면은 주간 그대로"""
        page = self.open(spendings=[{"id": "m", "date": "2025-12-17", "amount": 12000, "memo": "문구점"}])
        self.view(page, "주간")
        spent = lambda sel: int(re.sub(r"\D", "", re.search(r"([\d,]+)원", page.locator(sel).inner_text().replace("\n", "")).group(1)))
        cell = lambda: int(re.search(r"쓴 돈 ([\d,]+)원", self.picked_label(page)).group(1).replace(",", ""))
        week, day = spent(".cal-weekly-head"), spent(".cal-detail-head p")
        self.assertEqual(cell(), day)
        for change in (3000, -15000):
            page.locator(".cal-detail").get_by_text("문구점").click()
            sheet = page.get_by_role("dialog")
            sheet.wait_for()
            self.settle(page)
            if change > 0:
                sheet.locator("input[inputmode=numeric]").first.fill("15000")
                sheet.get_by_role("button", name="저장", exact=True).click()
            else:
                sheet.get_by_role("button", name="삭제").first.click()
                self.settle(page)
                if page.get_by_role("dialog").count():
                    page.get_by_role("dialog").last.get_by_role("button", name="삭제").last.click()
            page.get_by_role("dialog").first.wait_for(state="detached")
            self.settle(page)
            week, day = week + change, day + change
            self.assertEqual((spent(".cal-weekly-head"), spent(".cal-detail-head p"), cell()), (week, day, day))
            self.assertEqual(page.locator(".cal-weekly").count(), 1)

    def test_month_button_leaves_no_week_behind(self):
        page = self.open(events=EVENTS, path="/ledger/")
        page.locator(".tabbar a", has_text="달력").click()
        page.locator(".cal-grid").wait_for()
        self.view(page, "주간")
        # 되돌아가는 중에 또 눌러도 달력을 벗어나지 않는다
        page.get_by_role("radio", name="월간").evaluate("(el) => { el.click(); el.click(); }")
        page.locator(".cal-stage").wait_for()
        self.settle(page)
        self.assertIn("/calendar/", page.url)
        page.go_back()
        page.wait_for_url("**/ledger/")

    def test_week_survives_reload_and_same_tab_tap(self):
        page = self.start()
        self.view(page, "주간")
        page.get_by_role("button", name="다음 주").click()
        self.settle(page)
        page.reload()
        page.locator(".cal-weekly").wait_for()
        self.assertEqual(self.picked(page), "12월 24일")
        page.locator(".tabbar a", has_text="달력").click()
        self.settle(page)
        page.go_back()
        self.settle(page)
        self.assertIn("/calendar/", page.url)
        self.assertEqual(page.locator(".cal-stage").count(), 1)

    def test_later_events_stay_in_the_week(self):
        page = self.start()
        self.view(page, "주간")
        later = page.locator(".cal-later").inner_text()
        self.assertIn("제주 여행", later)
        self.assertNotIn("다음 주 약속", later)
        self.assertNotIn("치과", later)
        self.assertIn("12월 17일에 일정 추가", page.locator(".fab-btn").get_attribute("aria-label"))
        self.assertEqual(page.evaluate("document.documentElement.dataset.cal ?? ''"), "")

    def test_month_filter_does_not_touch_week(self):
        page = self.start()
        page.get_by_role("button", name="표시 항목").click()
        page.get_by_role("radio", name="일정만").click()
        page.go_back()
        self.settle(page)
        self.assertEqual(page.locator(".cal-day .amt").count(), 0)
        self.view(page, "주간")
        self.assertEqual(page.locator(".cal-day .amt").count(), 7)
        self.view(page, "월간")
        self.assertEqual(page.locator(".cal-day .amt").count(), 0)

    def test_more_sheet_edits_and_returns(self):
        page = self.start()
        page.get_by_role("button", name="모아 보기", exact=True).click()
        page.get_by_role("dialog", name="모아 보기").get_by_text("제주 여행").click()
        page.get_by_role("dialog", name="모아 보기").wait_for(state="detached")
        self.settle(page)
        self.assertEqual(self.dialogs(page), 1)
        page.go_back()
        page.get_by_role("dialog", name="모아 보기").wait_for()
        self.settle(page)
        page.get_by_text("체크에서 보기").click()
        page.wait_for_url("**/check/")
        page.go_back()
        page.locator(".cal-stage").wait_for()
        self.assertEqual(self.dialogs(page), 0)

    def test_top_bar_fits(self):
        for width, zoom in ((320, 1), (360, 1), (390, 1), (320, 1.25), (390, 1.5), (320, 1.5), (390, 2), (320, 2)):
            for now in (None, "far"):
                with self.subTest(width=width, zoom=zoom, now=now):
                    page = self.start(width=width, zoom=zoom)
                    if now:
                        for _ in range(2):
                            page.evaluate("document.querySelectorAll('.bar-step')[1].click()")
                            page.wait_for_timeout(100)
                        self.assertEqual(page.locator(".bar-month-n > :not(.out) small").inner_text(), "2026년")
                        page.get_by_role("button", name="오늘", exact=True).wait_for()
                    boxes = page.locator(".topbar :is(.bar-month-btn, .to-now, .seg button, .sq)").evaluate_all(BOXES)
                    self.assertLessEqual(max(b[2] for b in boxes), width)
                    self.assertGreaterEqual(min(b[1] for b in boxes), 0)
                    for a, b in combinations(boxes, 2):
                        self.assertFalse(a[0] < b[2] - 0.5 and b[0] < a[2] - 0.5 and a[1] < b[3] - 0.5 and b[1] < a[3] - 0.5, (a, b))
                    self.assertTrue(all(b[4] >= 44 for b in boxes), boxes)


if __name__ == "__main__":
    unittest.main()
