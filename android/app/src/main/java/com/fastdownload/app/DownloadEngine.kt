package com.fastdownload.app

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.webkit.URLUtil
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLDecoder
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.min

enum class DownloadStatus {
    QUEUED, CONNECTING, DOWNLOADING, MERGING, PAUSED, COMPLETED, ERROR
}

data class Segment(
    val id: Int,
    val start: Long,
    val end: Long,
    @Volatile var downloaded: Long = 0L,
    @Volatile var completed: Boolean = false
)

data class DownloadTask(
    val id: String = UUID.randomUUID().toString(),
    val url: String,
    @Volatile var fileName: String,
    @Volatile var category: String = "General",
    @Volatile var status: DownloadStatus = DownloadStatus.QUEUED,
    @Volatile var totalSize: Long = -1L,
    @Volatile var downloadedSize: Long = 0L,
    @Volatile var speedBps: Long = 0L,
    @Volatile var resumable: Boolean = false,
    @Volatile var connections: Int = 8,
    @Volatile var error: String? = null,
    @Volatile var mimeType: String? = null,
    @Volatile var savedLocation: String = "",
    @Volatile var savedUri: String? = null,
    val segments: MutableList<Segment> = mutableListOf(),
    val createdAt: Long = System.currentTimeMillis()
)

class DownloadEngine(
    private val context: Context,
    private val onUpdate: () -> Unit
) {
    private val tasks = mutableListOf<DownloadTask>()
    private val activeFlags = ConcurrentHashMap<String, AtomicBoolean>()
    private val executor = Executors.newCachedThreadPool()
    private val storeFile = File(context.filesDir, "downloads.json")
    private val tempDir = File(context.cacheDir, "fd_parts").apply { mkdirs() }

    @Volatile
    var defaultConnections: Int = 8

    private val mimeToExt = mapOf(
        "application/zip" to "zip",
        "application/x-zip-compressed" to "zip",
        "application/x-rar-compressed" to "rar",
        "application/vnd.rar" to "rar",
        "application/x-7z-compressed" to "7z",
        "application/gzip" to "gz",
        "application/x-tar" to "tar",
        "application/pdf" to "pdf",
        "application/vnd.android.package-archive" to "apk",
        "application/x-msdownload" to "exe",
        "video/mp4" to "mp4",
        "video/x-matroska" to "mkv",
        "video/webm" to "webm",
        "video/quicktime" to "mov",
        "audio/mpeg" to "mp3",
        "audio/wav" to "wav",
        "audio/flac" to "flac",
        "audio/aac" to "aac",
        "audio/ogg" to "ogg",
        "audio/mp4" to "m4a",
        "image/jpeg" to "jpg",
        "image/png" to "png",
        "image/gif" to "gif",
        "image/webp" to "webp",
        "text/plain" to "txt",
        "text/csv" to "csv",
        "application/json" to "json"
    )

    init {
        loadState()
    }

    @Synchronized
    fun getTasks(): List<DownloadTask> = tasks.toList()

    @Synchronized
    fun addDownload(url: String, customName: String? = null, connections: Int = defaultConnections): DownloadTask {
        val cleanUrl = url.trim()
        val guessed = sanitizeName(customName?.takeIf { it.isNotBlank() } ?: guessNameFromUrl(cleanUrl))
        val task = DownloadTask(
            url = cleanUrl,
            fileName = guessed,
            category = categorize(guessed),
            connections = connections.coerceIn(1, 16)
        )
        tasks.add(0, task)
        saveState()
        onUpdate()
        start(task.id)
        return task
    }

    fun start(id: String) {
        val task = synchronized(this) { tasks.find { it.id == id } } ?: return
        if (task.status == DownloadStatus.COMPLETED) return
        if (activeFlags[id]?.get() == false) return

        val cancelled = AtomicBoolean(false)
        activeFlags[id] = cancelled
        task.status = DownloadStatus.CONNECTING
        task.error = null
        onUpdate()

        executor.execute {
            runDownload(task, cancelled)
        }
    }

    fun pause(id: String) {
        activeFlags[id]?.set(true)
        synchronized(this) {
            tasks.find { it.id == id }?.let {
                if (it.status != DownloadStatus.COMPLETED) {
                    it.status = DownloadStatus.PAUSED
                    it.speedBps = 0L
                }
            }
        }
        saveState()
        onUpdate()
    }

    fun delete(id: String) {
        activeFlags[id]?.set(true)
        activeFlags.remove(id)
        val removed = synchronized(this) {
            val t = tasks.find { it.id == id }
            if (t != null) tasks.remove(t)
            t
        }
        removed?.let { cleanupParts(it) }
        saveState()
        onUpdate()
    }

    private fun runDownload(task: DownloadTask, cancelled: AtomicBoolean) {
        try {
            val canResume = task.segments.isNotEmpty() && task.resumable && task.totalSize > 0
            var finalUrl = task.url

            if (!canResume) {
                val probe = probeUrl(task.url)
                finalUrl = probe.finalUrl
                task.totalSize = probe.totalSize
                task.resumable = probe.resumable
                task.mimeType = probe.mimeType

                val resolved = ensureExtension(
                    if (isGenericName(task.fileName) || getExt(task.fileName).isEmpty()) probe.fileName else task.fileName,
                    probe.mimeType
                )
                task.fileName = sanitizeName(resolved)
                task.category = categorize(task.fileName)
                task.segments.clear()
                task.segments.addAll(planSegments(task.totalSize, task.connections, task.resumable))
            } else {
                for (seg in task.segments) {
                    val part = partFile(task.id, seg.id)
                    if (part.exists()) {
                        val expected = seg.end - seg.start + 1
                        seg.downloaded = min(part.length(), expected)
                        seg.completed = seg.downloaded >= expected
                    } else {
                        seg.downloaded = 0L
                        seg.completed = false
                    }
                }
            }

            if (cancelled.get()) return
            task.status = DownloadStatus.DOWNLOADING
            saveState()
            onUpdate()

            val totalBytes = AtomicLong(task.segments.sumOf { it.downloaded })
            val segExecutor = Executors.newFixedThreadPool(min(task.segments.size, 8).coerceAtLeast(1))
            val futures = task.segments.map { seg ->
                segExecutor.submit {
                    downloadSegment(task, finalUrl, seg, totalBytes, cancelled)
                }
            }

            var lastBytes = totalBytes.get()
            var lastTime = System.currentTimeMillis()
            while (futures.any { !it.isDone }) {
                Thread.sleep(350)
                val now = System.currentTimeMillis()
                val elapsedSec = ((now - lastTime) / 1000.0).coerceAtLeast(0.1)
                val current = totalBytes.get()
                task.downloadedSize = current
                task.speedBps = if (cancelled.get()) 0L else ((current - lastBytes) / elapsedSec).toLong().coerceAtLeast(0L)
                lastBytes = current
                lastTime = now
                onUpdate()
            }
            segExecutor.shutdown()

            for (f in futures) f.get()

            if (cancelled.get()) {
                task.status = DownloadStatus.PAUSED
                task.speedBps = 0L
                saveState()
                onUpdate()
                return
            }

            task.status = DownloadStatus.MERGING
            task.speedBps = 0L
            onUpdate()

            val saved = saveToDownloadsFolder(task)
            cleanupParts(task)

            task.savedLocation = saved.first
            task.savedUri = saved.second?.toString()
            task.downloadedSize = if (task.totalSize > 0) task.totalSize else totalBytes.get()
            if (task.totalSize <= 0) task.totalSize = task.downloadedSize
            task.status = DownloadStatus.COMPLETED
            task.speedBps = 0L
            task.error = null
        } catch (e: Exception) {
            if (!cancelled.get()) {
                task.status = DownloadStatus.ERROR
                task.error = e.message ?: "Download failed"
                task.speedBps = 0L
            }
        } finally {
            activeFlags.remove(task.id)
            saveState()
            onUpdate()
        }
    }

    private data class ProbeInfo(
        val finalUrl: String,
        val fileName: String,
        val totalSize: Long,
        val resumable: Boolean,
        val mimeType: String?
    )

    private fun probeUrl(rawUrl: String): ProbeInfo {
        var current = rawUrl
        repeat(10) {
            val conn = (URL(current).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                requestMethod = "GET"
                connectTimeout = 20000
                readTimeout = 20000
                setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) fast-download/1.0")
                setRequestProperty("Range", "bytes=0-0")
            }
            try {
                val code = conn.responseCode
                if (code in 300..399) {
                    val loc = conn.getHeaderField("Location")
                    if (!loc.isNullOrBlank()) {
                        current = URL(URL(current), loc).toString()
                        return@repeat
                    }
                }
                if (code >= 400) {
                    throw RuntimeException("HTTP $code")
                }
                val contentRange = conn.getHeaderField("Content-Range") ?: ""
                val rangeMatch = Regex("bytes\\s+\\d+-\\d+/(\\d+)", RegexOption.IGNORE_CASE).find(contentRange)
                val lenHeader = conn.contentLengthLong
                val resumable = code == 206 && rangeMatch != null
                val totalSize = if (resumable) {
                    rangeMatch!!.groupValues[1].toLongOrNull() ?: -1L
                } else {
                    lenHeader
                }
                val mime = conn.contentType
                val cd = conn.getHeaderField("Content-Disposition")
                val cdName = parseContentDisposition(cd)
                val baseName = cdName ?: URLUtil.guessFileName(current, cd, mime)
                val finalName = ensureExtension(baseName, mime)
                return ProbeInfo(current, finalName, totalSize, resumable && totalSize > 0, mime)
            } finally {
                conn.disconnect()
            }
        }
        throw RuntimeException("Too many redirects")
    }

    private fun downloadSegment(
        task: DownloadTask,
        url: String,
        seg: Segment,
        totalBytes: AtomicLong,
        cancelled: AtomicBoolean
    ) {
        if (seg.end >= 0 && seg.downloaded >= seg.end - seg.start + 1) {
            seg.completed = true
            return
        }
        val part = partFile(task.id, seg.id)
        var attempts = 0
        while (attempts < 4 && !cancelled.get()) {
            attempts++
            var conn: HttpURLConnection? = null
            try {
                conn = (URL(url).openConnection() as HttpURLConnection).apply {
                    instanceFollowRedirects = true
                    requestMethod = "GET"
                    connectTimeout = 25000
                    readTimeout = 30000
                    setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) fast-download/1.0")
                    if (task.resumable && seg.end >= 0) {
                        val startPos = seg.start + seg.downloaded
                        setRequestProperty("Range", "bytes=$startPos-${seg.end}")
                    }
                }
                val code = conn.responseCode
                if (code >= 400) throw RuntimeException("HTTP $code on chunk ${seg.id + 1}")

                val append = task.resumable && code == 206 && seg.downloaded > 0
                if (!append && seg.downloaded > 0) {
                    totalBytes.addAndGet(-seg.downloaded)
                    seg.downloaded = 0L
                }

                conn.inputStream.use { input ->
                    FileOutputStream(part, append).use { output ->
                        val buffer = ByteArray(32 * 1024)
                        while (!cancelled.get()) {
                            val read = input.read(buffer)
                            if (read == -1) break
                            val toWrite = if (seg.end >= 0) {
                                val rem = seg.end - seg.start + 1 - seg.downloaded
                                if (rem <= 0) break
                                min(read.toLong(), rem).toInt()
                            } else read
                            output.write(buffer, 0, toWrite)
                            seg.downloaded += toWrite
                            totalBytes.addAndGet(toWrite.toLong())
                            if (seg.end >= 0 && seg.downloaded >= seg.end - seg.start + 1) break
                        }
                    }
                }
                if (cancelled.get()) return
                seg.completed = true
                return
            } catch (e: Exception) {
                if (cancelled.get()) return
                if (attempts >= 4) throw e
                Thread.sleep(1000L * attempts)
            } finally {
                conn?.disconnect()
            }
        }
    }

    private fun saveToDownloadsFolder(task: DownloadTask): Pair<String, Uri?> {
        val sorted = task.segments.sortedBy { it.start }
        val mime = task.mimeType?.substringBefore(";")?.trim()?.ifEmpty { null } ?: "application/octet-stream"

        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, task.fileName)
                put(MediaStore.Downloads.MIME_TYPE, mime)
                put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val resolver = context.contentResolver
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: throw RuntimeException("Failed to create file in Downloads")
            resolver.openOutputStream(uri)?.use { out ->
                val buf = ByteArray(64 * 1024)
                for (seg in sorted) {
                    FileInputStream(partFile(task.id, seg.id)).use { inp ->
                        var r: Int
                        while (inp.read(buf).also { r = it } != -1) {
                            out.write(buf, 0, r)
                        }
                    }
                }
            } ?: throw RuntimeException("Failed to write to Downloads")
            values.clear()
            values.put(MediaStore.Downloads.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
            Pair("Downloads/${task.fileName}", uri)
        } else {
            val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
            dir.mkdirs()
            val outFile = uniqueFile(dir, task.fileName)
            FileOutputStream(outFile).use { out ->
                val buf = ByteArray(64 * 1024)
                for (seg in sorted) {
                    FileInputStream(partFile(task.id, seg.id)).use { inp ->
                        var r: Int
                        while (inp.read(buf).also { r = it } != -1) {
                            out.write(buf, 0, r)
                        }
                    }
                }
            }
            Pair(outFile.absolutePath, Uri.fromFile(outFile))
        }
    }

    private fun uniqueFile(dir: File, name: String): File {
        var f = File(dir, name)
        if (!f.exists()) return f
        val dot = name.lastIndexOf('.')
        val base = if (dot > 0) name.substring(0, dot) else name
        val ext = if (dot > 0) name.substring(dot) else ""
        var i = 1
        while (f.exists()) {
            f = File(dir, "$base ($i)$ext")
            i++
        }
        return f
    }

    private fun planSegments(totalSize: Long, maxConn: Int, resumable: Boolean): List<Segment> {
        if (!resumable || totalSize <= 0) {
            return listOf(Segment(0, 0L, if (totalSize > 0) totalSize - 1 else -1L))
        }
        val minChunk = 128L * 1024L
        val count = ((totalSize + minChunk - 1) / minChunk).toInt().coerceIn(1, maxConn.coerceIn(1, 16))
        val chunk = totalSize / count
        return (0 until count).map { i ->
            val start = i * chunk
            val end = if (i == count - 1) totalSize - 1 else (i + 1) * chunk - 1
            Segment(i, start, end)
        }
    }

    private fun partFile(id: String, segId: Int) = File(tempDir, "$id.part.$segId")

    private fun cleanupParts(task: DownloadTask) {
        for (seg in task.segments) {
            partFile(task.id, seg.id).delete()
        }
    }

    private fun parseContentDisposition(header: String?): String? {
        if (header.isNullOrBlank()) return null
        val star = Regex("filename\\*\\s*=\\s*(?:UTF-8''|utf-8'')?([^;\\r\\n]+)", RegexOption.IGNORE_CASE).find(header)
        if (star != null) {
            val raw = star.groupValues[1].trim().trim('"', '\'')
            return try {
                sanitizeName(URLDecoder.decode(raw, "UTF-8"))
            } catch (_: Exception) {
                sanitizeName(raw)
            }
        }
        val plain = Regex("filename\\s*=\\s*(?:\"([^\"]+)\"|'([^']+)'|([^;\\r\\n]+))", RegexOption.IGNORE_CASE).find(header)
        val value = plain?.groupValues?.drop(1)?.firstOrNull { it.isNotBlank() }
        return value?.let { sanitizeName(it.trim()) }
    }

    private fun ensureExtension(name: String, mime: String?): String {
        val clean = sanitizeName(name)
        if (getExt(clean).isNotEmpty()) return clean
        val cleanMime = mime?.substringBefore(";")?.trim()?.lowercase(Locale.ROOT) ?: return clean
        val ext = mimeToExt[cleanMime] ?: return clean
        return "$clean.$ext"
    }

    private fun getExt(name: String): String {
        val base = name.substringBefore("?").substringBefore("#")
        val dot = base.lastIndexOf('.')
        val slash = maxOf(base.lastIndexOf('/'), base.lastIndexOf('\\'))
        return if (dot == -1 || dot < slash) "" else base.substring(dot + 1).lowercase(Locale.ROOT)
    }

    private fun isGenericName(name: String): Boolean {
        val lower = name.lowercase(Locale.ROOT)
        return lower.isBlank() || lower == "download" || lower == "file" || lower == "download.bin"
    }

    private fun guessNameFromUrl(url: String): String {
        return try {
            val path = URL(url).path.trimEnd('/')
            val last = path.substringAfterLast('/')
            if (last.isNotBlank()) URLDecoder.decode(last, "UTF-8") else "download"
        } catch (_: Exception) {
            "download"
        }
    }

    private fun sanitizeName(name: String): String {
        val cleaned = name.trim().replace(Regex("[<>:\"/\\\\|?*\\x00-\\x1f]"), "_").trimEnd('.')
        return cleaned.ifBlank { "download" }
    }

    private fun categorize(fileName: String): String {
        return when (getExt(fileName)) {
            "zip", "rar", "7z", "tar", "gz", "bz2", "xz", "iso" -> "Compressed"
            "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv", "epub" -> "Documents"
            "mp3", "wav", "flac", "aac", "ogg", "m4a", "opus" -> "Music"
            "apk", "exe", "msi", "deb", "dmg" -> "Programs"
            "mp4", "mkv", "avi", "mov", "webm", "m4v", "ts" -> "Video"
            else -> "General"
        }
    }

    @Synchronized
    private fun saveState() {
        try {
            val arr = JSONArray()
            for (t in tasks) {
                val obj = JSONObject().apply {
                    put("id", t.id)
                    put("url", t.url)
                    put("fileName", t.fileName)
                    put("category", t.category)
                    put("status", t.status.name)
                    put("totalSize", t.totalSize)
                    put("downloadedSize", t.downloadedSize)
                    put("resumable", t.resumable)
                    put("connections", t.connections)
                    put("error", t.error ?: "")
                    put("mimeType", t.mimeType ?: "")
                    put("savedLocation", t.savedLocation)
                    put("savedUri", t.savedUri ?: "")
                    put("createdAt", t.createdAt)
                    val segs = JSONArray()
                    for (s in t.segments) {
                        segs.put(JSONObject().apply {
                            put("id", s.id)
                            put("start", s.start)
                            put("end", s.end)
                            put("downloaded", s.downloaded)
                            put("completed", s.completed)
                        })
                    }
                    put("segments", segs)
                }
                arr.put(obj)
            }
            storeFile.writeText(arr.toString())
        } catch (_: Exception) {
        }
    }

    @Synchronized
    private fun loadState() {
        if (!storeFile.exists()) return
        try {
            val arr = JSONArray(storeFile.readText())
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                val statusName = o.optString("status", DownloadStatus.PAUSED.name)
                val rawStatus = try { DownloadStatus.valueOf(statusName) } catch (_: Exception) { DownloadStatus.PAUSED }
                val safeStatus = if (rawStatus == DownloadStatus.DOWNLOADING || rawStatus == DownloadStatus.CONNECTING || rawStatus == DownloadStatus.MERGING) {
                    DownloadStatus.PAUSED
                } else rawStatus
                val segs = mutableListOf<Segment>()
                val segArr = o.optJSONArray("segments")
                if (segArr != null) {
                    for (j in 0 until segArr.length()) {
                        val s = segArr.getJSONObject(j)
                        segs.add(Segment(
                            id = s.getInt("id"),
                            start = s.getLong("start"),
                            end = s.getLong("end"),
                            downloaded = s.optLong("downloaded", 0L),
                            completed = s.optBoolean("completed", false)
                        ))
                    }
                }
                tasks.add(DownloadTask(
                    id = o.getString("id"),
                    url = o.getString("url"),
                    fileName = o.getString("fileName"),
                    category = o.optString("category", "General"),
                    status = safeStatus,
                    totalSize = o.optLong("totalSize", -1L),
                    downloadedSize = o.optLong("downloadedSize", 0L),
                    resumable = o.optBoolean("resumable", false),
                    connections = o.optInt("connections", 8),
                    error = o.optString("error").ifBlank { null },
                    mimeType = o.optString("mimeType").ifBlank { null },
                    savedLocation = o.optString("savedLocation", ""),
                    savedUri = o.optString("savedUri").ifBlank { null },
                    segments = segs,
                    createdAt = o.optLong("createdAt", System.currentTimeMillis())
                ))
            }
        } catch (_: Exception) {
        }
    }
}
