package com.jojaden.ourmoney

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.Intent
import android.content.res.Configuration
import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.content.FileProvider
import androidx.core.net.toUri
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import com.jojaden.ourmoney.notice.CardNoticeListener
import com.jojaden.ourmoney.notice.Expects
import com.jojaden.ourmoney.notice.MatchQueue
import com.jojaden.ourmoney.notice.NoticeActivity
import com.jojaden.ourmoney.notice.RecentPayments
import com.jojaden.ourmoney.notice.SpendQueue
import com.jojaden.ourmoney.remind.Reminders
import com.jojaden.ourmoney.widget.CalendarStore
import com.jojaden.ourmoney.widget.WidgetPreviews
import com.jojaden.ourmoney.widget.CalendarWidget
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.util.UUID

/**
 * 하이브리드 앱 껍데기: 화면은 웹앱(BuildConfig.WEB_URL)을 웹뷰로 띄우고, 안드로이드에서만 되는 것(카드 알림 읽기)만 네이티브로.
 *
 * - 웹뷰는 우리 주소만 연다. 바깥 주소는 브라우저로, 구글 로그인(Supabase authorize)은 크롬 맞춤 탭으로
 *   (구글은 웹뷰 안의 로그인을 막는다). 로그인이 끝나면 ourmoney://auth-callback?code=… 로 돌아오고,
 *   그 code 만 꺼내 우리 주소에 붙여 연다 — 웹의 supabase-js 가 웹뷰에 남겨 둔 PKCE 값으로 세션을 만든다.
 *   다른 앱이 같은 스킴으로 code 를 가로채도 PKCE 값이 없어 쓸 수 없다.
 * - 웹 → 앱 메시지는 우리 주소(origin)의 맨 위 화면에서 온 것만 받는다 (WebMessageListener).
 *   "card-notice" 는 카드 알림 화면, {"type":"ics","text":…} 는 일정 .ics 를, {"type":"csv","text":…} 는 지출 CSV 를 파일로 만들어 공유 창으로 넘긴다
 *   (웹뷰는 웹의 a.download 내려받기를 하지 못한다).
 *   {"type":"share","text":…} 는 짧은 글(콕 찌르기 등)을 공유 창으로 — 카톡 같은 앱을 사람이 고른다.
 *   결제 알림 맞추기: {"type":"expect"} 이번 달 남은 할 일 받기, {"type":"matches"} 맞춘 것과 확인할 지출을 답장으로 보내기,
 *   {"type":"applied"} 웹이 체크를 마친 것 지우기. 앱으로 돌아올 때마다 웹에 "ourmoney-resume" 를 알려 다시 가져가게 한다.
 *   달력 위젯: {"type":"calendar",…} 달력 요약과 보낼 것·쓸 수 있는 돈 저장(위젯이 그린다), {"type":"calendar-clear"} 로그인이 풀리면 지우기,
 *   {"type":"account-clear"} 로그아웃하거나 다른 사람이 로그인하면 결제 알림 대기 목록까지 지우기.
 *   화면 테마: {"type":"theme","dark","choice"} 시스템 막대·바탕·위젯 색. 폰 알림: {"type":"reminders","items"} 앞으로의 알림 저장,
 *   {"type":"notify-status"} 허용 여부를 "ourmoney-notify", 종류별 여부를 "ourmoney-notify-kinds" 로 알리기, {"type":"notify-ask"} 허용 묻기, {"type":"notify-settings"} 알림 설정 화면.
 * - 위젯·폰 알림을 누르면 EXTRA OPEN=calendar|check|ledger|record 로 열린다: 처음 열거나 웹이 아직 준비되지 않았으면 그 주소로, 이미 열려 있으면 웹에 "ourmoney-open" 을 알려 옮긴다.
 * - Play 에 새 버전이 있으면 업데이트해야 쓸 수 있다 (MustUpdate).
 * - 뒤로 가기는 웹의 기록을 따른다 (웹은 시트·상세를 기록 한 칸으로 연다).
 */
class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    /** 웹이 첫 화면을 그렸나 — 시작 화면(스플래시)을 걷는 때 */
    private var webShown = false
    /** 웹이 "ourmoney-open" 을 들을 수 있나 — 자료까지 불러온 화면만 READY 메시지를 보낸다 */
    private var webReady = false
    private lateinit var root: FrameLayout
    private val mustUpdate = MustUpdate(this, ::isDark)
    private val home: Uri by lazy { BuildConfig.WEB_URL.toUri() }
    private val origin: String by lazy { "${home.scheme}://${home.authority}" }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        // 시작 화면은 웹이 첫 화면을 그릴 때까지 둔다(이어서 웹 로딩 화면이 같은 모습으로 이어진다). 연결이 느려도 오래 붙잡지 않는다
        val splash = installSplashScreen()
        super.onCreate(savedInstanceState)
        splash.setKeepOnScreenCondition { !webShown }
        Handler(Looper.getMainLooper()).postDelayed({ webShown = true }, SPLASH_MAX_MS)
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        // 위젯 목록의 예시 그림을 시스템에 올린다 (앱 버전이 바뀐 뒤 한 번)
        WidgetPreviews.syncAsync(this)

        web = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true // 로그인 세션·예시 데이터·보내지 못한 저장 (localStorage)
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            // 웹이 앱 안인지, 이 앱이 무엇을 할 수 있는지 알도록 (로그인 돌아올 주소, 카드 알림 메뉴, 일정 공유)
            settings.userAgentString = "${settings.userAgentString} OurMoneyApp/${BuildConfig.VERSION_NAME} OurMoneyCan/ics,csv,match,widget,remind,share,today"
            webViewClient = ShellClient()
            webChromeClient = WebChromeClient() // 없으면 웹의 confirm() 이 묻지도 않고 "취소"가 된다 (로그아웃)
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "OurMoneyApp", setOf(origin)) { _, message, _, isMainFrame, reply ->
                val data = message.data
                when {
                    !isMainFrame || data == null || data.length > MAX_ICS -> Unit
                    data == "card-notice" -> startActivity(Intent(this, NoticeActivity::class.java))
                    data.startsWith("{") -> runCatching { JSONObject(data) }.getOrNull()?.let {
                        // 저장 공간이 없어 파일을 못 쓰더라도 앱은 계속 쓸 수 있게
                        try {
                            onMessage(it, data, reply)
                        } catch (e: IOException) {
                            Log.w(TAG, "웹이 보낸 것을 저장하지 못함", e)
                        }
                    }
                }
            }
        }

        // 웹뷰는 시스템 막대·키보드 안쪽에 둔다 (웹은 env(safe-area-inset-*) 없이도 가려지지 않는다)
        root = FrameLayout(this).apply { addView(web) }
        applyTheme(isDark())
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val i = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime() or WindowInsetsCompat.Type.displayCutout())
            v.setPadding(i.left, i.top, i.right, i.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(root)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack() else finish()
            }
        })

        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.RESUMED) {
                CardNoticeListener.recovered.collect { notifyResume() }
            }
        }

        if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) {
            web.loadUrl(callbackUrl(intent) ?: openUrl(intent) ?: BuildConfig.WEB_URL)
        }
    }

    override fun onResume() {
        super.onResume()
        CardNoticeListener.refresh(this)
        notifyResume()
        mustUpdate.check()
    }

    /** 웹이 마지막으로 알린 테마(없으면 기기 다크 모드) — 웹이 뜨기 전에도 막대·바탕이 맞게 */
    private fun isDark(): Boolean = getSharedPreferences(PREFS, MODE_PRIVATE).let { p ->
        if (p.contains(DARK)) p.getBoolean(DARK, false) else (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    }

    private fun notifyResume() {
        web.evaluateJavascript("window.dispatchEvent(new Event('ourmoney-resume'))", null)
    }

    private fun onMessage(msg: JSONObject, raw: String, reply: JavaScriptReplyProxy) {
        val type = msg.optString("type")
        if (type in READY) webReady = true
        when (type) {
            "theme" -> {
                val dark = msg.optBoolean("dark")
                val choice = msg.optString("choice").takeIf { it in THEMES } ?: if (dark) "dark" else "light"
                applyTheme(dark)
                val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
                val widgetChanged = prefs.getString(THEME, null) != choice
                prefs.edit { putBoolean(DARK, dark).putString(THEME, choice) }
                if (widgetChanged) CalendarWidget.refreshAsync(this)
            }
            "reminders" -> Reminders.save(this, msg.optJSONArray("items")?.toString().orEmpty())
            "notify-status" -> tellNotify()
            "notify-ask" -> askNotify()
            "notify-settings" -> openNotifySettings()
            "ics" -> shareIcs(msg.optString("text"))
            "csv" -> shareCsv(msg.optString("text"))
            "share" -> shareText(msg.optString("text"))
            "calendar" -> CalendarStore.save(this, raw)
            "calendar-clear" -> CalendarStore.clear(this)
            "account-clear" -> {
                Expects.clear(this)
                MatchQueue.clear(this)
                SpendQueue.clear(this)
                RecentPayments.clear(this)
            }
            "expect" -> Expects.save(this, msg.optJSONArray("items"))
            "matches" -> lifecycleScope.launch {
                val response = withContext(CardNoticeListener.io) {
                    JSONObject().put("type", "matches").put("items", MatchQueue.forWeb(applicationContext))
                        .put("spends", SpendQueue.forWeb(applicationContext)).toString()
                }
                if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) reply.postMessage(response)
            }
            "applied" -> msg.optJSONArray("ids")?.let { arr ->
                val ids = (0 until minOf(arr.length(), 200)).map { arr.optString(it) }.filter { it.isNotEmpty() }.toSet()
                MatchQueue.remove(this, ids)
                SpendQueue.remove(this, ids)
            }
        }
    }

    /**
     * 화면 테마(웹 설정 > 화면)에 시스템 막대 아이콘과 바탕을 맞춘다 — 어두우면 밝은 아이콘(edge-to-edge 의 막대 대비).
     * 기기 설정을 고르면 웹이 기기 다크 모드를 따라 알려 준다 (웹뷰의 prefers-color-scheme 은 values-night 테마를 따른다).
     */
    private fun applyTheme(dark: Boolean) {
        val bar = if (dark) SystemBarStyle.dark(Color.TRANSPARENT) else SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
        enableEdgeToEdge(statusBarStyle = bar, navigationBarStyle = bar)
        val bg = if (dark) BG_DARK else BG
        web.setBackgroundColor(bg)
        root.setBackgroundColor(bg)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val callback = callbackUrl(intent)
        val open = intent.getStringExtra(OPEN)?.takeIf { it in OPEN_PATHS }
        when {
            callback != null -> web.loadUrl(callback)
            open != null && !webReady -> openUrl(intent)?.let(web::loadUrl)
            open != null -> web.evaluateJavascript("window.dispatchEvent(new CustomEvent('ourmoney-open',{detail:'$open'}))", null)
        }
    }

    /** 위젯·폰 알림에서 열면 그 화면 주소. 정해 둔 값(OPEN_PATHS)만 쓴다 */
    private fun openUrl(intent: Intent?): String? =
        OPEN_PATHS[intent?.getStringExtra(OPEN)]?.let { "$origin$it" }

    /* ---------- 폰 알림 허용 (웹 설정 › 폰 알림의 버튼에서만 묻는다 — 열자마자 묻지 않는다) ---------- */

    private val notifyPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) Reminders.fire(this)
        tellNotify()
    }

    /** 허용 여부는 늘 그 자리에서 읽는다 (저장해 두지 않는다) */
    private fun tellNotify() {
        web.evaluateJavascript("window.dispatchEvent(new CustomEvent('ourmoney-notify-kinds',{detail:${JSONObject(Reminders.kinds(this))}}))", null)
        web.evaluateJavascript("window.dispatchEvent(new CustomEvent('ourmoney-notify',{detail:${canNotify(this)}}))", null)
    }

    private fun askNotify() {
        val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
        val granted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        val asked = prefs.getBoolean(ASKED, false)
        when {
            // 권한은 있는데 꺼 둔 경우(Android 12 이하 포함)나, 한 번 물었는데 다시 묻지 말라고 한 경우 → 이 앱의 알림 설정 화면
            granted || (asked && !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)) -> openNotifySettings()
            else -> {
                prefs.edit { putBoolean(ASKED, true) }
                notifyPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }

    private fun openNotifySettings() {
        Reminders.ensureChannels(this)
        runCatching { startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName)) }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onDestroy() {
        mustUpdate.close()
        web.destroy()
        super.onDestroy()
    }

    /**
     * 일정 내보내기: 웹이 만든 .ics 글을 캐시의 exports/ 에 한 파일로 쓰고 공유 창을 연다.
     * 파일 이름은 앱이 정하고(웹이 주는 이름은 쓰지 않는다), 받는 앱에는 그 파일 읽기만 잠깐 허락한다(FileProvider, 내보내지 않음).
     * 내보낼 때마다 새 이름으로 쓰고 지난 파일은 지운다 — 앞서 받은 앱이 같은 주소로 다른 앱에 보낸 이번 내보내기를 읽지 못하게.
     * 공유 창에는 파일을 바로 여는 달력 앱(삼성 캘린더 등)도 함께 보인다.
     */
    private fun shareIcs(text: String) {
        if (!text.startsWith("BEGIN:VCALENDAR") || text.length > MAX_ICS) return
        shareFile(text, "our-money-calendar", "ics", ICS, "일정 내보내기")
    }

    /** 지출 CSV 내보내기: 일정 내보내기와 같은 길(앱이 정한 이름·exports/ 한 파일·읽기만 잠깐). 웹이 만든 머리 줄로 시작하는 글만 받는다 */
    private fun shareCsv(text: String) {
        if (!text.removePrefix("\uFEFF").startsWith(CSV_HEAD) || text.length > MAX_ICS) return
        shareFile(text, "our-money-spendings", "csv", CSV, "지출 내보내기")
    }

    private fun shareFile(text: String, name: String, ext: String, mime: String, title: String) {
        val dir = File(cacheDir, "exports").apply { mkdirs() }
        dir.listFiles()?.forEach { it.delete() }
        val file = dir.resolve("$name-${UUID.randomUUID().toString().take(8)}.$ext")
        file.writeText(text)
        val uri = FileProvider.getUriForFile(this, "$packageName.files", file)
        val send = Intent(Intent.ACTION_SEND).apply {
            type = mime
            putExtra(Intent.EXTRA_STREAM, uri)
            clipData = ClipData.newRawUri(null, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val open = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, mime)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val chooser = Intent.createChooser(send, title).putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(open))
        runCatching { startActivity(chooser) }
    }

    /** 짧은 글을 공유 창으로 (글만 — 파일·권한 없음). 빈 글·제어 문자는 버리고 MAX_SHARE 자까지 */
    private fun shareText(text: String) {
        val clean = text.filter { it == '\n' || !it.isISOControl() }.trim().take(MAX_SHARE)
        if (clean.isEmpty()) return
        val send = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, clean)
        }
        runCatching { startActivity(Intent.createChooser(send, null)) }
    }

    /** ourmoney://auth-callback?code=… 이면 우리 주소에 code 만 붙여서. code 가 없으면 보던 화면을 그대로 둔다(아무 링크나 쓰던 내용을 날리지 못하게) */
    private fun callbackUrl(intent: Intent?): String? {
        val data = intent?.data ?: return null
        if (data.scheme != "ourmoney" || data.host != "auth-callback") return null
        val code = data.getQueryParameter("code")?.takeIf { CODE.matches(it) } ?: return null
        return home.buildUpon().path("/").clearQuery().appendQueryParameter("code", code).build().toString()
    }

    private inner class ShellClient : WebViewClient() {
        override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
            webReady = false
        }

        override fun onPageCommitVisible(view: WebView, url: String) {
            webShown = true
        }

        /** 메모리가 모자라 웹뷰 프로세스가 죽은 것 — 처리하지 않으면 앱까지 꺼진다. 화면을 새로 만들어 이어서 쓴다 */
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            Log.w(TAG, "웹뷰가 죽어 다시 연다 (crash=${detail.didCrash()})")
            root.removeView(view)
            recreate()
            return true
        }

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url
            if ("${url.scheme}://${url.authority}" == origin) return false
            val http = url.scheme == "https" || url.scheme == "http"
            if (http && url.host?.endsWith(".supabase.co") == true && url.path?.startsWith("/auth/v1/authorize") == true) {
                runCatching { CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(this@MainActivity, url) }
            } else if (http) {
                runCatching { startActivity(Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE)) }
            }
            // intent:, file: 같은 다른 스킴은 열지 않는다
            return true
        }
    }

    companion object {
        private const val TAG = "MainActivity"
        /** 시작 화면을 붙잡아 두는 가장 긴 시간(ms) — 연결이 안 돼도 이 뒤에는 걷는다 */
        private const val SPLASH_MAX_MS = 2500L
        /** 위젯이 앱을 열 때 넘기는 값 — 어느 화면으로 */
        const val OPEN = "open"
        const val OPEN_CALENDAR = "calendar"
        const val OPEN_CHECK = "check"
        const val OPEN_LEDGER = "ledger"
        /** 지출 기록 창 */
        const val OPEN_RECORD = "record"
        private val OPEN_PATHS = mapOf(OPEN_CALENDAR to "/calendar/", OPEN_CHECK to "/check/", OPEN_LEDGER to "/ledger/", OPEN_RECORD to "/ledger/?record=1")
        private val READY = setOf("calendar", "reminders", "expect", "matches")
        private val THEMES = setOf("light", "dark", "system")
        /** 웹이 고른 화면 테마 (위젯이 따른다) */
        const val THEME = "theme"
        private const val ASKED = "notify-asked"

        /** 웹 바탕(토큰 bg-grouped) — 웹이 뜨기 전 창 색 */
        private val BG = DsColors.BG_GROUPED.toInt()
        private val BG_DARK = DsColors.BG_GROUPED_DARK.toInt()
        /** 웹이 마지막으로 알린 테마 (다음에 열 때 웹이 뜨기 전 바탕) */
        const val PREFS = "shell"
        private const val DARK = "dark"
        /** OAuth code 는 URL 안전 문자만 */
        private val CODE = Regex("^[A-Za-z0-9._~-]{1,512}$")
        private const val ICS = "text/calendar"
        private const val CSV = "text/csv"
        /** 웹 settings 의 exportCsv 첫 줄 — 다른 글은 파일로 만들지 않는다 */
        private const val CSV_HEAD = "\"날짜\",\"금액\",\"분류\","
        /** 일정 수천 개도 넉넉한 크기 — 넘으면 받지 않는다 */
        private const val MAX_ICS = 5_000_000
        private const val MAX_SHARE = 500
    }
}
