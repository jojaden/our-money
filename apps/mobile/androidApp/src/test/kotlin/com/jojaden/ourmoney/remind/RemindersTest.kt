package com.jojaden.ourmoney.remind

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import com.jojaden.ourmoney.PrivateFile
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.time.LocalDateTime
import java.time.temporal.ChronoUnit

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class RemindersTest {
    private val app = RuntimeEnvironment.getApplication()
    private val nm = app.getSystemService(NotificationManager::class.java)
    private val now = LocalDateTime.now().truncatedTo(ChronoUnit.MINUTES)

    private fun item(id: String, at: LocalDateTime) =
        JSONObject().put("id", id).put("at", at.toString()).put("ch", "due").put("title", "내일 나갈 돈").put("body", "통신비 60,000원").put("open", "check")

    private fun list(vararg items: JSONObject) = JSONArray(items.toList()).toString()

    private fun allow() = shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)

    private fun state(vararg items: JSONObject) =
        PrivateFile("reminders-state.json").write(app, JSONObject().put("items", JSONArray(items.toList())).put("posted", JSONArray()).put("skipped", JSONArray()).toString())

    private fun shown() = nm.activeNotifications.map { it.tag }

    @Test
    fun 시각이_되면_띄우고_없어진_할_일은_거둔다() {
        allow()
        state(item("d:a:1", now))
        Reminders.fire(app)
        assertEquals(listOf("d:a:1"), shown())
        Reminders.fire(app)
        assertEquals(1, shown().size)
        Reminders.save(app, list(item("d:a:2", now.plusDays(1))))
        assertTrue(shown().isEmpty())
        assertEquals(1, shadowOf(app.getSystemService(AlarmManager::class.java)).scheduledAlarms.size)
    }

    @Test
    fun 허용하지_않은_동안_온_것은_허용하면_띄운다() {
        state(item("d:a:1", now))
        Reminders.fire(app)
        assertTrue(shown().isEmpty())
        allow()
        Reminders.fire(app)
        assertEquals(listOf("d:a:1"), shown())
    }

    @Test
    fun 로그아웃하면_알람도_거둔다() {
        Reminders.save(app, list(item("d:a:2", now.plusDays(1))))
        Reminders.save(app, "[]")
        assertTrue(shadowOf(app.getSystemService(AlarmManager::class.java)).scheduledAlarms.isEmpty())
    }

    @Test
    fun 예전_파일을_한_번_옮긴다() {
        PrivateFile("reminders.json").write(app, list(item("d:a:2", now.plusDays(1))))
        Reminders.fire(app)
        assertNull(PrivateFile("reminders.json").read(app))
        assertEquals(1, shadowOf(app.getSystemService(AlarmManager::class.java)).scheduledAlarms.size)
    }

    @Test
    fun 꺼_둔_종류를_알려_준다() {
        allow()
        nm.createNotificationChannel(NotificationChannel("remind-due", "x", NotificationManager.IMPORTANCE_NONE))
        val kinds = Reminders.kinds(app)
        assertFalse(kinds.getValue("due"))
        assertTrue(kinds.getValue("today"))
    }
}
