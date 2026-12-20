package com.vocabeln.app;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Unified Liquid Glass & Material You theme engine shared by all 4 widgets
 * (1x1 Streak, 2x2 Word Deck, 4x2 Scroll List, 4x3 Large Dashboard).
 *
 * Enforces all 5 conflict-check invariants:
 * 1. Never applies setColorFilter in Material You (dynamicWallpaper) mode.
 * 2. Controls background opacity solely via setImageAlpha (no XML android:alpha).
 * 3. Uses a single uniform highlight overlay (bg_glass_dynamic has no stroke).
 * 4. Dynamically switches text & fade colors between Light/Dark system neutral tokens.
 * 5. Guards fade_top/fade_bottom tinting with explicit hasFades flag.
 */
public final class WidgetTheme {
    public static final String PREFS_NAME = "index_widgets";
    public static final String KEY_PAYLOAD = "payload";
    public static final String KEY_DECK_IDX = "idx";
    public static final String KEY_LAST_TAP_MS = "last_tap_ms";

    public static final int DEFAULT_ALPHA = 214; // ~84%

    private WidgetTheme() {
    }

    public static final class ThemeColors {
        public final int bgColor;
        public final int textColor;
        public final int mutedColor;
        public final int alpha;
        public final boolean isNight;
        public final boolean useDynamic;
        public final boolean isLightSurface;

        public ThemeColors(int bgColor, int textColor, int mutedColor, int alpha, boolean isNight, boolean useDynamic) {
            this.bgColor = bgColor;
            this.textColor = textColor;
            this.mutedColor = mutedColor;
            this.alpha = alpha;
            this.isNight = isNight;
            this.useDynamic = useDynamic;
            this.isLightSurface = isColorLight(bgColor);
        }
    }

    public static boolean isColorLight(int color) {
        double luminance = (0.299 * Color.red(color)) + (0.587 * Color.green(color)) + (0.114 * Color.blue(color));
        return luminance >= 145.0;
    }

    public static ThemeColors resolveColors(Context context, JSONObject themeJson) {
        boolean dynamicWallpaper = themeJson != null && themeJson.optBoolean("dynamicWallpaper", false);
        int rawAlpha = themeJson != null ? themeJson.optInt("alpha", DEFAULT_ALPHA) : DEFAULT_ALPHA;
        int alpha = Math.max(0, Math.min(255, rawAlpha));

        boolean useDynamic = dynamicWallpaper && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S;
        boolean isNight = (context.getResources().getConfiguration().uiMode
                & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;

        int bgColor;
        int textColor;
        int mutedColor;

        if (useDynamic && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            bgColor = context.getColor(isNight
                    ? android.R.color.system_neutral1_900
                    : android.R.color.system_neutral1_50);
            textColor = context.getColor(isNight
                    ? android.R.color.system_neutral1_50
                    : android.R.color.system_neutral1_900);
            mutedColor = context.getColor(isNight
                    ? android.R.color.system_neutral1_300
                    : android.R.color.system_neutral1_600);
        } else {
            bgColor = parseHexColor(themeJson != null ? themeJson.optString("bgHex", "#141820") : "#141820",
                    Color.parseColor("#141820"));
            textColor = parseHexColor(themeJson != null ? themeJson.optString("textHex", "#F5F2EB") : "#F5F2EB",
                    Color.parseColor("#F5F2EB"));
            mutedColor = parseHexColor(themeJson != null ? themeJson.optString("mutedHex", "#A6AFBE") : "#A6AFBE",
                    Color.parseColor("#A6AFBE"));

            // Safeguard: always ensure crisp black text on light/white widgets and light text on dark widgets
            boolean lightBg = isColorLight(bgColor);
            if (lightBg && isColorLight(textColor)) {
                textColor = Color.parseColor("#111114");
                mutedColor = Color.parseColor("#4A4E58");
            } else if (!lightBg && !isColorLight(textColor)) {
                textColor = Color.parseColor("#F5F2EB");
                mutedColor = Color.parseColor("#B2BAC8");
            }
        }

        return new ThemeColors(bgColor, textColor, mutedColor, alpha, isNight, useDynamic);
    }

    public static ThemeColors apply(Context context, RemoteViews views, JSONObject themeJson, boolean hasFades) {
        ThemeColors colors = resolveColors(context, themeJson);

        // Fix #1: NEVER call setColorFilter when Material You dynamic drawable is active
        if (colors.useDynamic) {
            views.setImageViewResource(R.id.widget_bg_fill, R.drawable.bg_glass_dynamic);
        } else {
            views.setImageViewResource(R.id.widget_bg_fill, R.drawable.bg_glass_base);
            views.setInt(R.id.widget_bg_fill, "setColorFilter", colors.bgColor);
        }

        // Light surfaces get a subtle dark edge instead of a white border
        views.setImageViewResource(
                R.id.widget_bg_highlight,
                colors.isLightSurface ? R.drawable.bg_glass_highlight_light : R.drawable.bg_glass_highlight
        );

        // Fix #2: Single alpha source (no XML android:alpha on widget_bg_fill)
        views.setInt(R.id.widget_bg_fill, "setImageAlpha", colors.alpha);

        // Fix #5: Only tint scroll fades on widgets that actually have fade_top/fade_bottom (4x2 & 4x3)
        if (hasFades) {
            views.setInt(R.id.fade_top, "setColorFilter", colors.bgColor);
            views.setInt(R.id.fade_bottom, "setColorFilter", colors.bgColor);
        }

        return colors;
    }

    public static int parseHexColor(String hex, int fallback) {
        if (hex == null || hex.trim().isEmpty()) {
            return fallback;
        }
        try {
            return Color.parseColor(hex.trim());
        } catch (IllegalArgumentException ignored) {
            return fallback;
        }
    }

    public static void savePayload(Context context, String payloadJson) {
        if (context == null || payloadJson == null || payloadJson.trim().isEmpty()) {
            return;
        }
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY_PAYLOAD, payloadJson).apply();
    }

    public static JSONObject loadPayload(Context context) {
        if (context != null) {
            try {
                SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                String raw = prefs.getString(KEY_PAYLOAD, null);
                if (raw != null && !raw.trim().isEmpty()) {
                    return new JSONObject(raw);
                }
            } catch (Exception ignored) {
            }
        }
        return buildFallbackPayloadFromLegacyPrefs(context);
    }

    private static JSONObject buildFallbackPayloadFromLegacyPrefs(Context context) {
        JSONObject root = new JSONObject();
        try {
            SharedPreferences legacy = context != null
                    ? context.getSharedPreferences(VocabelnWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE)
                    : null;

            int streak = legacy != null ? Math.max(0, legacy.getInt(StreakWidgetProvider.KEY_STREAK_COUNT, 0)) : 0;
            boolean secured = legacy != null && legacy.getBoolean(StreakWidgetProvider.KEY_STREAK_SECURED, false);
            String securedDate = legacy != null ? legacy.getString(StreakWidgetProvider.KEY_STREAK_SECURED_DATE, "") : "";
            int opacityPct = legacy != null ? legacy.getInt(VocabelnWidgetProvider.KEY_LARGE_OPACITY, 84) : 84;
            int alpha = Math.max(0, Math.min(255, Math.round((opacityPct / 100.0f) * 255.0f)));

            JSONObject stats = new JSONObject();
            stats.put("streak", streak);
            stats.put("today", 0);
            stats.put("goal", 20);
            stats.put("securedToday", secured);
            stats.put("securedDate", securedDate != null ? securedDate : "");
            root.put("stats", stats);

            JSONObject theme = new JSONObject();
            theme.put("dynamicWallpaper", false);
            theme.put("bgHex", "#141820");
            theme.put("alpha", alpha);
            theme.put("textHex", "#F5F2EB");
            theme.put("mutedHex", "#A6AFBE");
            root.put("theme", theme);

            JSONArray deck = new JSONArray();
            JSONArray leeches = new JSONArray();
            if (legacy != null) {
                String wordsJson = legacy.getString(VocabelnWidgetProvider.KEY_WORDS_JSON, "[]");
                try {
                    JSONArray legacyArr = new JSONArray(wordsJson);
                    for (int i = 0; i < legacyArr.length() && i < 15; i++) {
                        JSONObject row = legacyArr.optJSONObject(i);
                        if (row == null) continue;
                        String w = row.optString("word", "").trim();
                        String t = row.optString("translation", "").trim();
                        if (w.isEmpty()) continue;
                        JSONObject mapped = new JSONObject();
                        mapped.put("w", w);
                        mapped.put("t", t);
                        mapped.put("l", row.optString("level", "EN"));
                        mapped.put("lapses", 0);
                        leeches.put(mapped);
                        if (deck.length() < 13) {
                            deck.put(mapped);
                        }
                    }
                } catch (Exception ignored) {
                }
            }
            root.put("leeches", leeches);
            root.put("newWords", new JSONArray());
            root.put("deck2x2", deck);
        } catch (Exception ignored) {
        }
        return root;
    }

    public static PendingIntent buildOpenTabPendingIntent(Context context, String tab, int requestCode) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction("com.vocabeln.app.OPEN_TAB_" + tab);
        intent.putExtra(VocabelnWidgetProvider.EXTRA_OPEN_TAB, tab);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(
                context,
                requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    public static PendingIntent buildRowTemplatePendingIntent(Context context, int requestCode) {
        Intent templateIntent = new Intent(context, MainActivity.class);
        templateIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT
                | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);
        return PendingIntent.getActivity(context, requestCode, templateIntent, flags);
    }

    public static void updateAllWidgets(Context context) {
        if (context == null) return;
        StreakWidgetProvider.updateAllWidgets(context);
        WordDeckWidget.updateAllWidgets(context);
        VocabelnWidgetProvider.updateAllWidgets(context);
        VocabelnLargeWidgetProvider.updateAllWidgets(context);
    }
}
