package com.jojaden.ourmoney.notice

import android.app.Notification
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationManagerCompat
import com.jojaden.ourmoney.core.notice.parseNotice
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.IOException
import java.util.concurrent.Executors

/**
 * 카드 결제 알림 읽기. 결제처럼 보이는 알림을 폰 안에 모으고(NoticeSamples), 읽은 돈이 이번 달 할 일과 맞으면 알린다(Matching).
 * 해석과 맞추기는 모두 폰 안에서만 한다.
 * 시스템만 이 서비스에 붙을 수 있다 (매니페스트의 BIND_NOTIFICATION_LISTENER_SERVICE 권한).
 * 보낸 앱은 sbn.packageName 으로 본다 — 시스템이 채우는 값이라 다른 앱이 흉내 낼 수 없다.
 * 가계부에 쓰는 것은 카드 알림 화면에서 켠 앱의 알림뿐이다(TrustedApps). 다른 앱은 모으기만 한다.
 */
class CardNoticeListener : NotificationListenerService() {

    override fun onListenerConnected() {
        current = this
        state.update { Reception(connected = true, revision = it.revision) }
        scan(reconnected = true)
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        if (sbn.packageName == packageName) return
        worker.launch {
            val result = receive(sbn)
            if (current === this@CardNoticeListener) {
                state.update {
                    it.copy(
                        posted = it.posted + 1, lastAt = sbn.postTime, lastResult = result,
                        revision = when (result) {
                            Result.NO_AMOUNT, Result.NO_KEYWORD, Result.SKIPPED, Result.SEEN -> it.revision
                            else -> it.revision + 1
                        },
                    )
                }
            }
        }
    }

    private fun scan(reconnected: Boolean = false) {
        worker.launch {
            if (current !== this@CardNoticeListener) return@launch
            val active = runCatching { activeNotifications }.getOrNull()
            if (active == null) {
                if (current === this@CardNoticeListener) {
                    state.update { it.copy(scannedAt = 0, scan = "알림창을 읽지 못했어요. 알림 접근을 확인해 주세요.") }
                }
                return@launch
            }
            // 승인을 먼저 처리해야 같은 알림창에 쌓인 취소와 짝지을 수 있다.
            val results = active.filter { it.packageName != packageName }.sortedBy { it.postTime }.map { receive(it) }
            if (current !== this@CardNoticeListener) return@launch
            val counts = results.groupingBy { it }.eachCount()
            val summary = (listOf("알림창 ${results.size}건 확인") + counts.map { (result, count) ->
                "${result.label} ${count}건"
            }).joinToString(" · ")
            state.update { it.copy(scan = summary, revision = it.revision + 1, scannedAt = System.currentTimeMillis()) }
            if (reconnected && Result.COLLECTED in counts) recovered.emit(Unit)
            receipts.prune(active.mapTo(mutableSetOf()) { it.postTime })
        }
    }

    private fun receive(sbn: StatusBarNotification): Result = try {
        collectNotice(sbn)
    } catch (_: IOException) {
        Result.STORAGE
    } catch (_: Exception) {
        // 실패한 알림은 처리 이력에 넣지 않는다. 오류에도 원문을 남기지 않는다.
        Result.FAILED
    }

    private fun collectNotice(sbn: StatusBarNotification): Result {
        val notification = sbn.notification
        if (sbn.isOngoing || notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return Result.SKIPPED
        val extras = notification.extras
        val title = (extras.getCharSequence(Notification.EXTRA_TITLE) ?: extras.getCharSequence(Notification.EXTRA_TITLE_BIG))?.toString().orEmpty().take(MAX_TEXT)
        val text = bodyOf(extras).take(MAX_TEXT)
        val pkg = sbn.packageName
        val at = sbn.postTime
        val body = "$title\n$text"
        if (!MONEY.containsMatchIn(body)) return Result.NO_AMOUNT
        if (pkg !in KNOWN && !WORDS.containsMatchIn(body)) return Result.NO_KEYWORD

        val sample = NoticeSample(at, pkg, title, text)
        if (receipts.seen(sbn.key, sample)) return Result.SEEN
        NoticeSamples.add(this, sample)
        val level = TrustedApps.level(this, pkg, notification.category == Notification.CATEGORY_MESSAGE)
        if (level != TrustedApps.Level.OFF) {
            parseNotice(title, text)?.let { onPayment(this, it, at, pkg, ask = level == TrustedApps.Level.ASK) }
        }
        receipts.remember(sbn.key, sample)
        return if (level == TrustedApps.Level.OFF) Result.DISABLED else Result.COLLECTED
    }

    private val receipts by lazy { NoticeReceipts(this) }

    private fun disconnect() {
        if (current === this) {
            current = null
            state.update { it.copy(connected = false) }
        }
    }

    override fun onListenerDisconnected() {
        disconnect()
        refresh(this)
    }

    override fun onDestroy() {
        disconnect()
        super.onDestroy()
    }

    enum class Result(val label: String) {
        COLLECTED("결제 알림 수집"), DISABLED("목록에만 수집"), SEEN("이미 수집함"),
        SKIPPED("진행 중이거나 묶음인 알림"), NO_AMOUNT("원화 금액 없음"), NO_KEYWORD("결제 문구 없음"),
        STORAGE("저장소 오류"), FAILED("알림 처리 실패"),
    }

    data class Reception(
        val connected: Boolean = false,
        val rebindFailed: Boolean = false,
        val posted: Int = 0,
        val lastAt: Long = 0,
        val lastResult: Result? = null,
        val revision: Long = 0,
        val scannedAt: Long = 0,
        val scan: String = "알림창을 확인하고 있어요.",
    )

    companion object {
        // 서비스가 교체돼도 실시간 수신·복구·웹 조회가 서로 앞지르지 않게 한 줄로 처리한다.
        internal val io = Executors.newSingleThreadExecutor().asCoroutineDispatcher()
        private val worker = CoroutineScope(io)
        @Volatile private var current: CardNoticeListener? = null
        internal val state = MutableStateFlow(Reception())
        internal val recovered = MutableSharedFlow<Unit>()

        fun hasAccess(context: Context): Boolean =
            if (Build.VERSION.SDK_INT >= 27) {
                context.getSystemService(NotificationManager::class.java)
                    .isNotificationListenerAccessGranted(ComponentName(context, CardNoticeListener::class.java))
            } else {
                context.packageName in NotificationManagerCompat.getEnabledListenerPackages(context)
            }

        fun refresh(context: Context) {
            if (!hasAccess(context)) return
            val listener = current
            if (listener != null) listener.scan()
            else runCatching { requestRebind(ComponentName(context, CardNoticeListener::class.java)) }
                .onFailure { state.update { it.copy(rebindFailed = true) } }
        }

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
    }
}
