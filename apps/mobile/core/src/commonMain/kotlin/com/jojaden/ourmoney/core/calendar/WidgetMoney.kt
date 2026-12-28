package com.jojaden.ourmoney.core.calendar

import com.jojaden.ourmoney.core.json.date
import com.jojaden.ourmoney.core.json.long
import com.jojaden.ourmoney.core.json.text
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.daysUntil
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject

// 위젯의 보낼 것과 쓸 수 있는 돈. 웹(apps/web lib/widget.ts)이 재료를 넘기고, 날마다 달라지는 값은 여기서 폰의 오늘로 계산한다.

/** 내가 보낼 것 — from 이 있으면 그날(월급날)부터 보낼 수 있다 */
data class SendItem(val title: String, val note: String, val due: LocalDate?, val from: LocalDate?)

/** 예산 하나. available 은 일정에 남겨 둔 돈을 뺀 쓸 수 있는 돈 */
data class Budget(val budget: Long, val spent: Long, val available: Long, val last: LocalDate) {
    /** 오늘을 넣어 남은 날 (기간이 끝났으면 0) */
    fun daysLeft(today: LocalDate): Int = (today.daysUntil(last) + 1).coerceAtLeast(0)

    /** 하루에 쓸 수 있는 돈 — 웹 budgetStatus 의 perDay 와 같다. 기간이 끝났거나 쓸 돈이 없으면 null */
    fun perDay(today: LocalDate): Long? = daysLeft(today).takeIf { it > 0 && available > 0 }?.let { available / it }

    val usedRatio: Float get() = if (budget <= 0) 0f else (spent.toFloat() / budget).coerceIn(0f, 1f)
}

data class WidgetMoney(val joint: Budget, val me: Budget)

/** 오늘 보낼 수 있는 것 */
fun List<SendItem>.ready(today: LocalDate): List<SendItem> = filter { it.from == null || it.from <= today }

private const val MAX_SEND = 20

/** null 이면 보낼 것을 넘기지 않은 예전 웹 */
internal fun parseSend(o: JsonObject): List<SendItem>? = (o["send"] as? JsonArray)?.take(MAX_SEND)?.mapNotNull { e ->
    val x = e as? JsonObject ?: return@mapNotNull null
    val title = x.text("t", 40).takeIf { it.isNotEmpty() } ?: return@mapNotNull null
    SendItem(title, x.text("n", 24), x.date("d"), x.date("f"))
}

internal fun parseMoney(o: JsonObject): WidgetMoney? {
    val m = o["money"] as? JsonObject ?: return null
    return WidgetMoney(budget(m["joint"]) ?: return null, budget(m["me"]) ?: return null)
}

private fun budget(e: Any?): Budget? {
    val x = e as? JsonObject ?: return null
    return Budget(x.long("b") ?: return null, x.long("s") ?: return null, x.long("a") ?: return null, x.date("e") ?: return null)
}

internal fun parseAt(o: JsonObject): LocalDateTime? = runCatching { LocalDateTime.parse(o.text("at", 16)) }.getOrNull()
