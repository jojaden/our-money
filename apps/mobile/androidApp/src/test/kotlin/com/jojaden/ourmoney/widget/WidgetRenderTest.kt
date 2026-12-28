package com.jojaden.ourmoney.widget

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.TextView
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.glance.appwidget.ExperimentalGlanceRemoteViewsApi
import androidx.glance.appwidget.GlanceRemoteViews
import com.jojaden.ourmoney.core.calendar.WidgetCalendar
import kotlinx.coroutines.runBlocking
import kotlinx.datetime.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/** 위젯을 실제 RemoteViews 로 그려 글자가 잘리지 않는지 본다. 그림은 build/widget-shots 에 남는다 (위젯 목록 예시 그림의 원본) */
@OptIn(ExperimentalGlanceRemoteViewsApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w411dp-h891dp-450dpi")
class WidgetRenderTest {
    private val day = LocalDate(2026, 12, 9)
    private val sizes = mapOf(
        null to DpSize(187.dp, 218.dp),
        WidgetKind.TODAY to DpSize(187.dp, 109.dp),
        WidgetKind.WIDE to DpSize(374.dp, 218.dp),
        WidgetKind.LARGE to DpSize(374.dp, 436.dp),
        WidgetKind.SEND to DpSize(187.dp, 109.dp),
        WidgetKind.ALLOWANCE to DpSize(187.dp, 218.dp),
        WidgetKind.WEEK to DpSize(374.dp, 218.dp),
        WidgetKind.GLANCE to DpSize(374.dp, 436.dp),
    )

    private fun texts(v: View): List<TextView> = when (v) {
        is TextView -> listOf(v)
        is ViewGroup -> (0 until v.childCount).flatMap { texts(v.getChildAt(it)) }
        else -> emptyList()
    }

    /** 글자가 위로 모든 칸의 안쪽(여백을 뺀)에 들어 있나 */
    private fun inside(t: View): Boolean {
        var top = 0
        var v: View = t
        while (v.parent is ViewGroup) {
            val p = v.parent as ViewGroup
            top += v.top
            if (p.height > 0 && (top < p.paddingTop || top + t.height > p.height - p.paddingBottom)) return false
            if (p.layoutParams is android.view.WindowManager.LayoutParams) return true
            v = p
        }
        return true
    }

    /** 그린 글자들 — 잘린 것이 있으면 실패 */
    private fun draw(name: String, kind: WidgetKind?, size: DpSize, cal: WidgetCalendar?, today: LocalDate = day, theme: String = "light", mayCut: Set<String> = emptySet()): List<String> {
        val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
        val rv = runBlocking { GlanceRemoteViews().compose(activity, size) { CalendarContent(cal, today, theme, kind) } }.remoteViews
        val density = activity.resources.displayMetrics.density
        val w = (size.width.value * density).toInt()
        val h = (size.height.value * density).toInt()
        val root = FrameLayout(activity)
        activity.setContentView(root)
        root.addView(rv.apply(activity, root), FrameLayout.LayoutParams(w, h))
        root.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY))
        root.layout(0, 0, w, h)
        val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        root.draw(Canvas(bitmap))
        File("build/widget-shots").apply { mkdirs() }.resolve("$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }

        val shown = texts(root).filter { it.text.isNotEmpty() }
        for (t in shown) {
            assertTrue("$name: '${t.text}' 아래로 잘림", t.height >= t.layout.height && inside(t))
            val cut = (0 until t.layout.lineCount).any { t.layout.getEllipsisCount(it) > 0 }
            assertTrue("$name: '${t.text}' 옆으로 잘림", !cut || t.text.toString() in mayCut)
        }
        return shown.map { it.text.toString() }
    }

    @Test
    fun 예시_그림이_모두_잘리지_않는다() {
        for ((kind, size) in sizes) for (theme in listOf("light", "dark")) draw("${kind?.name ?: "MONTH"}-$theme", kind, size, sampleCalendar(day), theme = theme)
    }

    @Test
    fun 칸이_낮은_폰에서도_새_위젯이_잘리지_않는다() {
        val low = mapOf(WidgetKind.SEND to DpSize(155.dp, 72.dp), WidgetKind.ALLOWANCE to DpSize(155.dp, 160.dp), WidgetKind.WEEK to DpSize(320.dp, 160.dp), WidgetKind.GLANCE to DpSize(320.dp, 340.dp))
        for ((kind, size) in low) draw("${kind.name}-low", kind, size, sampleCalendar(day))
    }

    @Test
    @Config(fontScale = 1.3f)
    fun 글자를_키운_폰에서도_새_위젯이_잘리지_않는다() {
        for (kind in listOf(WidgetKind.SEND, WidgetKind.ALLOWANCE, WidgetKind.WEEK, WidgetKind.GLANCE)) {
            // 하루 칸의 이름표는 폭이 정해져 있어 큰 글자에서 이름을 줄여 쓴다
            draw("${kind.name}-font", kind, sizes.getValue(kind), sampleCalendar(day), mayCut = sampleCalendar(day).up.map { it.title }.toSet())
        }
    }

    @Test
    fun 오늘_한눈에는_돈까지_모두_그린다() {
        val shown = draw("GLANCE-all", WidgetKind.GLANCE, sizes.getValue(WidgetKind.GLANCE), sampleCalendar(day))
        for (t in listOf("저녁 약속", "생활비 통장", "카드값", "공동 생활비", "40,000원", "15,000원", "오전 9:12 기준")) assertTrue("$t 없음: $shown", t in shown)
    }

    @Test
    fun 넘겨받은_것이_없으면_앱을_열어_달라고_한다() {
        for (kind in listOf(WidgetKind.SEND, WidgetKind.ALLOWANCE, WidgetKind.WEEK, WidgetKind.GLANCE)) {
            assertTrue(draw("${kind.name}-empty", kind, sizes.getValue(kind), null).any { it.contains("앱을 열면") })
        }
    }

    @Test
    fun 하루_몫과_보낼_것을_그날_기준으로_말한다() {
        val cal = sampleCalendar(day)
        assertTrue("15,000원" in draw("ALLOWANCE-day", WidgetKind.ALLOWANCE, sizes.getValue(WidgetKind.ALLOWANCE), cal))
        assertTrue("12월 9일 기준" in draw("ALLOWANCE-late", WidgetKind.ALLOWANCE, sizes.getValue(WidgetKind.ALLOWANCE), cal, LocalDate(2026, 12, 11)))
        assertTrue("오늘까지" in draw("SEND-day", WidgetKind.SEND, sizes.getValue(WidgetKind.SEND), cal))
        assertTrue("12월 9일 지남" in draw("SEND-late", WidgetKind.SEND, sizes.getValue(WidgetKind.SEND), cal, LocalDate(2026, 12, 11)))
    }

    @Test
    fun 위젯_종류와_매니페스트가_맞는다() {
        val manifest = File("src/main/AndroidManifest.xml").readText()
        val declared = Regex("""\.widget\.(\w+Receiver)"""").findAll(manifest).map { it.groupValues[1] }.toSet()
        assertEquals(declared, WIDGET_RECEIVERS.map { it.java.simpleName }.toSet())
    }
}
