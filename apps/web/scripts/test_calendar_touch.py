"""달력을 실제 터치로 밀고 끈다. 데모 정적 빌드에서 python3 scripts/test_calendar_touch.py"""
import unittest

from calendar_harness import CalendarCase, Touch

# 격자가 화면보다 길어 안에서 굴러가는 조건: 짧은 화면의 6주 달
TALL = {"width": 360, "height": 480, "now": "2025-11-17T10:00:00+09:00"}


def cell(page, index=17):
    """날짜 칸 가운데의 화면 좌표 — 실제로 그 칸이 맨 위에 있는지 확인한다"""
    box = page.locator(".cal-day").nth(index).bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    assert page.evaluate("([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest('.cal-day'))", [x, y])
    return x, y


class CalendarTouch(CalendarCase):
    def test_swipe_changes_month(self):
        """날짜 칸 위에서 천천히 밀어도 달이 넘어간다 — 브라우저가 가로 밀기를 가져가면 pointercancel 이 온다"""
        for size in ({}, {"width": 360, "height": 640}, TALL):
            for menu in ("focus", "peek"):
                with self.subTest(size=size, menu=menu):
                    page = self.open(**size)
                    if menu == "peek":
                        page.locator(".nav-peek").click()
                        page.wait_for_timeout(300)
                    before = self.month(page)
                    x, y = cell(page, 10)
                    seen = Touch(page).drag((330, y), (-180, 12))
                    self.assertNotIn("pointercancel", seen)
                    self.assertNotEqual(self.month(page), before)

    def test_swipe_moves_once_each_way(self):
        page = self.open()
        touch = Touch(page)
        _, y = cell(page)
        touch.drag((330, y), (-180, 0))
        self.assertEqual(self.month(page), "2026년 1월")
        touch.drag((60, y), (180, 0))
        self.assertEqual(self.month(page), "12월")
        touch.drag((330, y), (-50, 0))
        self.assertEqual(self.month(page), "12월")

    def test_tall_grid_scrolls(self):
        page = self.open(**TALL)
        grid = page.locator(".cal-grid")
        room = grid.evaluate("el => el.scrollHeight - el.clientHeight")
        self.assertGreater(room, 40)
        _, y = cell(page, 10)
        Touch(page).drag((180, y), (0, -min(room, y - 80)))
        self.assertGreater(grid.evaluate("el => el.scrollTop"), 10)
        self.assertEqual(self.month(page), "11월")

    def test_new_month_opens_at_the_top(self):
        """굴려 본 달에서 넘기면 새 달은 첫 주부터 보인다"""
        page = self.open(**TALL)
        grid = page.locator(".cal-grid")
        grid.evaluate("el => { el.scrollTop = el.scrollHeight }")
        Touch(page).drag((330, cell(page, 24)[1]), (-180, 0))
        page.wait_for_timeout(600)
        self.assertEqual(self.month(page), "12월")
        self.assertGreater(grid.evaluate("el => el.scrollHeight - el.clientHeight"), 0)
        self.assertEqual(grid.evaluate("el => el.scrollTop"), 0)

    def test_tall_grid_diagonals_do_one_thing(self):
        """긴 격자에서 비스듬히 밀어도 달 넘기기와 굴리기가 함께 일어나지 않는다"""
        for by in ((-180, -40), (-150, -100), (-120, -120), (-90, -140), (-30, -150)):
            with self.subTest(by=by):
                page = self.open(**TALL)
                grid = page.locator(".cal-grid")
                grid.evaluate("el => { window.__top = 0; el.addEventListener('scroll', () => { window.__top = Math.max(window.__top, el.scrollTop) }) }")
                Touch(page).drag((330, cell(page, 24)[1]), by)
                page.wait_for_timeout(600)
                self.assertFalse(self.month(page) != "11월" and page.evaluate("window.__top") > 1)

    def test_cancelled_drag_stays(self):
        """전화가 오거나 두 번째 손가락이 닿아 끊긴 끌기는 넘기지 않는다"""
        page = self.open()
        _, y = cell(page)
        Touch(page).drag((330, y), (-180, 0), end="touchCancel")
        self.assertEqual(self.month(page), "12월")

    def views(self, page):
        return page.locator(".cal-weekly").count(), page.locator(".cal-stage:not(.cal-ghost)").count()

    def to_week(self, page):
        page.get_by_role("radio", name="주간").click()
        page.locator(".cal-weekly").wait_for()
        page.wait_for_timeout(500)

    def strip(self, page):
        box = page.locator(".strip .cal-day.picked").bounding_box()
        return box["y"] + box["height"] / 2

    def picked(self, page):
        return page.locator(".cal-day.picked").last.get_attribute("aria-label").split(" (")[0]

    def test_pull_changes_view_once(self):
        """월간은 위로, 주간 띠는 아래로. 짧거나 끊긴 끌기는 제자리"""
        for motion in ("reduce", "no-preference"):
            with self.subTest(motion=motion):
                page = self.open(motion=motion)
                touch = Touch(page)
                at = cell(page, 24)
                self.assertNotIn("pointercancel", touch.drag(at, (0, -40), gap=30))
                self.assertEqual(self.views(page), (0, 1))
                touch.drag(at, (0, -200), end="touchCancel")
                self.assertEqual(self.views(page), (0, 1))
                self.assertEqual(page.locator(".cal-day").evaluate_all("els => els.filter((e) => e.style.transform || e.style.opacity).length"), 0)
                length = page.evaluate("history.length")
                touch.drag(at, (0, -200))
                self.assertEqual(self.views(page), (1, 0))
                self.assertEqual(page.evaluate("history.length"), length + 1)
                self.assertEqual(page.locator(".cal-ghost").count(), 0)
                self.assertEqual(self.picked(page), "12월 17일")
                touch.drag((195, self.strip(page)), (0, 30), gap=30)
                self.assertEqual(self.views(page), (1, 0))
                touch.drag((195, self.strip(page)), (0, 200))
                self.assertEqual(self.views(page), (0, 1))
                self.assertEqual(self.picked(page), "12월 17일")
                self.assertEqual(self.month(page), "12월")

    def test_diagonal_does_one_thing(self):
        for by, view, month in (((-160, -110), (0, 1), "2026년 1월"), ((-110, -160), (1, 0), "12월")):
            with self.subTest(by=by):
                page = self.open()
                Touch(page).drag((cell(page, 26)[0], cell(page, 26)[1]), by)
                self.assertEqual((self.views(page), self.month(page)), (view, month))

    def test_week_strip_moves_seven_days(self):
        page = self.open()
        self.to_week(page)
        touch = Touch(page)
        touch.drag((330, self.strip(page)), (-180, 0))
        self.assertEqual(self.picked(page), "12월 24일")
        touch.drag((60, self.strip(page)), (180, 0))
        self.assertEqual(self.picked(page), "12월 17일")
        touch.drag((330, self.strip(page)), (-180, 0), end="touchCancel")
        self.assertEqual(self.picked(page), "12월 17일")
        below = page.locator(".cal-detail").bounding_box()
        touch.drag((330, below["y"] + 40), (-180, 0))
        self.assertEqual((self.picked(page), self.month(page)), ("12월 17일", "12월"))

    def test_strip_still_scrolls_page(self):
        """띠에서 위로 밀면 화면이 굴러가고, 굴러간 뒤에는 아래로 당겨도 월간이 되지 않는다"""
        rows = [{"id": f"r{i}", "date": "2025-12-17", "amount": 1000 + i, "memo": f"지출 {i}"} for i in range(16)]
        page = self.open(spendings=rows)
        self.to_week(page)
        touch = Touch(page)
        touch.drag((195, self.strip(page)), (0, -90))
        self.assertGreater(page.evaluate("scrollY"), 30)
        touch.drag((195, self.strip(page)), (0, 200))
        self.assertEqual(self.views(page), (1, 0))

    def test_second_finger_and_tall_grid_win(self):
        page = self.open()
        touch = Touch(page)
        x, y = cell(page, 24)
        for dx, dy in ((0, -200), (-200, 0)):
            touch.send("touchStart", (x, y))
            touch.send("touchMove", (x + dx / 4, y + dy / 4))
            touch.send("touchStart", (x + dx / 4, y + dy / 4), (60, 300))
            touch.send("touchMove", (x + dx, y + dy), (60, 300))
            touch.send("touchEnd")
            page.wait_for_timeout(600)
            self.assertEqual((self.views(page), self.month(page)), ((0, 1), "12월"))
        page = self.open(**TALL)
        Touch(page).drag((180, cell(page, 17)[1]), (0, -110))
        self.assertEqual(self.views(page), (0, 1))

    def test_screen_edges_belong_to_system_back(self):
        page = self.open()
        touch = Touch(page)
        y = cell(page, 24)[1]
        for start, by in (((8, y), (180, 0)), ((382, y), (-180, 0)), ((8, y), (0, -200))):
            touch.drag(start, by)
            self.assertEqual((self.views(page), self.month(page)), ((0, 1), "12월"))

    def test_fast_repeats_settle(self):
        """움직이는 중에 거듭 바꾸어도 화면은 하나, 기록은 한 단계"""
        page = self.open(motion="no-preference")
        length = page.evaluate("history.length")
        for name in ("주간", "월간", "주간", "월간", "주간"):
            page.get_by_role("radio", name=name).click()
            page.wait_for_timeout(60)
        page.wait_for_timeout(700)
        self.assertEqual(self.views(page), (1, 0))
        self.assertEqual(page.locator(".cal-ghost").count(), 0)
        self.assertLessEqual(page.evaluate("history.length"), length + 1)
        page.go_back()
        page.wait_for_timeout(100)
        page.go_forward()
        page.wait_for_timeout(700)
        self.assertEqual(self.views(page), (1, 0))
        self.assertEqual(self.picked(page), "12월 17일")

    def test_focus_follows_the_day(self):
        for motion in ("reduce", "no-preference"):
            with self.subTest(motion=motion):
                page = self.open(motion=motion)
                self.to_week(page)
                page.locator(".cal-day.picked").focus()
                page.go_back()
                page.wait_for_timeout(600)
                self.assertEqual(page.evaluate("document.activeElement.getAttribute('aria-label')?.split(' (')[0]"), "12월 17일")


if __name__ == "__main__":
    unittest.main()
