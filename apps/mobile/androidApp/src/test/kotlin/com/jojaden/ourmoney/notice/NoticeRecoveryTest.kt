package com.jojaden.ourmoney.notice

import android.app.Notification
import android.app.NotificationManager
import android.content.ComponentName
import android.os.Process
import android.service.notification.StatusBarNotification
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], manifest = Config.NONE)
class NoticeRecoveryTest {
    private val service = Robolectric.buildService(CardNoticeListener::class.java).create().get()
    private val toss = "viva.republica.toss"
    private val pay = "com.naverfin.payapp"
    private val at = 1_800_000_000_000L

    @Suppress("DEPRECATION")
    private fun notice(id: Int, text: String, pkg: String = toss, time: Long = at + id): StatusBarNotification {
        val n = Notification.Builder(service, "test").setContentText(text).build()
        return StatusBarNotification(pkg, pkg, id, null, 10001, 1, 0, n, Process.myUserHandle(), time)
    }

    private fun waitForQueue() = runBlocking(CardNoticeListener.io) { Unit }

    @After
    fun stop() {
        waitForQueue()
        service.onDestroy()
    }

    @Test
    fun 연결과_복귀_재조회가_실시간_수신과_겹쳐도_한_번만_처리한다() {
        val n = notice(1, "가상카드 승인 1,200원")
        shadowOf(service.getSystemService(NotificationManager::class.java))
            .setNotificationListenerAccessGranted(ComponentName(service, CardNoticeListener::class.java), true)
        assertTrue(CardNoticeListener.hasAccess(service))
        assertFalse(CardNoticeListener.state.value.connected)
        shadowOf(service).addActiveNotification(n)
        service.onListenerConnected()
        service.onNotificationPosted(n)
        waitForQueue()
        assertEquals(1, NoticeSamples.list(service).size)
        val spend = SpendQueue.list(service).single()
        assertEquals(n.postTime, spend.at)
        SpendQueue.remove(service, setOf(spend.id))
        NoticeSamples.clear(service)
        shadowOf(service).addActiveNotification(notice(2, "가상카드 2,400원 승인", pay))
        CardNoticeListener.refresh(service)
        waitForQueue()
        assertEquals(2400L, SpendQueue.list(service).single().amount)
        assertTrue(CardNoticeListener.state.value.scan.contains("이미 수집함 1건"))
        service.onListenerDisconnected()
        assertFalse(CardNoticeListener.state.value.connected)
    }

    @Test
    fun 재연결하면_오래된_승인부터_취소와_맞추고_다시_넣지_않는다() {
        shadowOf(service).addActiveNotification(notice(2, "가상카드(0000) 취소 1,200원"))
        shadowOf(service).addActiveNotification(notice(1, "가상카드(0000) 승인 1,200원"))
        service.onListenerConnected()
        waitForQueue()
        assertEquals(2, NoticeSamples.list(service).size)
        assertTrue(SpendQueue.list(service).isEmpty())
        service.onListenerDisconnected()
        service.onListenerConnected()
        waitForQueue()
        assertTrue(SpendQueue.list(service).isEmpty())
    }

    @Test
    fun 알림창에서도_자체_알림과_묶음은_건너뛰고_신뢰_설정을_지킨다() {
        val summary = notice(1, "가상카드 승인 1,200원")
        summary.notification.flags = Notification.FLAG_GROUP_SUMMARY
        val message = notice(2, "가상카드 승인 2,400원")
        message.notification.category = Notification.CATEGORY_MESSAGE
        TrustedApps.set(service, pay, false)
        listOf(summary, message, notice(3, "가상카드 승인 3,600원", service.packageName), notice(4, "가상카드 승인 4,800원", pay))
            .forEach { shadowOf(service).addActiveNotification(it) }
        service.onListenerConnected()
        service.onNotificationPosted(notice(5, "금액이 없는 알림"))
        waitForQueue()
        assertEquals(2, NoticeSamples.list(service).size)
        assertTrue(SpendQueue.list(service).isEmpty())
        assertEquals(CardNoticeListener.Result.NO_AMOUNT, CardNoticeListener.state.value.lastResult)
    }

    @Test
    fun 업데이트_전_모았던_알림은_재등록하지_않는다() {
        val text = "가상카드 승인 1,200원"
        NoticeSamples.add(service, NoticeSample(at + 1, toss, "", text))
        shadowOf(service).addActiveNotification(notice(1, text))
        service.onListenerConnected()
        waitForQueue()
        assertEquals(1, NoticeSamples.list(service).size)
        assertTrue(SpendQueue.list(service).isEmpty())
    }

    @Test
    fun 다른_가게에서_쓴_같은_금액을_합치지_않는다() {
        val n = notice(1, "가상카드 승인 1,200원\n가상상점")
        shadowOf(service).addActiveNotification(n)
        shadowOf(service).addActiveNotification(notice(2, "가상카드 승인 1,200원\n가상서점"))
        shadowOf(service).addActiveNotification(notice(3, "가상카드 승인 1,200원\n가상상점", pay))
        service.onListenerConnected()
        waitForQueue()
        assertEquals(listOf("가상서점", "가상상점"), SpendQueue.list(service).map { it.merchant })
    }

    private val byPay = "네이버페이 카드 결제 12,000원\n가상서점"
    private val byCard = "가상카드(0000) 승인 12,000원 일시불\n네이버페이"

    private fun post(vararg all: StatusBarNotification) {
        all.forEach { service.onNotificationPosted(it) }
        waitForQueue()
    }

    @Test
    fun 페이와_카드사가_알린_같은_결제는_한_번만_적고_빈칸을_채운다() {
        for ((first, second) in listOf(notice(1, byPay, pay) to notice(2, byCard, time = at + 20_000), notice(3, byCard, time = at + 90_000) to notice(4, byPay, pay, at + 119_000))) {
            post(first, second)
            val spend = SpendQueue.list(service).single()
            assertEquals("가상서점", spend.merchant)
            assertEquals("0000", spend.last4)
            SpendQueue.clear(service)
        }
    }

    @Test
    fun 삼십_초가_지났거나_금액이_다르면_따로_적는다() {
        post(notice(1, byPay, pay, at), notice(2, byCard, time = at + 31_000), notice(3, byCard.replace("12,000", "12,100"), time = at + 1_000))
        assertEquals(3, SpendQueue.list(service).size)
    }

    @Test
    fun 웹이_먼저_가져간_결제도_다시_적지_않는다() {
        post(notice(1, byPay, pay))
        SpendQueue.remove(service, setOf(SpendQueue.list(service).single().id))
        post(notice(2, byCard))
        assertTrue(SpendQueue.list(service).isEmpty())
    }

    @Test
    fun 두_앱이_알린_취소도_한_번만_다룬다() {
        post(notice(1, byPay, pay), notice(2, byCard))
        post(notice(3, byCard.replace("승인", "취소"), time = at + 60_000), notice(4, byPay.replace("결제", "취소"), pay, at + 61_000))
        assertTrue(SpendQueue.list(service).isEmpty())
    }

    @Test
    fun 문자로_온_글은_진짜_결제를_가리지_않는다() {
        val sms = notice(1, byPay, "com.kakao.talk")
        TrustedApps.set(service, "com.kakao.talk", true)
        post(sms, notice(2, byCard))
        assertEquals(1, SpendQueue.list(service).size)
    }

    @Test
    fun 표본_파일을_읽지_못한_거래는_복구_후_재시도한다() {
        val file = service.filesDir.resolve("notice-samples.json")
        file.writeText("[")
        shadowOf(service).addActiveNotification(notice(1, "가상카드 승인 1,200원"))
        service.onListenerConnected()
        waitForQueue()
        assertTrue(CardNoticeListener.state.value.scan.contains("실패"))
        assertTrue(SpendQueue.list(service).isEmpty())
        assertEquals("[", file.readText())
        NoticeSamples.clear(service)
        service.onListenerConnected()
        waitForQueue()
        assertEquals(1, SpendQueue.list(service).size)
    }

    @Test
    fun 서비스가_새로_생겨도_처리한_알림을_기억하고_같은_키의_새_거래는_받는다() {
        val n = notice(1, "가상카드 승인 1,200원")
        service.onListenerConnected()
        service.onNotificationPosted(n)
        waitForQueue()
        SpendQueue.remove(service, setOf(SpendQueue.list(service).single().id))
        service.onListenerDisconnected()
        val next = Robolectric.buildService(CardNoticeListener::class.java).create().get()
        shadowOf(next).addActiveNotification(n)
        next.onListenerConnected()
        waitForQueue()
        assertTrue(SpendQueue.list(next).isEmpty())
        next.onNotificationPosted(notice(1, "가상카드 승인 2,400원", time = at + 1000))
        waitForQueue()
        assertEquals(2400L, SpendQueue.list(next).single().amount)
        next.onDestroy()
    }

    @Test
    fun 확실한_체크는_지출로_중복_등록하지_않는다() {
        Expects.save(service, JSONArray("""[{"key":"pay1","kind":"pay","title":"통신비","amount":1200,"method":"card_auto","last4":"0000"}]"""))
        shadowOf(service).addActiveNotification(notice(1, "가상카드(0000) 승인 1,200원"))
        service.onListenerConnected()
        waitForQueue()
        val match = MatchQueue.forWeb(service).getJSONObject(0)
        assertEquals("pay1", match.getString("key"))
        MatchQueue.remove(service, setOf(match.getString("id")))
        service.onListenerConnected()
        waitForQueue()
        assertTrue(MatchQueue.list(service).isEmpty())
        assertTrue(SpendQueue.list(service).isEmpty())
    }
}
