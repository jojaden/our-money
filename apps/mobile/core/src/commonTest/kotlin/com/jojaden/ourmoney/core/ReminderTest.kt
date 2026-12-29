package com.jojaden.ourmoney.core

import com.jojaden.ourmoney.core.remind.Reminder
import com.jojaden.ourmoney.core.remind.ReminderState
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ReminderTest {
    private val zone = TimeZone.of("Asia/Seoul")
    private fun t(s: String) = LocalDateTime.parse(s)
    private fun r(id: String, at: String, ch: String = "event") = Reminder(id, t(at), ch, id, "", "calendar")
    private fun ReminderState.ids(now: String) = due(t(now), zone).map { it.id }

    private val summary = r("t:a:2026-12-29", "2026-12-29T08:00")
    private val sameDay = r("e:x@2026-12-29:0", "2026-12-29T09:00")
    private val evening = r("d:a:2026-12-30", "2026-12-29T20:00", "due")

    @Test
    fun 요약을_띄웠으면_당일_알림은_띄우지_않는다() {
        val s = ReminderState(listOf(summary, sameDay))
        assertEquals(listOf(summary.id), s.ids("2026-12-29T08:03"))
        assertEquals(emptyList(), s.post(listOf(summary.id)).ids("2026-12-29T09:01"))
        assertEquals(listOf(summary.id), s.ids("2026-12-29T10:00")) // 늦게 켜서 둘이 함께 온 때
    }

    @Test
    fun 요약을_띄우지_못했으면_당일_알림이_나간다() {
        val s = ReminderState().replace(listOf(summary, sameDay), t("2026-12-29T08:30"))
        assertEquals(setOf(summary.id), s.skipped)
        assertEquals(listOf(sameDay.id), s.ids("2026-12-29T09:00"))
    }

    @Test
    fun 요약을_띄운_뒤에_적은_오늘_일정은_따로_알린다() {
        val new = r("e:new@2026-12-29:0", "2026-12-29T09:00")
        val s = ReminderState(listOf(summary, sameDay), posted = setOf(summary.id)).replace(listOf(summary, sameDay, new), t("2026-12-29T08:30"))
        assertEquals(listOf(new.id), s.ids("2026-12-29T09:00"))
        // 저장했다 읽거나 웹이 같은 목록을 다시 보내도 그대로
        val again = ReminderState.parse(s.toJson()).replace(listOf(summary, sameDay, new), t("2026-12-29T08:40"))
        assertEquals(listOf(new.id), again.ids("2026-12-29T09:00"))
    }

    @Test
    fun 요약보다_이른_일정은_요약이_있어도_따로_알린다() {
        val early = r("e:fly@2026-12-29:0", "2026-12-29T06:00")
        assertEquals(listOf(early.id), ReminderState(listOf(early, summary)).ids("2026-12-29T06:01"))
        // 9시 30분 일정 — 요약(8시)보다 늦게 울리지만 요약에는 없다
        val half = r("e:half@2026-12-29:0", "2026-12-29T08:30")
        assertEquals(listOf(half.id), ReminderState(listOf(half, summary), posted = setOf(summary.id)).ids("2026-12-29T08:31"))
    }

    @Test
    fun 늦어지는_알림은_앱을_열어도_사라지지_않는다() {
        val s = ReminderState(listOf(evening)).replace(listOf(evening), t("2026-12-29T20:05"))
        assertEquals(listOf(evening.id), s.ids("2026-12-29T20:05"))
    }

    @Test
    fun 자정을_넘기거나_여섯_시간이_지나면_띄우지_않는다() {
        val s = ReminderState(listOf(summary, evening))
        assertEquals(listOf(evening.id), s.ids("2026-12-29T23:59"))
        assertEquals(emptyList(), s.ids("2026-12-30T00:00"))
        assertEquals(emptyList(), s.ids("2026-12-29T14:01"))
    }

    @Test
    fun 알람은_늘_앞날의_것만_건다() {
        val s = ReminderState(listOf(summary, evening))
        assertEquals(t("2026-12-29T20:00"), s.next(t("2026-12-29T08:00")))
        assertNull(s.next(t("2026-12-29T20:00")))
    }

    @Test
    fun 없어진_할_일의_알림은_거둔다() {
        val s = ReminderState(listOf(summary, evening), posted = setOf(summary.id, evening.id))
        assertEquals(setOf(evening.id), s.gone(listOf(summary)))
        assertEquals(setOf(summary.id), s.replace(listOf(summary), t("2026-12-29T21:00")).posted)
    }

    @Test
    fun 저장했다_읽어도_같고_틀린_줄은_버린다() {
        val s = ReminderState(listOf(summary, evening), setOf(summary.id), setOf("x"))
        assertEquals(s, ReminderState.parse(s.toJson()))
        assertEquals(ReminderState(), ReminderState.parse("""{"items":[{"id":"""))
        val items = """[{"id":"a b","at":"2026-12-29T08:00","ch":"due","title":"x","open":"check"},{"id":"ok","at":"2026-12-29T08:00","ch":"due","title":"줄\n바꿈","open":"check"},{"id":"no","at":"2026-12-29T08:00","ch":"due","title":"x","open":"http://x"}]"""
        assertEquals(listOf("줄바꿈"), ReminderState.parseItems(items).map { it.title })
        assertTrue(ReminderState.parseItems("{}").isEmpty())
    }

    @Test
    fun 요약을_꺼_두면_당일_알림이_대신_나간다() {
        val s = ReminderState(listOf(summary, sameDay))
        assertEquals(listOf(sameDay.id), s.due(t("2026-12-29T09:01"), zone) { !it.isSummary }.map { it.id })
    }

    @Test
    fun 예전_파일을_옮겨도_띄운_것은_다시_띄우지_않는다() {
        val items = """[{"id":"d:a:2026-12-30","at":"2026-12-29T20:00","ch":"due","title":"x","body":"","open":"check"},{"id":"p:a","at":"2026-12-29T09:00","ch":"payday","title":"x","body":"","open":"check"}]"""
        val s = ReminderState.legacy(items, """["p:a"]""")
        assertEquals(emptyList(), s.ids("2026-12-29T09:30"))
        assertEquals(t("2026-12-29T20:00"), s.next(t("2026-12-29T09:30")))
        assertEquals(2, s.items.size)
    }

    @Test
    fun 요약은_오늘_요약_채널로_띄운다() {
        assertEquals("today", summary.channel)
        assertEquals("due", evening.channel)
    }
}
