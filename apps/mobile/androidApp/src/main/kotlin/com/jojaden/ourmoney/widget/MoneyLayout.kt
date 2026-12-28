package com.jojaden.ourmoney.widget

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.ColorFilter
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import androidx.glance.action.clickable
import androidx.glance.appwidget.LinearProgressIndicator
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
import androidx.glance.text.Text
import androidx.glance.unit.ColorProvider
import com.jojaden.ourmoney.MainActivity
import com.jojaden.ourmoney.R
import com.jojaden.ourmoney.core.calendar.Budget
import com.jojaden.ourmoney.core.calendar.Dot
import com.jojaden.ourmoney.core.calendar.SendItem
import com.jojaden.ourmoney.core.calendar.UpItem
import com.jojaden.ourmoney.core.calendar.WidgetCalendar
import com.jojaden.ourmoney.core.calendar.WidgetMoney
import com.jojaden.ourmoney.core.calendar.ready
import com.jojaden.ourmoney.core.calendar.weekOf
import kotlinx.datetime.DatePeriod
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.isoDayNumber
import kotlinx.datetime.number
import kotlinx.datetime.plus

// 보낼 것·내 용돈·이번 주·오늘 한눈에 위젯. 사람이 직접 보내야 하는 것만 고리로, 저절로 나가는 돈은 회색 막대로 그린다.

private const val OPEN_FIRST = "앱을 열면 여기에 보여요"

private fun won(n: Long) = "%,d원".format(n)

private fun dayText(d: LocalDate) = "${d.month.number}월 ${d.day}일"

/** 보낼 것 하나의 기한 — 웹 check.ts sendWhen 과 같은 말 */
private fun dueText(due: LocalDate?, today: LocalDate): String = when {
    due == null -> ""
    due < today -> "${dayText(due)} 지남"
    due == today -> "오늘까지"
    due == today.plus(DatePeriod(days = 1)) -> "내일까지"
    else -> "${dayText(due)}까지"
}

/** 넘겨받은 때 — 앱을 열지 않은 동안 쓴 돈은 아직 빠지지 않았다는 뜻으로 보여 준다 */
private fun stampText(at: LocalDateTime?, today: LocalDate): String = when {
    at == null -> ""
    at.date != today -> "${dayText(at.date)} 기준"
    else -> "${if (at.hour < 12) "오전" else "오후"} ${(at.hour + 11) % 12 + 1}:${at.minute.toString().padStart(2, '0')} 기준"
}

/** 폰에서 글자를 키워 둔 만큼 칸이 좁아진 것으로 본다 */
@Composable
internal fun roomFor(height: Dp): Boolean = LocalSize.current.height / LocalContext.current.resources.configuration.fontScale >= height

@Composable
private fun Head(title: String, side: String) {
    val pal = LocalPal.current
    Row(GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(title, style = style(12.sp, pal.accentInk, bold = true), maxLines = 1)
        Spacer(GlanceModifier.defaultWeight())
        Text(side, style = style(11.sp, pal.faint), maxLines = 1)
    }
}

/** 지출 기록 창을 바로 연다 */
@Composable
private fun RecordButton(text: String, modifier: GlanceModifier) {
    Box(
        modifier.height(48.dp).background(ImageProvider(R.drawable.widget_button)).clickable(openApp(MainActivity.OPEN_RECORD)),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, style = style(13.sp, C.onPrimary, bold = true), maxLines = 1)
    }
}

/** 보낼 것(2×1): 가장 먼저 보낼 것 하나와 남은 개수 */
@Composable
internal fun Send(cal: WidgetCalendar?, today: LocalDate, low: Boolean) {
    val pal = LocalPal.current
    val all = cal?.send
    val now = all.orEmpty().ready(today)
    val first = now.firstOrNull()
    Column(GlanceModifier.fillMaxSize()) {
        val due = dueText(first?.due, today)
        if (low && first != null) Head("보낼 것 ${now.size}개", due) else Head("보낼 것", if (first == null) "" else "${now.size}개 남음")
        Spacer(GlanceModifier.defaultWeight())
        if (first == null) {
            val next = all?.mapNotNull { it.from }?.minOrNull()
            Text(if (all == null) OPEN_FIRST else if (next != null) "${dayText(next)}에 보낼 것이 있어요" else "보낼 것을 다 보냈어요", style = style(13.sp, pal.text, bold = true), maxLines = 2)
            Spacer(GlanceModifier.defaultWeight())
            return@Column
        }
        Row(GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Image(ImageProvider(R.drawable.widget_ring), null, GlanceModifier.size(10.dp), colorFilter = ColorFilter.tint(pal.muted))
            Spacer(GlanceModifier.width(8.dp))
            Text(first.title, GlanceModifier.defaultWeight(), style = style(14.sp, pal.text, bold = true), maxLines = 1)
            if (low) Text(first.note, style = style(14.sp, pal.text, bold = true), maxLines = 1)
        }
        if (!low) {
            Text(first.note, style = style(17.sp, pal.text, bold = true), maxLines = 1)
            Text(due, style = style(11.sp, pal.faint), maxLines = 1)
        }
    }
}

/** 내 용돈(2×2): 하루에 쓸 수 있는 돈과 지출 기록 */
@Composable
internal fun Allowance(cal: WidgetCalendar?, today: LocalDate) {
    val money = cal?.money
    Column(GlanceModifier.fillMaxSize()) {
        Head("내 용돈", stampText(cal?.at, today))
        Spacer(GlanceModifier.height(6.dp))
        // 2×2 가 낮은 런처에서는 버튼이 잘리지 않게 막대를 뺀다
        Daily(money?.me, today, C.allowance, big = true, bar = roomFor(190.dp))
        Spacer(GlanceModifier.defaultWeight())
        RecordButton("+ 지출 기록", GlanceModifier.fillMaxWidth())
    }
}

/** 하루에 쓸 수 있는 돈 — 홈의 숫자와 같다 */
@Composable
private fun Daily(b: Budget?, today: LocalDate, color: Color, big: Boolean, bar: Boolean) {
    val pal = LocalPal.current
    val size = if (big) 23.sp else 18.sp
    val days = b?.daysLeft(today) ?: 0
    if (b == null || days == 0) {
        Text(if (b == null) OPEN_FIRST else "앱을 열면 새 달이 보여요", style = style(13.sp, pal.text, bold = true), maxLines = 2)
        return
    }
    if (b.budget <= 0 && b.spent <= 0) {
        Text("아직 정한 돈이 없어요", style = style(13.sp, pal.text, bold = true), maxLines = 2)
        return
    }
    val per = b.perDay(today)
    if (per != null) {
        Text(won(per), style = style(size, pal.text, bold = true), maxLines = 1)
        Text(if (days == 1) "오늘 쓸 수 있어요" else if (big) "${days}일간 하루에 쓸 수 있어요" else "하루에 쓸 수 있어요", style = style(11.sp, pal.faint), maxLines = 1)
    } else {
        Text(won(-b.available), style = style(size, if (b.available < 0) pal.sunday else pal.text, bold = true), maxLines = 1)
        Text(if (b.available < 0) "더 썼어요" else "남은 돈이 없어요", style = style(11.sp, pal.faint), maxLines = 1)
    }
    if (bar) {
        Spacer(GlanceModifier.height(8.dp))
        LinearProgressIndicator(b.usedRatio, GlanceModifier.fillMaxWidth().height(6.dp), color = ColorProvider(color), backgroundColor = pal.track)
        Spacer(GlanceModifier.height(4.dp))
        if (b.available >= 0) Text("남은 돈 ${won(b.available)}", style = style(11.sp, pal.faint), maxLines = 1)
    }
}

/** 이번 주(4×2): 날마다 이름 하나, 아래에 다음 것 하나 */
@Composable
internal fun Week(cal: WidgetCalendar?, today: LocalDate) {
    val pal = LocalPal.current
    val left = cal?.send.orEmpty().ready(today).size
    val roomy = roomFor(180.dp)
    Column(GlanceModifier.fillMaxSize()) {
        Head("이번 주", if (left > 0) "보낼 것 ${left}개 남음" else "")
        Spacer(GlanceModifier.height(6.dp))
        WeekRow(cal, today, chips = if (roomy) 2 else 1)
        Spacer(GlanceModifier.defaultWeight())
        Rule()
        Spacer(GlanceModifier.height(if (roomy) 8.dp else 5.dp))
        val next = cal?.agenda(today)?.firstOrNull()
        if (next != null) LineRow(next.toLine(today), short = !roomy) else Text(if (cal == null) OPEN_FIRST else "다가오는 일정이 없어요", style = style(12.sp, pal.faint), maxLines = 1)
    }
}

/** 오늘 한눈에(4×4): 이번 주 + 오늘 챙길 것 셋 + 쓸 수 있는 돈 */
@Composable
internal fun Glance(cal: WidgetCalendar?, today: LocalDate) {
    val pal = LocalPal.current
    // 4×4 가 낮은 런처에서는 목록을 두 줄로, 막대를 뺀다
    val roomy = roomFor(400.dp)
    // Glance 는 한 묶음의 열한 번째 자식부터 말없이 버린다 — 덩어리마다 Column 으로 묶는다
    Column(GlanceModifier.fillMaxSize()) {
        Row(GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Column(GlanceModifier.defaultWeight()) {
                Text(WEEKDAY[today.dayOfWeek.isoDayNumber - 1], style = style(12.sp, pal.accentInk, bold = true))
                Text(dayText(today), style = style(20.sp, pal.text, bold = true), maxLines = 1)
            }
            RecordButton("+ 지출", GlanceModifier.width(76.dp))
        }
        Spacer(GlanceModifier.height(6.dp))
        WeekRow(cal, today, chips = 0)
        Spacer(GlanceModifier.height(6.dp))
        Rule()
        Column(GlanceModifier.fillMaxWidth().defaultWeight().padding(top = 8.dp)) {
            val lines = linesOf(cal, today).take(if (roomy) 3 else 2)
            if (lines.isEmpty()) Text(if (cal == null) OPEN_FIRST else "챙길 것이 없어요", style = style(12.sp, pal.faint), maxLines = 1)
            lines.forEachIndexed { i, x ->
                if (i > 0) Spacer(GlanceModifier.height(6.dp))
                LineRow(x)
            }
        }
        cal?.money?.let { MoneyPair(it, stampText(cal.at, today), today, bar = roomy) }
    }
}

@Composable
private fun MoneyPair(money: WidgetMoney, stamp: String, today: LocalDate, bar: Boolean) {
    val pal = LocalPal.current
    Column(GlanceModifier.fillMaxWidth().clickable(openApp(MainActivity.OPEN_LEDGER))) {
        Rule()
        Spacer(GlanceModifier.height(8.dp))
        Row(GlanceModifier.fillMaxWidth()) {
            Column(GlanceModifier.defaultWeight()) {
                Text("공동 생활비", style = style(11.sp, pal.faint, bold = true), maxLines = 1)
                Daily(money.joint, today, C.joint, big = false, bar = bar)
            }
            Spacer(GlanceModifier.width(20.dp))
            Column(GlanceModifier.defaultWeight()) {
                Text("내 용돈", style = style(11.sp, pal.faint, bold = true), maxLines = 1)
                Daily(money.me, today, C.allowance, big = false, bar = bar)
            }
        }
        if (stamp.isNotEmpty()) Text(stamp, style = style(10.sp, pal.faint), maxLines = 1)
    }
}

@Composable
private fun Rule() {
    Box(GlanceModifier.fillMaxWidth().height(1.dp).background(ImageProvider(LocalPal.current.rule))) {}
}

/** 일요일부터 한 주. chips 가 0 이면 날짜 아래 점, 아니면 이름표를 그만큼 (넘치면 마지막 칸에 "+n") */
@Composable
private fun WeekRow(cal: WidgetCalendar?, today: LocalDate, chips: Int) {
    val pal = LocalPal.current
    Row(GlanceModifier.fillMaxWidth()) {
        weekOf(today).forEachIndexed { i, d ->
            val items = cal?.onDay(d).orEmpty()
            val checks = items.filter { it.check }
            val marks = marksOf(cal, d)?.let { Marks(it.events, it.check, auto = checks.isNotEmpty() && checks.all { x -> x.dot == Dot.OUT }) }
            Column(GlanceModifier.defaultWeight(), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(WEEK[i], style = style(11.sp, dayColor(i, pal.faint, pal)))
                Day(d, d == today, 13.sp, 26.dp, if (chips == 0) marks else null, small = false)
                val shown = items.take(if (chips > 1 && items.size > chips) chips - 1 else chips)
                shown.forEach { Chip(it) }
                if (chips > 1 && items.size > shown.size) Text("+${items.size - shown.size}", style = style(10.sp, pal.faint), maxLines = 1)
            }
        }
    }
}

@Composable
private fun Chip(item: UpItem) {
    val pal = LocalPal.current
    val plain = item.check || item.dot == Dot.OUT
    Box(GlanceModifier.fillMaxWidth().padding(horizontal = 1.dp, vertical = 1.dp)) {
        val color = if (plain) pal.track else ColorProvider(item.dot.color())
        Box(
            GlanceModifier.fillMaxWidth().height(18.dp * LocalContext.current.resources.configuration.fontScale).background(ImageProvider(R.drawable.widget_chip), colorFilter = ColorFilter.tint(color)),
            contentAlignment = Alignment.Center,
        ) {
            Text(item.title, style = style(10.sp, if (plain) pal.text else C.onPrimary, bold = true), maxLines = 1)
        }
    }
}

/** 목록 한 줄. ring: 사람이 직접 할 것, 아니면 왼쪽 막대(bar 가 null 이면 저절로 나가는 돈의 회색) */
private class Line(val title: String, val sub: String, val side: String, val ring: Boolean, val bar: Color?, val income: Boolean, val send: Boolean)

private fun UpItem.toLine(today: LocalDate): Line {
    // 카드값·고정비는 저절로 나간다. 할 일(색이 사람인 체크)만 사람이 한다
    val auto = auto || (check && dot == Dot.OUT)
    return Line(title, if (auto) "${whenText(this, today)} 빠져나가요" else whenText(this, today), note, ring = check && !auto, bar = if (auto) null else dot.color(), income, send = false)
}

/** 오늘 챙길 것 — 보낼 것은 가장 급한 하나만, 나머지는 날짜순 */
private fun linesOf(cal: WidgetCalendar?, today: LocalDate): List<Line> {
    cal ?: return emptyList()
    val items = cal.agenda(today)
    val send: SendItem = cal.send.orEmpty().ready(today).firstOrNull() ?: return items.map { it.toLine(today) }
    val line = Line(send.title, dueText(send.due, today).ifEmpty { "보낼 것" }, send.note, ring = true, bar = null, income = false, send = true)
    val (before, after) = items.partition { it.start <= today }
    // 오늘 일정이 많아도 보낼 것이 세 줄 안에 들게 둘째 줄까지로 당긴다
    val lines = before.map { it.toLine(today) }
    return lines.take(1) + line + lines.drop(1) + after.map { it.toLine(today) }
}

/** short(낮은 칸)는 언제인지를 오른쪽에 붙여 한 줄로 */
@Composable
private fun LineRow(x: Line, short: Boolean = false) {
    val pal = LocalPal.current
    val row = GlanceModifier.fillMaxWidth()
    Row(if (x.send) row.clickable(openApp(MainActivity.OPEN_CHECK)) else row, verticalAlignment = Alignment.CenterVertically) {
        val markWidth: Dp = 10.dp
        Box(GlanceModifier.width(markWidth).height(if (short) 18.dp else 32.dp), contentAlignment = Alignment.Center) {
            when {
                x.ring -> Image(ImageProvider(R.drawable.widget_ring), null, GlanceModifier.size(markWidth), colorFilter = ColorFilter.tint(pal.muted))
                x.bar != null -> Box(GlanceModifier.width(3.dp).fillMaxHeight().background(x.bar)) {}
                else -> Box(GlanceModifier.width(3.dp).fillMaxHeight().background(pal.muted)) {}
            }
        }
        Spacer(GlanceModifier.width(8.dp))
        Column(GlanceModifier.defaultWeight()) {
            Text(x.title, style = style(13.sp, pal.text, bold = true), maxLines = 1)
            if (!short) Text(x.sub, style = style(11.sp, pal.faint), maxLines = 1)
        }
        val side = if (short) listOf(x.sub, x.side).filter { it.isNotEmpty() }.joinToString(" · ") else x.side
        if (side.isNotEmpty()) {
            Spacer(GlanceModifier.width(6.dp))
            Text(side, style = style(12.sp, if (x.income) pal.positive else pal.muted, bold = x.income), maxLines = 1)
        }
    }
}
