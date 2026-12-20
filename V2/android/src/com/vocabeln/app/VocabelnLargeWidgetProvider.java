package com.vocabeln.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;

import org.json.JSONObject;

/**
 * 4x3 Large Dashboard Widget with Liquid Glass + Material You, scrollable leech/vocab list
 * with top/bottom dynamic fades (hasFades = true), and quick-start action bar.
 */
public class VocabelnLargeWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        if (appWidgetIds == null) return;
        for (int appWidgetId : appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId);
        }
    }

    public static void updateAllWidgets(Context context) {
        if (context == null) return;
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        if (mgr == null) return;
        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, VocabelnLargeWidgetProvider.class));
        if (ids != null && ids.length > 0) {
            for (int id : ids) {
                updateAppWidget(context, mgr, id);
            }
            mgr.notifyAppWidgetViewDataChanged(ids, R.id.lv_words);
        }
    }

    @SuppressWarnings("deprecation")
    private static void updateAppWidget(Context context, AppWidgetManager mgr, int appWidgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_list_4x3);
        JSONObject payload = WidgetTheme.loadPayload(context);
        JSONObject theme = payload != null ? payload.optJSONObject("theme") : null;
        JSONObject stats = payload != null ? payload.optJSONObject("stats") : null;

        // 4x3 widget has fade_top & fade_bottom -> hasFades = true
        WidgetTheme.ThemeColors colors = WidgetTheme.apply(context, views, theme, true);

        int today = stats != null ? stats.optInt("today", 0) : 0;
        int goal = stats != null ? Math.max(1, stats.optInt("goal", 20)) : 20;
        int streak = stats != null ? stats.optInt("streak", 0) : 0;
        boolean secured = stats != null && stats.optBoolean("securedToday", false);

        String headerText = secured
                ? ("TAGESZIEL " + today + "/" + goal + " \u2713 \u00B7 " + streak + "T")
                : ("HEUTE " + today + "/" + goal + " \u00B7 " + streak + "T SERIE");

        views.setTextViewText(R.id.widget_progress, headerText);
        views.setTextColor(R.id.widget_progress, colors.mutedColor);
        views.setTextColor(R.id.widget_open_glass_settings_btn, colors.mutedColor);
        views.setTextColor(R.id.widget_list_header, colors.textColor);
        views.setTextColor(R.id.tv_empty, colors.mutedColor);
        views.setTextColor(R.id.widget_open_review_btn, colors.textColor);
        views.setTextColor(R.id.widget_open_podcast_btn, colors.textColor);
        int secondaryBtnBg = colors.isLightSurface
                ? R.drawable.widget_btn_secondary_light
                : R.drawable.widget_btn_secondary;
        views.setInt(R.id.widget_open_review_btn, "setBackgroundResource", secondaryBtnBg);
        views.setInt(R.id.widget_open_podcast_btn, "setBackgroundResource", secondaryBtnBg);

        Intent svcIntent = new Intent(context, VocabelnListWidgetService.class);
        svcIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        svcIntent.setData(Uri.parse(svcIntent.toUri(Intent.URI_INTENT_SCHEME)));
        views.setRemoteAdapter(R.id.lv_words, svcIntent);
        views.setEmptyView(R.id.lv_words, R.id.tv_empty);

        views.setPendingIntentTemplate(
                R.id.lv_words,
                WidgetTheme.buildRowTemplatePendingIntent(context, 4300)
        );

        views.setOnClickPendingIntent(
                R.id.widget_progress,
                WidgetTheme.buildOpenTabPendingIntent(context, "daily", 4301)
        );
        views.setOnClickPendingIntent(
                R.id.widget_list_header,
                WidgetTheme.buildOpenTabPendingIntent(context, "daily", 4302)
        );
        views.setOnClickPendingIntent(
                R.id.tv_empty,
                WidgetTheme.buildOpenTabPendingIntent(context, "daily", 4303)
        );
        views.setOnClickPendingIntent(
                R.id.widget_open_glass_settings_btn,
                WidgetTheme.buildOpenTabPendingIntent(context, "settings_widget_glass", 4304)
        );
        views.setOnClickPendingIntent(
                R.id.widget_open_loop_btn,
                WidgetTheme.buildOpenTabPendingIntent(context, "daily", 4305)
        );
        views.setOnClickPendingIntent(
                R.id.widget_open_review_btn,
                WidgetTheme.buildOpenTabPendingIntent(context, "loop", 4306)
        );
        views.setOnClickPendingIntent(
                R.id.widget_open_podcast_btn,
                WidgetTheme.buildOpenTabPendingIntent(context, "podcast", 4307)
        );

        mgr.updateAppWidget(appWidgetId, views);
    }
}
