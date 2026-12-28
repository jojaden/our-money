"""화면 사이 연결 — 누른 것이 열린 화면에서 바로 보이고, 뒤로 오면 보던 자리가 그대로다."""
import re
import unittest

from calendar_harness import CalendarCase


def won(text):
    return sum(int(x.replace(",", "")) for x in re.findall(r"([\d,]+)원", text))


class Links(CalendarCase):
    def seen(self, page, selector):
        """초점이 그 줄에 있고 화면 안에 보이는가"""
        page.wait_for_timeout(900)
        return page.evaluate("""(s) => { const e = document.querySelector(s); if (!e) return "없음"; const r = e.getBoundingClientRect();
          return [document.activeElement === e, r.top >= 0 && r.top < innerHeight]; }""", selector)

    def back(self, page):
        page.go_back()
        page.wait_for_timeout(1000)

    def test_home_row_opens_that_task_first(self):
        page = self.open(path="/")
        links = page.locator(".due-group a.row-open")
        last = links.last
        name = last.locator(".t").inner_text()
        last.scroll_into_view_if_needed()
        page.wait_for_timeout(300)
        before = page.evaluate("scrollY")
        last.click()
        page.wait_for_url("**/check/?task=*")
        self.assertEqual(self.seen(page, "[data-arrived]"), [True, True])
        self.assertTrue(page.locator("[data-arrived]").inner_text())
        self.back(page)
        self.assertEqual(page.evaluate("location.pathname"), "/")
        self.assertAlmostEqual(page.evaluate("scrollY"), before, delta=4)
        self.assertIn(name, page.locator(".due-group").inner_text())

    def test_home_checkbox_still_finishes_in_place(self):
        page = self.open(path="/")
        count = page.locator(".due-group a.row-open").count()
        page.locator(".due-group [role=checkbox], .due-group input[type=checkbox]").first.click()
        page.wait_for_timeout(900)
        self.assertEqual(page.evaluate("location.pathname"), "/")
        self.assertLess(page.locator(".due-group > :not([inert]) a.row-open").count(), count)

    def test_finished_task_opens_in_done(self):
        page = self.open(path="/check/")
        page.locator(".ck-done").get_by_role("button").first.click()
        page.wait_for_timeout(500)
        key = page.locator(".ck-done [data-task]").last.get_attribute("data-task")
        page = self.open(path=f"/check/?task={key}")
        self.assertEqual(self.seen(page, f".ck-done [data-task='{key}']"), [True, True])

    def test_unknown_task_opens_first_screen(self):
        page = self.open(path="/check/?task=nope&who=zzz")
        page.wait_for_timeout(500)
        self.assertEqual(page.locator("[data-arrived]").count(), 0)
        self.assertEqual(page.evaluate("scrollY"), 0)

    def test_payday_person_unfolds_partner(self):
        page = self.open(path="/check/?who=b")
        self.assertEqual(self.seen(page, "#ck-theirs-h"), [True, True])
        self.assertTrue(page.get_by_role("button", name="대신 체크하기").is_visible())

    def test_payday_screen_and_bell_go_to_check(self):
        page = self.open(path="/plan/")
        page.locator("main button", has_text="예진").first.click()
        page.get_by_role("dialog").get_by_role("button", name="체크에서 보기").click()
        page.wait_for_url("**/check/?who=b")
        self.assertEqual(self.seen(page, "#ck-theirs-h"), [True, True])
        page.get_by_role("button", name="알림").first.click()
        page.get_by_role("dialog").locator("a.row-open").first.click()
        page.wait_for_url("**/check/?task=*")
        self.assertEqual(self.seen(page, "[data-arrived]"), [True, True])
        self.assertEqual(page.get_by_role("dialog").count(), 0)

    def test_settlement_records_add_up(self):
        page = self.open(path="/check/")
        link = page.get_by_role("link", name="들어간 기록 보기").first
        link.scroll_into_view_if_needed()
        page.wait_for_timeout(300)
        before = page.evaluate("scrollY")
        link.click()
        page.wait_for_url("**/ledger/all/?settle=1*")
        page.wait_for_timeout(700)
        self.assertIn("정산에 들어간 기록", page.locator("#list-h").inner_text())
        self.assertEqual(won(page.locator(".group-head .aside").inner_text()), sum(won(t) for t in page.locator(".row .money").all_inner_texts()))
        page.get_by_role("button", name="체크").click()
        page.wait_for_timeout(1000)
        self.assertEqual(page.evaluate("location.pathname"), "/check/")
        self.assertAlmostEqual(page.evaluate("scrollY"), before, delta=4)

    def test_card_records(self):
        page = self.open(path="/check/")
        page.get_by_role("link", name="쓴 내역 보기").first.click()
        page.wait_for_url("**/ledger/all/?card=*")
        page.wait_for_timeout(700)
        self.assertIn("쓴 내역", page.locator("#list-h").inner_text())
        self.assertGreater(page.locator(".row .money").count(), 0)

    def test_check_to_plan_item_and_back(self):
        page = self.open(path="/check/")
        page.evaluate("document.querySelector('.ck-plan').scrollIntoView({block: 'center'})")
        parts = page.locator(".ck-why")
        if "item=" in page.locator(".ck-plan").get_attribute("href"):
            page.locator(".ck-plan").click()
        else:
            parts.first.click()
            page.wait_for_timeout(300)
            page.locator(".ck .parts a").first.click()
        page.wait_for_url("**/plan/?item=*")
        page.get_by_role("dialog").wait_for()
        page.wait_for_timeout(700)
        self.back(page)
        self.assertEqual(page.get_by_role("dialog").count(), 0)
        self.assertEqual(page.evaluate("location.pathname"), "/plan/")
        self.back(page)
        self.assertEqual(page.evaluate("location.pathname"), "/check/")

    def test_ledger_day_to_calendar_and_back(self):
        page = self.open(path="/ledger/?day=2025-12-14")
        page.get_by_role("link", name="이날 일정도 보기").click()
        page.wait_for_url("**/calendar/?day=2025-12-14")
        page.wait_for_timeout(700)
        self.back(page)  # 날짜 창이 먼저 닫힌다
        self.assertEqual(page.evaluate("location.pathname"), "/calendar/")
        self.back(page)
        self.assertEqual(page.evaluate("location.pathname"), "/ledger/")
        self.assertIn("day=2025-12-14", page.url)
        self.assertIn("12월 14일 기록", page.locator("#list-h").inner_text())

    def test_look_back_rows_open_records(self):
        page = self.open(path="/ledger/")
        page.locator(".lg-back").click()
        page.wait_for_url("**/ledger/review/")
        page.wait_for_timeout(600)
        self.assertIn("외식·배달을 지난달보다 242,700원 덜 썼어요", page.locator("#look-h").inner_text().replace("\n", " "))
        rows = page.locator(".lg-review-page .rows .row")
        for i, (title, amount) in enumerate([("교통·차량 기록", 61500), ("12월 8일 기록", 111800), ("이마트 기록", 298300)]):
            rows.nth(i).click()
            page.wait_for_timeout(900)
            self.assertIn(title, page.locator("#list-h").inner_text())
            self.assertEqual(sum(won(t) for t in page.locator("section:has(#list-h) .row .money").all_inner_texts()), amount)
            self.back(page)
            self.assertEqual(page.evaluate("location.pathname"), "/ledger/review/")
        rows.nth(3).click()
        page.wait_for_url("**/ledger/?view=daily")
        page.locator(".daily-plot").wait_for()
        self.back(page)
        page.get_by_role("button", name="가계부").click()
        page.wait_for_timeout(900)
        self.assertEqual(page.evaluate("location.pathname + location.search"), "/ledger/")

    def test_look_back_every_width_and_large_text(self):
        for width in (320, 1024):
            for zoom in (1, 2):
                page = self.open(path="/ledger/review/", width=width, zoom=zoom)
                page.locator("#look-h").wait_for()
                self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth"), 0, f"{width}px 글자 {zoom}배")
                page.context.close()

    def test_calendar_row_opens_task(self):
        page = self.open(path="/calendar/?day=2025-12-20")
        row = page.locator("a.row-open[data-check-month]").first
        row.click()
        page.wait_for_url("**/check/?task=*")
        self.assertEqual(self.seen(page, "[data-arrived]"), [True, True])


if __name__ == "__main__":
    unittest.main()
