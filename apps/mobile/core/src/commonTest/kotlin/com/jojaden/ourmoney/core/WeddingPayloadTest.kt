package com.jojaden.ourmoney.core

import com.jojaden.ourmoney.core.calendar.CheckCount
import com.jojaden.ourmoney.core.calendar.Dot
import com.jojaden.ourmoney.core.calendar.parseWidgetCalendar
import com.jojaden.ourmoney.core.remind.ReminderState
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

// 이미 설치된 앱은 웹만 새로 배포돼도 그대로다 — 웹이 넘기는 결혼 준비 날짜를 지금 읽는 꼴로 빠짐없이 읽는지 본다.
// 아래 두 글은 웹 시험(apps/web/src/lib/wedding-dates.test.mjs)이 실제로 넘길 것과 같은지 견준다 (값은 지어냈다)
class WeddingPayloadTest {
    private val reminderJson = """[{"id":"w:a:2025-11-21","at":"2025-11-20T20:00","ch":"due","title":"내일 결혼 준비 1건","body":"반지","open":"check"},
         {"id":"t:a:2025-11-21","at":"2025-11-21T08:00","ch":"due","title":"오늘 결혼 준비 1건","body":"반지","open":"check"},
         {"id":"w:a:2025-11-25","at":"2025-11-24T20:00","ch":"due","title":"내일 결혼 준비 2건","body":"예식장 잔금 · 청첩장 고르기","open":"check"},
         {"id":"t:a:2025-11-25","at":"2025-11-25T08:00","ch":"due","title":"오늘 결혼 준비 2건","body":"예식장 잔금 · 청첩장 고르기","open":"check"}]"""

    private val calendarJson = """{"type":"calendar","from":"2025-11-01","to":"2025-12-31","days":{"2025-11-10":["b"],"2025-11-21":["out"],"2025-11-25":["a","out"],"2025-11-26":["out"],"2025-12-10":["b"],"2025-12-24":["a"]},
         "chk":{"2025-11-21":[0,1],"2025-11-25":[0,2],"2025-11-26":[0,1]},
         "up":[{"s":"2025-11-21","e":"2025-11-21","t":"반지","c":"out","n":"","in":false,"k":1},
         {"s":"2025-11-25","e":"2025-11-25","t":"현빈 월급날","c":"a","n":"+380만","in":true},
         {"s":"2025-11-25","e":"2025-11-25","t":"예식장 잔금","c":"out","n":"−500만","in":false,"k":1},
         {"s":"2025-11-25","e":"2025-11-25","t":"청첩장 고르기","c":"out","n":"","in":false,"k":1},
         {"s":"2025-11-26","e":"2025-11-26","t":"예복 입어 보기","c":"out","n":"","in":false,"k":1},
         {"s":"2025-12-10","e":"2025-12-10","t":"예진 월급날","c":"b","n":"+320만","in":true},
         {"s":"2025-12-24","e":"2025-12-24","t":"현빈 월급날","c":"a","n":"+380만","in":true}]}"""

    @Test
    fun 결혼_준비_알림을_하나도_버리지_않고_읽어_그때_띄운다() {
        val list = ReminderState.parseItems(reminderJson)
        assertEquals(Regex("\"id\"").findAll(reminderJson).count(), list.size)
        assertTrue(list.all { it.ch == "due" && it.open == "check" })
        val due = ReminderState(list).due(LocalDateTime.parse("2025-11-24T20:01"), TimeZone.of("Asia/Seoul")).map { it.id }
        assertTrue("w:a:2025-11-25" in due, due.toString())
    }

    @Test
    fun 위젯은_결혼_준비를_안_끝낸_체크로_읽는다() {
        val cal = parseWidgetCalendar(calendarJson)!!
        val wedding = cal.up.filter { it.check }
        assertEquals(4, wedding.size)
        assertTrue(wedding.all { !it.done && !it.auto && it.dot == Dot.OUT })
        assertEquals(CheckCount(0, 2), cal.checks[LocalDate(2025, 11, 25)])
    }

    @Test
    fun 위젯은_같은_날_같은_이름_둘을_하나로_합치지_않는다() {
        val line = """{"s":"2025-11-26","e":"2025-11-26","t":"예복 입어 보기","c":"out","n":"","in":false,"k":1}"""
        val cal = parseWidgetCalendar(calendarJson.replace(line, "$line,$line"))!!
        assertEquals(2, cal.onDay(LocalDate(2025, 11, 26)).size)
    }
}
