package com.jojaden.ourmoney

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.InsetDrawable
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import com.google.android.play.core.appupdate.AppUpdateInfo
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.UpdateAvailability

/**
 * Play 에 새 버전이 있으면 업데이트해야만 쓸 수 있게 한다 (웹은 늘 최신이라, 옛 앱과 새 웹이 섞이는 기간을 줄인다).
 * 연결이 없거나 Play 에서 설치하지 않은 앱처럼 확인할 수 없거나 업데이트를 시작할 수 없으면 막지 않는다 — 돈 기록을 못 하게 되는 쪽이 더 나쁘다.
 *
 * 액티비티의 필드로 만든다: 결과를 받는 등록은 액티비티가 시작하기 전에 끝나야 한다.
 */
class MustUpdate(
    private val activity: ComponentActivity,
    private val isDark: () -> Boolean,
    private val online: () -> Boolean = { isOnline(activity) },
    manager: () -> AppUpdateManager = { AppUpdateManagerFactory.create(activity) },
) {
    private val manager by lazy(manager)
    private var dialog: AlertDialog? = null
    /** Play 화면이 떠 있거나, 업데이트하지 못해 이번에는 그냥 쓰게 했다 */
    private var pass = false

    private val flow = activity.registerForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { onResult(it.resultCode) }

    /** 앱이 앞으로 올 때마다 부른다 — 며칠씩 켜 둔 앱도 새 버전을 알게 */
    fun check() {
        // Play 는 연결이 없어도 전에 받아 둔 답을 줄 수 있다 — 받을 수 없는 업데이트로 막지 않는다
        if (pass || dialog?.isShowing == true || !online()) return
        manager.appUpdateInfo
            .addOnSuccessListener { info ->
                if (pass || dialog?.isShowing == true || activity.isFinishing || activity.isDestroyed) return@addOnSuccessListener
                when (info.updateAvailability()) {
                    UpdateAvailability.UPDATE_AVAILABLE -> if (info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE)) ask(info)
                    // 받는 도중에 앱을 나갔다 온 것 — 이미 하겠다고 했으니 다시 묻지 않는다
                    UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS -> start(info)
                }
            }
            .addOnFailureListener { Log.i(TAG, "새 버전을 확인하지 못함: ${it.message}") }
    }

    fun close() {
        dialog?.dismiss()
        dialog = null
    }

    internal fun onResult(code: Int) {
        when (code) {
            Activity.RESULT_OK -> pass = false
            Activity.RESULT_CANCELED -> quit()
            else -> Log.w(TAG, "업데이트하지 못함: $code")
        }
    }

    private fun ask(info: AppUpdateInfo) {
        val dark = isDark()
        val theme = if (dark) android.R.style.Theme_Material_Dialog_Alert else android.R.style.Theme_Material_Light_Dialog_Alert
        dialog = AlertDialog.Builder(activity, theme)
            .setTitle("새 버전으로 업데이트해 주세요")
            .setMessage("업데이트해야 한지붕을 계속 쓸 수 있어요.")
            .setPositiveButton("업데이트") { _, _ -> start(info) }
            .setNegativeButton("앱 닫기") { _, _ -> quit() }
            .setCancelable(false)
            .show()
            .apply {
                val dp = activity.resources.displayMetrics.density
                val surface = GradientDrawable().apply {
                    setColor((if (dark) DsColors.BG_ELEVATED_DARK else DsColors.BG_ELEVATED).toInt())
                    cornerRadius = 24 * dp
                }
                window?.setBackgroundDrawable(InsetDrawable(surface, (24 * dp).toInt()))
                getButton(AlertDialog.BUTTON_POSITIVE).setTextColor((if (dark) DsColors.BRAND_INK_DARK else DsColors.BRAND_INK).toInt())
                getButton(AlertDialog.BUTTON_NEGATIVE).setTextColor((if (dark) DsColors.LABEL_2_DARK else DsColors.LABEL_2).toInt())
            }
    }

    private fun start(info: AppUpdateInfo) {
        pass = true
        runCatching {
            manager.startUpdateFlowForResult(info, flow, AppUpdateOptions.defaultOptions(AppUpdateType.IMMEDIATE))
        }.onFailure { Log.w(TAG, "업데이트를 시작하지 못함", it) }
    }

    private fun quit() {
        close()
        activity.finishAndRemoveTask()
    }

    private companion object {
        const val TAG = "MustUpdate"

        fun isOnline(context: Context): Boolean = context.getSystemService(ConnectivityManager::class.java)
            ?.run { getNetworkCapabilities(activeNetwork) }
            ?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
    }
}
