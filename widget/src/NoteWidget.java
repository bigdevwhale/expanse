package ru.prostor.quick;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

public class NoteWidget extends AppWidgetProvider {
    @Override public void onUpdate(Context ctx, AppWidgetManager manager, int[] ids) {
        RemoteViews view = new RemoteViews(ctx.getPackageName(), R.layout.widget);
        Intent open = new Intent(ctx, QuickNote.class);
        view.setOnClickPendingIntent(R.id.note, PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_IMMUTABLE));
        manager.updateAppWidget(ids, view);
    }
}