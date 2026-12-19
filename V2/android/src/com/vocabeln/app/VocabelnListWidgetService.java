package com.vocabeln.app;

import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * Shared RemoteViewsService powering the scrollable ListView inside both
 * the 4x2 (VocabelnWidgetProvider) and 4x3 (VocabelnLargeWidgetProvider) widgets.
 */
public class VocabelnListWidgetService extends RemoteViewsService {

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new VocabelnListFactory(getApplicationContext());
    }

    private static final class WordRow {
        final String badge;
        final String word;
        final String translation;

        WordRow(String badge, String word, String translation) {
            this.badge = badge;
            this.word = word;
            this.translation = translation;
        }
    }

    private static final class VocabelnListFactory implements RemoteViewsFactory {
        private final Context context;
        private final List<WordRow> items = new ArrayList<>();
        private int textColor = 0xFFF5F2EB;
        private int mutedColor = 0xFFA6AFBE;

        VocabelnListFactory(Context context) {
            this.context = context;
        }

        @Override
        public void onCreate() {
            reload();
        }

        @Override
        public void onDataSetChanged() {
            reload();
        }

        private void reload() {
            items.clear();
            JSONObject payload = WidgetTheme.loadPayload(context);
            JSONObject theme = payload != null ? payload.optJSONObject("theme") : null;
            WidgetTheme.ThemeColors colors = WidgetTheme.resolveColors(context, theme);
            textColor = colors.textColor;
            mutedColor = colors.mutedColor;

            if (payload == null) return;

            JSONArray leeches = payload.optJSONArray("leeches");
            if (leeches != null) {
                for (int i = 0; i < leeches.length(); i++) {
                    JSONObject obj = leeches.optJSONObject(i);
                    if (obj == null) continue;
                    String w = obj.optString("w", "").trim();
                    if (w.isEmpty()) continue;
                    String t = obj.optString("t", "").trim();
                    int lapses = obj.optInt("lapses", 0);
                    String lang = obj.optString("l", "EN").trim();
                    String badge = lapses > 0 ? (lapses + "\u00D7") : (lang.isEmpty() ? "EN" : lang);
                    items.add(new WordRow(badge, w, t));
                }
            }

            JSONArray newWords = payload.optJSONArray("newWords");
            if (newWords != null) {
                for (int i = 0; i < newWords.length(); i++) {
                    JSONObject obj = newWords.optJSONObject(i);
                    if (obj == null) continue;
                    String w = obj.optString("w", "").trim();
                    if (w.isEmpty()) continue;
                    String t = obj.optString("t", "").trim();
                    items.add(new WordRow("NEU", w, t));
                }
            }

            if (items.isEmpty()) {
                JSONArray deck = payload.optJSONArray("deck2x2");
                if (deck != null) {
                    for (int i = 0; i < deck.length(); i++) {
                        JSONObject obj = deck.optJSONObject(i);
                        if (obj == null) continue;
                        String w = obj.optString("w", "").trim();
                        if (w.isEmpty()) continue;
                        String t = obj.optString("t", "").trim();
                        String lang = obj.optString("l", "EN").trim();
                        items.add(new WordRow(lang.isEmpty() ? "EN" : lang, w, t));
                    }
                }
            }
        }

        @Override
        public void onDestroy() {
            items.clear();
        }

        @Override
        public int getCount() {
            return items.size();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            if (position < 0 || position >= items.size()) {
                return null;
            }
            WordRow row = items.get(position);
            RemoteViews rv = new RemoteViews(context.getPackageName(), R.layout.widget_list_row);
            rv.setTextViewText(R.id.row_badge, row.badge);
            rv.setTextViewText(R.id.row_word, row.word);
            rv.setTextViewText(R.id.row_translation, row.translation);
            rv.setTextColor(R.id.row_badge, mutedColor);
            rv.setTextColor(R.id.row_word, textColor);
            rv.setTextColor(R.id.row_translation, mutedColor);

            Intent fillIn = new Intent();
            fillIn.putExtra(VocabelnWidgetProvider.EXTRA_OPEN_TAB, "daily");
            rv.setOnClickFillInIntent(R.id.widget_row_root, fillIn);
            return rv;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            return position;
        }

        @Override
        public boolean hasStableIds() {
            return true;
        }
    }
}
