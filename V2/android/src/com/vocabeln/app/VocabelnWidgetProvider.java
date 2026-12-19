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
 * 4x2 Scrollable Problem- & Tageswörter Widget with unified Liquid Glass + Material You
 * and dynamic top/bottom scroll fades (hasFades = true).
 *
 * Preserves all public SharedPreferences & Intent constants referenced by MainActivity.
 */
public class VocabelnWidgetProvider extends AppWidgetProvider {
    public static final String PREFS_NAME = "vocabeln_widget_prefs";
    public static final String KEY_WORD = "active_word";
    public static final String KEY_TRANSLATION = "active_translation";
    public static final String KEY_PROGRESS = "progress_text";
    public static final String KEY_WORDS_JSON = "words_json";
    public static final String KEY_WORD_INDEX = "word_index";

    public static final String KEY_WIDGET_OPACITY = "widget_opacity";
    public static final String KEY_WIDGET_WHITE_ALPHA = "widget_white_alpha";
    public static final String KEY_WIDGET_BLACK_ALPHA = "widget_black_alpha";
    public static final String KEY_LARGE_OPACITY = "widget_large_opacity";
    public static final String KEY_LARGE_WHITE_ALPHA = "widget_large_white_alpha";
    public static final String KEY_LARGE_BLACK_ALPHA = "widget_large_black_alpha";
    public static final String KEY_SMALL_OPACITY = "widget_small_opacity";
    public static final String KEY_SMALL_WHITE_ALPHA = "widget_small_white_alpha";
    public static final String KEY_SMALL_BLACK_ALPHA = "widget_small_black_alpha";
    public static final String KEY_ICON_VARIANT = "app_icon_variant";
    public static final String KEY_ICON_OPACITY = "app_icon_opacity";
    public static final String KEY_ICON_CHANGE_PENDING = "app_icon_change_pending";
    public static final String KEY_SMALL_FLAME_SWAP = "small_widget_flame_swap";

    public static final String EXTRA_OPEN_TAB = "com.vocabeln.app.EXTRA_OPEN_TAB";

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
        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, VocabelnWidgetProvider.class));
        if (ids != null && ids.length > 0) {
            for (int id : ids) {
                updateAppWidget(context, mgr, id);
            }
            mgr.notifyAppWidgetViewDataChanged(ids, R.id.lv_words);
        }
    }

    @SuppressWarnings("deprecation")
    private static void updateAppWidget(Context context, AppWidgetManager mgr, int appWidgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_vocabeln);
        JSONObject payload = WidgetTheme.loadPayload(context);
        JSONObject theme = payload != null ? payload.optJSONObject("theme") : null;
        JSONObject stats = payload != null ? payload.optJSONObject("stats") : null;

        // 4x2 widget has fade_top & fade_bottom -> hasFades = true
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
        views.setTextColor(R.id.tv_empty, colors.mutedColor);

        Intent svcIntent = new Intent(context, VocabelnListWidgetService.class);
        svcIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        svcIntent.setData(Uri.parse(svcIntent.toUri(Intent.URI_INTENT_SCHEME)));
        views.setRemoteAdapter(R.id.lv_words, svcIntent);
        views.setEmptyView(R.id.lv_words, R.id.tv_empty);

        views.setPendingIntentTemplate(
                R.id.lv_words,
                WidgetTheme.buildRowTemplatePendingIntent(context, 4200)
        );

        views.setOnClickPendingIntent(
                R.id.widget_progress,
                WidgetTheme.buildOpenTabPendingIntent(context, "daily", 4201)
        );
        views.setOnClickPendingIntent(
                R.id.tv_empty,
                WidgetTheme.buildOpenTabPendingIntent(context, "daily", 4202)
        );
        views.setOnClickPendingIntent(
                R.id.widget_open_glass_settings_btn,
                WidgetTheme.buildOpenTabPendingIntent(context, "settings_widget_glass", 4203)
        );

        mgr.updateAppWidget(appWidgetId, views);
    }
}
