package com.jojaden.ourmoney

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

/** 이 앱의 폰 알림이 허용돼 있나 — 언제든 바뀌므로 저장하지 않고 그때마다 읽는다 */
fun canNotify(context: Context): Boolean =
    NotificationManagerCompat.from(context).areNotificationsEnabled() &&
        (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)

/** 그 종류(채널)까지 켜져 있나. 아직 만들지 않은 채널은 켜진 것으로 본다 */
fun canNotify(context: Context, channel: String): Boolean =
    canNotify(context) && NotificationManagerCompat.from(context).getNotificationChannelCompat(channel)?.importance != NotificationManagerCompat.IMPORTANCE_NONE
