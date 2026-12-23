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

    def test_cancelled_drag_stays(self):
        """전화가 오거나 두 번째 손가락이 닿아 끊긴 끌기는 넘기지 않는다"""
        page = self.open()
        _, y = cell(page)
        Touch(page).drag((330, y), (-180, 0), end="touchCancel")
        self.assertEqual(self.month(page), "12월")

    def test_pull_up_opens_more(self):
        page = self.open()
        x, y = cell(page, 24)
        Touch(page).drag((x, y), (0, -260))
        page.wait_for_function("document.documentElement.dataset.cal === 'open'")


if __name__ == "__main__":
    unittest.main()
