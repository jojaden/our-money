"""결혼 준비 브라우저 검사 — 데모 정적 빌드(out/)에서 등록·냈어요·되돌리기·숨김·031 전.
실행: npx next build && uv run --python 3.12 --with playwright scripts/test_wedding.py"""
import unittest

from calendar_harness import CalendarCase

WED = "결혼 준비"


class Wedding(CalendarCase):
    def wed(self, path="/plan/", **kw):
        page = self.open(path=path, **kw)
        page.errors = []
        page.on("pageerror", lambda e: page.errors.append(str(e)))
        page.get_by_role("button", name=WED, exact=True).click()
        page.wait_for_timeout(300)
        return page

    def fits(self, page):
        self.assertEqual(page.evaluate("document.documentElement.scrollWidth - innerWidth"), 0)
        self.assertEqual(page.errors, [])

    def pays(self, page, item):
        return {p["id"]: p for p in self.data(page)["wedding_payments"] if p["item_id"] == item}


class Plan(Wedding):
    def test_switch_keeps_household_plan(self):
        page = self.wed()
        self.assertEqual(page.locator("h1").inner_text(), "결혼 준비 플랜")
        self.assertEqual(page.locator(".bar-month-btn").count(), 0)
        page.get_by_role("button", name="한 달 살림", exact=True).click()
        self.assertEqual(page.locator(".bar-month-btn").count(), 1)
        self.assertTrue(page.get_by_role("heading", name="같이 내는 돈").is_visible())
        self.fits(page)

    def test_view_is_shared_with_check_and_reset_elsewhere(self):
        page = self.wed()
        page.locator("#tabbar a", has_text="체크").click()
        page.wait_for_url("**/check/")
        self.assertEqual(page.get_by_role("button", name=WED, exact=True).get_attribute("aria-pressed"), "true")
        page.locator("#tabbar a", has_text="가계부").click()
        page.wait_for_url("**/ledger/")
        page.locator("#tabbar a", has_text="플랜").click()
        page.wait_for_url("**/plan/")
        self.assertEqual(page.get_by_role("button", name=WED, exact=True).get_attribute("aria-pressed"), "false")

    def test_add_item_with_deposit_already_paid(self):
        page = self.wed()
        page.get_by_role("button", name="항목 추가").last.click()
        sheet = page.locator(".sheet")
        sheet.get_by_role("button", name="저장").click()
        self.assertTrue(sheet.get_by_text("이름을 적어 주세요.").is_visible())
        sheet.get_by_label("이름").fill("영상")
        sheet.locator("#wd-amount").fill("900000")
        sheet.get_by_role("button", name="계약금 넣기").click()
        sheet.get_by_label("금액", exact=True).last.fill("200000")
        sheet.get_by_role("checkbox", name="계약금 냈어요").click()
        pay = page.locator(".sheet").last
        pay.get_by_role("radio", name="이체").click()
        pay.get_by_role("button", name="냈어요", exact=True).click()
        page.wait_for_timeout(300)
        sheet.get_by_role("button", name="저장").click()
        page.wait_for_timeout(300)
        item = next(i for i in self.data(page)["wedding_items"] if i["name"] == "영상")
        rows = self.pays(page, item["id"])
        self.assertEqual(sorted((p["amount"], p["paid_amount"]) for p in rows.values() if p["amount"]), [(200000, 200000)])
        self.assertIn(f"r:{item['id']}", rows)
        self.assertEqual(item["group_name"], "기타")
        self.fits(page)

    def test_estimate_range_and_people(self):
        page = self.wed()
        page.get_by_role("button", name="항목 추가").last.click()
        sheet = page.locator(".sheet")
        sheet.get_by_label("이름").fill("답례품")
        sheet.get_by_role("radio", name="얼마에서 얼마").click()
        sheet.get_by_label("적으면").fill("700000")
        sheet.get_by_label("많으면").fill("500000")
        sheet.get_by_role("button", name="저장").click()
        self.assertTrue(sheet.get_by_text("앞 금액이 뒤 금액보다 커요.").is_visible())
        sheet.get_by_role("radio", name="인원 × 한 사람 값").click()
        sheet.locator("#wd-people").fill("150")
        sheet.locator("#wd-unit").fill("4000")
        self.assertIn("600,000", sheet.locator(".wd-big").inner_text())
        sheet.get_by_role("button", name="저장").click()
        page.wait_for_timeout(300)
        item = next(i for i in self.data(page)["wedding_items"] if i["name"] == "답례품")
        self.assertEqual((item["amount_min"], item["amount_max"], item["people"], item["unit_price"]), (600000, 600000, 150, 4000))

    def test_paid_item_cannot_be_removed(self):
        page = self.wed()
        page.locator(".pl-row", has_text="예식장").first.click()
        page.locator(".sheet").get_by_role("button", name="빼기", exact=True).click()
        self.assertTrue(page.get_by_text("낸 것을 먼저 취소하고").is_visible())
        self.assertTrue(any(i["name"] == "예식장" for i in self.data(page)["wedding_items"]))

    def test_saved_money(self):
        page = self.wed()
        page.locator(".wd-saved").click()
        page.locator("#wd-saved").fill("5000000")
        page.locator(".sheet").get_by_role("button", name="저장").click()
        page.wait_for_timeout(300)
        self.assertEqual(self.data(page)["settings"]["wedding_saved"], 5000000)

    def test_drag_closes_clean_sheet_and_keeps_edited_one(self):
        from calendar_harness import Touch
        page = self.wed(motion="no-preference")
        page.locator(".pl-row", has_text="예식장").first.click()
        page.wait_for_timeout(700)
        # vaul 은 연 지 0.5초 안의 끌기를 무시한다 — 멈춰 둔 시계를 조금 옮긴다
        page.clock.set_fixed_time("2025-12-17T10:00:05+09:00")
        Touch(page).drag((195, 120), (0, 500))
        self.assertEqual(page.locator(".sheet").count(), 0)
        page.locator(".pl-row", has_text="예식장").first.click()
        page.wait_for_timeout(700)
        page.locator("#wd-amount").fill("5100000")
        page.clock.set_fixed_time("2025-12-17T10:00:10+09:00")
        Touch(page).drag((195, 120), (0, 500))
        self.assertEqual(page.locator(".sheet").count(), 1)

    def test_hidden_or_before_migration_is_the_old_plan(self):
        page = self.open(path="/plan/", settings={"wedding_on": False})
        self.assertEqual(page.locator(".view-switch, .view-body").count(), 0)
        self.assertEqual(page.locator(".pl-home > .page-head[data-month-head]").count(), 1)


class Check(Wedding):
    def pay(self, page, name, amount=None):
        page.get_by_role("button", name=name, exact=True).first.click()
        sheet = page.locator(".sheet")
        if amount:
            sheet.locator("#wd-pay").fill(str(amount))
        sheet.get_by_role("button", name="냈어요", exact=True).click()

    def test_pay_next_moves_up_and_undo_restores(self):
        page = self.wed("/check/")
        before = self.data(page)["wedding_payments"]
        first = page.locator(".ck-now h3").inner_text()
        self.pay(page, "냈어요")
        page.wait_for_timeout(900)
        self.assertNotEqual(page.locator(".ck-now h3").inner_text(), first)
        self.assertEqual(sum(1 for p in self.data(page)["wedding_payments"] if p["paid_on"]), sum(1 for p in before if p["paid_on"]) + 1)
        page.locator(".toasts").get_by_role("button", name="되돌리기").click()
        page.wait_for_timeout(500)
        self.assertEqual(page.locator(".ck-now h3").inner_text(), first)
        self.fits(page)

    def test_card_payment_enters_card_bill_only(self):
        page = self.wed("/check/")
        self.pay(page, "냈어요")
        page.wait_for_timeout(300)
        row = next(p for p in self.data(page)["wedding_payments"] if p["paid_on"] == "2025-12-17")
        self.assertEqual((row["pay_kind"], row["installment_months"], row["spending_id"]), ("card", 1, None))
        self.assertTrue(row["account_id"])

    def test_todo_done_and_back(self):
        page = self.wed("/check/")
        box = page.locator(".wd-check .check").filter(has=page.locator("svg")).and_(page.get_by_role("checkbox", name="청첩장 문구 정하기 끝냈어요"))
        box.click()
        page.wait_for_timeout(900)
        self.assertEqual(box.count(), 0)
        todo = next(t for t in self.data(page)["wedding_todos"] if t["title"] == "청첩장 문구 정하기")
        self.assertEqual((todo["done_on"], todo["done_by"]), ("2025-12-17", "a"))
        page.locator(".toasts").get_by_role("button", name="되돌리기").click()
        page.wait_for_timeout(400)
        self.assertEqual(box.count(), 1)

    def test_everything_paid_celebrates_once_and_leaves_household_mark_alone(self):
        page = self.open(path="/check/")
        data = self.data(page)
        items = {i["id"]: i for i in data["wedding_items"]}
        rows = [{**p, "paid_on": "2025-12-01", "paid_amount": p["amount"] or 1000, "paid_by": "a", "pay_kind": "transfer"} for p in data["wedding_payments"]]
        last = next(p for p in data["wedding_payments"] if p["due_on"] == "2025-12-22")
        self.write(page, "wedding_payments", [r for r in rows if r["id"] != last["id"] and not items[r["item_id"]]["reserve"]])
        have = {p["item_id"] for p in data["wedding_payments"]}
        self.assertEqual({i for i in items if i not in have}, set())
        page.get_by_role("button", name=WED, exact=True).click()
        page.wait_for_timeout(300)
        self.pay(page, "냈어요")
        page.wait_for_timeout(1500)
        self.assertTrue(page.get_by_text("결혼 준비 할 일을 모두 끝냈어요").is_visible())
        self.assertIsNone(page.evaluate("localStorage.getItem('om-celebrated')"))

    def test_task_link_opens_household(self):
        page = self.wed("/check/")
        page.evaluate("history.pushState(null, '', '/check/?who=b')")
        page.wait_for_timeout(600)
        self.assertEqual(page.get_by_role("button", name=WED, exact=True).get_attribute("aria-pressed"), "false")


if __name__ == "__main__":
    unittest.main()
