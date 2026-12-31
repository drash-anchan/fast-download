package com.fastdownload.app

import android.app.AlertDialog
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.text.InputType
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.floatingactionbutton.FloatingActionButton
import java.util.Locale

class MainActivity : AppCompatActivity() {
    private lateinit var engine: DownloadEngine
    private lateinit var adapter: DownloadAdapter
    private lateinit var statsText: TextView
    private lateinit var emptyView: TextView
    private lateinit var recycler: RecyclerView
    private var selectedCategory = "All"

    private val bgDark = Color.parseColor("#0F172A")
    private val surfaceDark = Color.parseColor("#1E293B")
    private val borderDark = Color.parseColor("#334155")
    private val accentBlue = Color.parseColor("#0F62C9")
    private val accentSky = Color.parseColor("#38BDF8")
    private val textPrimary = Color.parseColor("#F8FAFC")
    private val textSecondary = Color.parseColor("#94A3B8")
    private val green = Color.parseColor("#10B981")
    private val amber = Color.parseColor("#F59E0B")
    private val red = Color.parseColor("#EF4444")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        engine = DownloadEngine(this) {
            runOnUiThread { refreshList() }
        }

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(bgDark)
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        // Header bar
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.parseColor("#0B1220"))
            setPadding(dp(16), dp(14), dp(12), dp(12))
        }
        val titleCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val title = TextView(this).apply {
            text = "fast download"
            textSize = 20f
            setTypeface(null, Typeface.BOLD)
            setTextColor(textPrimary)
        }
        statsText = TextView(this).apply {
            text = "Ready • Saving to Downloads"
            textSize = 12f
            setTextColor(textSecondary)
        }
        titleCol.addView(title)
        titleCol.addView(statsText)

        val settingsBtn = Button(this).apply {
            text = "Threads"
            textSize = 12f
            isAllCaps = false
            setTextColor(accentSky)
            background = roundedRect(surfaceDark, borderDark, 8f)
            setPadding(dp(12), dp(6), dp(12), dp(6))
            setOnClickListener { showSettingsDialog() }
        }
        header.addView(titleCol)
        header.addView(settingsBtn)
        root.addView(header)

        // Category filter row
        val categories = listOf("All", "Video", "Music", "Compressed", "Documents", "Programs", "Finished")
        val chipScroll = HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            setPadding(dp(12), dp(8), dp(12), dp(8))
        }
        val chipRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        val chipViews = mutableMapOf<String, TextView>()
        for (cat in categories) {
            val chip = TextView(this).apply {
                text = cat
                textSize = 12f
                setTypeface(null, Typeface.BOLD)
                setPadding(dp(14), dp(7), dp(14), dp(7))
                val lp = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                ).apply { rightMargin = dp(8) }
                layoutParams = lp
                setOnClickListener {
                    selectedCategory = cat
                    updateChips(chipViews)
                    refreshList()
                }
            }
            chipViews[cat] = chip
            chipRow.addView(chip)
        }
        updateChips(chipViews)
        chipScroll.addView(chipRow)
        root.addView(chipScroll)

        // Content container (list + empty view)
        val contentFrame = android.widget.FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
        }
        recycler = RecyclerView(this).apply {
            layoutManager = LinearLayoutManager(this@MainActivity)
            setPadding(dp(12), dp(4), dp(12), dp(88))
            clipToPadding = false
        }
        adapter = DownloadAdapter()
        recycler.adapter = adapter

        emptyView = TextView(this).apply {
            text = "No downloads yet\nTap + to add a download URL or share a link from your browser."
            gravity = Gravity.CENTER
            textSize = 14f
            setTextColor(textSecondary)
            setPadding(dp(32), dp(32), dp(32), dp(32))
        }

        val fab = FloatingActionButton(this).apply {
            setImageResource(android.R.drawable.ic_input_add)
            imageTintList = android.content.res.ColorStateList.valueOf(Color.WHITE)
            backgroundTintList = android.content.res.ColorStateList.valueOf(accentBlue)
            val lp = android.widget.FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM or Gravity.END
            ).apply {
                rightMargin = dp(20)
                bottomMargin = dp(20)
            }
            layoutParams = lp
            setOnClickListener { showAddDialog(getClipboardUrl()) }
        }

        contentFrame.addView(recycler)
        contentFrame.addView(emptyView)
        contentFrame.addView(fab)
        root.addView(contentFrame)

        setContentView(root)
        refreshList()
        handleShareIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleShareIntent(intent)
    }

    private fun handleShareIntent(intent: Intent?) {
        if (intent?.action == Intent.ACTION_SEND && intent.type == "text/plain") {
            val shared = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim()
            if (!shared.isNullOrBlank()) {
                val urlMatch = Regex("https?://\\S+").find(shared)?.value ?: shared
                showAddDialog(urlMatch)
            }
        }
    }

    private fun getClipboardUrl(): String {
        val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return ""
        val text = cm.primaryClip?.getItemAt(0)?.text?.toString()?.trim() ?: return ""
        return if (text.startsWith("http://") || text.startsWith("https://")) text else ""
    }

    private fun updateChips(chips: Map<String, TextView>) {
        for ((cat, view) in chips) {
            if (cat == selectedCategory) {
                view.setTextColor(Color.WHITE)
                view.background = roundedRect(accentBlue, accentBlue, 16f)
            } else {
                view.setTextColor(textSecondary)
                view.background = roundedRect(surfaceDark, borderDark, 16f)
            }
        }
    }

    private fun refreshList() {
        val all = engine.getTasks()
        val filtered = all.filter { t ->
            when (selectedCategory) {
                "All" -> true
                "Finished" -> t.status == DownloadStatus.COMPLETED
                else -> t.category == selectedCategory
            }
        }
        adapter.submit(filtered)
        emptyView.visibility = if (filtered.isEmpty()) View.VISIBLE else View.GONE
        val active = all.count { it.status == DownloadStatus.DOWNLOADING || it.status == DownloadStatus.CONNECTING }
        val totalSpeed = all.sumOf { it.speedBps }
        statsText.text = if (active > 0) {
            "$active active • ${formatSpeed(totalSpeed)} • ${engine.defaultConnections} threads"
        } else {
            "${all.size} files • Saving to Downloads • ${engine.defaultConnections} threads"
        }
    }

    private fun showAddDialog(prefillUrl: String) {
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(16), dp(20), dp(8))
        }
        val urlInput = EditText(this).apply {
            hint = "https://example.com/file.zip"
            setText(prefillUrl)
            inputType = InputType.TYPE_TEXT_VARIATION_URI
            setSingleLine(true)
        }
        val nameInput = EditText(this).apply {
            hint = "File name (optional — auto-detected)"
            setSingleLine(true)
        }
        val connInput = EditText(this).apply {
            hint = "Connections (1–16)"
            setText(engine.defaultConnections.toString())
            inputType = InputType.TYPE_CLASS_NUMBER
            setSingleLine(true)
        }
        container.addView(urlInput)
        container.addView(nameInput)
        container.addView(connInput)

        AlertDialog.Builder(this)
            .setTitle("Add Download")
            .setView(container)
            .setPositiveButton("Start") { _, _ ->
                val url = urlInput.text.toString().trim()
                if (!url.startsWith("http://") && !url.startsWith("https://")) {
                    Toast.makeText(this, "Enter a valid http:// or https:// URL", Toast.LENGTH_SHORT).show()
                    return@setPositiveButton
                }
                val conn = connInput.text.toString().toIntOrNull()?.coerceIn(1, 16) ?: engine.defaultConnections
                engine.addDownload(url, nameInput.text.toString().trim(), conn)
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun showSettingsDialog() {
        val options = arrayOf("1 thread", "4 threads", "8 threads (Default)", "12 threads", "16 threads")
        val values = intArrayOf(1, 4, 8, 12, 16)
        val currentIdx = values.indexOf(engine.defaultConnections).takeIf { it >= 0 } ?: 2
        AlertDialog.Builder(this)
            .setTitle("Default Parallel Connections")
            .setSingleChoiceItems(options, currentIdx) { dialog, which ->
                engine.defaultConnections = values[which]
                refreshList()
                dialog.dismiss()
            }
            .setNegativeButton("Close", null)
            .show()
    }

    private inner class DownloadAdapter : RecyclerView.Adapter<DownloadAdapter.VH>() {
        private var items: List<DownloadTask> = emptyList()

        fun submit(next: List<DownloadTask>) {
            items = next
            notifyDataSetChanged()
        }

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH {
            val card = LinearLayout(parent.context).apply {
                orientation = LinearLayout.VERTICAL
                background = roundedRect(surfaceDark, borderDark, 10f)
                setPadding(dp(14), dp(12), dp(14), dp(12))
                layoutParams = RecyclerView.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                ).apply { bottomMargin = dp(10) }
            }
            val title = TextView(parent.context).apply {
                textSize = 14f
                setTypeface(null, Typeface.BOLD)
                setTextColor(textPrimary)
                maxLines = 1
                ellipsize = TextUtils.TruncateAt.MIDDLE
            }
            val meta = TextView(parent.context).apply {
                textSize = 11.5f
                setTextColor(textSecondary)
                setPadding(0, dp(3), 0, dp(6))
            }
            val bar = ProgressBar(parent.context, null, android.R.attr.progressBarStyleHorizontal).apply {
                max = 100
                layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(8))
            }
            val actions = LinearLayout(parent.context).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.END
                setPadding(0, dp(8), 0, 0)
            }
            val primaryBtn = Button(parent.context).apply {
                textSize = 11.5f
                isAllCaps = false
                setTextColor(Color.WHITE)
                background = roundedRect(accentBlue, accentBlue, 6f)
                setPadding(dp(12), dp(4), dp(12), dp(4))
                layoutParams = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, dp(32)
                ).apply { rightMargin = dp(8) }
            }
            val deleteBtn = Button(parent.context).apply {
                text = "Delete"
                textSize = 11.5f
                isAllCaps = false
                setTextColor(Color.parseColor("#FCA5A5"))
                background = roundedRect(Color.parseColor("#3F1D2E"), Color.parseColor("#7F1D1D"), 6f)
                setPadding(dp(12), dp(4), dp(12), dp(4))
                layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(32))
            }
            actions.addView(primaryBtn)
            actions.addView(deleteBtn)
            card.addView(title)
            card.addView(meta)
            card.addView(bar)
            card.addView(actions)
            return VH(card, title, meta, bar, primaryBtn, deleteBtn)
        }

        override fun getItemCount(): Int = items.size

        override fun onBindViewHolder(h: VH, position: Int) {
            val t = items[position]
            h.title.text = t.fileName
            val pct = if (t.totalSize > 0) ((t.downloadedSize * 100) / t.totalSize).toInt().coerceIn(0, 100) else 0
            h.bar.progress = if (t.status == DownloadStatus.COMPLETED) 100 else pct
            val color = when (t.status) {
                DownloadStatus.COMPLETED -> green
                DownloadStatus.PAUSED -> amber
                DownloadStatus.ERROR -> red
                else -> accentSky
            }
            h.bar.progressTintList = android.content.res.ColorStateList.valueOf(color)

            val segCount = if (t.segments.isNotEmpty()) "${t.segments.size}x" else "${t.connections}x"
            h.meta.text = when (t.status) {
                DownloadStatus.DOWNLOADING -> "$pct% • ${formatBytes(t.downloadedSize)} / ${formatBytes(t.totalSize)} • ${formatSpeed(t.speedBps)} • $segCount"
                DownloadStatus.CONNECTING -> "Connecting... • $segCount"
                DownloadStatus.MERGING -> "Merging chunks..."
                DownloadStatus.COMPLETED -> "Done • ${formatBytes(t.downloadedSize)} • ${t.savedLocation.ifBlank { "Downloads" }}"
                DownloadStatus.PAUSED -> "Paused • $pct% • ${formatBytes(t.downloadedSize)} / ${formatBytes(t.totalSize)}"
                DownloadStatus.ERROR -> "Error: ${t.error ?: "Failed"}"
                DownloadStatus.QUEUED -> "Queued"
            }

            when (t.status) {
                DownloadStatus.DOWNLOADING, DownloadStatus.CONNECTING -> {
                    h.primaryBtn.text = "Pause"
                    h.primaryBtn.setOnClickListener { engine.pause(t.id) }
                }
                DownloadStatus.COMPLETED -> {
                    h.primaryBtn.text = "Open"
                    h.primaryBtn.setOnClickListener { openDownloadedFile(t) }
                }
                else -> {
                    h.primaryBtn.text = "Resume"
                    h.primaryBtn.setOnClickListener { engine.start(t.id) }
                }
            }
            h.deleteBtn.setOnClickListener { engine.delete(t.id) }
        }

        inner class VH(
            v: View,
            val title: TextView,
            val meta: TextView,
            val bar: ProgressBar,
            val primaryBtn: Button,
            val deleteBtn: Button
        ) : RecyclerView.ViewHolder(v)
    }

    private fun openDownloadedFile(task: DownloadTask) {
        val uriStr = task.savedUri ?: return
        try {
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(Uri.parse(uriStr), task.mimeType?.substringBefore(";")?.trim() ?: "*/*")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(Intent.createChooser(intent, "Open with"))
        } catch (_: Exception) {
            Toast.makeText(this, "Saved in ${task.savedLocation}", Toast.LENGTH_LONG).show()
        }
    }

    private fun roundedRect(fill: Int, stroke: Int, radiusDp: Float): GradientDrawable {
        return GradientDrawable().apply {
            setColor(fill)
            cornerRadius = dp(radiusDp.toInt()).toFloat()
            setStroke(dp(1), stroke)
        }
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun formatBytes(bytes: Long): String {
        if (bytes < 0) return "Unknown"
        if (bytes == 0L) return "0 B"
        val units = arrayOf("B", "KB", "MB", "GB")
        var v = bytes.toDouble()
        var idx = 0
        while (v >= 1024 && idx < units.lastIndex) {
            v /= 1024.0
            idx++
        }
        return String.format(Locale.US, if (idx == 0) "%.0f %s" else "%.1f %s", v, units[idx])
    }

    private fun formatSpeed(bps: Long): String = if (bps <= 0) "0 B/s" else "${formatBytes(bps)}/s"
}
