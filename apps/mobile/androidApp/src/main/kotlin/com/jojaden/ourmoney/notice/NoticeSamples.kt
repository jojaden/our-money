package com.jojaden.ourmoney.notice

import android.content.Context
import android.util.AtomicFile
import com.jojaden.ourmoney.core.notice.Payment
import com.jojaden.ourmoney.core.notice.PaymentKind
import com.jojaden.ourmoney.core.notice.parseNotice
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** 모은 알림 한 건 — 폰 안(앱 전용 저장소)에만 둔다. 서버로 보내지 않는다. */
data class NoticeSample(val at: Long, val pkg: String, val title: String, val text: String)

/**
 * 카드 결제 알림 모으기 (해석기를 만들기 전 단계).
 * 카드사·페이 앱 알림의 실제 문구를 보고 해석 규칙을 정하려고, 최근 MAX 건만 앱 전용 파일에 남긴다.
 * 백업·기기 이전에서 빠진다 (AndroidManifest 의 allowBackup=false, data_extraction_rules).
 */
object NoticeSamples {
    private const val MAX = 50
    private const val FILE = "notice-samples.json"

    private fun file(context: Context) = AtomicFile(File(context.filesDir, FILE))

    @Synchronized
    fun list(context: Context): List<NoticeSample> {
        val f = file(context)
        if (!f.baseFile.exists()) return emptyList()
        val arr = JSONArray(f.readFully().decodeToString())
        return (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            NoticeSample(o.getLong("at"), o.getString("pkg"), o.optString("title"), o.optString("text"))
        }
    }

    @Synchronized
    fun add(context: Context, s: NoticeSample) {
        val all = (list(context) + s).distinct().sortedByDescending { it.at }.take(MAX)
        val arr = JSONArray()
        all.forEach { arr.put(JSONObject().put("at", it.at).put("pkg", it.pkg).put("title", it.title).put("text", it.text)) }
        val f = file(context)
        val out = f.startWrite()
        try {
            out.write(arr.toString().toByteArray())
            f.finishWrite(out)
        } catch (e: Exception) {
            f.failWrite(out)
            throw e
        }
    }

    @Synchronized
    fun clear(context: Context) {
        file(context).delete()
    }

    /** 공개 저장소에 붙일 수 있게 숫자를 모두 0 으로 가린다 (금액·카드 끝자리·승인번호·시각). 문구 모양과 읽은 값은 그대로 남는다 */
    fun masked(s: NoticeSample): String =
        "[${s.pkg}]\n${s.title}\n${s.text}\n→ ${describe(parseNotice(s.title, s.text))}".replace(Regex("[0-9]"), "0")

    private val KIND = mapOf(
        PaymentKind.APPROVE to "사용",
        PaymentKind.CANCEL to "취소",
        PaymentKind.WITHDRAW to "출금",
        PaymentKind.DEPOSIT to "입금",
        PaymentKind.MOVE to "입출금(방향 모름)",
    )

    /** 해석기가 읽은 값 한 줄 — 모으기 화면과 복사한 글에서 맞게 읽었는지 확인하려고 */
    fun describe(p: Payment?): String {
        if (p == null) return "읽지 못했어요"
        val months = when (p.months) {
            null -> ""
            1 -> "일시불"
            else -> "${p.months}개월"
        }
        return listOf(
            "${KIND.getValue(p.kind)} ${"%,d".format(p.amount)}원",
            p.counterpart.orEmpty(),
            p.last4?.let { "끝 $it" }.orEmpty(),
            months,
        ).filter { it.isNotEmpty() }.joinToString(" · ")
    }
}
