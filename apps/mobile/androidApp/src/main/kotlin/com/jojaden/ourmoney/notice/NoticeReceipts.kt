package com.jojaden.ourmoney.notice

import android.annotation.SuppressLint
import android.content.Context
import android.util.Base64
import androidx.core.content.edit
import java.io.IOException
import java.security.MessageDigest
import kotlin.math.abs

/** 대기열을 비우거나 표본을 지워도 알림창에 남은 거래가 다시 등록되지 않게 한다. */
internal class NoticeReceipts(private val context: Context) {
    private val prefs = context.getSharedPreferences("notice-receipts", Context.MODE_PRIVATE)

    private fun migrateSamples() {
        // 이전 버전에는 Android 알림 키가 없어 발신 앱·문구·게시 시각이 모두 같은 표본만 이어받는다.
        if (!prefs.contains("initialized")) {
            val old = NoticeSamples.list(context)
            prefs.edit(commit = true) {
                old.forEach { putLong(id(it.pkg, it), it.at) }
                putBoolean("initialized", true)
            }
        }
    }

    private fun id(key: String, sample: NoticeSample): String {
        val bytes = "$key\u0000${sample.title}\u0000${sample.text}".toByteArray()
        return Base64.encodeToString(MessageDigest.getInstance("SHA-256").digest(bytes), Base64.NO_WRAP)
    }

    fun prune(activeTimes: Set<Long>) {
        val cutoff = System.currentTimeMillis() - 40L * 24 * 60 * 60 * 1000
        val expired = prefs.all.filterValues { it is Long && it < cutoff && it !in activeTimes }
        if (expired.isNotEmpty()) prefs.edit { expired.keys.forEach { remove(it) } }
    }

    fun seen(key: String, sample: NoticeSample): Boolean {
        migrateSamples()
        val last = prefs.getLong(id(key, sample), -1)
        return (last >= 0 && abs(sample.at - last) < 180_000) || prefs.getLong(id(sample.pkg, sample), -1) == sample.at
    }

    @SuppressLint("UseKtx") // KTX edit는 commit의 성공 여부를 돌려주지 않는다.
    fun remember(key: String, sample: NoticeSample) {
        if (!prefs.edit().putLong(id(key, sample), sample.at).commit()) throw IOException()
    }
}
