package app.expanse

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.view.Gravity
import android.view.ViewGroup
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import androidx.core.content.IntentCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import java.io.File
import java.io.FileInputStream

class MainActivity : ComponentActivity() {
    private lateinit var root: FrameLayout
    private var web: WebView? = null
    private lateinit var bridge: Bridge
    private var ready = false
    private val waiting = ArrayList<String>()
    private var safe = ""

    private var picking: ValueCallback<Array<Uri>>? = null
    private var photo: Uri? = null
    private var asking: PermissionRequest? = null
    private val pick = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val data = result.data
        val many = data?.clipData?.let { c -> List(c.itemCount) { c.getItemAt(it).uri } }
        val list = when {
            result.resultCode != RESULT_OK -> null
            photo != null -> listOf(photo!!)
            else -> many ?: data?.data?.let(::listOf)
        }
        picking?.onReceiveValue(list?.toTypedArray())
        picking = null
        photo = null
    }
    private val microphone = registerForActivityResult(ActivityResultContracts.RequestPermission()) { yes ->
        asking?.let { if (yes) it.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) else it.deny() }
        asking = null
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        enableEdgeToEdge()
        if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
        root = FrameLayout(this)
        root.setBackgroundColor(getColor(R.color.green))
        setContentView(root)
        bridge = Bridge(this)

        val version = WebView.getCurrentWebViewPackage()?.versionName?.substringBefore('.')?.toIntOrNull() ?: 0
        if (version < 108) {
            root.addView(TextView(this).apply {
                setText(R.string.old_webview); setTextColor(getColor(R.color.cream)); textSize = 18f; gravity = Gravity.CENTER; setPadding(80, 0, 80, 0)
            })
            return
        }
        // The page keeps clear of the bars by itself; the keyboard and side cutouts shrink it.
        ViewCompat.setOnApplyWindowInsetsListener(root) { _, all ->
            val bars = all.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val keys = all.getInsets(WindowInsetsCompat.Type.ime()).bottom
            root.setPadding(bars.left, 0, bars.right, keys)
            val k = resources.displayMetrics.density
            safe = "nativeInsets(${bars.top / k},${if (keys > 0) 0f else bars.bottom / k})"
            if (ready) js(safe)
            WindowInsetsCompat.CONSUMED
        }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val page = web
                if (!ready || page == null) moveTaskToBack(true)
                else page.evaluateJavascript("nativeBack()") { if (it != "true") moveTaskToBack(true) }
            }
        })
        start()
        if (state == null) take(intent)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun start() {
        ready = false
        val files = WebViewAssetLoader.Builder()
            .addPathHandler("/out/") { name -> bridge.open(name)?.let { WebResourceResponse(if (name.endsWith(".jpg")) "image/jpeg" else "application/octet-stream", null, FileInputStream(it)) } }
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        val page = WebView(this)
        web = page
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        page.setBackgroundColor(getColor(R.color.green))
        page.overScrollMode = WebView.OVER_SCROLL_NEVER
        page.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = true // files chosen in the system picker
            mediaPlaybackRequiresUserGesture = false
            textZoom = 100
            setSupportZoom(false)
        }
        page.addJavascriptInterface(bridge, "ProstorNative")
        page.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) = files.shouldInterceptRequest(request.url)
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == WebViewAssetLoader.DEFAULT_DOMAIN) return false
                outside(request.url)
                return true
            }
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                root.removeView(view)
                view.destroy()
                start() // the board is stored, open it again instead of closing the app
                return true
            }
        }
        page.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, result: ValueCallback<Array<Uri>>, what: FileChooserParams): Boolean {
                picking?.onReceiveValue(null)
                picking = result
                return try { pick.launch(chooser(what)); true } catch (e: Exception) { picking = null; photo = null; false }
            }
            override fun onPermissionRequest(request: PermissionRequest) {
                if (request.resources.none { it == PermissionRequest.RESOURCE_AUDIO_CAPTURE }) return request.deny()
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                else { asking?.deny(); asking = request; microphone.launch(Manifest.permission.RECORD_AUDIO) }
            }
            // Links on cards open with target=_blank.
            override fun onCreateWindow(view: WebView, dialog: Boolean, gesture: Boolean, message: android.os.Message): Boolean = false
        }
        root.addView(page, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        page.loadUrl("https://${WebViewAssetLoader.DEFAULT_DOMAIN}/index.html")
        ViewCompat.requestApplyInsets(root)
    }

    private fun chooser(what: WebChromeClient.FileChooserParams): Intent {
        val kinds = what.acceptTypes.flatMap { it.split(',') }.map { it.trim() }.filter { it.isNotEmpty() }
        if (what.isCaptureEnabled) {
            val shot = File(File(cacheDir, "camera").apply { mkdirs(); listFiles()?.forEach { it.delete() } }, "photo.jpg")
            photo = FileProvider.getUriForFile(this, "$packageName.files", shot)
            return Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, photo)
                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        // Boards and Markdown have no type the system knows, so those pickers show every file.
        val type = when { kinds.all { it.startsWith("image/") } && kinds.isNotEmpty() -> "image/*"; kinds == listOf(".pdf") -> "application/pdf"; else -> "*/*" }
        return Intent(Intent.ACTION_GET_CONTENT).setType(type).addCategory(Intent.CATEGORY_OPENABLE)
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, what.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE)
    }

    fun outside(url: Uri) {
        if (url.scheme != "http" && url.scheme != "https" && url.scheme != "mailto") return
        try { startActivity(Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE)) } catch (_: Exception) {}
    }

    /** Notes from the widget, text, pictures, PDF pages and boards from «Поделиться». */
    private fun take(intent: Intent?) {
        intent ?: return
        val quote = { s: String -> org.json.JSONObject.quote(s) }
        when (intent.action) {
            NOTE -> whenReady("nativeNote('')")
            Intent.ACTION_VIEW -> intent.data?.let { bridge.receive(listOf(it)) }
            Intent.ACTION_SEND -> {
                val file = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)
                val text = intent.getStringExtra(Intent.EXTRA_TEXT)
                if (file != null) bridge.receive(listOf(file)) else if (text != null) whenReady("nativeNote(${quote(text.take(20000))})")
            }
            Intent.ACTION_SEND_MULTIPLE -> IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)?.let(bridge::receive)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        take(intent)
    }

    fun js(code: String) = runOnUiThread { web?.evaluateJavascript(code, null) }
    fun whenReady(code: String) = runOnUiThread { if (ready) js(code) else waiting += code }
    /** The page calls this once the library is open. */
    fun pageReady() = runOnUiThread {
        ready = true
        js(safe)
        waiting.forEach(::js)
        waiting.clear()
    }

    fun barIcons(lightPage: Boolean) = WindowCompat.getInsetsController(window, window.decorView).run {
        isAppearanceLightStatusBars = lightPage
        isAppearanceLightNavigationBars = lightPage
    }

    override fun onPause() {
        if (ready) js("nativePause()")
        super.onPause()
        web?.onPause()
    }
    override fun onResume() { super.onResume(); web?.onResume() }
    override fun onDestroy() {
        web?.let { root.removeView(it); it.destroy() }
        web = null
        bridge.close()
        super.onDestroy()
    }

    companion object { const val NOTE = "app.expanse.NOTE" }
}
