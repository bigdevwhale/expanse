package app.expanse

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

class NoteWidget : AppWidgetProvider() {
    override fun onUpdate(ctx: Context, manager: AppWidgetManager, ids: IntArray) {
        val open = Intent(ctx, MainActivity::class.java).setAction(MainActivity.NOTE)
        val view = RemoteViews(ctx.packageName, R.layout.note_widget)
        view.setOnClickPendingIntent(R.id.note, PendingIntent.getActivity(ctx, 1, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        manager.updateAppWidget(ids, view)
    }
}
