"""결혼 준비 브라우저 검사 — 데모 정적 빌드(out/)에서 등록·냈어요·되돌리기·숨김·031 전.
실행: npx next build && uv run --python 3.12 --with playwright scripts/test_wedding.py"""
import unittest

import json
import re

from calendar_harness import NOW, SEED_JS, ZOOM_JS, CalendarCase
from shots import open_route

WED = "결혼 준비"
UA = "Mozilla/5.0 (Linux; Android 15) Chrome/130.0 Mobile OurMoneyApp/1.4 OurMoneyCan/ics,csv,match,widget,remind,share,today"
# 앱 다리: 웹이 보낸 글을 모으고, 결제 알림을 앱처럼 건넨다
BRIDGE = """window.__sent=[];window.__on=[];window.OurMoneyApp={postMessage:(m)=>window.__sent.push(m),addEventListener:(t,f)=>window.__on.push(f),removeEventListener:(t,f)=>{window.__on=window.__on.filter((x)=>x!==f)}};
window.__give=(spends)=>window.__on.forEach((f)=>f({data:JSON.stringify({type:"matches",items:[],spends})}))"""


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

    def unfold(self, page, name="예식"):
        page.locator(".wd-fold").filter(has_text=re.compile(rf"^\s*{name}")).click()
        page.wait_for_timeout(100)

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

    def test_first_screen_has_only_names_and_totals(self):
        page = self.wed()
        lines = lambda el: [el.locator(".t").inner_text().strip(), el.inner_text().split("\n", 1)[1].replace("에서", "").replace("\n", "").strip()]
        folds = page.locator(".wd-fold")
        self.assertEqual({f.get_attribute("aria-expanded") for f in folds.all()}, {"false"})
        self.assertEqual(page.locator('.wd-group [data-row="wd-hall"]').count(), 0)
        self.assertEqual([lines(f) for f in folds.all()], [["예식", "15,700,000원"], ["예복·예물", "320만~380만원"], ["신혼여행", "390만~440만원"], ["예비비", "1,000,000원"]])
        self.unfold(page)
        rows = {i: page.locator(f'[data-row="{i}"]') for i in ("wd-hall", "wd-meal", "wd-photo")}
        # 일부를 낸 예식장도 총액이다
        self.assertEqual([lines(x) for x in rows.values()], [["예식장", "5,000,000원"], ["식대", "9,900,000원"], ["사진", "800,000원"]])
        for name in ("예복·예물", "신혼여행", "예비비"):
            self.unfold(page, name)
        for text in ("예상", "확정", "낸 돈", "냈어요", "남은", "내요"):
            self.assertNotIn(text, "".join(g.inner_text() for g in page.locator(".wd-group:has(> h2 > .wd-fold)").all()))
        self.fits(page)

    def test_paid_item_and_group_have_a_named_check(self):
        page = self.wed()
        paid = {"paid_on": "2025-12-16", "paid_by": "a", "pay_kind": "transfer"}
        self.write(page, "wedding_payments", [{**p, **paid, "paid_amount": 800_000} for p in self.data(page)["wedding_payments"] if p["item_id"] == "wd-photo"])
        self.unfold(page)
        self.assertEqual(page.get_by_role("button", name=re.compile(r"^사진 다 냈어요 800,000원$")).count(), 1)
        self.assertEqual(page.get_by_role("button", name=re.compile(r"^예식 15,700,000원$")).count(), 1)
        page.locator('[data-row="wd-photo"]').click()
        self.assertIn("12월 16일에 모두 냈어요", page.locator(".sheet").inner_text())
        page.keyboard.press("Escape")
        page.wait_for_timeout(400)
        self.write(page, "wedding_payments", [{**p, **paid, "paid_amount": 1_000_000} for p in self.data(page)["wedding_payments"] if p["item_id"] == "wd-spare"])
        self.assertEqual(page.get_by_role("button", name=re.compile(r"^예비비 다 냈어요 1,000,000원$")).count(), 1)

    def test_item_sheet_says_paid_left_and_due(self):
        page = self.wed()
        self.unfold(page)
        page.locator('[data-row="wd-hall"]').click()
        sheet = page.locator(".sheet")
        self.assertEqual(sheet.locator("#wd-amount").input_value(), "5,000,000")
        self.assertIn("총액 · 1,000,000원 냈고 4,000,000원 남았어요", sheet.inner_text())
        self.assertIn("2026년 4월 16일에 내요", sheet.inner_text())
        page.keyboard.press("Escape")
        page.wait_for_timeout(400)
        # 인원으로 적은 항목도 남은 돈을 말한다
        meal = next(p for p in self.data(page)["wedding_payments"] if p["item_id"] == "wd-meal")
        self.write(page, "wedding_payments", [{**meal, "id": "wd-meal-1", "name": "계약금", "amount": 900_000, "paid_amount": 900_000, "paid_on": "2025-12-16", "paid_by": "a", "pay_kind": "transfer"}])
        page.locator('[data-row="wd-meal"]').click()
        self.assertIn("900,000원 냈고 9,000,000원 남았어요", sheet.inner_text())

    def test_saved_item_is_shown_in_its_group(self):
        page = self.wed(motion="no-preference", height=600)
        def shown(item, group):
            self.assertEqual([f.locator(".t").inner_text() for f in page.locator('.wd-fold[aria-expanded="true"]').all()], group)
            box = page.locator(f'[data-row="{item}"]').bounding_box()
            self.assertGreater(box["y"], page.locator(".topbar").bounding_box()["height"])
            self.assertLess(box["y"] + box["height"], page.locator("#tabbar").bounding_box()["y"])
        sheet = self.new_item(page, "영상")
        sheet.locator("#wd-amount").fill("900000")
        item, _ = self.saved(page, sheet, "영상")
        page.wait_for_timeout(1500)
        shown(item["id"], ["기타"])
        page.locator(f'[data-row="{item["id"]}"]').click()
        page.wait_for_timeout(600)
        sheet.locator("#wd-group").fill("예비비")
        self.saved(page, sheet, "영상")
        page.wait_for_timeout(1500)
        shown(item["id"], ["예비비"])
        # 묶음을 그대로 두고 고치면 펼침도 그대로다
        self.unfold(page, "예비비")
        self.unfold(page)
        page.wait_for_timeout(600)
        page.locator('[data-row="wd-hall"]').click()
        sheet.locator("#wd-amount").fill("5100000")
        self.saved(page, sheet, "예식장")
        page.wait_for_timeout(1200)
        shown("wd-hall", ["예식"])
        self.fits(page)

    def test_single_group_starts_open(self):
        page = self.wed()
        self.write(page, "wedding_items", [{**i, "group_name": "예식"} for i in self.data(page)["wedding_items"]])
        self.assertEqual([f.get_attribute("aria-expanded") for f in page.locator(".wd-fold").all()], ["true"])

    def test_sums_open_from_details(self):
        page = self.wed()
        card = page.locator(".wd-card").first
        for text in ("낸 돈", "낼 돈", "확정", "예상"):
            self.assertNotIn(text, card.inner_text())
        more = card.get_by_role("button", name="자세히")
        self.assertEqual(more.get_attribute("aria-expanded"), "false")
        self.assertGreaterEqual(more.bounding_box()["height"], 44)
        more.click()
        page.wait_for_timeout(100)
        self.assertEqual(more.get_attribute("aria-expanded"), "true")
        for text in ("확정", "예상", "모아 둔 돈", "지금까지 낸 돈", "앞으로 낼 돈", "축의금으로 낼 돈", "우리 돈으로 낼 돈"):
            self.assertIn(text, card.inner_text())
        self.fits(page)

    def test_long_amounts_stay_inside(self):
        page = self.wed()
        item = next(i for i in self.data(page)["wedding_items"] if i["id"] == "wd-hall")
        self.write(page, "wedding_items", [{**item, "name": "야외 예식장과 꽃 장식 그리고 음향 장비", "confirmed": False, "amount_min": 887_654_321, "amount_max": 999_999_999}])
        self.unfold(page)
        page.get_by_role("button", name="자세히").click()
        self.assertGreater(page.locator('[data-row="wd-hall"] .t').bounding_box()["width"], 100)
        for zoom, width in ((1, 390), (1.3, 360)):
            page.set_viewport_size({"width": width, "height": 844})
            if zoom != 1:
                page.evaluate(ZOOM_JS, zoom)
            for box in page.locator('[data-row="wd-hall"], .wd-fold, .wd-card').all():
                edge = box.bounding_box()
                for part in box.locator(".money .nb").all():
                    at = part.bounding_box()
                    self.assertLessEqual(at["x"] + at["width"], edge["x"] + edge["width"] + 0.5)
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

    def pay_now(self, page, amount=None):
        pay = page.locator(".sheet").last
        if amount:
            pay.locator("#wd-pay").fill(str(amount))
        pay.get_by_role("radio", name="이체").click()
        pay.get_by_role("button", name="냈어요", exact=True).click()
        page.wait_for_timeout(300)

    def new_item(self, page, name):
        page.get_by_role("button", name="항목 추가").last.click()
        sheet = page.locator(".sheet").first
        sheet.get_by_label("이름").fill(name)
        return sheet

    def saved(self, page, sheet, name):
        sheet.get_by_role("button", name="저장").click()
        page.wait_for_timeout(300)
        item = next(i for i in self.data(page)["wedding_items"] if i["name"] == name)
        return item, self.pays(page, item["id"])

    def test_deposit_paid_before_its_amount_is_written(self):
        page = self.wed()
        sheet = self.new_item(page, "영상")
        sheet.locator("#wd-amount").fill("900000")
        sheet.get_by_role("button", name="계약금 넣기").click()
        sheet.get_by_role("checkbox", name="계약금 냈어요").click()
        self.pay_now(page, 200000)
        self.assertIn("200,000원 냈고 700,000원 남았어요", sheet.inner_text())
        _, rows = self.saved(page, sheet, "영상")
        self.assertEqual([(p["amount"], p["paid_amount"]) for p in rows.values() if p["paid_on"]], [(200000, 200000)])

    def test_paid_in_full_with_half_written_total(self):
        page = self.wed()
        sheet = self.new_item(page, "답례품")
        sheet.get_by_role("radio", name="인원 × 한 사람 값").click()
        sheet.locator("#wd-people").fill("200")
        sheet.get_by_role("checkbox", name="한 번에 내기 냈어요").click()
        self.pay_now(page, 600000)
        item, _ = self.saved(page, sheet, "답례품")
        self.assertEqual([item[k] for k in ("amount_min", "amount_max", "people", "unit_price")], [600000, 600000, None, None])

    def test_short_year_is_not_saved(self):
        page = self.wed()
        sheet = self.new_item(page, "영상")
        sheet.locator("#wd-amount").fill("900000")
        sheet.get_by_role("button", name="한 번에 내기").click()
        sheet.get_by_label("낼 날").fill("0027-03-02")
        sheet.get_by_role("button", name="저장").click()
        self.assertTrue(sheet.get_by_text("해를 네 자리로").is_visible())
        sheet.get_by_label("낼 날").fill("2027-03-02")
        sheet.get_by_role("checkbox", name="한 번에 내기 냈어요").click()
        pay = page.locator(".sheet").last
        pay.get_by_role("radio", name="이체").click()
        pay.locator("#wd-day").fill("0025-12-17")
        pay.get_by_role("button", name="냈어요", exact=True).click()
        self.assertTrue(pay.get_by_text("해를 네 자리로").is_visible())
        pay.locator("#wd-day").fill("2025-12-17")
        self.pay_now(page)
        _, rows = self.saved(page, sheet, "영상")
        self.assertEqual([(p["due_on"], p["paid_on"]) for p in rows.values()], [("2027-03-02", "2025-12-17")])

    def test_paid_item_cannot_be_removed(self):
        page = self.wed()
        self.unfold(page)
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
        self.unfold(page)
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

    def partner_pays(self, page, **kw):
        """창을 열어 둔 사이 상대가 예식장 중도금을 냈다"""
        base = next(p for p in self.data(page)["wedding_payments"] if p["id"] == "wd-hall-1")
        self.write(page, "wedding_payments", [{**base, "id": "late", "name": "중도금", "amount": 500_000, "paid_amount": 500_000, "paid_on": "2025-12-17", "paid_by": "b", "sort": 2, **kw}])

    def halls(self, page):
        return sorted(p["id"] for p in self.data(page)["wedding_payments"] if p["item_id"] == "wd-hall" and p["paid_on"])

    def test_same_amount_from_partner_is_asked_once(self):
        for answer, extra in (("같은 돈이에요", 0), ("따로 냈어요", 1)):
            page = self.wed("/check/")
            page.get_by_role("checkbox", name="예식장 잔금 냈어요").click()
            pay = page.locator(".sheet")
            pay.get_by_role("radio", name="이체").click()
            pay.locator("#wd-pay").fill("500000")
            self.partner_pays(page)
            pay.get_by_role("button", name="냈어요", exact=True).click()
            alert = pay.get_by_role("alert")
            self.assertIn("그사이 예식장에 500,000원을 낸 것이 적혔어요 (중도금 · 예진 · 12월 17일)", alert.inner_text())
            self.assertEqual(self.halls(page), ["late", "wd-hall-1"])
            page.wait_for_timeout(600)
            pay.get_by_role("button", name=answer).click()
            page.wait_for_timeout(500)
            self.assertEqual(pay.count(), 0)
            self.assertEqual(len(self.halls(page)), 2 + extra)
            self.fits(page)

    def test_different_amount_from_partner_is_not_asked(self):
        page = self.wed("/check/")
        page.get_by_role("checkbox", name="예식장 잔금 냈어요").click()
        pay = page.locator(".sheet")
        pay.get_by_role("radio", name="이체").click()
        pay.locator("#wd-pay").fill("600000")
        self.partner_pays(page)
        pay.get_by_role("button", name="냈어요", exact=True).click()
        page.wait_for_timeout(500)
        self.assertEqual(len(self.halls(page)), 3)

    def test_item_sheet_asks_before_saving_the_same_amount(self):
        page = self.wed()
        self.unfold(page)
        page.locator('[data-row="wd-hall"]').click()
        sheet = page.locator(".sheet").first
        sheet.get_by_role("checkbox", name="잔금 냈어요").click()
        pay = page.locator(".sheet").last
        pay.get_by_role("radio", name="이체").click()
        pay.locator("#wd-pay").fill("500000")
        pay.get_by_role("button", name="냈어요", exact=True).click()
        page.wait_for_timeout(400)
        self.partner_pays(page)
        sheet.get_by_role("button", name="저장", exact=True).click()
        self.assertIn("그사이 예식장에 500,000원", sheet.get_by_role("alert").inner_text())
        self.assertEqual(self.halls(page), ["late", "wd-hall-1"])
        page.wait_for_timeout(600)
        sheet.get_by_role("button", name="그대로 저장").click()
        page.wait_for_timeout(500)
        self.assertEqual(len(self.halls(page)), 3)

    def hall_pay(self, page, amount):
        """예식장 항목 창에서 잔금 냈어요를 열고 금액까지 적는다"""
        sheet = page.locator(".sheet").first
        sheet.get_by_role("checkbox", name="잔금 냈어요").click()
        pay = page.locator(".sheet").last
        pay.get_by_role("radio", name="이체").click()
        pay.locator("#wd-pay").fill(str(amount))
        return sheet, pay

    def test_item_sheet_does_not_ask_again_after_the_answer(self):
        page = self.wed()
        self.unfold(page)
        page.locator('[data-row="wd-hall"]').click()
        sheet, pay = self.hall_pay(page, 500000)
        self.partner_pays(page)
        pay.get_by_role("button", name="냈어요", exact=True).click()
        page.wait_for_timeout(600)
        pay.get_by_role("button", name="따로 냈어요").click()
        page.wait_for_timeout(500)
        sheet.get_by_role("button", name="저장", exact=True).click()
        page.wait_for_timeout(500)
        self.assertEqual(page.locator(".sheet").count(), 0)
        self.assertEqual(len(self.halls(page)), 3)

    def test_payment_canceled_in_the_sheet_is_not_asked_as_new(self):
        page = self.wed()
        self.unfold(page)
        page.locator('[data-row="wd-hall"]').click()
        page.locator(".sheet").get_by_role("checkbox", name="계약금 낸 것 취소").click()
        sheet, pay = self.hall_pay(page, 1000000)
        pay.get_by_role("button", name="냈어요", exact=True).click()
        page.wait_for_timeout(500)
        self.assertEqual(page.locator(".sheet").count(), 1)
        sheet.get_by_role("button", name="저장", exact=True).click()
        page.wait_for_timeout(500)
        self.assertEqual(page.locator(".sheet").count(), 0)
        self.assertEqual([p["paid_amount"] for p in self.data(page)["wedding_payments"] if p["item_id"] == "wd-hall" and p["paid_on"]], [1000000])

    def test_double_tap_does_not_answer_the_question(self):
        # 왼쪽 끝은 물음이 뜨면 '같은 돈이에요'가 놓이는 자리다
        for spot in ({"x": 30, "y": 20}, {"x": 250, "y": 20}):
            page = self.wed("/check/")
            page.get_by_role("checkbox", name="예식장 잔금 냈어요").click()
            pay = page.locator(".sheet")
            pay.get_by_role("radio", name="이체").click()
            pay.locator("#wd-pay").fill("500000")
            self.partner_pays(page)
            page.wait_for_timeout(500)
            pay.get_by_role("button", name="냈어요", exact=True).dblclick(position=spot)
            # 다른 입력은 바로 받는다
            pay.get_by_role("radio", name="현금").click()
            self.assertEqual(pay.get_by_role("radio", name="현금").get_attribute("aria-checked"), "true")
            page.wait_for_timeout(600)
            self.assertIn("그사이 예식장에 500,000원", pay.get_by_role("alert").inner_text())
            self.assertEqual(len(self.halls(page)), 2)
            pay.get_by_role("button", name="따로 냈어요").click()
            page.wait_for_timeout(500)
            self.assertEqual(len(self.halls(page)), 3)

    def test_double_tap_on_save_does_not_skip_the_question(self):
        page = self.wed()
        self.unfold(page)
        page.locator('[data-row="wd-hall"]').click()
        sheet, pay = self.hall_pay(page, 500000)
        pay.get_by_role("button", name="냈어요", exact=True).click()
        page.wait_for_timeout(500)
        self.partner_pays(page)
        sheet.get_by_role("button", name="저장", exact=True).dblclick()
        page.wait_for_timeout(600)
        self.assertIn("그사이 예식장에 500,000원", sheet.get_by_role("alert").inner_text())
        self.assertEqual(len(self.halls(page)), 2)
        sheet.get_by_role("button", name="그대로 저장").click()
        page.wait_for_timeout(500)
        self.assertEqual(len(self.halls(page)), 3)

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

    def test_next_card_is_short_and_the_pay_sheet_has_the_rest(self):
        page = self.wed("/check/")
        for _ in range(2):  # 사진, 항공권을 내면 계약금을 낸 예식장이 다음이다
            page.locator(".ck-send").click()
            page.locator(".sheet").get_by_role("button", name="냈어요", exact=True).click()
            page.wait_for_timeout(1200)
        now = page.locator(".ck-now")
        self.assertEqual(now.locator("h3").inner_text(), "예식장 잔금")
        self.assertEqual(now.locator(".s").count(), 0)
        now.locator(".ck-send").click()
        self.assertIn("지금까지 1,000,000원 냈어요", page.locator(".sheet").inner_text())
        page.keyboard.press("Escape")
        page.wait_for_timeout(500)
        page.get_by_role("checkbox", name="식대 냈어요").click()
        self.assertIn("축의금으로 내요", page.locator(".sheet").inner_text())
        self.assertNotIn("지금까지", page.locator(".sheet").inner_text())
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


class Linked(Wedding):
    """이미 있던 화면과 이어지는 곳 — 옮기기, 카드값 나누기, 달력, 설정, 결제 알림, 연결 끊김"""

    def spend(self, **kw):
        return {"id": "sp-hall", "date": "2025-12-16", "amount": 800_000, "memo": "가상 스튜디오", "pay_kind": "card", "account_id": "card-joint", "category_id": None, "review": [], **kw}

    def app(self, path="/", spendings=()):
        ctx = self.browser.new_context(user_agent=UA, viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ko-KR", timezone_id="Asia/Seoul", reduced_motion="reduce")
        self.addCleanup(ctx.close)
        ctx.add_init_script(BRIDGE)
        page = ctx.new_page()
        page.set_default_timeout(8000)
        page.clock.set_fixed_time(NOW)
        open_route(page, self.base + path)
        if spendings:
            page.evaluate(SEED_JS, {"events": [], "spendings": list(spendings), "settings": None})
        page.wait_for_timeout(500)
        return page

    def spendings(self, page):
        return {x["id"]: x for x in self.data(page)["spendings"]}

    def test_move_from_ledger_and_undo(self):
        page = self.open(path="/ledger/", spendings=[self.spend()])
        page.get_by_text("가상 스튜디오").first.click()
        box = page.locator(".wd-move")
        self.assertIn("사진", box.inner_text())
        box.get_by_role("button", name="결혼 준비로 옮기기").click()
        page.wait_for_timeout(500)
        self.assertNotIn("sp-hall", self.spendings(page))
        row = next(p for p in self.data(page)["wedding_payments"] if p["spending_id"] == "sp-hall")
        self.assertEqual((row["paid_amount"], row["paid_on"], row["account_id"]), (800_000, "2025-12-16", "card-joint"))
        page.locator(".toasts").get_by_role("button", name="되돌리기").click()
        page.wait_for_timeout(500)
        self.assertIn("sp-hall", self.spendings(page))
        self.assertFalse(any(p["spending_id"] for p in self.data(page)["wedding_payments"]))

    def test_move_says_when_a_finished_settlement_changes(self):
        page = self.open(path="/ledger/", spendings=[self.spend(account_id=None, paid_by="b")])
        page.get_by_text("가상 스튜디오").first.click()
        self.assertNotIn("정산", page.locator(".wd-move").inner_text())
        self.write(page, "checks", [{"id": "s:2025-12", "month": "2025-12", "kind": "settle", "amount": 1, "done_at": "2025-12-17T00:00:00Z", "done_by": "a"}])
        self.assertRegex(page.locator(".wd-move .warn").inner_text(), r"정산은 이미 끝냈어요\. 옮기면 정산할 돈이 .+원에서 .+원으로 바뀌어요\.")
        self.assertEqual(page.evaluate("document.documentElement.scrollWidth - innerWidth"), 0)

    def test_late_notice_while_hidden_can_still_be_moved(self):
        paid = {"paid_on": "2025-12-16", "paid_amount": 800_000, "paid_by": "a", "pay_kind": "card", "account_id": "card-joint"}
        page = self.open(path="/ledger/", spendings=[self.spend()])
        self.write(page, "settings", [{**self.data(page)["settings"], "wedding_on": False}])
        page.get_by_text("가상 스튜디오").first.click()
        self.assertEqual(page.locator(".wd-move").count(), 0)
        row = next(p for p in self.data(page)["wedding_payments"] if p["item_id"] == "wd-photo")
        self.write(page, "wedding_payments", [{**row, **paid}])
        box = page.locator(".wd-move")
        self.assertIn("옮기지 않으면 카드값에 두 번 들어가요", box.inner_text())
        box.get_by_role("button", name="결혼 준비로 옮기기").click()
        page.wait_for_timeout(500)
        self.assertNotIn("sp-hall", self.spendings(page))

    def test_not_a_wedding_payment_is_not_asked_again(self):
        page = self.open(path="/ledger/", spendings=[self.spend()])
        page.get_by_text("가상 스튜디오").first.click()
        page.locator(".wd-move").get_by_role("button", name="아니에요").click()
        self.assertEqual(page.locator(".wd-move").count(), 0)

    def test_unpay_and_pay_again_offers_the_same_record(self):
        page = self.open(path="/ledger/", spendings=[self.spend()])
        page.get_by_text("가상 스튜디오").first.click()
        page.locator(".wd-move").get_by_role("button", name="결혼 준비로 옮기기").click()
        page.wait_for_timeout(500)
        page.locator("#tabbar a", has_text="플랜").click()
        page.get_by_role("button", name=WED, exact=True).click()
        self.unfold(page)
        page.locator(".view-body").get_by_role("button", name="사진").first.click()
        sheet = page.locator(".sheet").first
        sheet.get_by_role("checkbox", name="낸 것 취소").click()
        sheet.get_by_role("checkbox", name="냈어요").click()
        pay = page.locator(".sheet").last
        self.assertIn("가상 스튜디오", pay.inner_text())
        pay.get_by_role("button", name="냈어요", exact=True).click()
        page.wait_for_timeout(300)
        sheet.get_by_role("button", name="저장").click()
        page.wait_for_timeout(400)
        self.assertEqual([p["spending_id"] for p in self.pays(page, "wd-photo").values()], ["sp-hall"])
        self.assertNotIn("sp-hall", self.spendings(page))

    def test_undated_total_leaves_out_the_reserve(self):
        page = self.wed("/check/")
        self.write(page, "wedding_payments", [{**p, "due_on": None} for p in self.data(page)["wedding_payments"] if not p["paid_on"]])
        self.write(page, "settings", [{**self.data(page)["settings"], "wedding_date": None}])
        self.assertIn("앞으로 낼 돈", page.locator(".ck-hero").inner_text())
        left = page.locator(".ck-total").inner_text().replace("\n", "")
        self.assertIn("2,180만", left)
        self.assertIn("2,290만", left)

    def test_card_bill_is_split_even_when_hidden(self):
        page = self.open(path="/")
        row = next(p for p in self.data(page)["wedding_payments"] if p["item_id"] == "wd-photo")
        left = page.locator("main.canvas").inner_text().split("\n")
        self.write(page, "wedding_payments", [{**row, "paid_on": "2025-11-20", "paid_amount": 800_000, "paid_by": "joint"}])
        s = self.data(page)["settings"]
        for shown in (True, False):
            self.write(page, "settings", [{**{k: v for k, v in s.items() if k != "rev"}, "wedding_on": shown, "rev": self.data(page)["settings"].get("rev", 1)}])
            text = page.locator("main.canvas").inner_text().replace("\u00a0", " ")
            self.assertIn("2,200,700원", text)
            self.assertIn("생활 1,400,700원 · 결혼 준비 800,000원", text)
        # 카드값 말고는 그대로
        now = page.locator("main.canvas").inner_text().split("\n")
        self.assertEqual([x.strip() for x in left if x not in now], ["1,400,700원"])

    def test_calendar_shows_due_and_opens_wedding_check(self):
        page = self.open(path="/calendar/")
        page.locator(".cal-day[aria-label*='12월 22일']").click()
        page.wait_for_timeout(600)
        sec = page.locator("section[aria-labelledby='cal-wed-h']")
        self.assertIn("사진", sec.inner_text())
        sec.locator("a").first.click()
        page.wait_for_url("**/check/**")
        page.wait_for_timeout(500)
        self.assertEqual(page.locator(".ck-now").count(), 1)
        self.assertEqual(page.get_by_role("button", name=WED, exact=True).get_attribute("aria-pressed"), "true")

    def test_settings_hide_and_date(self):
        page = self.open(path="/settings/?s=wedding")
        page.locator("#wedding-date").fill("2026-06-20")
        page.wait_for_timeout(300)
        self.assertEqual(self.data(page)["settings"]["wedding_date"], "2026-06-20")
        page.get_by_role("switch", name="결혼 준비 보기").click()
        page.wait_for_timeout(300)
        d = self.data(page)
        self.assertEqual((d["settings"]["wedding_on"], d["settings"]["wedding_date"]), (False, "2026-06-20"))
        self.assertTrue(d["wedding_items"])

    def test_short_year_does_not_ride_along_with_other_settings(self):
        page = self.open(path="/settings/?s=wedding", width=1280, height=900)
        was = self.data(page)["settings"]["wedding_date"]
        page.locator("#wedding-date").fill("0020-05-16")
        page.locator("#pd-a").select_option("11")
        page.wait_for_timeout(300)
        now = self.data(page)["settings"]
        self.assertEqual((now["payday_a"], now["wedding_date"]), (11, was))

    def test_cancel_notice_while_hidden_says_where_to_look(self):
        page = self.app("/ledger/", spendings=[self.spend(id="n-1", date="2025-12-17", source="notification")])
        page.get_by_text("가상 스튜디오").first.click()
        page.locator(".wd-move").get_by_role("button", name="결혼 준비로 옮기기").click()
        page.wait_for_timeout(400)
        self.write(page, "settings", [{**self.data(page)["settings"], "wedding_on": False}])
        page.evaluate("(n) => window.__give([n])", {"id": "n-2", "cancel": True, "amount": 800_000, "merchant": "가상 스튜디오", "last4": None, "months": 1, "at": 1765958400000, "hint": None})
        page.wait_for_timeout(400)
        self.assertIn("설정에서 결혼 준비를 켜면 볼 수 있어요", page.locator(".toasts").inner_text())

    def test_notice_after_move_is_not_logged_again_and_cancel_flags_item(self):
        notice = {"id": "n-1", "cancel": False, "amount": 800_000, "merchant": "가상 스튜디오", "last4": None, "months": 1, "at": 1765958400000, "hint": None}
        page = self.app("/ledger/", spendings=[self.spend(id="n-1", date="2025-12-17", source="notification")])
        page.get_by_text("가상 스튜디오").first.click()
        page.locator(".wd-move").get_by_role("button", name="결혼 준비로 옮기기").click()
        page.wait_for_timeout(400)
        page.evaluate("(n) => window.__give([n])", notice)
        page.wait_for_timeout(400)
        self.assertNotIn("n-1", self.spendings(page))
        self.assertIn("n-1", [i for m in page.evaluate("window.__sent") if '"applied"' in m for i in json.loads(m)["ids"]])
        page.evaluate("(n) => window.__give([n])", {**notice, "id": "n-2", "cancel": True})
        page.wait_for_timeout(400)
        page.locator("nav a[href='/check/']:visible").first.click()
        page.get_by_role("button", name=WED, exact=True).click()
        page.wait_for_timeout(400)
        self.assertIn("카드 기록이 취소됐어요", page.locator(".view-body").inner_text())
        self.assertTrue(any(p["spending_id"] == "n-1" and p["paid_on"] for p in self.data(page)["wedding_payments"]))
        # 해야 할 일이라 접힌 묶음에서도 보이고, 펴면 그 항목에만 남는다
        page.locator("nav a[href='/plan/']:visible").first.click()
        page.wait_for_url("**/plan/")
        page.wait_for_timeout(400)
        self.assertIn("확인 필요", page.locator(".wd-fold").first.inner_text())
        self.unfold(page)
        self.assertNotIn("확인 필요", page.locator(".wd-fold").first.inner_text())
        self.assertIn("확인 필요", page.locator('[data-row="wd-photo"]').inner_text())

    def test_reminders_carry_names_without_amounts(self):
        page = self.app("/")
        sent = [json.loads(m) for m in page.evaluate("window.__sent") if '"reminders"' in m]
        items = [i for i in sent[-1]["items"] if i["id"].startswith("w:")]
        self.assertTrue(items)
        for i in items:
            self.assertEqual((i["ch"], i["open"]), ("due", "check"))
            self.assertNotRegex(i["title"] + i["body"], r"\d[\d,]*원")


if __name__ == "__main__":
    unittest.main()
