package com.jojaden.ourmoney.remind

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.jojaden.ourmoney.MainActivity
import com.jojaden.ourmoney.PrivateFile
import com.jojaden.ourmoney.R
import com.jojaden.ourmoney.canNotify
import com.jojaden.ourmoney.core.remind.Reminder
import com.jojaden.ourmoney.core.remind.ReminderState
import com.jojaden.ourmoney.widget.CalendarWidget
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toInstant
import kotlinx.datetime.toKotlinLocalDateTime
import java.io.IOException
import java.time.LocalDateTime

// 앱이 스스로 띄우는 폰 알림 (오늘 요약 · 일정 미리 알림 · 월급날 아침 · 나갈 돈 전날).
// 로그인은 웹에만 있어서, 웹이 앱을 열어 둔 동안 앞으로 35일의 알림 목록을 넘기고(apps/web lib/reminders.ts) 폰이 그 시각에 띄운다.
// 무엇을 언제 띄울지는 core remind/Reminder.kt 가 정하고, 여기는 알람·알림·파일만 맡는다.
// 알람은 늘 하나 — 가장 이른 알림 시각에 정확하지 않은 알람(정확 알람 권한 없이)을 걸고, 울리면 그때까지 온 것을 띄우고 다음 것을 건다.

object Reminders {
    private val FILE = PrivateFile("reminders-state.json")

    /** 1.3.0 까지 쓰던 파일 — 앱을 업데이트하고 아직 열지 않은 동안에도 예약한 알림이 이어지게 한 번 옮겨 온다 */
    private val OLD_ITEMS = PrivateFile("reminders.json")
    private val OLD_SHOWN = PrivateFile("reminders-shown.json")

    private val CHANNELS = mapOf(
        Reminder.TODAY to R.string.remind_today,
        "event" to R.string.remind_event,
        "payday" to R.string.remind_payday,
        "due" to R.string.remind_due,
    )

    private fun channelId(kind: String) = "remind-$kind"

    private fun now() = LocalDateTime.now().toKotlinLocalDateTime()

    private fun load(context: Context): ReminderState {
        FILE.read(context)?.let { return ReminderState.parse(it) }
        val items = OLD_ITEMS.read(context) ?: return ReminderState()
        return ReminderState.legacy(items, OLD_SHOWN.read(context).orEmpty())
    }

    private fun store(context: Context, state: ReminderState) {
        val text = state.toJson()
        if (FILE.read(context) == text) return
        FILE.write(context, text)
        OLD_ITEMS.delete(context)
        OLD_SHOWN.delete(context)
    }

    /** 웹이 보낸 목록으로 바꾼다 — 끝냈거나 지운 일의 알림은 거두고, 늦어지던 것은 지금 띄운다. 빈 목록이면 모두 거둔다(로그아웃) */
    @Synchronized
    fun save(context: Context, items: String) {
        val list = ReminderState.parseItems(items)
        val before = load(context)
        val nm = NotificationManagerCompat.from(context)
        before.gone(list).forEach { nm.cancel(it, 0) }
        fire(context, before.replace(list, now()))
    }

    /** 시각이 된 알림을 띄우고 다음 알람을 건다 */
    @Synchronized
    fun fire(context: Context) = fire(context, load(context))

    private fun fire(context: Context, state: ReminderState) {
        ensureChannels(context)
        val now = now()
        // 꺼 둔 종류는 띄운 것으로 치지 않는다 — 요약만 꺼 두었으면 당일 미리 알림이 대신 나가야 한다
        val due = state.due(now, TimeZone.currentSystemDefault()) { canNotify(context, channelId(it.channel)) }
        val next = state.post(due.filter { notify(context, it) }.map { it.id })
        // 알람은 한 번짜리라 먼저 건다 — 저장 공간이 없어 적지 못해도 다음 알림이 끊기지 않게
        schedule(context, next, now)
        try {
            store(context, next)
        } catch (e: IOException) {
            Log.w("Reminders", "띄운 기록을 저장하지 못함", e)
        }
    }

    /** 아직 띄우지 않은 것 중 가장 이른 시각에 알람 하나 (없으면 거둔다) */
    private fun schedule(context: Context, state: ReminderState, now: kotlinx.datetime.LocalDateTime) {
        val am = context.getSystemService(AlarmManager::class.java) ?: return
        val pi = PendingIntent.getBroadcast(
            context, 0,
            Intent(context, ReminderReceiver::class.java).setAction(ReminderReceiver.FIRE),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val at = state.next(now) ?: return am.cancel(pi)
        // 정확하지 않아도 되는 알림이라 정확 알람 권한을 쓰지 않는다. 절전(Doze) 중에도 몇 분 안에 울린다
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at.toInstant(TimeZone.currentSystemDefault()).toEpochMilliseconds(), pi)
    }

    /** 종류마다 채널 하나 — 사람이 폰 설정에서 종류별로 끌 수 있다 */
    fun ensureChannels(context: Context) {
        val nm = context.getSystemService(NotificationManager::class.java) ?: return
        CHANNELS.forEach { (id, name) -> nm.createNotificationChannel(NotificationChannel(channelId(id), context.getString(name), NotificationManager.IMPORTANCE_DEFAULT)) }
    }

    /** 종류별로 켜 두었나 (웹 설정 화면에 보여 준다) */
    fun kinds(context: Context): Map<String, Boolean> = CHANNELS.keys.associateWith { canNotify(context, channelId(it)) }

    private fun notify(context: Context, r: Reminder): Boolean {
        val open = PendingIntent.getActivity(
            context, r.id.hashCode(),
            Intent(context, MainActivity::class.java).putExtra(MainActivity.OPEN, r.open).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val left = r.until.toInstant(TimeZone.currentSystemDefault()).toEpochMilliseconds() - System.currentTimeMillis()
        val n = NotificationCompat.Builder(context, channelId(r.channel))
            .setSmallIcon(R.drawable.ic_notice)
            .setContentTitle(r.title)
            .setContentText(r.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(r.body))
            .setContentIntent(open)
            .setAutoCancel(true)
            .setTimeoutAfter(left.coerceAtLeast(1))
            .build()
        // 허용을 막 거둔 경우
        return try {
            NotificationManagerCompat.from(context).notify(r.id, 0, n)
            true
        } catch (_: SecurityException) {
            false
        }
    }
}

/** 받는 곳에서 파일을 읽고 그리는 동안 메인 스레드를 막지 않는다 */
private fun BroadcastReceiver.inBackground(work: suspend () -> Unit) {
    val pending = goAsync()
    CoroutineScope(Dispatchers.Default).launch {
        try {
            work()
        } finally {
            pending.finish()
        }
    }
}

/** 알람이 울리면 — 이 앱의 PendingIntent 만 부른다 (내보내지 않음) */
class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == FIRE) inBackground { Reminders.fire(context.applicationContext) }
    }

    companion object {
        const val FIRE = "com.jojaden.ourmoney.remind.FIRE"
    }
}

/** 재부팅·앱 업데이트·시간 바뀜: 알람이 지워지거나 어긋나서 다시 건다 (시스템만 보낸다, 내보내지 않음) */
class RescheduleReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED, Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED -> {
                val app = context.applicationContext
                inBackground {
                    Reminders.fire(app)
                    runCatching { CalendarWidget.refresh(app) }
                }
            }
        }
    }
}
