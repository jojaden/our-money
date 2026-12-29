package com.jojaden.ourmoney.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.compose.runtime.remember
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.glance.GlanceId
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.PreviewSizeMode
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.provideContent
import androidx.glance.appwidget.state.updateAppWidgetState
import androidx.glance.currentState
import androidx.glance.state.GlanceStateDefinition
import androidx.glance.state.PreferencesGlanceStateDefinition
import com.jojaden.ourmoney.MainActivity
import com.jojaden.ourmoney.PrivateFile
import com.jojaden.ourmoney.core.calendar.WidgetCalendar
import com.jojaden.ourmoney.core.calendar.parseWidgetCalendar
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.datetime.toKotlinLocalDate
import java.time.LocalDate
import java.time.ZoneId
import kotlin.reflect.KClass

// 홈 화면 위젯 — 크기마다 둘씩, 위젯 목록에 따로 보인다.
// 2×1 오늘 · 보낼 것, 2×2 이번 달 · 내 용돈, 4×2 일정과 달력 · 이번 주, 4×4 큰 달력 · 오늘 한눈에.
// 로그인은 웹에만 있어서 위젯은 서버를 부르지 않는다 — 웹이 앱을 열어 둔 동안 넘긴 달력 요약(CalendarStore)과 폰의 오늘 날짜로 그린다.
// 누르면 그 위젯에 맞는 앱 화면이 열린다(MainActivity OPEN). 자정에 한 번 다시 그려 오늘 표시를 옮긴다.

/** 웹이 넘긴 달력 요약 — 앱 전용 저장소의 파일 하나 (백업·기기 이전에서 빠진다, data_extraction_rules) */
object CalendarStore {
    private val FILE = PrivateFile("widget-calendar.json")

    /** 검사를 통과한 것만 저장하고 위젯을 다시 그린다 */
    fun save(context: Context, json: String) {
        if (parseWidgetCalendar(json) == null) return
        synchronized(this) { if (FILE.read(context) != json) FILE.write(context, json) }
        CalendarWidget.refreshAsync(context)
    }

    /** 로그아웃: 다음 사람이 보지 않게 지운다 */
    fun clear(context: Context) {
        synchronized(this) { FILE.delete(context) }
        CalendarWidget.refreshAsync(context)
    }

    fun read(context: Context): WidgetCalendar? = synchronized(this) {
        FILE.read(context)?.let(::parseWidgetCalendar)
    }
}

private val REV = intPreferencesKey("rev")

/** 위젯 종류 — 목록에서 고를 때 크기가 정해진다. 처음부터 있던 위젯은 종류가 없고(null) 놓인 크기를 따른다 */
enum class WidgetKind(val wide: Boolean, val opens: String) {
    TODAY(false, MainActivity.OPEN_CALENDAR),
    WIDE(true, MainActivity.OPEN_CALENDAR),
    LARGE(true, MainActivity.OPEN_CALENDAR),
    SEND(false, MainActivity.OPEN_CHECK),
    ALLOWANCE(false, MainActivity.OPEN_LEDGER),
    WEEK(true, MainActivity.OPEN_CALENDAR),
    GLANCE(true, MainActivity.OPEN_CALENDAR),
}

/** 달력 위젯의 공통 뼈대 — 크기마다 위젯을 따로 두어 위젯 목록에 크기별로 보이게 한다. 그림은 CalendarContent 하나를 쓴다 */
abstract class BaseCalendarWidget(private val kind: WidgetKind?, previewSize: DpSize) : GlanceAppWidget() {
    // 놓인 크기 그대로 그린다 (종류가 없는 위젯은 작게·넓게·크게를 LocalSize 로 고른다)
    override val sizeMode: SizeMode = SizeMode.Exact
    override val stateDefinition: GlanceStateDefinition<*> = PreferencesGlanceStateDefinition

    // 위젯 목록의 예시 화면 — 폰에서 보통 놓이는 크기로 그린다 (WidgetPreviews 가 시스템에 올린다)
    override val previewSizeMode: PreviewSizeMode = SizeMode.Responsive(setOf(previewSize))

    /** 위젯 목록에서 고를 때 보이는 예시: 실제 위젯과 같은 그림에 지어낸 일정을 채운다 (사용자 데이터는 쓰지 않는다) */
    override suspend fun providePreview(context: Context, widgetCategory: Int) {
        provideContent {
            val today = remember { LocalDate.now().toKotlinLocalDate() }
            CalendarContent(sampleCalendar(today), today, "system", kind)
        }
    }

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            // 그려 둔 동안(약 45초)은 provideGlance 가 다시 불리지 않는다 — 판(REV)이 바뀌면 요약과 오늘을 다시 읽는다
            val rev = currentState<Preferences>()[REV] ?: 0
            val today = remember(rev) { LocalDate.now().toKotlinLocalDate() }
            // 오래 열지 않아 넘겨받은 기간이 지났으면 "일정이 없어요"가 아니라 앱을 열어 달라고 한다
            val cal = remember(rev) { CalendarStore.read(context)?.takeIf { today in it } }
            // 웹 설정 › 화면의 테마 (앱이 웹에서 받아 둔다) — 바뀌면 앱이 판을 올린다
            val theme = remember(rev) { context.getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE).getString(MainActivity.THEME, null) ?: "system" }
            CalendarContent(cal, today, theme, kind)
        }
    }
}

/** 이번 달(2×2) — 처음부터 있던 위젯이라 이름을 그대로 두고, 이미 늘려 둔 것은 그 크기대로 그린다 */
class CalendarWidget : BaseCalendarWidget(null, DpSize(187.dp, 218.dp)) {
    companion object {
        private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

        /** 놓인 모든 종류의 위젯마다 판을 올리고 다시 그리고 다음 자정을 예약한다 */
        suspend fun refresh(context: Context) {
            // 자정 알람은 한 번짜리라 먼저 건다 — 그리다 실패해도 내일이 끊기지 않게
            Midnight.schedule(context)
            val system = AppWidgetManager.getInstance(context)
            val manager = GlanceAppWidgetManager(context)
            for (receiver in WIDGET_RECEIVERS) {
                val widget = receiver.java.getDeclaredConstructor().newInstance().glanceAppWidget
                // getGlanceIds(위젯 클래스)는 쓰지 않는다 — 출시 빌드(R8)가 위젯 클래스들을 하나로 합치면
                // 다른 종류의 위젯까지 돌려줘 엉뚱한 그림으로 덮는다. 매니페스트에 적힌 리시버는 합쳐지지 않는다
                for (appWidgetId in system.getAppWidgetIds(ComponentName(context, receiver.java))) {
                    // 하나가 실패해도(그 사이 치운 위젯 등) 나머지는 그린다
                    runCatching {
                        val id = manager.getGlanceIdBy(appWidgetId)
                        updateAppWidgetState(context, id) { it[REV] = (it[REV] ?: 0) + 1 }
                        widget.update(context, id)
                    }.onFailure { Log.w("CalendarWidget", "위젯을 그리지 못함: ${receiver.java.simpleName}", it) }
                }
            }
        }

        fun refreshAsync(context: Context) {
            val app = context.applicationContext
            scope.launch { runCatching { refresh(app) } }
        }
    }
}

/** 오늘(2×1) */
class CalendarTodayWidget : BaseCalendarWidget(WidgetKind.TODAY, DpSize(187.dp, 109.dp))

/** 오늘 + 다가오는 것 + 이번 달(4×2) */
class CalendarWideWidget : BaseCalendarWidget(WidgetKind.WIDE, DpSize(374.dp, 218.dp))

/** 이번 달(점 포함) + 다가오는 것(4×4) */
class CalendarLargeWidget : BaseCalendarWidget(WidgetKind.LARGE, DpSize(374.dp, 436.dp))

/** 보낼 것(2×1) */
class SendWidget : BaseCalendarWidget(WidgetKind.SEND, DpSize(187.dp, 109.dp))

/** 내 용돈(2×2) */
class AllowanceWidget : BaseCalendarWidget(WidgetKind.ALLOWANCE, DpSize(187.dp, 218.dp))

/** 이번 주(4×2) */
class WeekWidget : BaseCalendarWidget(WidgetKind.WEEK, DpSize(374.dp, 218.dp))

/** 오늘 한눈에(4×4) */
class GlanceWidget : BaseCalendarWidget(WidgetKind.GLANCE, DpSize(374.dp, 436.dp))

/** 종류마다 받는 곳은 따로 두지만 하는 일은 같다: 놓이면 자정을 예약하고, 모두 치워지면 예약을 거둔다 */
abstract class CalendarReceiver : GlanceAppWidgetReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        // Glance 의 람다 누르기 방송 — 우리 위젯은 쓰지 않고, 다른 앱이 보내면 onUpdate 의 번호 확인을 건너뛴다
        if (intent.action == "ACTION_TRIGGER_LAMBDA") return
        super.onReceive(context, intent)
    }

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        // 이 방송은 다른 앱도 보낼 수 있다 — 다른 종류의 위젯 번호가 오면 그 위젯이 이 그림으로 덮인다
        val own = appWidgetManager.getAppWidgetIds(ComponentName(context, javaClass))
        super.onUpdate(context, appWidgetManager, appWidgetIds.filter { it in own }.toIntArray())
        Midnight.schedule(context)
    }

    override fun onDisabled(context: Context) {
        super.onDisabled(context)
        Midnight.cancelIfNoWidgets(context)
    }
}

class CalendarTodayWidgetReceiver : CalendarReceiver() {
    override val glanceAppWidget: GlanceAppWidget = CalendarTodayWidget()
}

class CalendarWideWidgetReceiver : CalendarReceiver() {
    override val glanceAppWidget: GlanceAppWidget = CalendarWideWidget()
}

class CalendarLargeWidgetReceiver : CalendarReceiver() {
    override val glanceAppWidget: GlanceAppWidget = CalendarLargeWidget()
}

class SendWidgetReceiver : CalendarReceiver() {
    override val glanceAppWidget: GlanceAppWidget = SendWidget()
}

class AllowanceWidgetReceiver : CalendarReceiver() {
    override val glanceAppWidget: GlanceAppWidget = AllowanceWidget()
}

class WeekWidgetReceiver : CalendarReceiver() {
    override val glanceAppWidget: GlanceAppWidget = WeekWidget()
}

class GlanceWidgetReceiver : CalendarReceiver() {
    override val glanceAppWidget: GlanceAppWidget = GlanceWidget()
}

class CalendarWidgetReceiver : CalendarReceiver() {
    override val glanceAppWidget: GlanceAppWidget = CalendarWidget()

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        // 자정 예약, 사용자가 시간·시간대를 바꿨을 때 — 다시 그리기만 하므로 누가 보내도 해가 없다
        if (intent.action in REFRESH) {
            val pending = goAsync()
            CoroutineScope(Dispatchers.Default).launch {
                try {
                    runCatching { CalendarWidget.refresh(context.applicationContext) }
                } finally {
                    pending.finish()
                }
            }
        }
    }

    companion object {
        const val ACTION_MIDNIGHT = "com.jojaden.ourmoney.widget.MIDNIGHT"
        private val REFRESH = setOf(ACTION_MIDNIGHT, Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED)
    }
}

/** 위젯 종류 전부 — 다시 그리기·자정 예약·예시 올리기가 이 목록 하나를 쓴다. 새 종류는 여기와 매니페스트에 더한다 */
internal val WIDGET_RECEIVERS: List<KClass<out CalendarReceiver>> = listOf(
    CalendarWidgetReceiver::class,
    CalendarTodayWidgetReceiver::class,
    CalendarWideWidgetReceiver::class,
    CalendarLargeWidgetReceiver::class,
    SendWidgetReceiver::class,
    AllowanceWidgetReceiver::class,
    WeekWidgetReceiver::class,
    GlanceWidgetReceiver::class,
)

/** 자정이 지나면 위젯을 다시 그린다. 깨우지 않는 알람이라 화면이 꺼져 있으면 다음에 켤 때 그린다 (배터리를 쓰지 않는다) */
private object Midnight {
    /** 시스템이 받아 주는 가장 좁은 창(10분). 창이 없으면 한 시간 넘게 밀려 새벽까지 어제가 오늘로 보일 수 있다 */
    private const val WINDOW_MS = 10 * 60 * 1000L

    private fun intent(context: Context) = PendingIntent.getBroadcast(
        context,
        0,
        Intent(context, CalendarWidgetReceiver::class.java).setAction(CalendarWidgetReceiver.ACTION_MIDNIGHT),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    fun schedule(context: Context) {
        val zone = ZoneId.systemDefault()
        val at = LocalDate.now(zone).plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli() + 1_000
        context.getSystemService(AlarmManager::class.java)?.setWindow(AlarmManager.RTC, at, WINDOW_MS, intent(context))
    }

    /** 종류 하나가 모두 치워져도 다른 종류가 남아 있으면 자정 예약은 둔다 */
    fun cancelIfNoWidgets(context: Context) {
        val manager = AppWidgetManager.getInstance(context)
        if (WIDGET_RECEIVERS.all { manager.getAppWidgetIds(ComponentName(context, it.java)).isEmpty() }) {
            context.getSystemService(AlarmManager::class.java)?.cancel(intent(context))
        }
    }
}
