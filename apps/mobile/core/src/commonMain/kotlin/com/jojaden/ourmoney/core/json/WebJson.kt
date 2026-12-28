package com.jojaden.ourmoney.core.json

import kotlinx.datetime.LocalDate
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.longOrNull

// 웹이 넘긴 JSON 칸 읽기 — 모양이 틀리면 빈 값이나 null 로 읽는다

internal fun date(s: String?): LocalDate? = s?.takeIf { it.length == 10 }?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

internal fun JsonObject.date(key: String): LocalDate? = date((this[key] as? JsonPrimitive)?.takeIf { it.isString }?.content)

/** 1 또는 true 면 켜진 것 */
internal fun JsonObject.flag(key: String): Boolean {
    val p = this[key] as? JsonPrimitive ?: return false
    return p.booleanOrNull == true || p.intOrNull == 1
}

/** 글 칸 — 줄바꿈 같은 제어 문자는 빼고 max 글자까지 */
internal fun JsonObject.text(key: String, max: Int): String =
    ((this[key] as? JsonPrimitive)?.takeIf { it.isString }?.content ?: "").filter { !it.isISOControl() }.trim().take(max)

internal fun JsonObject.long(key: String): Long? = (this[key] as? JsonPrimitive)?.takeIf { !it.isString }?.longOrNull
