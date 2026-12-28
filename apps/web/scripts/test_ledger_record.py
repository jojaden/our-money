"""기록 창의 자주 쓰는 지출 — 세 번 눌러 기록되고, 저장 내용이 가계부의 빠른 기록이 남기던 것과 같다."""
import unittest

from calendar_harness import CalendarCase

RECORD = "button[aria-label='지출 기록']"
KEEP = ("date", "amount", "category_id", "pay_kind", "account_id", "owner", "paid_by", "memo", "installment_months", "source")


# 할부 개월(.chips.scroll)은 일부러 옆으로 넘긴다
OVER_JS = """() => {
  const right = document.querySelector(".sheet-body").getBoundingClientRect().right;
  return [...document.querySelectorAll(".sheet-body *")].filter((e) => !e.closest(".chips.scroll") && e.getBoundingClientRect().right > right).map((e) => `${e.tagName} ${e.className}`);
}"""


class Record(CalendarCase):
    def sheet(self, **o):
        page = self.open(path="/ledger/", **o)
        page.locator(RECORD).filter(visible=True).first.click()
        page.locator(".preset").first.wait_for()
        return page

    def newest(self, page):
        return [{k: r.get(k) for k in KEEP} for r in self.data(page)["spendings"] if r.get("source") in ("preset", "manual")]

    def test_three_taps(self):
        page = self.sheet()
        page.locator(".preset", has_text="배달의민족").click()
        self.assertEqual(page.locator(".preset[aria-pressed='true']").count(), 1)
        self.assertIn("공동 생활비 · 공동 신용카드 · 오늘", page.locator(".picked").inner_text())
        page.get_by_role("button", name="33,400원 기록하기").click()
        page.wait_for_timeout(600)
        self.assertEqual(self.newest(page), [{
            "date": "2025-12-17", "amount": 33400, "category_id": "cat-eatout", "pay_kind": "card", "account_id": "card-joint",
            "owner": "joint", "paid_by": "a", "memo": "배달의민족", "installment_months": 1, "source": "preset"}])

    def test_fields_stay_in_place(self):
        page = self.sheet()
        memo = page.locator("#sp-memo")
        before = memo.bounding_box()["y"]
        page.locator(".preset").first.click()
        page.wait_for_timeout(300)
        self.assertEqual(memo.bounding_box()["y"], before)
        page.locator("#sp-amount").fill("12000")
        page.wait_for_timeout(300)
        self.assertNotIn("지난번에 쓴 금액", page.locator(".picked").inner_text())
        self.assertEqual(memo.bounding_box()["y"], before)

    def test_one_more_clears_choice(self):
        page = self.sheet()
        page.locator(".preset").first.click()
        page.get_by_role("button", name="하나 더").click()
        page.wait_for_timeout(500)
        self.assertEqual(page.locator(".preset[aria-pressed='true']").count(), 0)
        page.locator("#sp-amount").fill("5000")
        page.get_by_role("button", name="5,000원 기록하기").click()
        page.wait_for_timeout(600)
        self.assertEqual([r["source"] for r in self.newest(page)], ["preset", "manual"])

    def test_no_overflow(self):
        for width in (320, 390):
            for zoom in (1, 2):
                page = self.sheet(width=width, zoom=zoom)
                page.locator(".preset").first.click()
                page.wait_for_timeout(300)
                wide = page.evaluate(OVER_JS)
                self.assertEqual(wide, [], f"{width}px 글자 {zoom}배")


if __name__ == "__main__":
    unittest.main()
