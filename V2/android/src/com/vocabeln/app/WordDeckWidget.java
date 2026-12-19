package com.vocabeln.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 2x2 Wort-Deck Widget with Liquid Glass + Material You & instant Double-Tap navigation:
 *   - 1x Tap: immediately advances to next word (idx + 1, zero delay)
 *   - 2x Tap (within 450 ms): undoes the +1 and steps back 1 word (idx - 2)
 */
public class WordDeckWidget extends AppWidgetProvider {
    public static final String ACTION_TAP = "com.vocabeln.app.WIDGET_WORD_TAP";
    public static final long DOUBLE_TAP_WINDOW_MS = 450L;

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        if (ids == null) return;
        for (int id : ids) {
            render(context, mgr, id);
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent == null || !ACTION_TAP.equals(intent.getAction())) {
            return;
        }
        try {
            SharedPreferences prefs = context.getSharedPreferences(WidgetTheme.PREFS_NAME, Context.MODE_PRIVATE);
            JSONObject payload = WidgetTheme.loadPayload(context);
            JSONArray deck = resolveDeck(payload);
            int size = deck.length();
            if (size == 0) {
                return;
            }

            long now = System.currentTimeMillis();
            long lastTap = prefs.getLong(WidgetTheme.KEY_LAST_TAP_MS, 0L);
            int idx = prefs.getInt(WidgetTheme.KEY_DECK_IDX, 0);
            if (idx < 0 || idx >= size) {
                idx = ((idx % size) + size) % size;
            }

            long delta = now - lastTap;
            boolean isDoubleTap = delta >= 1L && delta <= DOUBLE_TAP_WINDOW_MS;
            int nextIdx;
            if (isDoubleTap) {
                // Undo the +1 from first tap and step back 1 (-2 total)
                nextIdx = ((idx - 2) % size + size) % size;
            } else {
                nextIdx = (idx + 1) % size;
            }

            prefs.edit()
                    .putInt(WidgetTheme.KEY_DECK_IDX, nextIdx)
                    .putLong(WidgetTheme.KEY_LAST_TAP_MS, isDoubleTap ? 0L : now)
                    .apply();

            updateAllWidgets(context);
        } catch (Exception ignored) {
        }
    }

    private static JSONArray resolveDeck(JSONObject payload) {
        if (payload == null) return new JSONArray();
        JSONArray deck = payload.optJSONArray("deck2x2");
        if (deck != null && deck.length() > 0) {
            return deck;
        }
        JSONArray leeches = payload.optJSONArray("leeches");
        if (leeches != null && leeches.length() > 0) {
            return leeches;
        }
        JSONArray newWords = payload.optJSONArray("newWords");
        return newWords != null ? newWords : new JSONArray();
    }

    public static void render(Context context, AppWidgetManager mgr, int id) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_word_2x2);
        SharedPreferences prefs = context.getSharedPreferences(WidgetTheme.PREFS_NAME, Context.MODE_PRIVATE);
        JSONObject payload = WidgetTheme.loadPayload(context);
        JSONObject theme = payload != null ? payload.optJSONObject("theme") : null;

        // 2x2 has no scroll fades -> hasFades = false
        WidgetTheme.ThemeColors colors = WidgetTheme.apply(context, views, theme, false);

        JSONArray deck = resolveDeck(payload);
        if (deck.length() > 0) {
            int rawIdx = prefs.getInt(WidgetTheme.KEY_DECK_IDX, 0);
            int idx = ((rawIdx % deck.length()) + deck.length()) % deck.length();
            JSONObject card = deck.optJSONObject(idx);
            String lang = card != null ? card.optString("l", "EN") : "EN";
            String word = card != null ? card.optString("w", "Vocabeln") : "Vocabeln";
            String translation = card != null ? card.optString("t", "") : "";

            views.setTextViewText(R.id.tv_meta, lang + " \u00B7 " + (idx + 1) + "/" + deck.length());
            views.setTextViewText(R.id.tv_word, word);
            views.setTextViewText(R.id.tv_translation, translation);
        } else {
            views.setTextViewText(R.id.tv_meta, "VOCABELN");
            views.setTextViewText(R.id.tv_word, "Bereit");
            views.setTextViewText(R.id.tv_translation, "App öffnen zum Synchronisieren");
        }

        views.setTextColor(R.id.tv_word, colors.textColor);
        views.setTextColor(R.id.tv_meta, colors.mutedColor);
        views.setTextColor(R.id.tv_translation, colors.mutedColor);

        if (deck.length() > 0) {
            Intent tapIntent = new Intent(context, WordDeckWidget.class);
            tapIntent.setAction(ACTION_TAP);
            PendingIntent pi = PendingIntent.getBroadcast(
                    context,
                    2022,
                    tapIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            views.setOnClickPendingIntent(R.id.widget_root, pi);
        } else {
            views.setOnClickPendingIntent(
                    R.id.widget_root,
                    WidgetTheme.buildOpenTabPendingIntent(context, "daily", 2023)
            );
        }

        mgr.updateAppWidget(id, views);
    }

    public static void updateAllWidgets(Context context) {
        if (context == null) return;
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        if (mgr == null) return;
        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, WordDeckWidget.class));
        if (ids != null && ids.length > 0) {
            for (int id : ids) {
                render(context, mgr, id);
            }
        }
    }
}
