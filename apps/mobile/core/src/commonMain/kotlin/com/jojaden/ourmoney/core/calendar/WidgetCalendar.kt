package com.jojaden.ourmoney.core.calendar

import com.jojaden.ourmoney.core.calc.isHoliday
import com.jojaden.ourmoney.core.calc.isSpecialDay
import com.jojaden.ourmoney.core.json.date
import com.jojaden.ourmoney.core.json.flag
import com.jojaden.ourmoney.core.json.text
import kotlinx.datetime.DatePeriod
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.daysUntil
import kotlinx.datetime.isoDayNumber
import kotlinx.datetime.plus
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.intOrNull

// 홈 화면 달력 위젯의 데이터. 로그인은 웹에만 있어서, 웹이 앱을 열어 둔 동안 달력 요약을 넘기고(type "calendar")
// 위젯은 그 요약과 폰의 오늘 날짜로 그린다. 웹 쪽은 apps/web/src/lib/calendar.ts widgetCalendar().

/** 날짜 칸 아래 점 — 일정은 입력한 사람, 월급날은 그 사람, 카드값·이체는 나갈 돈 (웹 달력과 같은 색) */
enum class Dot { A, B, JOINT, OUT }

/** 다가오는 것 하나. note 는 웹이 만든 시간·금액 글("오후 7시", "+380만"), income 이면 초록. check 는 체크(카드값·이체·납부·할 일), done 은 끝낸 체크, auto 는 저절로 나가는 고정비 */
data class UpItem(
    val start: LocalDate,
    val end: LocalDate,
    val title: String,
    val dot: Dot,
    val note: String,
    val income: Boolean,
    val check: Boolean = false,
    val done: Boolean = false,
    val auto: Boolean = false,
)

/** 그날 체크 — 끝낸 수 / 전체 수 */
data class CheckCount(val done: Int, val total: Int) {
    val all: Boolean get() = total > 0 && done >= total
}

/** 웹이 넘긴 달력 요약 — [from, to] 날짜의 점과 체크 수, 다가오는 것, 보낼 것과 쓸 수 있는 돈(예전 웹이면 null), 넘긴 시각 */
data class WidgetCalendar(
    val from: LocalDate,
    val to: LocalDate,
    val dots: Map<LocalDate, List<Dot>>,
    val up: List<UpItem>,
    val checks: Map<LocalDate, CheckCount> = emptyMap(),
    val send: List<SendItem>? = null,
    val money: WidgetMoney? = null,
    val at: LocalDateTime? = null,
) {
    /** 요약이 그 날짜를 담고 있나 (오래 앱을 안 열면 이번 달이 범위 밖일 수 있다) */
    operator fun contains(date: LocalDate): Boolean = date >= from && date <= to

    /** 오늘 이후(진행 중 포함) 가까운 순서로 n 개 */
    fun upcoming(today: LocalDate, n: Int): List<UpItem> = up.filter { it.end >= today }.sortedBy { it.start }.take(n)

    /** 일정만(체크 아님) */
    fun upcomingEvents(today: LocalDate, n: Int): List<UpItem> = up.filter { it.end >= today && !it.check }.sortedBy { it.start }.take(n)

    /** 체크만 — 아직 안 끝낸 것을 앞에, 끝낸 것은 뒤에 두고 각각 가까운 순서로 */
    fun upcomingChecks(today: LocalDate, n: Int): List<UpItem> =
        up.filter { it.end >= today && it.check }.sortedWith(compareBy<UpItem> { it.done }.thenBy { it.start }).take(n)

    /** 이번 주·오늘 한눈에 위젯의 목록 — 일정·카드값·할 일·고정비를 날짜순으로, 끝낸 것은 뺀다 */
    fun agenda(today: LocalDate): List<UpItem> = up.filter { it.end >= today && !it.done }.sortedBy { maxOf(it.start, today) }

    /** 그날의 대표 하나 (여러 날 일정은 걸친 날마다) */
    fun onDay(d: LocalDate): List<UpItem> = up.filter { !it.done && d >= it.start && d <= it.end }

    /** 일정과 체크를 섞어 n 개 — 일정 먼저 절반, 나머지는 체크. 한쪽이 모자라면 다른 쪽으로 채운다 */
    fun mix(today: LocalDate, n: Int): List<UpItem> {
        val events = upcomingEvents(today, n)
        val checks = upcomingChecks(today, n)
        val eventShare = minOf(events.size, (n + 1) / 2)
        val checkShare = minOf(checks.size, n - eventShare)
        val eventCount = minOf(events.size, n - checkShare)
        return events.take(eventCount) + checks.take(checkShare)
    }
}

private const val MAX_JSON = 200_000
private const val MAX_SPAN_DAYS = 120
private const val MAX_UP = 30
private const val MAX_CHECKS = 99
private val DOTS = mapOf("a" to Dot.A, "b" to Dot.B, "joint" to Dot.JOINT, "out" to Dot.OUT)

/** 웹이 보낸 글을 검사해서 읽는다. 모양이 틀린 칸·줄은 버리고, 전체가 틀리면 null */
fun parseWidgetCalendar(json: String): WidgetCalendar? {
    if (json.length > MAX_JSON) return null
    val o = runCatching { Json.parseToJsonElement(json) as? JsonObject }.getOrNull() ?: return null
    val from = o.date("from") ?: return null
    val to = o.date("to") ?: return null
    if (to < from || from.daysUntil(to) > MAX_SPAN_DAYS) return null
    val dots = (o["days"] as? JsonObject).orEmpty().mapNotNull { (k, v) ->
        val d = date(k)?.takeIf { it >= from && it <= to } ?: return@mapNotNull null
        val list = (v as? JsonArray).orEmpty().mapNotNull { DOTS[(it as? JsonPrimitive)?.content] }.distinct().take(3)
        if (list.isEmpty()) null else d to list
    }.toMap()
    val up = (o["up"] as? JsonArray).orEmpty().take(MAX_UP).mapNotNull { e ->
        val x = e as? JsonObject ?: return@mapNotNull null
        val s = x.date("s") ?: return@mapNotNull null
        val end = x.date("e")?.takeIf { it >= s } ?: s
        val title = x.text("t", 40).takeIf { it.isNotBlank() } ?: return@mapNotNull null
        val check = x.flag("k")
        UpItem(s, end, title, DOTS[x.text("c", 8)] ?: Dot.JOINT, x.text("n", 20), (x["in"] as? JsonPrimitive)?.booleanOrNull == true, check, check && x.flag("d"), check && x.flag("f"))
    }
    val checks = (o["chk"] as? JsonObject).orEmpty().mapNotNull { (k, v) ->
        val d = date(k)?.takeIf { it >= from && it <= to } ?: return@mapNotNull null
        val pair = (v as? JsonArray) ?: return@mapNotNull null
        val done = (pair.getOrNull(0) as? JsonPrimitive)?.intOrNull ?: return@mapNotNull null
        val total = (pair.getOrNull(1) as? JsonPrimitive)?.intOrNull ?: return@mapNotNull null
        if (total !in 1..MAX_CHECKS || done !in 0..total) null else d to CheckCount(done, total)
    }.toMap()
    return WidgetCalendar(from, to, dots, up, checks, parseSend(o), parseMoney(o), parseAt(o))
}

/** 그 달의 칸: 일요일부터 시작하는 주 단위, 그 달이 아닌 칸은 null (애플 달력 위젯처럼 비워 둔다) */
fun monthCells(year: Int, month: Int): List<LocalDate?> {
    val first = LocalDate(year, month, 1)
    val lead = first.dayOfWeek.isoDayNumber % 7 // 일요일 0
    val length = first.daysUntil(first.plus(DatePeriod(months = 1)))
    val cells = (lead + length + 6) / 7 * 7
    return List(cells) { i -> (i - lead).takeIf { it in 0 until length }?.let { first.plus(DatePeriod(days = it)) } }
}

/** 그 날이 든 주의 일요일부터 토요일 */
fun weekOf(d: LocalDate): List<LocalDate> {
    val sunday = d.plus(DatePeriod(days = -(d.dayOfWeek.isoDayNumber % 7)))
    return List(7) { sunday.plus(DatePeriod(days = it)) }
}

/** 일요일·토요일 */
fun isSunday(d: LocalDate) = d.dayOfWeek == DayOfWeek.SUNDAY
fun isSaturday(d: LocalDate) = d.dayOfWeek == DayOfWeek.SATURDAY

/** 날짜 숫자 색 — 웹 달력과 같은 순서: 일요일·공휴일 빨강, 기념일 초록(토요일이어도), 토요일 파랑 */
enum class DayTone { RED, GREEN, BLUE, PLAIN }

fun dayTone(d: LocalDate): DayTone {
    val s = d.toString()
    return when {
        isSunday(d) || isHoliday(s) -> DayTone.RED
        isSpecialDay(s) -> DayTone.GREEN
        isSaturday(d) -> DayTone.BLUE
        else -> DayTone.PLAIN
    }
}
