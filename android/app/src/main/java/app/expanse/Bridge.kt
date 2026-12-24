package app.expanse

import android.content.ContentValues
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.Environment
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.MimeTypeMap
import androidx.core.content.FileProvider
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.URL
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** What the page cannot do by itself. Slow calls take a number and answer through nativeReply(number, ok, value). */
class Bridge(private val app: MainActivity) {
    private val work = Executors.newFixedThreadPool(3)
    private val temp = File(app.cacheDir, "out").apply { deleteRecursively(); mkdirs() }

    private fun answer(call: Int, block: () -> Any) {
        work.execute {
            val (ok, value) = try {
                true to block()
            } catch (e: Exception) {
                false to (e.message ?: "Не получилось")
            } catch (e: OutOfMemoryError) {
                false to "Не хватило памяти"
            }
            app.js("nativeReply($call,$ok,${JSONArray().put(value).toString().drop(1).dropLast(1)})")
        }
    }

    private fun file(name: String): File {
        val f = File(temp, name)
        require(f.canonicalFile.parentFile == temp.canonicalFile) { "Неверное имя файла" }
        return f
    }

    /** The page hands a file over in pieces: a string of base64 may not be endless. */
    @JavascriptInterface
    fun append(name: String, base64: String, first: Boolean) {
        FileOutputStream(file(name), !first).use { it.write(Base64.decode(base64, Base64.DEFAULT)) }
    }

    @JavascriptInterface
    fun save(call: Int, name: String) = answer(call) {
        val from = file(name)
        val row = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, name)
            put(MediaStore.Downloads.MIME_TYPE, mime(name))
            put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Простор")
            put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val db = app.contentResolver
        val uri = db.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, row) ?: error("Не удалось создать файл")
        try {
            db.openOutputStream(uri)!!.use { out -> from.inputStream().use { it.copyTo(out) } }
            db.update(uri, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
        } catch (e: Exception) {
            db.delete(uri, null, null)
            throw e
        }
        ""
    }

    @JavascriptInterface
    fun share(names: String) {
        val list = JSONArray(names).let { a -> List(a.length()) { a.getString(it) } }
        val uris = ArrayList(list.map { FileProvider.getUriForFile(app, app.packageName + ".files", file(it)) })
        if (uris.isEmpty()) return
        val send = Intent(if (uris.size == 1) Intent.ACTION_SEND else Intent.ACTION_SEND_MULTIPLE)
            .setType(list.map(::mime).distinct().singleOrNull() ?: "*/*").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        if (uris.size == 1) send.putExtra(Intent.EXTRA_STREAM, uris[0]) else send.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
        send.clipData = android.content.ClipData.newRawUri("", uris[0]).apply { uris.drop(1).forEach { addItem(android.content.ClipData.Item(it)) } }
        app.runOnUiThread { app.startActivity(Intent.createChooser(send, null)) }
    }

    private fun mime(name: String): String = when (val ext = name.substringAfterLast('.', "").lowercase()) {
        "prostor" -> "application/octet-stream"
        else -> MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "application/octet-stream"
    }

    /** Pages become pictures in the cache; the page picks them up by address. */
    @JavascriptInterface
    fun pdf(call: Int, name: String) = answer(call) {
        val source = file(name)
        val pages = JSONArray()
        try {
            PdfRenderer(ParcelFileDescriptor.open(source, ParcelFileDescriptor.MODE_READ_ONLY)).use { pdf ->
                require(pdf.pageCount in 1..40) { "Нужен PDF объёмом от 1 до 40 страниц" }
                for (n in 0 until pdf.pageCount) pdf.openPage(n).use { page ->
                    val k = min(2f, 1600f / max(page.width, page.height))
                    val picture = Bitmap.createBitmap(max(1, (page.width * k).roundToInt()), max(1, (page.height * k).roundToInt()), Bitmap.Config.ARGB_8888)
                    picture.eraseColor(Color.WHITE)
                    page.render(picture, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                    val out = "page-$call-$n.jpg"
                    file(out).outputStream().use { picture.compress(Bitmap.CompressFormat.JPEG, 90, it) }
                    pages.put(JSONObject().put("w", picture.width).put("h", picture.height).put("url", "/out/$out"))
                    picture.recycle()
                }
            }
        } catch (e: SecurityException) {
            error("Этот PDF закрыт паролем")
        } catch (e: java.io.IOException) {
            error("Не удалось прочитать PDF")
        } finally {
            source.delete()
        }
        pages
    }

    @JavascriptInterface
    fun drop(name: String) { file(name).delete() }

    /** An https page may not talk to a plain http address, so requests to a computer in the same Wi-Fi go from here. */
    @JavascriptInterface
    fun http(call: Int, address: String, token: String, body: String?) = answer(call) {
        val url = URL(address)
        val host = InetAddress.getByName(url.host)
        require(url.protocol == "http" && (host.isSiteLocalAddress || host.isLoopbackAddress || host.isLinkLocalAddress)) { "Подключаться можно только к компьютеру в своей сети" }
        val link = url.openConnection() as HttpURLConnection
        try {
            link.connectTimeout = 4000
            link.readTimeout = 20000
            link.instanceFollowRedirects = false
            link.setRequestProperty("X-Prostor", "1")
            link.setRequestProperty("X-Session", token)
            if (body != null) {
                val raw = body.toByteArray()
                link.doOutput = true
                link.setFixedLengthStreamingMode(raw.size)
                link.outputStream.use { it.write(raw) }
            }
            if (link.responseCode != 200) error(link.errorStream?.use { it.readBytes().decodeToString() }?.take(190)?.ifBlank { null } ?: "Сервер недоступен")
            link.inputStream.use { it.readBytes().decodeToString() }
        } catch (e: java.io.IOException) {
            error("Нет связи с компьютером")
        } finally {
            link.disconnect()
        }
    }

    /** Dark icons in the status bar over light paper and the other way round. */
    @JavascriptInterface
    fun look(lightPage: Boolean) = app.runOnUiThread { app.barIcons(lightPage) }

    @JavascriptInterface
    fun ready() = app.pageReady()

    @JavascriptInterface
    fun open(url: String, @Suppress("UNUSED_PARAMETER") outside: Boolean) = app.runOnUiThread { app.outside(Uri.parse(url)) }

    fun shared(uris: List<Uri>): JSONArray {
        val list = JSONArray()
        for ((n, uri) in uris.take(20).withIndex()) {
            val type = app.contentResolver.getType(uri) ?: "application/octet-stream"
            val title = runCatching {
                app.contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
            }.getOrNull() ?: "Файл"
            val name = "in-${System.nanoTime()}-$n"
            app.contentResolver.openInputStream(uri)?.use { input -> file(name).outputStream().use { input.copyTo(it) } } ?: continue
            list.put(JSONObject().put("url", "/out/$name").put("file", name).put("name", title).put("type", type))
        }
        return list
    }

    fun receive(uris: List<Uri>) = work.execute {
        val list = try { shared(uris) } catch (e: Exception) { JSONArray() }
        app.whenReady("nativeShared($list)")
    }

    fun open(name: String): File? = runCatching { file(name) }.getOrNull()?.takeIf { it.isFile }
    fun close() = work.shutdown()
}
