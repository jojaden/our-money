package com.jojaden.ourmoney.core

import com.jojaden.ourmoney.core.calendar.parseWidgetCalendar
import com.jojaden.ourmoney.core.calendar.ready
import com.jojaden.ourmoney.core.calendar.weekOf
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class WidgetMoneyTest {
    private val head = """"from":"2026-12-01","to":"2027-01-31","days":{}"""
    private val day = LocalDate(2026, 12, 28)

    @Test
    fun 하루_몫은_폰의_오늘로_다시_나눈다() {
        val c = parseWidgetCalendar("""{$head,"at":"2026-12-28T09:12","money":{"joint":{"b":1200000,"s":1018400,"a":181600,"e":"2026-12-31"},"me":{"b":500000,"s":520000,"a":-20000,"e":"2026-12-31"}}}""")!!
        val m = c.money!!
        assertEquals(45_400, m.joint.perDay(day))
        assertEquals(181_600, m.joint.perDay(LocalDate(2026, 12, 31)))
        assertNull(m.joint.perDay(LocalDate(2027, 1, 1)))
        assertNull(m.me.perDay(day))
        assertEquals(1f, m.me.usedRatio)
        assertEquals(LocalDateTime(2026, 12, 28, 9, 12), c.at)
    }

    @Test
    fun 월급날부터_보낼_것은_그날이_되면_나온다() {
        val c = parseWidgetCalendar("""{$head,"send":[{"t":"생활비 통장","n":"60만원","d":"2026-12-28","f":null},{"t":"ISA","n":"50만원","d":"2027-01-25","f":"2027-01-25"},{"n":"이름 없음"}]}""")!!
        assertEquals(listOf("생활비 통장"), c.send!!.ready(day).map { it.title })
        assertEquals(2, c.send!!.ready(LocalDate(2027, 1, 25)).size)
    }

    @Test
    fun 예전_웹의_요약이면_돈과_보낼_것이_없다() {
        val c = parseWidgetCalendar("{$head}")!!
        assertNull(c.send)
        assertNull(c.money)
        assertNull(c.at)
    }

    @Test
    fun 한_주는_일요일부터() {
        assertEquals(LocalDate(2026, 12, 27), weekOf(day).first())
        assertEquals(LocalDate(2027, 1, 2), weekOf(day).last())
        assertEquals(LocalDate(2026, 12, 27), weekOf(LocalDate(2026, 12, 27)).first())
    }
}
