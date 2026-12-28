"""가계부 — 분류나 날짜를 누르면 아래 기록이 그것만 남고, 뒤로 가면 풀린다."""
import re
import unittest

from calendar_harness import CalendarCase, Touch


def won(text):
    return sum(int(x.replace(",", "")) for x in re.findall(r"([\d,]+)원", text))


class Ledger(CalendarCase):
    def screen(self, **o):
        page = self.open(path=o.pop("path", "/ledger/"), **o)
        page.locator(".lg-total").wait_for()
        return page

    def total(self, page):
        return won(page.locator(".lg-total").inner_text())

    def rows(self, page):
        page.wait_for_timeout(700)
        return [won(t) for t in page.locator("section:has(#list-h) .row .money").all_inner_texts()]

    def title(self, page):
        return page.locator("#list-h").inner_text().replace("\n", "")

    def lines(self, page):
        return [won(t) for t in page.locator(".lg-use .line > .money").all_inner_texts()]

    def test_lines_add_up_to_total(self):
        page = self.screen()
        self.assertEqual(self.total(page), 916800)
        page.locator(".lg .fold-row").click()
        page.wait_for_timeout(400)
        self.assertEqual(sum(self.lines(page)), 916800)

    def test_pick_category_then_back(self):
        page = self.screen()
        page.locator(".lg-use button", has_text="장보기").click()
        self.assertEqual(sum(self.rows(page)), won(page.locator(".lg-use button[aria-pressed='true'] .money").inner_text()))
        self.assertTrue(self.title(page).startswith("장보기 기록"))
        self.assertIn("cat=", page.url)
        page.go_back()
        page.wait_for_timeout(500)
        self.assertTrue(page.url.endswith("/ledger/"))
        self.assertEqual(page.locator(".lg-use button[aria-pressed='true']").count(), 0)

    def test_show_all_leaves_no_history(self):
        page = self.open(path="/")
        page.locator("a[href='/ledger/']").filter(visible=True).first.click()
        page.locator(".lg-use button").first.click()
        page.wait_for_timeout(300)
        page.locator(".lg-use button").nth(1).click()
        page.wait_for_timeout(300)
        page.get_by_role("button", name="모두 보기").click()
        page.wait_for_timeout(400)
        self.assertNotIn("cat=", page.url)
        page.go_back()
        page.wait_for_timeout(700)
        self.assertNotIn("/ledger", page.url)

    def test_person_chip_after_pick_keeps_person(self):
        page = self.open(path="/")
        page.locator("a[href='/ledger/']").filter(visible=True).first.click()
        chip = page.locator(".lg-who").get_by_role("button", name="공동")
        for _ in range(2):
            page.locator(".lg-use button", has_text="장보기").click()
            page.wait_for_timeout(400)
            chip.click()
            page.wait_for_timeout(500)
        page.locator(".lg-use button", has_text="장보기").click()
        page.wait_for_timeout(400)
        page.get_by_role("button", name="모두 보기").click()
        page.wait_for_timeout(500)
        self.assertEqual((chip.get_attribute("aria-pressed"), page.locator(".lg-use button[aria-pressed='true']").count()), ("true", 0))
        page.go_back()
        page.wait_for_timeout(700)
        self.assertNotIn("/ledger", page.url)

    def test_record_sheet_returns_focus_to_row(self):
        for width in (390, 1024):
            page = self.screen(width=width, path="/ledger/?cat=cat-grocery")
            row = page.locator("section:has(#list-h) .row").nth(2)
            row.scroll_into_view_if_needed()
            text = row.locator(".money").inner_text()
            row.click()
            page.locator("#sp-amount").wait_for()
            page.wait_for_timeout(500)
            page.keyboard.press("Escape")
            page.wait_for_timeout(900)
            self.assertEqual(page.locator("#sp-amount").count(), 0)
            self.assertTrue(page.evaluate("(t) => Boolean(document.activeElement.closest('section:has(#list-h) .row')?.textContent.includes(t))", text), f"{width}px")
            self.assertTrue(self.title(page).startswith("장보기 기록"))

    def test_day_records_come_right_after_graph(self):
        page = self.screen(path="/ledger/?day=2025-12-14")
        tops = page.evaluate("['.curve', '#list-h', '#cat-h'].map((s) => document.querySelector(s).getBoundingClientRect().top)")
        self.assertEqual(tops, sorted(tops))

    def test_drag_picks_day_and_vertical_does_not(self):
        page = self.screen()
        box = page.locator(".curve-plot svg").bounding_box()
        y = box["y"] + box["height"] / 2
        touch = Touch(page)
        touch.drag((box["x"] + box["width"] * 0.7, y), (0, -200))
        page.wait_for_timeout(400)
        self.assertNotIn("day=", page.url)
        page.evaluate("scrollTo(0, 0)")
        page.wait_for_timeout(300)
        touch.drag((box["x"] + box["width"] * 0.2, y), (box["width"] * 0.3, 0))
        page.wait_for_timeout(500)
        self.assertRegex(page.url, r"day=2025-12-\d\d")
        day = page.url[-10:]
        saved = sum(s["amount"] for s in self.data(page)["spendings"] if s["date"] == day)
        self.assertEqual(sum(self.rows(page)), saved)
        self.assertIn(f"{int(day[8:])}일까지 쓴 돈", page.locator(".lg-title").inner_text())

    def test_keyboard_moves_day(self):
        page = self.screen()
        page.locator(".curve-range").focus()
        page.keyboard.press("ArrowLeft")
        page.wait_for_timeout(300)
        self.assertIn("day=2025-12-16", page.url)

    def test_daily_bar_picks_day(self):
        page = self.screen()
        page.get_by_role("button", name="하루별로 보기").click()
        page.wait_for_timeout(500)
        page.locator(".db[aria-label^='12/14 ']").click()
        self.assertEqual(sum(self.rows(page)), 97400)

    def test_person_filter(self):
        page = self.screen()
        page.locator(".lg-who").get_by_role("button", name="공동").click()
        page.wait_for_timeout(500)
        self.assertIn(str(won(page.locator(".lg-budget b").inner_text())), str(sum(self.rows(page))))

    def test_review_asks_only_unknown(self):
        page = self.screen()
        first = next(s for s in self.data(page)["spendings"] if s["id"] == "sp-n1")
        self.write(page, "spendings", [{**{k: v for k, v in first.items() if k != "rev"}, "id": "sp-n2", "memo": "문구점", "amount": 7000, "date": "2025-12-16", "review": ["card"]}])
        page.locator(".lg-review").get_by_role("button", name="편의점 32,500원 확인").click()
        sheet = page.get_by_role("dialog")
        page.wait_for_timeout(500)
        ok = sheet.get_by_role("button", name="맞아요, 다음")
        self.assertTrue(ok.is_disabled())
        sheet.get_by_text("공동 생활비").click()
        sheet.get_by_role("button", name="장보기").click()
        sheet.get_by_text("예진 카드").click()
        ok.click()
        page.wait_for_timeout(700)
        saved = {s["id"]: s for s in self.data(page)["spendings"]}["sp-n1"]
        self.assertEqual((saved["owner"], saved["category_id"], saved["paid_by"], saved["review"], saved["amount"]), ("joint", "cat-grocery", "b", [], 32500))
        self.assertIn("문구점", sheet.inner_text())
        self.assertEqual(sheet.get_by_text("누구 돈인가요").count(), 0)
        sheet.get_by_text("현빈 카드").click()
        sheet.get_by_role("button", name="맞아요").click()
        page.wait_for_timeout(900)
        self.assertEqual(page.locator(".lg-review").count(), 0)
        self.assertEqual(page.get_by_role("dialog").count(), 0)

    def test_bad_address_opens_first_screen(self):
        page = self.screen(path="/ledger/?cat=zzz&day=1999-01-01&who=x")
        self.assertEqual(self.total(page), 916800)
        self.assertTrue(self.title(page).startswith("12월 기록"))

    def test_every_width_and_large_text(self):
        for width in (320, 1024):
            for zoom in (1, 2):
                page = self.screen(width=width, zoom=zoom)
                page.locator(".lg-use button").first.click()
                page.wait_for_timeout(500)
                wide = page.evaluate("""() => { const w = document.documentElement.clientWidth; return [...document.querySelectorAll('.lg *')].filter((e) => { if (e.closest('.meter, svg, .sr-only')) return false; const r = e.getBoundingClientRect(); return r.width && (r.right > w + 1 || r.left < -1); }).map((e) => `${e.tagName} ${e.className}`); }""")
                self.assertEqual(wide, [], f"{width}px 글자 {zoom}배")
                page.context.close()


if __name__ == "__main__":
    unittest.main()
