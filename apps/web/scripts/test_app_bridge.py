"""안드로이드 앱과 주고받는 것 — 위젯·폰 알림에 넘기는 내용, 위젯의 지출 기록으로 열기, 설정의 알림 종류."""
import json
import unittest

from calendar_harness import NOW, CalendarCase
from shots import open_route

UA = "Mozilla/5.0 (Linux; Android 15) Chrome/130.0 Mobile OurMoneyApp/1.4 OurMoneyCan/ics,csv,match,widget,remind,share,today"
BRIDGE = "window.__sent=[];window.OurMoneyApp={postMessage:(m)=>window.__sent.push(m),addEventListener(){},removeEventListener(){}}"


class AppBridge(CalendarCase):
    def app(self, path):
        ctx = self.browser.new_context(user_agent=UA, viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ko-KR", timezone_id="Asia/Seoul", reduced_motion="reduce")
        self.addCleanup(ctx.close)
        ctx.add_init_script(BRIDGE)
        page = ctx.new_page()
        page.set_default_timeout(8000)
        page.clock.set_fixed_time(NOW)
        open_route(page, self.base + path)
        page.wait_for_timeout(700)
        return page

    def sent(self, page, kind):
        out = [json.loads(m) for m in page.evaluate("window.__sent") if m.startswith("{")]
        return [m for m in out if m["type"] == kind]

    def test_widget_payload(self):
        page = self.app("/")
        m = self.sent(page, "calendar")[-1]
        self.assertEqual(m["at"], "2025-12-17T10:00")
        self.assertEqual(set(m["money"]), {"joint", "me"})
        self.assertTrue(m["send"] and all(x["t"] and x["n"].endswith("원") for x in m["send"]))
        self.assertLess(len(json.dumps(m, ensure_ascii=False)), 20000)
        self.assertTrue(self.sent(page, "reminders")[-1]["items"])

    def test_record_from_widget_cold(self):
        page = self.app("/ledger/?record=1")
        page.locator("[role=dialog]").wait_for()
        self.assertNotIn("record", page.url)
        page.go_back()
        page.wait_for_timeout(700)
        self.assertEqual(page.locator("[role=dialog]").count(), 0)
        self.assertIn("/ledger", page.url)

    def test_record_from_widget_open_app(self):
        page = self.app("/calendar/")
        page.evaluate("window.dispatchEvent(new CustomEvent('ourmoney-open',{detail:'record'}))")
        page.locator("[role=dialog]").wait_for()
        self.assertIn("/calendar", page.url)

    def test_notify_kinds(self):
        page = self.app("/settings/?s=notify")
        page.evaluate("window.dispatchEvent(new CustomEvent('ourmoney-notify-kinds',{detail:{event:true,payday:true,due:false,today:true}}));window.dispatchEvent(new CustomEvent('ourmoney-notify',{detail:true}))")
        page.wait_for_timeout(300)
        text = page.locator("section:has(#notify-h)").text_content()
        self.assertIn("오늘 요약", text)
        self.assertEqual(text.count("꺼 두었어요"), 1)


if __name__ == "__main__":
    unittest.main()
