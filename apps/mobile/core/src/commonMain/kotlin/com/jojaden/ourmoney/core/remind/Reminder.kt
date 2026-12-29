package com.jojaden.ourmoney.core.remind

import com.jojaden.ourmoney.core.json.text
import kotlinx.datetime.DatePeriod
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.LocalTime
import kotlinx.datetime.TimeZone
import kotlinx.datetime.atTime
import kotlinx.datetime.plus
import kotlinx.datetime.toInstant
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlin.time.Duration.Companion.hours

// 폰 알림에서 무엇을 언제 띄울지 — 웹이 넘긴 목록(apps/web lib/reminders.ts)과 이미 띄운 기록만 보고 정한다.
// 알람을 걸고 알림을 그리는 것은 androidApp remind/Reminders.kt.

/** 알림 하나 — id 가 같으면 한 번만 띄운다 */
data class Reminder(val id: String, val at: LocalDateTime, val ch: String, val title: String, val body: String, val open: String) {
    val isSummary: Boolean get() = id.startsWith("t:")

    /** 이 채널로 띄운다. 오늘 요약은 웹이 예전 앱도 아는 event·due 로 보내서 id 로 가린다 */
    val channel: String get() = if (isSummary) TODAY else ch

    /** 글이 "오늘"·"내일"이라 그날이 지나면 틀린 말이 된다 */
    val until: LocalDateTime get() = at.date.plus(DatePeriod(days = 1)).atTime(LocalTime(0, 0))

    /** 오늘 요약에 이미 들어 있는 당일 일정 미리 알림. 아침 9시보다 이른 것은 시작 한 시간 전 알림이라 요약에 없다(웹 lib/reminders.ts early) */
    fun coveredBy(summary: Reminder): Boolean =
        id.startsWith("e:") && id.endsWith(":0") && summary.isSummary && summary.at.date == at.date && at.hour >= 9

    companion object {
        const val TODAY = "today"
        val CHANNELS = setOf("event", "payday", "due", TODAY)
        val OPENS = setOf("calendar", "check")
    }
}

/** 폰에 두는 상태 — 앞으로 띄울 목록, 실제로 띄운 id, 띄우지 않고 넘긴 id, 그날 요약을 띄운 뒤에 생겨 요약에 없는 id */
data class ReminderState(
    val items: List<Reminder> = emptyList(),
    val posted: Set<String> = emptySet(),
    val skipped: Set<String> = emptySet(),
    val added: Set<String> = emptySet(),
) {
    private val summaryPosted get() = items.filter { it.isSummary && it.id in posted }

    private fun finished(r: Reminder) = r.id in posted || r.id in skipped

    /** 지금 띄울 것 — 시각이 됐고, 아직 안 띄웠고, 너무 늦지 않고, 켜 둔 종류([on])인 것. 같은 날 요약을 띄웠으면(이번에 함께 띄우는 것도) 당일 미리 알림은 뺀다 */
    fun due(now: LocalDateTime, zone: TimeZone, on: (Reminder) -> Boolean = { true }): List<Reminder> {
        val ready = items.filter { !finished(it) && it.at <= now && now < it.until && now.toInstant(zone) - it.at.toInstant(zone) <= LATE && on(it) }
        val summaries = summaryPosted + ready.filter { it.isSummary }
        return ready.filter { r -> r.id in added || summaries.none { r.coveredBy(it) } }
    }

    /** 다음 알람 시각 */
    fun next(now: LocalDateTime): LocalDateTime? = items.filter { !finished(it) && it.at > now }.minOfOrNull { it.at }

    fun post(ids: Collection<String>): ReminderState = copy(posted = posted + ids)

    /**
     * 웹이 새로 보낸 목록으로 바꾼다. 전에 예약해 둔 것이 늦어지는 중이면 그대로 두어 곧 띄우고,
     * 처음 온 것인데 시각이 이미 지났으면(방금 앱에서 적은 일정) 넘긴다.
     */
    fun replace(list: List<Reminder>, now: LocalDateTime): ReminderState {
        val before = items.map { it.id }.toSet()
        val ids = list.map { it.id }.toSet()
        return ReminderState(
            list,
            posted.intersect(ids),
            skipped.intersect(ids) + list.filter { it.at <= now && it.id !in before && it.id !in posted }.map { it.id },
            added.intersect(ids) + list.filter { r -> r.id !in before && summaryPosted.any(r::coveredBy) }.map { it.id },
        )
    }

    /** 새 목록에서 없어진 것 중 띄워 둔 것 — 끝냈거나 지운 일이라 알림도 거둔다 */
    fun gone(list: List<Reminder>): Set<String> = posted - list.map { it.id }.toSet()

    fun toJson(): String = buildJsonObject {
        put("items", buildJsonArray { items.forEach { add(it.toJson()) } })
        put("posted", buildJsonArray { posted.forEach { add(JsonPrimitive(it)) } })
        put("skipped", buildJsonArray { skipped.forEach { add(JsonPrimitive(it)) } })
        put("added", buildJsonArray { added.forEach { add(JsonPrimitive(it)) } })
    }.toString()

    companion object {
        /** 폰이 꺼져 있었거나 알람이 늦게 와도 이만큼까지는 띄운다 */
        private val LATE = 6.hours

        /** 저장한 글을 읽는다. 틀린 글이면 빈 상태 */
        fun parse(json: String): ReminderState {
            val o = runCatching { Json.parseToJsonElement(json) as? JsonObject }.getOrNull() ?: return ReminderState()
            fun ids(key: String) = (o[key] as? JsonArray).orEmpty().mapNotNull { (it as? JsonPrimitive)?.content }.toSet()
            return ReminderState(parseItems(o["items"] as? JsonArray), ids("posted"), ids("skipped"), ids("added"))
        }

        /** 1.3.0 까지의 두 파일(목록, 띄웠거나 넘긴 id). 둘을 가려 적지 않아서 모두 넘긴 것으로 본다 */
        fun legacy(items: String, shown: String): ReminderState {
            val ids = runCatching { Json.parseToJsonElement(shown) as? JsonArray }.getOrNull().orEmpty().mapNotNull { (it as? JsonPrimitive)?.content }
            return ReminderState(parseItems(items), skipped = ids.toSet())
        }

        /** 웹이 보낸 목록(글)을 검사해서 읽는다 — 모양이 틀린 줄은 버린다 */
        fun parseItems(json: String): List<Reminder> = parseItems(runCatching { Json.parseToJsonElement(json) as? JsonArray }.getOrNull())

        private fun parseItems(arr: JsonArray?): List<Reminder> = arr.orEmpty().take(MAX).mapNotNull { (it as? JsonObject)?.let(::item) }.distinctBy { it.id }

        private fun item(o: JsonObject): Reminder? {
            val id = o.text("id", 121).takeIf { ID.matches(it) } ?: return null
            val at = runCatching { LocalDateTime.parse(o.text("at", 30)) }.getOrNull() ?: return null
            val ch = o.text("ch", 10).takeIf { it in Reminder.CHANNELS } ?: return null
            val title = o.text("title", 60).takeIf { it.isNotEmpty() } ?: return null
            val open = o.text("open", 10).takeIf { it in Reminder.OPENS } ?: return null
            return Reminder(id, at, ch, title, o.text("body", 120), open)
        }

        private const val MAX = 80
        private val ID = Regex("""^[\w:@.-]{1,120}$""")
    }
}

private fun Reminder.toJson() = buildJsonObject {
    put("id", id)
    put("at", at.toString())
    put("ch", ch)
    put("title", title)
    put("body", body)
    put("open", open)
}
