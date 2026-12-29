package com.jojaden.ourmoney.notice

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.jojaden.ourmoney.DsColors
import com.jojaden.ourmoney.core.notice.parseNotice
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val Ink = Color(DsColors.LABEL_1)
private val Muted = Color(DsColors.LABEL_2)
private val Card = Color(DsColors.BG_ELEVATED)

/** 알림을 보낸 앱 한 줄 — 가계부에 쓰는지 */
data class NoticeApp(val pkg: String, val label: String, val on: Boolean, val messenger: Boolean)

/**
 * 카드 알림 모으기 화면 (임시). 알림 접근 권한 상태, 가계부에 쓰는 앱, 모은 알림 목록과 해석기가 읽은 값,
 * 숫자를 가려 복사하기(해석 규칙을 만들 때 붙여 넣을 용도), 모두 지우기.
 */
@Composable
fun NoticeScreen(
    enabled: Boolean,
    canNotify: Boolean,
    reception: CardNoticeListener.Reception,
    readFailed: Boolean,
    onRefresh: () -> Unit,
    samples: List<NoticeSample>,
    apps: List<NoticeApp>,
    onToggleApp: (pkg: String, on: Boolean) -> Unit,
    onOpenSettings: () -> Unit,
    onAllowNotify: () -> Unit,
    onCopy: () -> Unit,
    onClear: () -> Unit,
) {
    val time = remember { SimpleDateFormat("M/d HH:mm:ss", Locale.KOREA) }
    Scaffold(containerColor = Color(DsColors.BG_GROUPED)) { inner ->
        // 목록이 시스템 막대 뒤로 지나가도 첫 줄과 끝 줄은 가리지 않게 (edge-to-edge)
        LazyColumn(
            contentPadding = inner,
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item(key = "head", contentType = "head") {
                Column(Modifier.padding(horizontal = 20.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("카드 알림 모으기", fontSize = 28.sp, fontWeight = FontWeight.Bold, color = Ink)
                    val connected = enabled && reception.connected
                    Text(
                        when {
                            // Play 정책: 권한을 켜기 전에 무엇을 읽어 어디로 보내고 누가 보는지 알린다
                            !enabled -> "알림 접근을 켜면 앱을 쓰지 않을 때도 카드·은행 결제 알림을 읽어요. 읽은 결제의 금액·쓴 곳·날짜·카드는 가계부 서버에 지출로 저장되고, 가계부를 함께 쓰는 상대에게도 보여요. 알림 원문은 이 폰에만 두고, 언제든 폰 설정에서 끌 수 있어요."
                            !connected && reception.rebindFailed -> "다시 연결하지 못했어요. 알림 접근 설정을 확인해 주세요."
                            !connected -> "알림 접근은 켜져 있지만 연결되지 않았어요. 계속 연결되지 않으면 알림 접근을 껐다 켜 주세요."
                            else -> "알림 수신 연결됨 · 이번 연결에서 받은 알림 ${reception.posted}건"
                        },
                        fontSize = 15.sp,
                        color = Ink,
                    )
                    if (connected) {
                        reception.lastResult?.let {
                            Text("마지막 수신 ${time.format(Date(reception.lastAt))} · ${it.label}", fontSize = 14.sp, color = Muted)
                        }
                        val checked = if (reception.scannedAt > 0) "${time.format(Date(reception.scannedAt))} · " else ""
                        Text(checked + reception.scan, fontSize = 14.sp, color = Muted)
                        Text("알림창에 남은 알림만 다시 읽어요. 이미 모은 결제는 건너뛰어요.", fontSize = 13.sp, color = Muted)
                    }
                    if (readFailed) Text("모은 알림을 불러오지 못했어요.", fontSize = 15.sp, color = Ink)
                    if (enabled && !canNotify) {
                        Text("결제가 할 일과 맞으면 폰 알림으로 알려 드려요. 알림을 허용하면 \"체크할까요?\"도 거기서 물어봐요.", fontSize = 15.sp, color = Muted)
                    }
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (enabled) Button(onClick = onRefresh) { Text(if (connected) "알림창 다시 읽기" else "다시 연결") }
                        if (!connected) OutlinedButton(onClick = onOpenSettings) { Text(if (enabled) "알림 접근 설정" else "동의하고 알림 접근 켜기") }
                        if (enabled && !canNotify) Button(onClick = onAllowNotify) { Text("알림 허용") }
                        if (samples.isNotEmpty()) {
                            Button(onClick = onCopy) { Text("숫자 가려서 복사") }
                        }
                        if (samples.isNotEmpty() || readFailed) {
                            OutlinedButton(onClick = onClear) { Text("목록 지우기") }
                        }
                    }
                }
            }
            if (apps.isNotEmpty()) {
                item(key = "apps", contentType = "apps") {
                    Column(
                        Modifier
                            .padding(horizontal = 16.dp)
                            .fillMaxWidth()
                            .background(Card, RoundedCornerShape(16.dp))
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Text("가계부에 쓰는 앱", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                        Text(
                            "켠 앱의 결제 알림만 지출로 적고 할 일을 체크해요. 문자·메신저는 누구나 보낼 수 있어서 켜도 \"체크할까요?\"만 물어봐요.",
                            fontSize = 13.sp,
                            color = Muted,
                        )
                        // 앱 몇 개뿐이라 목록 안에서 그냥 그린다
                        apps.forEach { a ->
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text(a.label, fontSize = 15.sp, color = Ink)
                                    Text(if (a.messenger) "문자·메신저 · 켜면 체크만 물어봐요" else a.pkg, fontSize = 12.sp, color = Muted)
                                }
                                Switch(checked = a.on, onCheckedChange = { onToggleApp(a.pkg, it) })
                            }
                        }
                    }
                }
            }
            if (samples.isEmpty() && !readFailed) {
                item(key = "empty", contentType = "empty") {
                    Text("아직 모은 알림이 없어요.", Modifier.padding(horizontal = 20.dp), fontSize = 15.sp, color = Muted)
                }
            }
            items(samples, key = { "${it.at}:${it.pkg}:${it.title.length}:${it.title}${it.text}" }, contentType = { "sample" }) { s ->
                Column(
                    Modifier
                        .padding(horizontal = 16.dp)
                        .fillMaxWidth()
                        .background(Card, RoundedCornerShape(16.dp))
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text("${time.format(Date(s.at))} · ${s.pkg}", fontSize = 12.sp, color = Muted)
                    if (s.title.isNotBlank()) Text(s.title, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                    Text(s.text, fontSize = 15.sp, color = Ink)
                    // 다시 그릴 때마다 정규식을 돌리지 않게 알림마다 한 번만 읽는다
                    val read = remember(s) { NoticeSamples.describe(parseNotice(s.title, s.text)) }
                    Text("읽은 값: $read", fontSize = 13.sp, color = Muted)
                }
            }
        }
    }
}
