package com.jojaden.ourmoney.core

import com.jojaden.ourmoney.core.calendar.CheckCount
import com.jojaden.ourmoney.core.calendar.Dot
import com.jojaden.ourmoney.core.calendar.DayTone
import com.jojaden.ourmoney.core.calendar.dayTone
import com.jojaden.ourmoney.core.calendar.monthCells
import com.jojaden.ourmoney.core.calendar.parseWidgetCalendar
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

// 홈 화면 달력 위젯 — 웹이 넘긴 요약 읽기, 달 칸 (값은 지어냈다)

class WidgetCalendarTest {
    private val json = """
        {"type":"calendar","from":"2026-11-01","to":"2026-12-31",
         "days":{"2026-11-05":["a","out","a","b","joint"],"2026-11-07":["zz"],"2027-01-02":["a"],"bad":["a"]},
         "up":[
           {"s":"2026-11-25","e":"2026-11-25","t":"현빈 월급날","c":"a","n":"+380만","in":true},
           {"s":"2026-11-09","e":"2026-11-12","t":"제주\n여행","c":"b","n":""},
           {"s":"2026-11-10","t":"지난 일","c":"joint"},
           {"s":"2026-11-30","t":"   "},
           {"t":"날짜 없음"}
         ]}
    """.trimIndent()

    @Test
    fun 점은_아는_색만_세_개까지_범위_안_날짜만() {
        val cal = parseWidgetCalendar(json)!!
        assertEquals(listOf(Dot.A, Dot.OUT, Dot.B), cal.dots[LocalDate(2026, 11, 5)])
        assertEquals(setOf(LocalDate(2026, 11, 5)), cal.dots.keys)
    }

    @Test
    fun 다가오는_것은_진행_중을_포함해_가까운_순서로() {
        val cal = parseWidgetCalendar(json)!!
        val up = cal.upcoming(LocalDate(2026, 11, 11), 5)
        assertEquals(listOf("제주여행", "현빈 월급날"), up.map { it.title })
        assertTrue(up[1].income)
        assertEquals(Dot.B, up[0].dot)
    }

    @Test
    fun 틀린_글이나_너무_긴_범위는_버린다() {
        assertNull(parseWidgetCalendar("not json"))
        assertNull(parseWidgetCalendar("""{"from":"2026-11-01"}"""))
        assertNull(parseWidgetCalendar("""{"from":"2026-01-01","to":"2026-12-31"}"""))
        assertNull(parseWidgetCalendar("""{"from":"2026-12-01","to":"2026-11-01"}"""))
    }

    @Test
    fun 범위_밖_달은_담지_않는다() {
        val cal = parseWidgetCalendar(json)!!
        assertTrue(LocalDate(2026, 12, 31) in cal)
        assertFalse(LocalDate(2027, 1, 1) in cal)
    }

    @Test
    fun 달_칸은_일요일부터_그_달이_아닌_칸은_비운다() {
        // 2026-11-01 은 일요일 → 앞 칸 없음, 30일 → 5주
        val nov = monthCells(2026, 11)
        assertEquals(35, nov.size)
        assertEquals(LocalDate(2026, 11, 1), nov[0])
        assertNull(nov[34])
        // 2026-08-01 은 토요일 → 앞 6칸 비움, 31일 → 6주
        val aug = monthCells(2026, 8)
        assertEquals(42, aug.size)
        assertNull(aug[5])
        assertEquals(LocalDate(2026, 8, 1), aug[6])
        assertEquals(LocalDate(2026, 8, 31), aug[36])
    }

    @Test
    fun 날짜_색은_공휴일_빨강_기념일_초록_토요일_파랑() {
        assertEquals(DayTone.RED, dayTone(LocalDate(2026, 12, 25))) // 크리스마스 (금)
        assertEquals(DayTone.RED, dayTone(LocalDate(2026, 9, 24))) // 추석 (목)
        assertEquals(DayTone.RED, dayTone(LocalDate(2026, 11, 22))) // 일요일
        assertEquals(DayTone.GREEN, dayTone(LocalDate(2026, 12, 24))) // 크리스마스 이브 (목)
        assertEquals(DayTone.GREEN, dayTone(LocalDate(2026, 3, 14))) // 화이트데이 (토) — 초록이 먼저
        assertEquals(DayTone.RED, dayTone(LocalDate(2027, 2, 14))) // 밸런타인데이가 일요일이면 빨강
        assertEquals(DayTone.BLUE, dayTone(LocalDate(2026, 11, 21))) // 토요일
        assertEquals(DayTone.PLAIN, dayTone(LocalDate(2026, 11, 18)))
    }

    // 체크 — 날짜별 [끝낸 수, 전체 수]와 다가오는 것의 k(체크)·d(끝냄)
    private val checkJson = """
        {"from":"2026-11-01","to":"2026-12-31",
         "days":{},
         "chk":{"2026-11-12":[1,3],"2026-11-13":[0,0],"2026-11-14":[4,3],"2026-11-15":["x",2],"2027-01-02":[1,1]},
         "up":[
           {"s":"2026-11-12","e":"2026-11-12","t":"치과","c":"b","n":"오후 3시"},
           {"s":"2026-11-12","e":"2026-11-12","t":"카드값","c":"out","n":"-85만","k":1,"d":1},
           {"s":"2026-11-13","e":"2026-11-13","t":"월세","c":"out","n":"-50만","k":1},
           {"s":"2026-11-14","e":"2026-11-14","t":"공과금","c":"out","n":"","k":true},
           {"s":"2026-11-14","e":"2026-11-14","t":"모임","c":"joint","n":"","d":1}
         ]}
    """.trimIndent()

    @Test
    fun 체크_수는_맞는_것만_범위_안_날짜만() {
        val cal = parseWidgetCalendar(checkJson)!!
        assertEquals(mapOf(LocalDate(2026, 11, 12) to CheckCount(1, 3)), cal.checks)
        assertFalse(cal.checks.getValue(LocalDate(2026, 11, 12)).all)
        assertTrue(CheckCount(3, 3).all)
    }

    @Test
    fun 끝냄은_체크일_때만_뜻이_있다() {
        val cal = parseWidgetCalendar(checkJson)!!
        val byTitle = cal.up.associateBy { it.title }
        assertTrue(byTitle.getValue("카드값").check && byTitle.getValue("카드값").done)
        assertTrue(byTitle.getValue("공과금").check && !byTitle.getValue("공과금").done)
        assertFalse(byTitle.getValue("모임").check)
        assertFalse(byTitle.getValue("모임").done)
    }

    @Test
    fun 체크는_안_끝낸_것이_앞에_일정과_따로_센다() {
        val cal = parseWidgetCalendar(checkJson)!!
        val today = LocalDate(2026, 11, 12)
        assertEquals(listOf("치과", "모임"), cal.upcomingEvents(today, 5).map { it.title })
        assertEquals(listOf("월세", "공과금", "카드값"), cal.upcomingChecks(today, 5).map { it.title })
    }

    @Test
    fun 섞어_보일_때는_일정_먼저_절반_모자라면_다른_쪽으로() {
        val cal = parseWidgetCalendar(checkJson)!!
        val today = LocalDate(2026, 11, 12)
        assertEquals(listOf("치과", "월세"), cal.mix(today, 2).map { it.title })
        assertEquals(listOf("치과", "모임", "월세"), cal.mix(today, 3).map { it.title })
        assertEquals(listOf("치과", "모임", "월세", "공과금", "카드값"), cal.mix(today, 9).map { it.title })
    }

    @Test
    fun 옛_요약에는_체크가_없어도_읽힌다() {
        val cal = parseWidgetCalendar(json)!!
        assertTrue(cal.checks.isEmpty())
        assertTrue(cal.up.none { it.check })
    }
}
