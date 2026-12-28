"""체크 화면 — 보낼 것을 하나씩 끝내고 되돌린다. 저장되는 체크는 개편 전과 같은 모양이다."""
import unittest

from calendar_harness import CalendarCase

SEND = ".ck-send"


class Check(CalendarCase):
    def screen(self, **o):
        page = self.open(path="/check/", **o)
        page.locator(".ck-hero").wait_for()
        return page

    def total(self, page):
        return page.locator(".ck-total").inner_text().replace("\n", "")

    def checks(self, page):
        return {c["id"]: c for c in self.data(page)["checks"]}

    def settle(self, page):
        page.wait_for_timeout(900)

    def test_send_then_undo(self):
        page = self.screen()
        self.assertEqual(self.total(page), "520,500원")
        before = self.checks(page)
        page.locator(SEND).click()
        self.settle(page)
        self.assertEqual(self.total(page), "20,500원")
        [key] = set(self.checks(page)) - set(before)
        saved = self.checks(page)[key]
        self.assertEqual((saved["kind"], saved["amount"], saved["month"], saved["done_by"]), ("transfer", 500000, "2025-12", "a"))
        self.assertIn("9건 끝", page.locator(".ck-count").inner_text())
        self.assertIn("현빈 ISA로 500,000원 보냈어요", page.locator(".toasts").inner_text())
        page.locator(".toasts").get_by_role("button", name="되돌리기").click()
        self.settle(page)
        self.assertEqual(self.total(page), "520,500원")
        self.assertEqual(set(self.checks(page)), set(before))

    def test_double_tap_finishes_one(self):
        page = self.screen(motion="no-preference")
        before = len(self.checks(page))
        box = page.locator(SEND).bounding_box()
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        page.mouse.click(x, y)
        page.wait_for_timeout(120)
        page.mouse.click(x, y)
        self.settle(page)
        self.assertEqual(len(self.checks(page)), before + 1)

    def test_not_yet_moves_down_and_asks_tomorrow(self):
        page = self.screen()
        page.get_by_role("button", name="공동 신용카드 아직이요").click()
        self.settle(page)
        self.assertEqual(page.locator("#ck-ask-h").count(), 0)
        self.assertIn("공동 신용카드", page.locator("section:has(> .group-head > #ck-soon-h)").inner_text())
        page.clock.set_fixed_time("2025-12-18T09:00:00+09:00")
        page.reload()
        page.locator("#ck-ask-h").wait_for()

    def test_more_after_amount_grew(self):
        page = self.screen()
        items = [i for i in self.data(page)["month_items"] if i["id"] == "2025-12:pi-living"]
        old = self.checks(page)
        self.write(page, "month_items", [{**items[0], "amount": items[0]["amount"] + 100000}])
        row = page.locator(".ck-send-list .hold", has_text="더 보내기")
        self.assertEqual(row.count(), 1)
        self.assertIn("8건 끝", page.locator(".ck-count").inner_text())
        row.locator(".check").click()
        self.settle(page)
        self.assertEqual(page.locator(".ck-send-list .hold", has_text="더 보내기").count(), 0)
        self.assertEqual(len(self.checks(page)), len(old))
        page.locator(".toasts").get_by_role("button", name="되돌리기").click()
        self.settle(page)
        self.assertEqual({k: v["amount"] for k, v in self.checks(page).items()}, {k: v["amount"] for k, v in old.items()})

    def test_keyboard_goes_to_next(self):
        page = self.screen()
        page.locator(SEND).focus()
        page.keyboard.press("Enter")
        self.settle(page)
        self.assertIn("예진에게", page.evaluate("document.activeElement.getAttribute('aria-label')"))
        page.keyboard.press("Enter")
        self.settle(page)
        self.assertEqual(page.evaluate("document.activeElement.id"), "ck-hero-h")
        self.assertIn("내가 보낼 돈은 다 보냈어요", page.locator(".toasts").inner_text())
        self.assertEqual(self.total(page), "모두 보냈어요")

    def test_all_done_shows_one_celebration(self):
        page = self.screen()
        for _ in range(2):
            page.locator(SEND).click()
            self.settle(page)
        page.get_by_role("button", name="공동 신용카드 나갔어요").click()
        self.settle(page)
        page.get_by_role("button", name="대신 체크하기").click()
        page.wait_for_timeout(5200)
        page.locator("section:has(> .group-head > #ck-theirs-h) .check").click()
        self.settle(page)
        self.assertNotIn("보냈어요", " ".join(page.locator(".toasts").all_inner_texts()))
        self.assertIn("12건 모두 끝", page.locator(".ck-count").inner_text())
        self.assertEqual(page.locator("#ck-next-h").count(), 1)
        self.assertGreater(page.locator("[role=dialog]").count(), 0)

    def test_partner_finished_first(self):
        page = self.screen()
        before = len(self.checks(page))
        key = page.locator(".ck-now").get_attribute("data-task")
        self.write(page, "checks", [{"id": key, "month": "2025-12", "kind": "transfer", "amount": 500000, "done_at": "2025-12-17T00:00:00Z", "done_by": "b"}])
        self.assertEqual(self.total(page), "20,500원")
        self.assertEqual(len(self.checks(page)), before + 1)
        self.assertIn("예진에게", page.locator(".ck-now h3").inner_text())

    def test_undone_from_finished_list(self):
        page = self.screen()
        page.get_by_role("button", name="끝낸 것").click()
        page.wait_for_timeout(400)
        self.assertEqual(page.locator(".ck-done .row.done").count(), 8)
        page.locator(".ck-done .row.done .check").first.click()
        self.settle(page)
        self.assertIn("7건 끝", page.locator(".ck-count").inner_text())

    def test_every_width_and_large_text(self):
        for width in (320, 390, 1024):
            for zoom in (1, 2):
                page = self.screen(width=width, zoom=zoom)
                wide = page.evaluate("""() => { const w = document.documentElement.clientWidth; return [...document.querySelectorAll('.ck *')].filter((e) => { if (e.closest('.meter')) return false; const r = e.getBoundingClientRect(); return r.width && (r.right > w + 1 || r.left < -1); }).map((e) => `${e.tagName} ${e.className}`); }""")
                self.assertEqual(wide, [], f"{width}px 글자 {zoom}배")
                clipped = page.evaluate("""() => [...document.querySelectorAll('.ck .money, .ck .t, .ck .s, .ck .btn')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible').map((e) => e.textContent)""")
                self.assertEqual(clipped, [], f"{width}px 글자 {zoom}배")
                page.context.close()


if __name__ == "__main__":
    unittest.main()
