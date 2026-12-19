# Index OS Widgets: Liquid Glass, 2×2-Doppeltipp & Material You (Gesamtkonzept)

---

## 1. Konflikt-Check: Was sich zwischen beiden Teilen beißt (und wie wir es lösen)

Beim Zusammenführen der manuellen **Liquid-Glass-Logik** mit **Material You (`bg_glass_dynamic.xml`)** gibt es **5 konkrete Reibungspunkte**, die sonst im Alltag zu Darstellungsfehlern führen würden:

1. **`setColorFilter` übermalt die Wallpaper-Farbe:**
   * *Konflikt:* `WidgetTheme.kt` ruft pauschal `setColorFilter(bgColor)` auf `widget_bg_fill` auf. Wenn `bg_glass_dynamic` aktiv ist, würde das die automatisch ausgelesene Android-Wallpaper-Farbe komplett mit der manuellen `bgHex`-Farbe überpinseln.
   * *Lösung:* Neues Flag `dynamicWallpaper: Boolean` im Payload. Ist es `true` (und Android $\ge 12$), wird `bg_glass_dynamic` geladen und **kein** `setColorFilter` gesetzt.
2. **Doppelte Transparenz (Alpha × Alpha):**
   * *Konflikt:* Im zweiten Teil war `android:alpha="0.84"` direkt im XML vorgesehen, während `WidgetTheme.kt` zusätzlich `setImageAlpha(alpha)` (z. B. `204` $\approx 80\ \%$) setzt. Android multipliziert beides ($0{,}84 \times 0{,}80 \approx 0{,}67$) – das Widget wird viel zu durchsichtig.
   * *Lösung:* Kein festes `android:alpha` auf dem Hintergrund-`ImageView` im XML; die Deckkraft wird **ausschließlich** über `setImageAlpha(alpha)` in `WidgetTheme.kt` gesteuert.
3. **Doppelter Glas-Rahmen (Lichtkante):**
   * *Konflikt:* `widget_word_2x2.xml` hat bereits ein eigenes `ImageView` für `@drawable/bg_glass_highlight`. Gleichzeitig enthielt `bg_glass_dynamic.xml` einen eigenen `<stroke android:color="#4DFFFFFF" />`. Im Wallpaper-Modus lägen zwei Rahmen übereinander.
   * *Lösung:* Den `<stroke>` aus `bg_glass_dynamic.xml` entfernen – die Lichtkante kommt einheitlich für alle Modi aus `@drawable/bg_glass_highlight`.
4. **Unlesbarer Text & falsche Scroll-Fades im Dark Mode:**
   * *Konflikt:* `bg_glass_dynamic.xml` wechselt abends automatisch auf dunkles Schiefer-Glas (`system_neutral1_900`). Wenn `WidgetTheme.kt` dann aber weiterhin den manuellen dunklen Text (`#1A1917`) aus den App-Einstellungen setzt, steht **dunkler Text auf dunklem Glas** – und `fade_top` / `fade_bottom` in 4×2 & 4×3 hätten die falsche Farbe.
   * *Lösung:* Im `dynamicWallpaper`-Modus liest `WidgetTheme.kt` die passenden Systemfarben (`system_neutral1_900` / `system_neutral1_50` je nach Night-Mode) direkt für Text, Muted-Text und die Scroll-Fades aus.
5. **Fehlende `fade_top`/`fade_bottom`-IDs im 1×1 und 2×2:**
   * *Konflikt:* `WidgetTheme.apply()` färbt `R.id.fade_top` und `R.id.fade_bottom` immer mit ein, obwohl es sie nur im 4×2 und 4×3 gibt.
   * *Lösung:* Optionaler Parameter `hasFades: Boolean = false` in `WidgetTheme.apply(...)`.

---

## 2. Bereinigte Gesamtimplementierung (Konfliktfrei)

### 2.1 Liquid-Glass- & Wallpaper-Einstellungen durchreichen (`widget-bridge.js`)

```javascript
// widget-bridge.js
export function buildWidgetPayload(cards, stats, glassSettings) {
  const now = Date.now();

  const rankedLeeches = cards
    .filter(c => c.lapses > 0 || c.difficulty >= 7)
    .map(c => ({
      id: c.id,
      word: c.front,
      translation: c.back,
      lang: c.lang,
      lapses: c.lapses,
      score: (c.lapses * 3) + (c.difficulty * 1.5) + (c.due <= now ? 5 : 0)
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 15);

  const newWords = cards
    .filter(c => c.reps === 0)
    .slice(0, 10)
    .map(c => ({
      id: c.id,
      word: c.front,
      translation: c.back,
      lang: c.lang,
      lapses: 0
    }));

  return {
    updatedAt: now,
    streak: stats.streak,
    doneToday: stats.doneToday,
    goalToday: stats.goalToday || 20,
    secured: stats.doneToday >= 1,
    leeches: rankedLeeches,
    deck2x2: [...rankedLeeches.slice(0, 8), ...newWords.slice(0, 5)],
    // Direkt aus deinen bestehenden Einstellungen übernommen
    theme: {
      dynamicWallpaper: Boolean(glassSettings.dynamicWallpaper),
      bgHex: glassSettings.bgHex || "#F6F4EE",
      alpha: Math.round((glassSettings.opacity ?? 0.84) * 255), // 0–255
      textHex: glassSettings.textHex || "#1A1917",
      mutedHex: glassSettings.mutedHex || "#6B6760"
    }
  };
}
```

---

### 2.2 Dynamisches Liquid Glass + Material You für alle 4 Widgets (`WidgetTheme.kt`)

```kotlin
import android.content.Context
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.widget.RemoteViews
import androidx.core.content.ContextCompat
import org.json.JSONObject

object WidgetTheme {
    fun apply(
        context: Context,
        views: RemoteViews,
        payload: JSONObject,
        textIds: IntArray,
        mutedIds: IntArray,
        hasFades: Boolean = false
    ) {
        val theme = payload.optJSONObject("theme") ?: JSONObject()
        val alpha = theme.optInt("alpha", 214).coerceIn(0, 255) // ~84% Standard
        val useDynamic = theme.optBoolean("dynamicWallpaper", false) &&
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.S

        val bgColor: Int
        val textColor: Int
        val mutedColor: Int

        if (useDynamic) {
            val isNight = (context.resources.configuration.uiMode and
                Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

            views.setImageViewResource(R.id.widget_bg_fill, R.drawable.bg_glass_dynamic)
            // Kein setColorFilter, damit Material You nicht übermalt wird!
            views.setInt(R.id.widget_bg_fill, "setImageAlpha", alpha)

            bgColor = ContextCompat.getColor(
                context,
                if (isNight) android.R.color.system_neutral1_900 else android.R.color.system_neutral1_50
            )
            textColor = ContextCompat.getColor(
                context,
                if (isNight) android.R.color.system_neutral1_50 else android.R.color.system_neutral1_900
            )
            mutedColor = ContextCompat.getColor(
                context,
                if (isNight) android.R.color.system_neutral1_300 else android.R.color.system_neutral1_600
            )
        } else {
            bgColor = Color.parseColor(theme.optString("bgHex", "#F6F4EE"))
            textColor = Color.parseColor(theme.optString("textHex", "#1A1917"))
            mutedColor = Color.parseColor(theme.optString("mutedHex", "#6B6760"))

            views.setImageViewResource(R.id.widget_bg_fill, R.drawable.bg_glass_base)
            views.setInt(R.id.widget_bg_fill, "setColorFilter", bgColor)
            views.setInt(R.id.widget_bg_fill, "setImageAlpha", alpha)
        }

        if (hasFades) {
            views.setInt(R.id.fade_top, "setColorFilter", bgColor)
            views.setInt(R.id.fade_bottom, "setColorFilter", bgColor)
        }

        textIds.forEach { views.setTextColor(it, textColor) }
        mutedIds.forEach { views.setTextColor(it, mutedColor) }
    }
}
```

---

### 2.3 2×2-Widget: Einzeltipp weiter (+1), Doppeltipp zurück (-2) (`WordDeckWidget.kt`)

```kotlin
class WordDeckWidget : AppWidgetProvider() {
    companion object {
        const val ACTION_TAP = "indexos.widget.WORD_TAP"
        const val DOUBLE_TAP_MS = 450L
    }

    override fun onUpdate(context: Context, mgr: AppWidgetManager, ids: IntArray) {
        ids.forEach { render(context, mgr, it) }
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action != ACTION_TAP) return

        val prefs = context.getSharedPreferences("index_widgets", Context.MODE_PRIVATE)
        val payload = JSONObject(prefs.getString("payload", "{}") ?: "{}")
        val deck = payload.optJSONArray("deck2x2") ?: return
        val size = deck.length()
        if (size == 0) return

        val now = System.currentTimeMillis()
        val lastTap = prefs.getLong("last_tap_ms", 0L)
        var idx = prefs.getInt("card_idx", 0)

        if (now - lastTap in 1..DOUBLE_TAP_MS) {
            // Doppeltipp: vorherigen +1-Schritt rückgängig machen und eins zurück
            idx = ((idx - 2) % size + size) % size
            prefs.edit().putLong("last_tap_ms", 0L).putInt("card_idx", idx).apply()
        } else {
            // Einzeltipp: sofort nächste Karte (kein spürbares Delay)
            idx = (idx + 1) % size
            prefs.edit().putLong("last_tap_ms", now).putInt("card_idx", idx).apply()
        }

        val mgr = AppWidgetManager.getInstance(context)
        val ids = mgr.getAppWidgetIds(ComponentName(context, WordDeckWidget::class.java))
        ids.forEach { render(context, mgr, it) }
    }

    private fun render(context: Context, mgr: AppWidgetManager, id: Int) {
        val prefs = context.getSharedPreferences("index_widgets", Context.MODE_PRIVATE)
        val payload = JSONObject(prefs.getString("payload", "{}") ?: "{}")
        val deck = payload.optJSONArray("deck2x2")
        val views = RemoteViews(context.packageName, R.layout.widget_word_2x2)

        if (deck != null && deck.length() > 0) {
            val idx = prefs.getInt("card_idx", 0).coerceIn(0, deck.length() - 1)
            val card = deck.getJSONObject(idx)
            views.setTextViewText(R.id.tv_meta, "${card.optString("lang")} · ${idx + 1}/${deck.length()}")
            views.setTextViewText(R.id.tv_word, card.optString("word"))
            views.setTextViewText(R.id.tv_translation, card.optString("translation"))
        }

        WidgetTheme.apply(
            context = context,
            views = views,
            payload = payload,
            textIds = intArrayOf(R.id.tv_word, R.id.tv_translation),
            mutedIds = intArrayOf(R.id.tv_meta),
            hasFades = false
        )

        val tapIntent = Intent(context, WordDeckWidget::class.java).apply { action = ACTION_TAP }
        val pending = PendingIntent.getBroadcast(
            context, id, tapIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        views.setOnClickPendingIntent(R.id.widget_root, pending)
        mgr.updateAppWidget(id, views)
    }
}
```

---

### 2.4 XML-Layouts & Material-You-Drawables

#### `res/layout/widget_word_2x2.xml` (mit Newsreader Regular & Italic)
*Hinweis: `newsreader_regular.ttf` und `newsreader_italic.ttf` liegen in `res/font/`.*

```xml
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/widget_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent">

    <!-- Basis-Fläche (entweder bg_glass_base + ColorFilter ODER bg_glass_dynamic) -->
    <ImageView
        android:id="@+id/widget_bg_fill"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:src="@drawable/bg_glass_base"
        android:scaleType="fitXY" />

    <!-- Einheitliche feine Lichtkante oben für alle Modi -->
    <ImageView
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:src="@drawable/bg_glass_highlight"
        android:scaleType="fitXY" />

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:orientation="vertical"
        android:padding="16dp"
        android:gravity="center_vertical">

        <TextView
            android:id="@+id/tv_meta"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:fontFamily="monospace"
            android:textSize="10sp"
            android:letterSpacing="0.08"
            android:layout_marginBottom="10dp" />

        <TextView
            android:id="@+id/tv_word"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:fontFamily="@font/newsreader_regular"
            android:textSize="22sp"
            android:maxLines="2"
            android:ellipsize="end" />

        <TextView
            android:id="@+id/tv_translation"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:fontFamily="@font/newsreader_italic"
            android:textSize="15sp"
            android:alpha="0.82"
            android:layout_marginTop="4dp"
            android:maxLines="2"
            android:ellipsize="end" />
    </LinearLayout>
</FrameLayout>
```

#### `res/drawable-v31/bg_glass_dynamic.xml` (Hell-Modus, Android 12+)
*Ohne eigenen `<stroke>`, damit sich nichts mit `bg_glass_highlight` doppelt.*

```xml
<shape xmlns:android="http://schemas.android.com/apk/res/android"
    android:shape="rectangle">
    <solid android:color="@android:color/system_neutral1_50" />
    <corners android:radius="20dp" />
</shape>
```

#### `res/drawable-night-v31/bg_glass_dynamic.xml` (Dark-Modus, Android 12+)

```xml
<shape xmlns:android="http://schemas.android.com/apk/res/android"
    android:shape="rectangle">
    <solid android:color="@android:color/system_neutral1_900" />
    <corners android:radius="20dp" />
</shape>
```

#### `res/drawable/bg_glass_dynamic.xml` (Fallback für Android < 12)
*Wichtig, damit der Android-Build auch bei `minSdk < 31` nicht abbricht.*

```xml
<shape xmlns:android="http://schemas.android.com/apk/res/android"
    android:shape="rectangle">
    <solid android:color="#F6F4EE" />
    <corners android:radius="20dp" />
</shape>
```