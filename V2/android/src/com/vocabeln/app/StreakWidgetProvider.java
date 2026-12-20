package com.vocabeln.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Locale;

/**
 * 1x1 Streak & Tagesziel Widget with unified Liquid Glass & Material You styling.
 * Preserves legacy SharedPreferences keys for full backwards compatibility.
 */
public class StreakWidgetProvider extends AppWidgetProvider {
    public static final String KEY_STREAK_COUNT = "streak_count";
    public static final String KEY_STREAK_SECURED = "streak_secured_today";
    public static final String KEY_STREAK_SECURED_DATE = "streak_secured_date";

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
        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, StreakWidgetProvider.class));
        if (ids != null && ids.length > 0) {
            for (int id : ids) {
                updateAppWidget(context, mgr, id);
            }
        }
    }

    private static void updateAppWidget(Context context, AppWidgetManager mgr, int appWidgetId) {
        SharedPreferences legacyPrefs = context.getSharedPreferences(VocabelnWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        JSONObject payload = WidgetTheme.loadPayload(context);
        JSONObject stats = payload != null ? payload.optJSONObject("stats") : null;
        JSONObject theme = payload != null ? payload.optJSONObject("theme") : null;

        int streakCount = stats != null && stats.has("streak")
                ? Math.max(0, stats.optInt("streak", 0))
                : Math.max(0, legacyPrefs.getInt(KEY_STREAK_COUNT, 0));

        boolean securedFlag = stats != null && stats.has("securedToday")
                ? stats.optBoolean("securedToday", false)
                : legacyPrefs.getBoolean(KEY_STREAK_SECURED, false);

        String securedDate = stats != null && stats.has("securedDate")
                ? stats.optString("securedDate", "")
                : legacyPrefs.getString(KEY_STREAK_SECURED_DATE, "");

        Calendar logicalCal = Calendar.getInstance();
        logicalCal.add(Calendar.HOUR_OF_DAY, -3);
        String todayKey = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(logicalCal.getTime());
        boolean securedToday = securedFlag && (securedDate == null || securedDate.isEmpty() || todayKey.equals(securedDate));

        Calendar now = Calendar.getInstance();
        int hour = now.get(Calendar.HOUR_OF_DAY);
        int minute = now.get(Calendar.MINUTE);
        boolean isEveningFomo = (!securedToday) && (hour >= 18 || hour < 3);

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_streak);

        // 1x1 widget has no scroll fades -> hasFades = false
        WidgetTheme.ThemeColors colors = WidgetTheme.apply(context, views, theme, false);

        views.setTextViewText(R.id.streak_number, String.valueOf(streakCount));
        views.setTextColor(R.id.streak_number, colors.textColor);
        views.setTextViewText(R.id.streak_subtitle, streakCount == 1 ? "TAG" : "TAGE");
        views.setTextColor(R.id.streak_subtitle, colors.mutedColor);

        boolean flameSwapped = legacyPrefs.getBoolean(VocabelnWidgetProvider.KEY_SMALL_FLAME_SWAP, false);
        int activeFlameColor = flameSwapped ? Color.parseColor("#111111") : Color.parseColor("#F59E0B");
        int defaultInactiveFlame = colors.isLightSurface ? Color.parseColor("#94A3B8") : Color.parseColor("#475569");
        int inactiveFlameColor = flameSwapped ? Color.parseColor("#F59E0B") : defaultInactiveFlame;
        views.setInt(R.id.small_widget_flame_icon, "setColorFilter", securedToday ? activeFlameColor : inactiveFlameColor);

        if (isEveningFomo) {
            int minsUntilCutoff = hour >= 18
                    ? Math.max(1, (27 * 60) - (hour * 60 + minute))
                    : Math.max(1, (3 * 60) - (hour * 60 + minute));
            int remH = minsUntilCutoff / 60;
            int remM = minsUntilCutoff % 60;
            String countdownText = remH > 0 ? (remH + "h " + remM + "m") : (remM + "m");
            views.setViewVisibility(R.id.streak_subtitle, View.GONE);
            views.setViewVisibility(R.id.streak_countdown, View.VISIBLE);
            views.setTextViewText(R.id.streak_countdown, countdownText);
            views.setTextColor(R.id.streak_countdown, colors.isLightSurface ? Color.parseColor("#B45309") : Color.parseColor("#FBBF24"));
            views.setViewVisibility(R.id.streak_fomo_progress, View.VISIBLE);
            views.setProgressBar(R.id.streak_fomo_progress, 540, Math.min(540, minsUntilCutoff), false);
        } else {
            views.setViewVisibility(R.id.streak_subtitle, View.VISIBLE);
            views.setViewVisibility(R.id.streak_countdown, View.GONE);
            views.setViewVisibility(R.id.streak_fomo_progress, View.GONE);
        }

        views.setOnClickPendingIntent(
                R.id.streak_widget_root,
                WidgetTheme.buildOpenTabPendingIntent(context, "daily", 1101)
        );

        mgr.updateAppWidget(appWidgetId, views);
    }
}
