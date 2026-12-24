package app.expanse

import android.app.Activity
import android.appwidget.AppWidgetHost
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.os.Bundle
import android.view.Gravity
import android.widget.FrameLayout

/** Test builds only: shows the real widget without touching the home screen. Needs `cmd appwidget grantbind`. */
class WidgetStand : Activity() {
    private val host by lazy { AppWidgetHost(this, 7) }
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val manager = AppWidgetManager.getInstance(this)
        host.deleteHost()
        val id = host.allocateAppWidgetId()
        check(manager.bindAppWidgetIdIfAllowed(id, ComponentName(this, NoteWidget::class.java))) { "bind is not allowed" }
        val k = resources.displayMetrics.density
        setContentView(FrameLayout(this).apply {
            setBackgroundColor(0xFF5A7F9A.toInt())
            addView(host.createView(this@WidgetStand, id, manager.getAppWidgetInfo(id)), FrameLayout.LayoutParams((300 * k).toInt(), (56 * k).toInt(), Gravity.CENTER))
        })
    }
    override fun onStart() { super.onStart(); host.startListening() }
    override fun onStop() { host.stopListening(); super.onStop() }
}
