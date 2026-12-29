package com.jojaden.ourmoney.core.notice

import kotlin.math.abs

// 네이버페이로 결제하면 네이버페이와 카드사가 같은 결제를 따로 알린다. 가맹점 이름이 서로 달라("가상서점" ↔ "네이버페이") 시각과 금액으로 짝짓는다.

/** 같은 결제를 두 앱이 알리는 간격 (사용자 결정: 30초) */
const val TWIN_MS = 30_000L

/** 방금 처리한 카드 결제·취소 */
data class SeenPayment(
    /** 이 결제를 알린 앱들 — 같은 앱이 또 알리면 다른 결제다 */
    val apps: Set<String>,
    val cancel: Boolean,
    val amount: Long,
    val last4: String?,
    val at: Long,
    /** 지출로 모았으면 그 id */
    val spendId: String? = null,
)

/** [app]이 [at]에 알린 [p]와 같은 결제. 번호가 둘 다 보이는데 다르면 다른 카드로 낸 다른 결제다 */
fun twinOf(p: Payment, app: String, at: Long, seen: List<SeenPayment>): SeenPayment? =
    if (!p.isCard) null
    else seen.filter {
        app !in it.apps && it.cancel == (p.kind == PaymentKind.CANCEL) && it.amount == p.amount &&
            abs(at - it.at) <= TWIN_MS && sameNo(it.last4, p.last4)
    }.minByOrNull { it.at }

private fun sameNo(a: String?, b: String?) = a == null || b == null || a.endsWith(b) || b.endsWith(a)

/** 두 알림을 합쳐 빈칸을 채운다 — 가맹점은 페이 이름뿐인 쪽보다 가게 이름이 있는 쪽 */
fun mergeTwin(a: Payment, b: Payment): Payment = a.copy(
    counterpart = listOf(a, b).map { it.counterpart }.let { names -> names.firstOrNull { it != null && !onlyPayName(it) } ?: names.firstOrNull { it != null } },
    last4 = listOfNotNull(a.last4, b.last4).maxByOrNull { it.length },
    months = listOfNotNull(a.months, b.months).maxOrNull(),
    hint = listOf(a.hint, b.hint).filter { it.isNotBlank() }.distinct().joinToString("\n"),
)

private val PAY_NAME = Regex("""네이버파이낸셜|네이버페이|네이버|naverfinancial|naverpay|naver|카카오페이|kakaopay|토스페이먼츠|토스페이|tosspayments|tosspay|페이코|payco|삼성페이|samsungpay|결제|완료""")

private fun onlyPayName(s: String): Boolean =
    s.lowercase().replace(Regex("""\(주\)|㈜|주식회사"""), "").replace(Regex("""[^\p{L}\p{N}]"""), "").replace(PAY_NAME, "").isEmpty()
