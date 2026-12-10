package com.jojaden.ourmoney.notice

import android.app.Notification
import android.content.ComponentName
import android.os.Build
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import com.jojaden.ourmoney.core.notice.parseNotice
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * 카드 결제 알림 읽기. 결제처럼 보이는 알림을 폰 안에 모으고(NoticeSamples), 읽은 돈이 이번 달 할 일과 맞으면 알린다(Matching).
 * 해석과 맞추기는 모두 폰 안에서만 한다.
 * 시스템만 이 서비스에 붙을 수 있다 (매니페스트의 BIND_NOTIFICATION_LISTENER_SERVICE 권한).
 * 보낸 앱은 sbn.packageName 으로 본다 — 시스템이 채우는 값이라 다른 앱이 흉내 낼 수 없다.
 * 가계부에 쓰는 것은 카드 알림 화면에서 켠 앱의 알림뿐이다(TrustedApps). 다른 앱은 모으기만 한다.
 */
class CardNoticeListener : NotificationListenerService() {

    /** 파일 읽고 쓰기와 해석은 메인 스레드(웹 화면과 같은 스레드) 밖에서, 온 순서대로 */
    private val work: ExecutorService = Executors.newSingleThreadExecutor()

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        if (sbn.packageName == packageName || sbn.isOngoing) return
        val extras = sbn.notification.extras
        // 결제 알림은 짧다 — 긴 글은 잘라서 모으고 읽는다
        val title = (extras.getCharSequence(Notification.EXTRA_TITLE) ?: extras.getCharSequence(Notification.EXTRA_TITLE_BIG))?.toString().orEmpty().take(MAX_TEXT)
        val text = bodyOf(extras).take(MAX_TEXT)
        val pkg = sbn.packageName
        val at = sbn.postTime
        val message = sbn.notification.category == Notification.CATEGORY_MESSAGE
        work.execute {
            // 알림 하나가 잘못돼도 다음 알림은 계속 읽는다
            runCatching {
                if (!looksLikePayment(pkg, "$title\n$text")) return@runCatching
                NoticeSamples.add(this, NoticeSample(at, pkg, title, text))
                val level = TrustedApps.level(this, pkg, message)
                if (level == TrustedApps.Level.OFF) return@runCatching
                parseNotice(title, text)?.let { onPayment(this, it, at, ask = level == TrustedApps.Level.ASK) }
            }
        }
    }

    /** 시스템이 연결을 끊어도(절전·메모리 정리·앱 업데이트) 다시 붙는다 — 안 붙으면 알림이 조용히 읽히지 않는다 */
    override fun onListenerDisconnected() {
        runCatching { requestRebind(ComponentName(this, CardNoticeListener::class.java)) }
    }

    override fun onDestroy() {
        work.shutdown()
        super.onDestroy()
    }

    companion object {
        /** 제목·본문 각각 이만큼만 모으고 읽는다 */
        private const val MAX_TEXT = 500

        /**
         * 자주 쓰는 카드사·은행·페이 앱 — 처음부터 가계부에 쓰는 앱 (패키지 이름은 추정 — 모은 알림의 실제 이름으로 고친다).
         * 신한카드(신한 SOL페이), 우리카드(우리WON카드), 삼성카드, KB국민카드(KB Pay), 네이버페이, 토스, 신한 SOL뱅크, KB스타뱅킹
         */
        val KNOWN = setOf(
            "com.shcard.smartpay",
            "com.wooricard.smartapp",
            "kr.co.samsungcard.mpocket",
            "com.kbcard.cxh.appcard",
            "com.naverfin.payapp",
            "viva.republica.toss",
            "com.shinhan.sbanking",
            "com.kbstar.kbbank",
        )

        /**
         * 알림의 본문 글. 앱마다 쓰는 칸이 달라서(펼친 글·한 줄 글·여러 줄·메시지 모양) 보이는 글을 모두 모으고,
         * 다른 글에 통째로 들어 있는 글은 뺀다(펼친 글이 한 줄 글을 품는 경우).
         */
        fun bodyOf(extras: Bundle): String {
            val parts = LinkedHashSet<String>()
            fun add(c: CharSequence?) {
                c?.toString()?.trim()?.takeIf { it.isNotEmpty() }?.let { parts.add(it) }
            }
            add(extras.getCharSequence(Notification.EXTRA_BIG_TEXT))
            add(extras.getCharSequence(Notification.EXTRA_TEXT))
            extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)?.forEach { add(it) }
            add(extras.getCharSequence(Notification.EXTRA_SUB_TEXT))
            add(extras.getCharSequence(Notification.EXTRA_SUMMARY_TEXT))
            messagesOf(extras).forEach { add(it.getCharSequence("text")) }
            return parts.filter { p -> parts.none { it !== p && it.length > p.length && p in it } }.joinToString("\n")
        }

        @Suppress("DEPRECATION")
        private fun messagesOf(extras: Bundle): List<Bundle> {
            val raw = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) extras.getParcelableArray(Notification.EXTRA_MESSAGES, Bundle::class.java) else extras.getParcelableArray(Notification.EXTRA_MESSAGES)
            return raw?.filterIsInstance<Bundle>().orEmpty()
        }

        private val MONEY = Regex("""[0-9][0-9,]*\s*원""")
        private val WORDS = Regex("승인|결제|취소|사용|출금")

        /** 알려진 앱이거나, 다른 앱이라도 "금액 + 승인·결제" 모양이면 모은다 (패키지 이름을 알아내려고) */
        fun looksLikePayment(pkg: String, body: String): Boolean =
            MONEY.containsMatchIn(body) && (pkg in KNOWN || WORDS.containsMatchIn(body))
    }
}
