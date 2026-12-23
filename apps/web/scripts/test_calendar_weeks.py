"""마지막 주 검사 — 달력의 마지막 주까지 보이고 눌리는가. 데모 정적 빌드에서 python3 scripts/test_calendar_weeks.py"""
import re
import unittest

from calendar_harness import CalendarCase

NOV = "2025-11-17T10:00:00+09:00"
FEB = "2026-02-17T10:00:00+09:00"
BUSY = [{"id": f"busy{i}", "title": f"약속 자리 {i}", "start_date": "2025-12-31", "start_time": f"1{i}:00"} for i in range(6)]
ONE = [{"id": "one", "title": "송년회", "start_date": "2025-12-31"}]
BIG = [{"id": "big", "date": "2025-12-31", "amount": 123456789, "memo": "이사 잔금"}]

# floor: 하단 막대 윗변(레일이 있으면 화면 아래). hits: 아래로 끝까지 민 뒤 마지막 주 칸 가운데가 정말 그 칸인가
MEASURE = """() => {
  const r = (e) => e.getBoundingClientRect(), grid = document.querySelector(".cal-grid"), days = [...document.querySelectorAll(".cal-day")];
  const fab = document.querySelector(".fab"), bar = fab && r(fab).height ? r(fab).top : innerHeight;
  const weeks = []; for (let i = 0; i < days.length; i += 7) weeks.push(r(days[i]).height);
  const first = r(days.at(-1)).bottom;
  grid.scrollTop = grid.scrollHeight;
  const last = days.slice(-7).map(r);
  const hits = days.slice(-7).map((d, i) => d.contains(document.elementFromPoint(last[i].x + last[i].width / 2, last[i].y + last[i].height / 2)));
  const inside = (e, box) => r(e).right <= box.right + 0.5 && r(e).left >= box.left - 0.5;
  const cut = days.flatMap((d) => [...d.querySelectorAll(".amt, .cal-over:not([hidden])")].filter((e) => !inside(e, r(d)) || r(e).bottom > r(d).bottom + 0.5 || e.scrollWidth > e.clientWidth + 1).map((e) => `${d.getAttribute("aria-label").slice(0, 12)} ${e.textContent}`));
  const over = days.flatMap((d) => { const n = d.querySelector(".cal-events"); return [...n.querySelectorAll(".cal-item:not([hidden])")].filter((e) => r(e).bottom > r(n).bottom + 0.5).map((e) => e.textContent); });
  grid.scrollTop = 0;
  return { weeks, first, bottom: last[0].bottom, bar, scroll: grid.scrollHeight - grid.clientHeight, hits, cut, over, wide: document.documentElement.scrollWidth - innerWidth };
}"""


class CalendarWeeks(CalendarCase):
    def check(self, page, scroll=False):
        m = page.evaluate(MEASURE)
        self.assertTrue(all(m["hits"]), m)
        self.assertLessEqual(m["bottom"], m["bar"], m)
        self.assertEqual((m["cut"], m["over"]), ([], []), m)
        self.assertLessEqual(m["wide"], 0, m)
        if not scroll:
            self.assertLessEqual(m["first"], m["bar"], m)
            self.assertLessEqual(m["scroll"], 1, m)
        return m

    def pick(self, page, nth):
        page.locator(".cal-day").nth(nth).click()
        page.locator(".cal-panel").wait_for(timeout=5000)

    def test_default_month_has_even_weeks_and_last_day_opens(self):
        page = self.open(events=ONE)
        weeks = self.check(page)["weeks"]
        self.assertEqual(len(weeks), 5)
        self.assertLessEqual(max(weeks) - min(weeks), 1)
        self.pick(page, 31)
        self.assertIn("12월 31일", page.locator(".cal-panel").inner_text())

    def test_default_month_fits_common_phones(self):
        for size in ((320, 568), (360, 640), (360, 800), (412, 915), (430, 932), (768, 1024), (844, 390), (1280, 800)):
            with self.subTest(size=size):
                self.check(self.open(*size), scroll=size in ((320, 568), (844, 390)))

    def test_busy_last_day_keeps_amount_and_count(self):
        for size in ((320, 568), (360, 640), (390, 844)):
            with self.subTest(size=size):
                page = self.open(*size, events=BUSY, spendings=BIG)
                self.check(page, scroll=True)
                cell = page.locator(".cal-day").nth(31)
                self.assertIn("6,789", cell.inner_text())
                names = cell.locator(".cal-item:not([hidden])").count()
                self.assertLessEqual(names, 2 if size[1] <= 685 else 3)
                self.assertEqual(int(cell.locator(".cal-over").inner_text().lstrip("+")), 6 - names)
                self.pick(page, 31)
                self.assertIn("일정 6개", page.locator(".cal-panel").inner_text())

    def test_four_and_six_week_months(self):
        ends = [{"id": f"end{d}", "title": "모임", "start_date": d} for d in ("2025-11-30", "2025-12-01", "2026-02-28")]
        for now, count, last, last_label, out, out_label in ((NOV, 6, 35, "11월 30일", 36, "12월 1일"), (FEB, 4, 27, "2월 28일", None, None)):
            with self.subTest(now=now):
                page = self.open(now=now, events=ends)
                self.assertEqual(len(self.check(page)["weeks"]), count)
                self.pick(page, last)
                self.assertIn(last_label, page.locator(".cal-panel").inner_text())
                if out is not None:
                    page = self.open(now=now, events=ends)
                    self.pick(page, out)
                    self.assertIn(out_label, page.locator(".cal-panel").inner_text())

    def test_large_text_reaches_last_week(self):
        for zoom in (1.15, 1.25, 1.5, 2):
            for size in ((390, 844), (320, 568)):
                with self.subTest(zoom=zoom, size=size):
                    page = self.open(*size, zoom=zoom, events=ONE)
                    self.check(page, scroll=True)
                    self.pick(page, 31)

    def test_layer_hides_and_restores_money(self):
        page = self.open()
        text = page.locator(".cal-grid").inner_text()
        for name, seen in (("일정만", False), ("일정과 체크", True)):
            page.get_by_role("button", name=re.compile("^표시 항목")).click()
            page.get_by_role("radio", name=name).click()
            page.go_back()
            page.wait_for_timeout(500)
            self.assertEqual(page.locator(".cal-day .amt, .cal-pay").count() > 0, seen)
        self.assertEqual(page.locator(".cal-grid").inner_text(), text)

    def test_text_contrast(self):
        js = """() => {
          const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
          const rgb = (c, under) => { probe.globalAlpha = 1; probe.fillStyle = under; probe.fillRect(0, 0, 1, 1); probe.fillStyle = c; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3); };
          const lum = (c) => c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
          const token = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
          const out = {};
          for (const [cls, name] of [[".cal-item.hol", "공휴일"], [".cal-item.sp", "기념일"], [".cal-day.sun:not(.out) .n", "일요일"], [".cal-day .amt.in", "들어올 돈"], [".cal-day:not(.out) .amt", "쓴 돈"]]) {
            const el = [...document.querySelectorAll(cls)].find((e) => !e.closest(".out"));
            const fg = getComputedStyle(el).color;
            for (const bg of ["--bg-grouped", "--bg-base", "--brand-soft"]) {
              const under = token(bg), [a, b] = [lum(rgb(fg, under)), lum(rgb(under, under))].sort((x, y) => y - x);
              out[`${name} ${bg}`] = +((a + 0.05) / (b + 0.05)).toFixed(2);
            }
          }
          return out;
        }"""
        for theme in ("light", "dark"):
            ratios = self.open(theme=theme).evaluate(js)
            print(theme, ratios)
            self.assertEqual({k: v for k, v in ratios.items() if v < 4.5}, {})


if __name__ == "__main__":
    unittest.main()
