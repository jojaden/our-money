package com.jojaden.ourmoney.widget

import android.content.Context
import android.os.Build
import android.util.Log
import androidx.annotation.RequiresApi
import androidx.glance.appwidget.GlanceAppWidgetManager
import com.jojaden.ourmoney.MainActivity
import com.jojaden.ourmoney.core.calendar.Budget
import com.jojaden.ourmoney.core.calendar.CheckCount
import com.jojaden.ourmoney.core.calendar.Dot
import com.jojaden.ourmoney.core.calendar.SendItem
import com.jojaden.ourmoney.core.calendar.UpItem
import com.jojaden.ourmoney.core.calendar.WidgetCalendar
import com.jojaden.ourmoney.core.calendar.WidgetMoney
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.datetime.DatePeriod
import kotlinx.datetime.LocalDate
import kotlinx.datetime.atTime
import kotlinx.datetime.daysUntil
import kotlinx.datetime.plus
import kotlin.reflect.KClass

// 위젯 목록(고르는 화면)의 예시 그림. 삼성 One UI 런처는 이렇게 올린 예시를 읽지 않아서(서드파티 위젯은 previewImage·초기 레이아웃만 쓴다)
// res/drawable-nodpi/widget_preview_*.png 정적 이미지를 위젯 설정(previewImage)에도 둔다 — 실제 위젯 그림을 지어낸 일정으로 렌더해 뽑은 것이라 디자인을 바꾸면 다시 뽑는다.
// 아래는 그 외 런처(Pixel 등)가 읽는 시스템 예시. 실제 위젯과 같은 그림을 지어낸 일정으로 그려 시스템에 올려 둔다 (Android 15 이상 — 더 낮은 버전은 시스템이 아이콘을 보여 준다).
// 시스템이 올리는 횟수를 제한하므로 앱 버전이 바뀐 뒤 종류마다 한 번만 올리고, 제한에 걸린 종류만 다음에 앱을 열 때 다시 한다.

object WidgetPreviews {
    private const val KEY = "widget-preview-version"

    /** 예시 그림을 바꾸면 올린다(앱 버전이 같아도 다시 올리게) */
    private const val DESIGN = 3L
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    fun syncAsync(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) return
        val app = context.applicationContext
        val prefs = app.getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE)
        val version = (runCatching { app.packageManager.getPackageInfo(app.packageName, 0).longVersionCode }.getOrNull() ?: return) * 100 + DESIGN
        val waiting = WIDGET_RECEIVERS.filter { prefs.getLong(key(it), -1L) != version }
        if (waiting.isEmpty()) return
        scope.launch {
            runCatching {
                upload(app, waiting) { prefs.edit().putLong(key(it), version).apply() }
            }.onFailure { Log.w("WidgetPreviews", "예시 올리기 실패", it) }
        }
    }

    @RequiresApi(Build.VERSION_CODES.VANILLA_ICE_CREAM)
    private suspend fun upload(context: Context, waiting: List<KClass<out CalendarReceiver>>, done: (KClass<out CalendarReceiver>) -> Unit) {
        val manager = GlanceAppWidgetManager(context)
        for (receiver in waiting) {
            val result = manager.setWidgetPreviews(receiver)
            if (result == GlanceAppWidgetManager.SET_WIDGET_PREVIEWS_RESULT_SUCCESS) done(receiver)
            else Log.w("WidgetPreviews", "${receiver.simpleName} 예시 올리기 결과 $result")
        }
    }

    private fun key(receiver: KClass<out CalendarReceiver>) = "$KEY:${receiver.java.simpleName}"
}

/** 예시 화면에 쓰는 지어낸 달력 — 이번 달 안에서 오늘을 기준으로 일정·월급날·카드값을 몇 개 둔다 */
internal fun sampleCalendar(today: LocalDate): WidgetCalendar {
    val first = LocalDate(today.year, today.month, 1)
    val last = first.plus(DatePeriod(months = 1)).plus(DatePeriod(days = -1))
    fun at(offset: Int): LocalDate = today.plus(DatePeriod(days = offset)).let { if (it < first) first else if (it > last) last else it }
    val d1 = at(0)
    val d2 = at(2)
    val d3 = at(5)
    val d4 = at(9)
    val d5 = at(13)
    val up = listOf(
        UpItem(d1, d1, "저녁 약속", Dot.JOINT, "오후 7시", false),
        UpItem(d1, d1, "관리비", Dot.OUT, "−35만", false, check = true, done = true),
        UpItem(d2, d2, "카드값", Dot.OUT, "−85만", false, check = true),
        UpItem(d3, d3, "월급날", Dot.A, "+320만", true),
        UpItem(d4, d4, "병원 예약", Dot.B, "오전 10시", false),
        UpItem(d4, d4, "통신비", Dot.OUT, "−6만", false, check = true, auto = true),
    )
    val dots = mapOf(
        d1 to listOf(Dot.JOINT, Dot.OUT),
        d2 to listOf(Dot.OUT),
        d3 to listOf(Dot.A),
        d4 to listOf(Dot.B, Dot.OUT),
        d5 to listOf(Dot.JOINT),
        at(-3) to listOf(Dot.B),
    ).filterKeys { it >= first && it <= last }
    val checks = mapOf(
        d1 to CheckCount(1, 1),
        d2 to CheckCount(0, 1),
        d4 to CheckCount(0, 1),
    ).filterKeys { it >= first && it <= last }
    val send = listOf(SendItem("생활비 통장", "60만원", d1, null), SendItem("비상금 통장", "20만원", d3, null))
    // 오늘이 며칠이든 하루 몫이 같게 보이도록 남은 날에 맞춰 쓸 수 있는 돈을 잡는다
    fun budget(total: Long, daily: Long) = (daily * (first.daysUntil(last) + 1 - (today.day - 1))).let { Budget(total, (total - it).coerceAtLeast(total / 2), it, last) }
    return WidgetCalendar(first, last, dots, up, checks, send, WidgetMoney(budget(1_400_000, 40_000), budget(500_000, 15_000)), today.atTime(9, 12))
}
