package com.jojaden.ourmoney.widget

import android.os.Build
import com.jojaden.ourmoney.DsColors
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.ColorFilter
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalSize
import androidx.glance.action.ActionParameters
import androidx.glance.action.actionParametersOf
import androidx.glance.action.actionStartActivity
import androidx.glance.action.clickable
import androidx.glance.action.Action
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.cornerRadius
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.TextDecoration
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import com.jojaden.ourmoney.MainActivity
import com.jojaden.ourmoney.R
import com.jojaden.ourmoney.core.calendar.CheckCount
import com.jojaden.ourmoney.core.calendar.DayTone
import com.jojaden.ourmoney.core.calendar.Dot
import com.jojaden.ourmoney.core.calendar.UpItem
import com.jojaden.ourmoney.core.calendar.WidgetCalendar
import com.jojaden.ourmoney.core.calendar.dayTone
import com.jojaden.ourmoney.core.calendar.monthCells
import kotlinx.datetime.DatePeriod
import kotlinx.datetime.LocalDate
import kotlinx.datetime.isoDayNumber
import kotlinx.datetime.number
import kotlinx.datetime.plus

// 달력 위젯 화면. 색은 tokens.json 에서 만든 DsColors(위젯은 CSS 변수를 못 읽는다).
// 테마는 웹 설정 › 화면을 따른다: 밝게·어둡게는 그 색으로, 기기 설정은 폰의 다크 모드에 맞춰 런처가 고른다(낮·밤 색 둘 다 넘김).

/** 사람·버킷 색 — 테마와 상관없이 같다 */
internal object C {
    val a = Color(DsColors.PERSON_A)
    val b = Color(DsColors.PERSON_B)
    val joint = Color(DsColors.PERSON_JOINT)
    val out = Color(DsColors.BUCKET_FIXED)
    val allowance = Color(DsColors.BUCKET_ALLOWANCE)
    val brand = Color(DsColors.BRAND)
    val onPrimary = ColorProvider(Color(DsColors.ON_BRAND)) // 노란 오늘 위 글자
}

/** 테마를 따르는 색 (라이트 값, 다크 값) */
internal class Pal(private val theme: String) {
    private fun c(day: Long, night: Long): ColorProvider = when (theme) {
        "dark" -> ColorProvider(Color(night))
        "system" -> androidx.glance.color.ColorProvider(Color(day), Color(night))
        else -> ColorProvider(Color(day))
    }
    val text = c(DsColors.LABEL_1, DsColors.LABEL_1_DARK)
    val faint = c(DsColors.LABEL_2, DsColors.LABEL_2_DARK)
    val muted = c(DsColors.LABEL_2, DsColors.LABEL_2_DARK)
    val accentInk = c(DsColors.BRAND_INK, DsColors.BRAND_INK_DARK)
    val sunday = c(DsColors.NEGATIVE, DsColors.NEGATIVE_DARK)
    val saturday = c(DsColors.CALENDAR_SATURDAY, DsColors.CALENDAR_SATURDAY_DARK)
    val positive = c(DsColors.POSITIVE, DsColors.POSITIVE_DARK)
    /** 막대의 빈 부분·저절로 나가는 돈의 바탕 */
    val track = c(DsColors.FILL_3, DsColors.FILL_3_DARK)
    /** 바탕(surface)·나눔선(rule) — 모서리·밤 색을 런처가 고르도록 drawable 로 */
    val bg = when (theme) {
        "dark" -> R.drawable.widget_bg_dark
        "system" -> R.drawable.widget_bg_auto
        else -> R.drawable.widget_bg
    }
    val rule = when (theme) {
        "dark" -> R.drawable.widget_rule_dark
        "system" -> R.drawable.widget_rule_auto
        else -> R.drawable.widget_rule
    }
}

internal val LocalPal = staticCompositionLocalOf { Pal("light") }

internal fun Dot.color() = when (this) {
    Dot.A -> C.a
    Dot.B -> C.b
    Dot.JOINT -> C.joint
    Dot.OUT -> C.out
}

internal val WEEK = listOf("일", "월", "화", "수", "목", "금", "토")
internal val WEEKDAY = listOf("월요일", "화요일", "수요일", "목요일", "금요일", "토요일", "일요일")

internal fun style(size: TextUnit, color: ColorProvider, bold: Boolean = false, strike: Boolean = false) =
    TextStyle(
        color = color,
        fontSize = size,
        fontWeight = if (bold) FontWeight.Bold else FontWeight.Normal,
        textDecoration = if (strike) TextDecoration.LineThrough else null,
    )

/** 앱을 여는 동작 — 어느 화면으로(MainActivity.OPEN_*) */
internal fun openApp(to: String): Action = actionStartActivity<MainActivity>(actionParametersOf(ActionParameters.Key<String>(MainActivity.OPEN) to to))

/** 위젯 한 장 — 버튼이 아닌 곳을 누르면 그 위젯에 맞는 화면. theme 은 light · dark · system. kind 가 null 이면 놓인 크기를 따른다 */
@Composable
fun CalendarContent(cal: WidgetCalendar?, today: LocalDate, theme: String, kind: WidgetKind? = null) {
    val pal = Pal(theme)
    val size = LocalSize.current
    val wide = kind?.wide ?: (size.width >= 250.dp)
    val tall = kind == WidgetKind.LARGE || (kind == null && size.height >= 260.dp)
    // 2×1 은 높이가 낮은 런처가 많아 안쪽 여백과 글자를 줄인다
    val low = (kind == WidgetKind.TODAY || kind == WidgetKind.SEND) && !roomFor(100.dp)
    val rounded = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        GlanceModifier.cornerRadius(android.R.dimen.system_app_widget_background_radius)
    } else {
        GlanceModifier
    }
    CompositionLocalProvider(LocalPal provides pal) {
        Box(
            GlanceModifier.fillMaxSize().appWidgetBackground().background(ImageProvider(pal.bg)).then(rounded)
                .clickable(openApp(kind?.opens ?: MainActivity.OPEN_CALENDAR)).padding(if (wide) 16.dp else if (low) 10.dp else 12.dp),
        ) {
            when (kind) {
                WidgetKind.TODAY -> Today(cal, today, low)
                WidgetKind.SEND -> Send(cal, today, low)
                WidgetKind.ALLOWANCE -> Allowance(cal, today)
                WidgetKind.WEEK -> Week(cal, today)
                WidgetKind.GLANCE -> Glance(cal, today)
                else -> when {
                    wide && tall -> Large(cal, today)
                    wide -> Medium(cal, today)
                    else -> MonthGrid(cal, today, dots = false, header = true)
                }
            }
        }
    }
}

/** 오늘(2×1): 왼쪽 요일·날짜, 오른쪽 가장 가까운 일정 하나 */
@Composable
private fun Today(cal: WidgetCalendar?, today: LocalDate, low: Boolean) {
    val pal = LocalPal.current
    Row(GlanceModifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
        Column {
            Text(WEEKDAY[today.dayOfWeek.isoDayNumber - 1], style = style(if (low) 11.sp else 12.sp, pal.accentInk, bold = true))
            Text("${today.day}", style = style(if (low) 26.sp else 34.sp, pal.text, bold = true))
        }
        Spacer(GlanceModifier.width(12.dp))
        Box(GlanceModifier.defaultWeight()) { UpList(cal, today, 1, compact = true) }
    }
}

/** 넓게(4×2): 왼쪽 오늘 + 다가오는 두 개, 오른쪽 이번 달 */
@Composable
private fun Medium(cal: WidgetCalendar?, today: LocalDate) {
    val pal = LocalPal.current
    Row(GlanceModifier.fillMaxSize()) {
        Column(GlanceModifier.defaultWeight().fillMaxHeight()) {
            Text(WEEKDAY[today.dayOfWeek.isoDayNumber - 1], style = style(12.sp, pal.accentInk, bold = true))
            Text("${today.day}", style = style(34.sp, pal.text, bold = true))
            Spacer(GlanceModifier.height(4.dp))
            UpList(cal, today, 2, mixed = true)
        }
        Spacer(GlanceModifier.width(14.dp))
        Box(GlanceModifier.width(LocalSize.current.width * 0.46f).fillMaxHeight()) {
            MonthGrid(cal, today, dots = false, header = true)
        }
    }
}

/** 크게(4×4): 이번 달(점 포함) + 다가오는 세 개 */
@Composable
private fun Large(cal: WidgetCalendar?, today: LocalDate) {
    Column(GlanceModifier.fillMaxSize()) {
        Box(GlanceModifier.defaultWeight().fillMaxWidth()) {
            MonthGrid(cal, today, dots = true, header = true)
        }
        Spacer(GlanceModifier.height(8.dp))
        Box(GlanceModifier.fillMaxWidth().height(1.dp).background(ImageProvider(LocalPal.current.rule))) {}
        Spacer(GlanceModifier.height(8.dp))
        Row(GlanceModifier.fillMaxWidth()) {
            Column(GlanceModifier.defaultWeight()) {
                SectionLabel("일정")
                UpList(cal, today, 2, kind = ListKind.EVENT)
            }
            Spacer(GlanceModifier.width(12.dp))
            Column(GlanceModifier.defaultWeight()) {
                SectionLabel("체크")
                UpList(cal, today, 2, kind = ListKind.CHECK)
            }
        }
    }
}

/** 목록 위의 작은 이름 — 일정과 체크를 두 열로 나눌 때 */
@Composable
private fun SectionLabel(text: String) {
    Text(text, style = style(10.sp, LocalPal.current.faint, bold = true))
    Spacer(GlanceModifier.height(3.dp))
}

/** 이번 달 칸 — 오늘은 노란 동그라미, 일요일·공휴일 빨강·기념일 초록·토요일 파랑, 그 달이 아닌 칸은 비운다 */
@Composable
private fun MonthGrid(cal: WidgetCalendar?, today: LocalDate, dots: Boolean, header: Boolean) {
    val pal = LocalPal.current
    val cells = monthCells(today.year, today.month.number)
    val small = !dots
    val num = if (small) 10.sp else 13.sp
    val circle: Dp = if (small) 16.dp else 24.dp
    Column(GlanceModifier.fillMaxSize()) {
        if (header) {
            Text("${today.month.number}월", style = style(if (small) 12.sp else 15.sp, pal.accentInk, bold = true))
            Spacer(GlanceModifier.height(if (small) 2.dp else 6.dp))
        }
        Row(GlanceModifier.fillMaxWidth()) {
            WEEK.forEachIndexed { i, w ->
                Box(GlanceModifier.defaultWeight(), contentAlignment = Alignment.Center) {
                    Text(w, style = style(if (small) 9.sp else 11.sp, dayColor(i, pal.faint, pal)))
                }
            }
        }
        cells.chunked(7).forEach { week ->
            Row(GlanceModifier.fillMaxWidth().defaultWeight(), verticalAlignment = Alignment.CenterVertically) {
                week.forEach { d ->
                    Box(GlanceModifier.defaultWeight().fillMaxHeight(), contentAlignment = Alignment.Center) {
                        if (d != null) Day(d, d == today, num, circle, marksOf(cal, d), small)
                    }
                }
            }
        }
    }
}

internal fun dayColor(index: Int, base: ColorProvider, pal: Pal) = when (index) {
    0 -> pal.sunday
    6 -> pal.saturday
    else -> base
}

/** 날짜 아래 표시: 일정은 사람 색 점(최대 둘), 체크는 색 없는 고리(안 끝낸 게 있으면 빈 고리, 모두 끝냈으면 노랗게 채움).
 * auto: 남은 것이 모두 저절로 나가는 돈이라 고리 대신 회색 점 (사람이 할 것만 고리로 그리는 위젯) */
internal class Marks(val events: List<Dot>, val check: CheckCount?, val auto: Boolean = false)

internal fun marksOf(cal: WidgetCalendar?, d: LocalDate): Marks? {
    val raw = cal?.dots?.get(d).orEmpty()
    val events = raw.filter { it != Dot.OUT }.take(2)
    // 옛 요약(체크 수가 없는)은 나갈 돈 점이 체크였다
    val check = cal?.checks?.get(d) ?: if (Dot.OUT in raw) CheckCount(0, 1) else null
    return if (events.isEmpty() && check == null) null else Marks(events, check)
}

@Composable
internal fun Day(d: LocalDate, isToday: Boolean, num: TextUnit, circle: Dp, marks: Marks?, small: Boolean) {
    val pal = LocalPal.current
    val color = when (dayTone(d)) {
        DayTone.RED -> pal.sunday
        DayTone.GREEN -> pal.positive
        DayTone.BLUE -> pal.saturday
        DayTone.PLAIN -> pal.text
    }
    val dot = if (small) 3.dp else 4.dp
    val ring = if (small) 5.dp else 6.dp
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Box(
            (if (isToday) GlanceModifier.background(ImageProvider(R.drawable.widget_today)) else GlanceModifier).size(circle),
            contentAlignment = Alignment.Center,
        ) {
            Text("${d.day}", style = style(num, if (isToday) C.onPrimary else color, bold = isToday))
        }
        if (marks != null) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                marks.events.forEachIndexed { i, e ->
                    if (i > 0) Spacer(GlanceModifier.width(2.dp))
                    Image(ImageProvider(R.drawable.widget_dot), null, GlanceModifier.size(dot), colorFilter = ColorFilter.tint(ColorProvider(e.color())))
                }
                if (marks.check != null) {
                    if (marks.events.isNotEmpty()) Spacer(GlanceModifier.width(3.dp))
                    if (marks.check.all) {
                        Image(ImageProvider(R.drawable.widget_dot), null, GlanceModifier.size(ring), colorFilter = ColorFilter.tint(ColorProvider(C.joint)))
                    } else {
                        Image(ImageProvider(if (marks.auto) R.drawable.widget_dot else R.drawable.widget_ring), null, GlanceModifier.size(if (marks.auto) dot else ring), colorFilter = ColorFilter.tint(pal.muted))
                    }
                }
            }
        }
    }
}

/** 다가오는 목록의 종류: 전부 · 일정만 · 체크만 */
private enum class ListKind { ALL, EVENT, CHECK }

/** 다가오는 것 — 일정은 왼쪽 색 막대(누구), 체크는 앞의 고리(끝낸 것은 채우고 줄을 그어 흐리게). 이름, 언제 · 금액/시간 */
@Composable
private fun UpList(cal: WidgetCalendar?, today: LocalDate, n: Int, compact: Boolean = false, kind: ListKind = ListKind.ALL, mixed: Boolean = false) {
    val pal = LocalPal.current
    val items = when {
        cal == null -> emptyList()
        mixed -> cal.mix(today, n)
        kind == ListKind.EVENT -> cal.upcomingEvents(today, n)
        kind == ListKind.CHECK -> cal.upcomingChecks(today, n)
        else -> cal.upcoming(today, n)
    }
    if (items.isEmpty()) {
        val none = when (kind) {
            ListKind.CHECK -> "남은 체크가 없어요"
            ListKind.EVENT -> "다가오는 일정이 없어요"
            ListKind.ALL -> "다가오는 일정이 없어요"
        }
        Text(if (cal == null) "앱을 열면 일정이 보여요" else none, style = style(12.sp, pal.faint), maxLines = 2)
        return
    }
    Column(GlanceModifier.fillMaxWidth()) {
        items.forEachIndexed { i, item ->
            if (i > 0) Spacer(GlanceModifier.height(6.dp))
            UpRow(item, today, compact)
        }
    }
}

/** compact(좁은 칸)는 시간·금액을 제목 옆이 아니라 아래 줄에 붙여 제목이 잘리지 않게 한다 */
@Composable
private fun UpRow(item: UpItem, today: LocalDate, compact: Boolean = false) {
    val pal = LocalPal.current
    val gone = item.check && item.done
    Row(GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        if (item.check) {
            Box(GlanceModifier.width(10.dp).height(30.dp), contentAlignment = Alignment.Center) {
                if (item.done) {
                    Image(ImageProvider(R.drawable.widget_dot), null, GlanceModifier.size(8.dp), colorFilter = ColorFilter.tint(ColorProvider(C.joint)))
                } else {
                    Image(ImageProvider(R.drawable.widget_ring), null, GlanceModifier.size(8.dp), colorFilter = ColorFilter.tint(pal.muted))
                }
            }
        } else {
            Box(GlanceModifier.width(3.dp).height(30.dp).background(item.dot.color())) {}
        }
        Spacer(GlanceModifier.width(8.dp))
        Column(GlanceModifier.defaultWeight()) {
            Text(item.title, style = style(13.sp, if (gone) pal.faint else pal.text, bold = !gone, strike = gone), maxLines = 1)
            val sub = if (compact && item.note.isNotEmpty()) "${whenText(item, today)} · ${item.note}" else whenText(item, today)
            Text(sub, style = style(11.sp, pal.faint), maxLines = 1)
        }
        if (!compact && item.note.isNotEmpty()) {
            Spacer(GlanceModifier.width(6.dp))
            Text(item.note, style = style(12.sp, if (item.income) pal.positive else pal.muted, bold = item.income), maxLines = 1)
        }
    }
}

/** "오늘", "내일", "진행 중", "11월 25일 (수)" */
internal fun whenText(item: UpItem, today: LocalDate): String = when {
    item.start <= today && item.end > today && item.start != item.end -> "진행 중"
    item.start <= today -> "오늘"
    item.start == today.plus(DatePeriod(days = 1)) -> "내일"
    else -> "${item.start.month.number}월 ${item.start.day}일 (${WEEK[item.start.dayOfWeek.isoDayNumber % 7]})"
}
