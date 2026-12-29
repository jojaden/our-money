package com.jojaden.ourmoney

import android.app.Activity
import android.app.AlertDialog
import android.os.Looper
import androidx.activity.ComponentActivity
import com.google.android.play.core.appupdate.testing.FakeAppUpdateManager
import com.google.android.play.core.install.model.ActivityResult
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallErrorCode
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowAlertDialog

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class MustUpdateTest {
    private val controller = Robolectric.buildActivity(ComponentActivity::class.java)
    private val activity = controller.get()
    private var online = true
    private val play = FakeAppUpdateManager(activity)
    private val update = MustUpdate(activity, { false }, { online }) { play }

    init {
        controller.setup()
    }

    private fun check(): AlertDialog? {
        update.check()
        shadowOf(Looper.getMainLooper()).idle()
        return ShadowAlertDialog.getLatestAlertDialog()?.takeIf { it.isShowing }
    }

    private fun AlertDialog.press(which: Int) {
        getButton(which).performClick()
        shadowOf(Looper.getMainLooper()).idle()
    }

    @Test
    fun 새_버전이_없으면_묻지_않는다() {
        play.setUpdateNotAvailable()
        assertNull(check())
    }

    @Test
    fun 확인하지_못하면_막지_않는다() {
        play.setUpdateAvailable(99, AppUpdateType.IMMEDIATE)
        play.setInstallErrorCode(InstallErrorCode.ERROR_APP_NOT_OWNED)
        assertNull(check())
        assertFalse(activity.isFinishing)
    }

    @Test
    fun 연결이_없으면_막지_않는다() {
        play.setUpdateAvailable(99, AppUpdateType.IMMEDIATE)
        online = false
        assertNull(check())
        online = true
        assertNotNull(check())
    }

    @Test
    fun 새_버전이_있으면_닫을_수_없는_창을_하나만_띄운다() {
        play.setUpdateAvailable(99, AppUpdateType.IMMEDIATE)
        val first = check()
        assertNotNull(first)
        assertFalse(shadowOf(first).isCancelable)
        assertTrue(check() === first)
    }

    @Test
    fun 앱_닫기를_누르면_앱이_꺼진다() {
        play.setUpdateAvailable(99, AppUpdateType.IMMEDIATE)
        check()!!.press(AlertDialog.BUTTON_NEGATIVE)
        assertTrue(activity.isFinishing)
        assertFalse(play.isImmediateFlowVisible)
    }

    @Test
    fun 업데이트를_누르면_Play_화면을_연다() {
        play.setUpdateAvailable(99, AppUpdateType.IMMEDIATE)
        check()!!.press(AlertDialog.BUTTON_POSITIVE)
        assertTrue(play.isImmediateFlowVisible)
        assertFalse(activity.isFinishing)
    }

    @Test
    fun Play_화면에서_취소해도_앱이_꺼진다() {
        play.setUpdateAvailable(99, AppUpdateType.IMMEDIATE)
        check()!!.press(AlertDialog.BUTTON_POSITIVE)
        update.onResult(Activity.RESULT_CANCELED)
        assertTrue(activity.isFinishing)
    }

    @Test
    fun 업데이트가_실패하면_이번에는_그냥_쓰게_한다() {
        play.setUpdateAvailable(99, AppUpdateType.IMMEDIATE)
        check()!!.press(AlertDialog.BUTTON_POSITIVE)
        update.onResult(ActivityResult.RESULT_IN_APP_UPDATE_FAILED)
        assertFalse(activity.isFinishing)
        assertNull(check())
    }

    @Test
    fun 받는_도중에_돌아오면_묻지_않고_이어_간다() {
        play.setUpdateAvailable(99, AppUpdateType.IMMEDIATE)
        check()!!.press(AlertDialog.BUTTON_POSITIVE)
        play.userAcceptsUpdate()
        play.downloadStarts()
        val again = MustUpdate(Robolectric.buildActivity(ComponentActivity::class.java).get(), { true }) { play }
        again.check()
        shadowOf(Looper.getMainLooper()).idle()
        assertFalse(ShadowAlertDialog.getLatestAlertDialog().isShowing)
    }
}
