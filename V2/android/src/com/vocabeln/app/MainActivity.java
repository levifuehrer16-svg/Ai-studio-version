package com.vocabeln.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ComponentName;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.AssetManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Rect;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.text.InputType;
import android.util.Base64;
import android.util.Log;
import android.view.HapticFeedbackConstants;
import android.view.PixelCopy;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URI;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

public class MainActivity extends Activity {
    private static final int PREFERRED_PORT = 18509;
    private static final int REQ_RECORD_AUDIO = 1001;
    private static final int REQ_PICK_BACKUP = 1002;
    private static final int REQ_FILE_CHOOSER = 1003;
    private static final String BACKUP_FILENAME = "Vocabeln_Lernstand.json";

    private static final String[] ICON_ALIASES = new String[]{
            "com.vocabeln.app.MainActivityDefault",
            "com.vocabeln.app.MainActivityGlass",
            "com.vocabeln.app.MainActivityRed",
            "com.vocabeln.app.MainActivityLight",
            "com.vocabeln.app.MainActivityDark",
            "com.vocabeln.app.MainActivityBlue"
    };

    private WebView webView;
    private LocalAssetServer localServer;
    private QuickShareManager quickShareManager;
    private AndroidIconBridge iconBridge;
    private TextToSpeech textToSpeech;
    private volatile boolean ttsReady = false;
    private volatile boolean awaitingSystemPicker = false;
    private volatile boolean webViewPageFinished = false;
    private volatile String pendingIncomingBackupJson = null;
    private PermissionRequest pendingWebPermissionRequest = null;
    private ValueCallback<Uri[]> pendingFileChooserCallback = null;

    /**
     * WebView-Unterklasse, die native Android- & Samsung-Tastaturfunktionen (inkl. Galaxy AI
     * Schreibassistent, Rechtschreibprüfung, Autokorrektur & Zwischenablage) für alle regulären
     * Textfelder freihält und nur Passwortfelder davon ausnimmt.
     */
    private static class KeyboardFriendlyWebView extends WebView {
        KeyboardFriendlyWebView(Context context) {
            super(context);
        }

        @Override
        public InputConnection onCreateInputConnection(EditorInfo outAttrs) {
            InputConnection ic = super.onCreateInputConnection(outAttrs);
            if (outAttrs != null) {
                int variation = outAttrs.inputType & InputType.TYPE_MASK_VARIATION;
                boolean isPassword =
                        variation == InputType.TYPE_TEXT_VARIATION_PASSWORD
                                || variation == InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD
                                || variation == InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD;
                if (!isPassword && (outAttrs.inputType & InputType.TYPE_MASK_CLASS) == InputType.TYPE_CLASS_TEXT) {
                    outAttrs.inputType &= ~InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS;
                    outAttrs.inputType |= InputType.TYPE_TEXT_FLAG_AUTO_CORRECT;
                    outAttrs.imeOptions &= ~EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING;
                    outAttrs.imeOptions &= ~EditorInfo.IME_FLAG_NO_EXTRACT_UI;
                }
            }
            return ic;
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @SuppressWarnings("deprecation")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Edge-to-edge dark system bars matching Vocabeln V2
        if (getWindow() != null) {
            getWindow().setStatusBarColor(Color.parseColor("#0A0F1E"));
            getWindow().setNavigationBarColor(Color.parseColor("#0A0F1E"));
        }

        // Start native Android TextToSpeech engine (100% offline for DE / EN / FR + Podcast callbacks)
        textToSpeech = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS) {
                ttsReady = true;
                try {
                    textToSpeech.setLanguage(Locale.forLanguageTag("fr-FR"));
                    textToSpeech.setSpeechRate(0.95f);
                    textToSpeech.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override
                        public void onStart(String utteranceId) {
                        }

                        @Override
                        public void onDone(String utteranceId) {
                            notifyJsTtsDone(utteranceId);
                        }

                        @Override
                        public void onError(String utteranceId) {
                            notifyJsTtsDone(utteranceId);
                        }

                        @Override
                        public void onError(String utteranceId, int errorCode) {
                            notifyJsTtsDone(utteranceId);
                        }
                    });
                } catch (Exception ignored) {
                }
            }
        });

        // Start embedded loopback HTTP server serving assets/www/ + native PDF/translate endpoints
        localServer = new LocalAssetServer(getAssets(), getCacheDir(), PREFERRED_PORT);
        int actualPort = localServer.start();

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#0A0F1E"));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                Insets bars = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return insets;
            });
        } else {
            root.setFitsSystemWindows(true);
        }
        webView = new KeyboardFriendlyWebView(this);
        webView.setBackgroundColor(Color.parseColor("#0A0F1E"));
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);
        webView.setLongClickable(true);
        webView.setHapticFeedbackEnabled(true);
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        // Expose native Android bridges to the V2 web app (all bridge classes are public for WebView reflection)
        ensureAtLeastOneLauncherAliasEnabled();
        iconBridge = new AndroidIconBridge();
        webView.addJavascriptInterface(new AndroidTtsBridge(), "AndroidTTS");
        webView.addJavascriptInterface(new AndroidBackupBridge(), "AndroidBackup");
        webView.addJavascriptInterface(new AndroidWidgetBridge(), "AndroidWidget");
        webView.addJavascriptInterface(iconBridge, "AndroidIconBridge");
        webView.addJavascriptInterface(new AndroidScreenBridge(), "AndroidScreen");
        quickShareManager = new QuickShareManager();
        webView.addJavascriptInterface(new AndroidQuickShareBridge(), "AndroidQuickShare");
        webView.addJavascriptInterface(new AndroidBillingBridge(), "AndroidBilling");
        webView.addJavascriptInterface(new AndroidHapticsBridge(), "AndroidHaptics");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String host = uri.getHost();
                if ("127.0.0.1".equals(host) || "localhost".equals(host)) {
                    return false;
                }
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                    startActivity(intent);
                    return true;
                } catch (Exception ignored) {
                    return false;
                }
            }
            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                webViewPageFinished = true;
                final String queued = pendingIncomingBackupJson;
                if (queued != null && !queued.isEmpty()) {
                    pendingIncomingBackupJson = null;
                    new Handler(Looper.getMainLooper()).postDelayed(
                            () -> deliverIncomingBackupJson(queued, true),
                            450
                    );
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> {
                    if (request == null) return;
                    if (pendingWebPermissionRequest != null && pendingWebPermissionRequest != request) {
                        try {
                            pendingWebPermissionRequest.deny();
                        } catch (Exception ignored) {
                        }
                        pendingWebPermissionRequest = null;
                    }
                    boolean wantsAudio = false;
                    String[] requested = request.getResources();
                    if (requested != null) {
                        for (String res : requested) {
                            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                                wantsAudio = true;
                                break;
                            }
                        }
                    }
                    if (wantsAudio && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                            && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                        pendingWebPermissionRequest = request;
                        requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_RECORD_AUDIO);
                    } else {
                        try {
                            request.grant(requested != null ? requested : new String[0]);
                        } catch (Exception ignored) {
                            try {
                                request.deny();
                            } catch (Exception ignored2) {
                            }
                        }
                    }
                });
            }

            @Override
            public void onPermissionRequestCanceled(final PermissionRequest request) {
                runOnUiThread(() -> {
                    if (pendingWebPermissionRequest == request) {
                        pendingWebPermissionRequest = null;
                    }
                });
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> filePathCallback, FileChooserParams fileChooserParams) {
                if (pendingFileChooserCallback != null) {
                    try {
                        pendingFileChooserCallback.onReceiveValue(null);
                    } catch (Exception ignored) {
                    }
                    pendingFileChooserCallback = null;
                }
                pendingFileChooserCallback = filePathCallback;

                try {
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);

                    Set<String> mimeSet = new LinkedHashSet<>();
                    String[] accepts = fileChooserParams != null ? fileChooserParams.getAcceptTypes() : null;
                    if (accepts != null) {
                        for (String raw : accepts) {
                            if (raw == null) continue;
                            for (String token : raw.split(",")) {
                                String t = token.trim().toLowerCase(Locale.ROOT);
                                if (t.isEmpty()) continue;
                                if (t.equals(".pdf")) mimeSet.add("application/pdf");
                                else if (t.equals(".json")) mimeSet.add("application/json");
                                else if (t.equals(".png")) mimeSet.add("image/png");
                                else if (t.equals(".jpg") || t.equals(".jpeg")) mimeSet.add("image/jpeg");
                                else if (t.equals(".webp")) mimeSet.add("image/webp");
                                else if (t.equals(".heic")) mimeSet.add("image/heic");
                                else if (t.equals(".txt") || t.equals(".md") || t.equals(".tex")) mimeSet.add("text/plain");
                                else if (t.contains("/")) mimeSet.add(t);
                            }
                        }
                    }

                    if (mimeSet.size() == 1) {
                        intent.setType(mimeSet.iterator().next());
                    } else if (mimeSet.size() > 1) {
                        intent.setType("*/*");
                        intent.putExtra(Intent.EXTRA_MIME_TYPES, mimeSet.toArray(new String[0]));
                    } else {
                        intent.setType("*/*");
                    }

                    if (fileChooserParams != null && fileChooserParams.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    }

                    awaitingSystemPicker = true;
                    startActivityForResult(Intent.createChooser(intent, "PDF, Foto oder Datei wählen"), REQ_FILE_CHOOSER);
                    return true;
                } catch (Exception e) {
                    awaitingSystemPicker = false;
                    if (pendingFileChooserCallback != null) {
                        try {
                            pendingFileChooserCallback.onReceiveValue(null);
                        } catch (Exception ignored) {
                        }
                        pendingFileChooserCallback = null;
                    }
                    return false;
                }
            }
        });

        handleIncomingBackupIntent(getIntent());

        if (actualPort > 0) {
            String initialTab = extractRequestedTab(getIntent());
            String query = (initialTab != null && !initialTab.isEmpty()) ? ("?tab=" + initialTab) : "";
            webView.loadUrl("http://127.0.0.1:" + actualPort + "/index.html" + query);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingBackupIntent(intent);
        String tab = extractRequestedTab(intent);
        if (tab != null && !tab.isEmpty() && webView != null) {
            final String safeTab = tab.replaceAll("[^a-zA-Z0-9_-]", "");
            runOnUiThread(() -> {
                if (webView != null) {
                    webView.evaluateJavascript("window.__openAppTab && window.__openAppTab('" + safeTab + "');", null);
                }
            });
        }
    }

    private String extractRequestedTab(Intent intent) {
        if (intent == null) return null;
        return intent.getStringExtra(VocabelnWidgetProvider.EXTRA_OPEN_TAB);
    }

    @SuppressWarnings("deprecation")
    private void handleIncomingBackupIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_VIEW.equals(action)) return;

        Uri uri = null;
        if (Intent.ACTION_SEND.equals(action)) {
            try {
                uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            } catch (Exception ignored) {
            }
            if (uri == null && intent.getClipData() != null && intent.getClipData().getItemCount() > 0) {
                uri = intent.getClipData().getItemAt(0).getUri();
            }
            if (uri == null) {
                String sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
                if (sharedText != null && isVocabelnBackupJson(sharedText)) {
                    deliverIncomingBackupJson(sharedText, true);
                    return;
                }
            }
        } else if (Intent.ACTION_VIEW.equals(action)) {
            uri = intent.getData();
        }

        if (uri == null) return;
        final Uri targetUri = uri;
        new Thread(() -> {
            String json = readUtf8FromUri(targetUri, 12 * 1024 * 1024);
            if (json != null && isVocabelnBackupJson(json)) {
                deliverIncomingBackupJson(json, true);
            }
        }).start();
    }

    private String readUtf8FromUri(Uri uri, int maxBytes) {
        try (InputStream in = getContentResolver().openInputStream(uri);
             ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            if (in == null) return null;
            byte[] buf = new byte[16384];
            int total = 0;
            int n;
            while ((n = in.read(buf)) != -1) {
                total += n;
                if (total > maxBytes) return null;
                bos.write(buf, 0, n);
            }
            return new String(bos.toByteArray(), StandardCharsets.UTF_8);
        } catch (Exception ignored) {
            return null;
        }
    }

    private boolean isVocabelnBackupJson(String raw) {
        if (raw == null) return false;
        String trimmed = raw.trim();
        if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return false;
        try {
            JSONObject obj = new JSONObject(trimmed);
            return obj.has("progress")
                    || obj.has("dailyLoop")
                    || obj.has("antiShelfHelp")
                    || obj.has("customWords")
                    || obj.has("streak")
                    || obj.has("vocabCalendar")
                    || obj.has("grammarVault")
                    || obj.has("exportedAt");
        } catch (Exception ignored) {
            return false;
        }
    }

    private void deliverIncomingBackupJson(final String json, final boolean fromQuickShareIntent) {
        if (json == null || json.isEmpty()) return;
        if (webView == null || !webViewPageFinished) {
            pendingIncomingBackupJson = json;
            return;
        }
        final String jsArg = JSONObject.quote(json);
        final String modeArg = fromQuickShareIntent ? "'quick_share_intent'" : "'picker'";
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                        "window.__onAndroidBackupPicked && window.__onAndroidBackupPicked(" + jsArg + ", " + modeArg + ");",
                        null
                );
            }
        });
    }

    private void notifyJsTtsDone(final String utteranceId) {
        if (utteranceId == null || webView == null) return;
        final String safeId = utteranceId.replaceAll("[^a-zA-Z0-9_-]", "");
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                        "window.__onAndroidTtsDone && window.__onAndroidTtsDone('" + safeId + "');",
                        null
                );
            }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        awaitingSystemPicker = false;
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE_CHOOSER) {
            ValueCallback<Uri[]> cb = pendingFileChooserCallback;
            pendingFileChooserCallback = null;
            if (cb == null) return;
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    List<Uri> uris = new ArrayList<>();
                    for (int i = 0; i < clip.getItemCount(); i++) {
                        Uri u = clip.getItemAt(i).getUri();
                        if (u != null) uris.add(u);
                    }
                    if (!uris.isEmpty()) results = uris.toArray(new Uri[0]);
                } else if (data.getData() != null) {
                    results = new Uri[]{data.getData()};
                }
            }
            cb.onReceiveValue(results);
            return;
        }
        if (requestCode == REQ_PICK_BACKUP && resultCode == RESULT_OK && data != null && data.getData() != null) {
            Uri uri = data.getData();
            try (InputStream in = getContentResolver().openInputStream(uri);
                 ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                if (in != null) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = in.read(buf)) != -1) bos.write(buf, 0, n);
                    final String json = new String(bos.toByteArray(), StandardCharsets.UTF_8);
                    final String jsArg = JSONObject.quote(json);
                    runOnUiThread(() -> {
                        if (webView != null) {
                            webView.evaluateJavascript(
                                    "window.__onAndroidBackupPicked && window.__onAndroidBackupPicked(" + jsArg + ");",
                                    null
                            );
                        }
                    });
                }
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_RECORD_AUDIO && pendingWebPermissionRequest != null) {
            final PermissionRequest req = pendingWebPermissionRequest;
            pendingWebPermissionRequest = null;
            final boolean granted = grantResults != null && grantResults.length > 0
                    && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            runOnUiThread(() -> {
                if (granted) {
                    try {
                        String[] res = req.getResources();
                        req.grant(res != null ? res : new String[0]);
                    } catch (Exception ignored) {
                        try {
                            req.deny();
                        } catch (Exception ignored2) {
                        }
                    }
                } else {
                    try {
                        req.deny();
                    } catch (Exception ignored) {
                    }
                }
            });
        }
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        awaitingSystemPicker = false;
        if (quickShareManager != null) {
            quickShareManager.onHostResume();
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (quickShareManager != null) {
            quickShareManager.onHostPause();
        }
        if (textToSpeech != null) {
            try {
                textToSpeech.stop();
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (!isChangingConfigurations() && !awaitingSystemPicker && pendingWebPermissionRequest == null) {
            applyPendingLauncherIconVariant();
        }
    }

    @Override
    protected void onDestroy() {
        if (quickShareManager != null) {
            quickShareManager.shutdown();
            quickShareManager = null;
        }
        if (textToSpeech != null) {
            try {
                textToSpeech.stop();
                textToSpeech.shutdown();
            } catch (Exception ignored) {
            }
            textToSpeech = null;
        }
        if (localServer != null) {
            localServer.stop();
            localServer = null;
        }
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    /**
     * Native JavaScript bridge exposed as `window.AndroidTTS` inside the WebView.
     * Picks the highest-quality local/neural voice installed on Android/Samsung for each language
     * and supports custom playback rate + chained Podcast segment callbacks.
     */
    public class AndroidTtsBridge {
        @JavascriptInterface
        public void speak(final String text, final String langTag) {
            speakWithCallback(text, langTag, 0.95f, "vocabeln_" + System.currentTimeMillis());
        }

        @JavascriptInterface
        public void speakWithRate(final String text, final String langTag, final float rate) {
            speakWithCallback(text, langTag, rate, "vocabeln_" + System.currentTimeMillis());
        }

        @JavascriptInterface
        public void speakWithCallback(final String text, final String langTag, final float rate, final String utteranceId) {
            if (!ttsReady || textToSpeech == null || text == null || text.trim().isEmpty()) {
                notifyJsTtsDone(utteranceId);
                return;
            }
            runOnUiThread(() -> {
                try {
                    String safeLang = (langTag == null || langTag.trim().isEmpty()) ? "en-GB" : langTag.trim();
                    Locale locale = Locale.forLanguageTag(safeLang);
                    selectBestVoiceForLocale(locale, safeLang);

                    float safeRate = Math.max(0.65f, Math.min(1.5f, rate > 0 ? rate : 0.95f));
                    textToSpeech.setSpeechRate(safeRate);
                    String uid = (utteranceId == null || utteranceId.isEmpty())
                            ? ("vocabeln_" + System.currentTimeMillis())
                            : utteranceId;
                    textToSpeech.speak(text, TextToSpeech.QUEUE_FLUSH, null, uid);
                } catch (Exception ignored) {
                    notifyJsTtsDone(utteranceId);
                }
            });
        }

        private void selectBestVoiceForLocale(Locale targetLocale, String rawLang) {
            try {
                java.util.Set<android.speech.tts.Voice> voices = textToSpeech.getVoices();
                if (voices != null && !voices.isEmpty()) {
                    String wantLang = targetLocale.getLanguage().toLowerCase(Locale.ROOT);
                    String wantCountry = targetLocale.getCountry().toLowerCase(Locale.ROOT);
                    android.speech.tts.Voice best = null;
                    int bestScore = -1;
                    for (android.speech.tts.Voice v : voices) {
                        if (v == null || v.getLocale() == null) continue;
                        Locale vl = v.getLocale();
                        if (!vl.getLanguage().toLowerCase(Locale.ROOT).equals(wantLang)) continue;
                        int score = v.getQuality();
                        if (!wantCountry.isEmpty() && vl.getCountry().toLowerCase(Locale.ROOT).equals(wantCountry)) {
                            score += 180;
                        }
                        if (!v.isNetworkConnectionRequired()) {
                            score += 120; // Instant offline reliability
                        }
                        String name = v.getName() != null ? v.getName().toLowerCase(Locale.ROOT) : "";
                        if (name.contains("neural") || name.contains("local") || name.contains("x-")) {
                            score += 40;
                        }
                        if (score > bestScore) {
                            bestScore = score;
                            best = v;
                        }
                    }
                    if (best != null) {
                        textToSpeech.setVoice(best);
                        return;
                    }
                }
            } catch (Exception ignored) {
            }

            int avail = textToSpeech.setLanguage(targetLocale);
            if (avail == TextToSpeech.LANG_MISSING_DATA || avail == TextToSpeech.LANG_NOT_SUPPORTED) {
                String langOnly = targetLocale.getLanguage();
                int langAvail = TextToSpeech.LANG_NOT_SUPPORTED;
                if (langOnly != null && !langOnly.isEmpty()) {
                    langAvail = textToSpeech.setLanguage(Locale.forLanguageTag(langOnly));
                }
                if (langAvail == TextToSpeech.LANG_MISSING_DATA || langAvail == TextToSpeech.LANG_NOT_SUPPORTED) {
                    String lower = rawLang.toLowerCase(Locale.ROOT);
                    if (lower.startsWith("fr")) {
                        textToSpeech.setLanguage(Locale.FRENCH);
                    } else if (lower.startsWith("de")) {
                        textToSpeech.setLanguage(Locale.GERMAN);
                    } else {
                        textToSpeech.setLanguage(Locale.UK);
                    }
                }
            }
        }

        @JavascriptInterface
        public void stop() {
            if (textToSpeech == null) return;
            runOnUiThread(() -> {
                try {
                    textToSpeech.stop();
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public boolean isReady() {
            return ttsReady;
        }
    }

    /**
     * Dedicated JavaScript bridge exposed as `window.AndroidIconBridge`
     * (and mirrored on `window.AndroidWidget` for full backwards compatibility).
     */
    public class AndroidIconBridge {
        @JavascriptInterface
        public synchronized boolean setAppIconVariant(int iconVariant) {
            try {
                int clampedVariant = Math.max(1, Math.min(ICON_ALIASES.length, iconVariant));
                boolean needsSwitch = !hasExactSingleActiveAlias(clampedVariant);
                SharedPreferences prefs = getSharedPreferences(VocabelnWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
                return prefs.edit()
                        .putInt(VocabelnWidgetProvider.KEY_ICON_VARIANT, clampedVariant)
                        .putBoolean(VocabelnWidgetProvider.KEY_ICON_CHANGE_PENDING, needsSwitch)
                        .commit();
            } catch (Exception e) {
                Log.w("VocabelnIcon", "setAppIconVariant failed", e);
                return false;
            }
        }

        @JavascriptInterface
        public synchronized boolean setAppIconByAlias(String aliasName) {
            if (aliasName == null) return false;
            String trimmed = aliasName.trim();
            String pkg = getPackageName();
            String normalized = trimmed.startsWith(".") ? (pkg + trimmed) : trimmed;
            for (int i = 0; i < ICON_ALIASES.length; i++) {
                if (ICON_ALIASES[i].equals(normalized) || ICON_ALIASES[i].endsWith("." + trimmed)) {
                    return setAppIconVariant(i + 1);
                }
            }
            return false;
        }

        @JavascriptInterface
        public int getAppIconVariant() {
            try {
                SharedPreferences prefs = getSharedPreferences(VocabelnWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
                int stored = prefs.getInt(VocabelnWidgetProvider.KEY_ICON_VARIANT, getActiveLauncherIconVariant());
                return Math.max(1, Math.min(ICON_ALIASES.length, stored));
            } catch (Exception e) {
                Log.w("VocabelnIcon", "getAppIconVariant failed", e);
                return 1;
            }
        }

        @JavascriptInterface
        public String getActiveLauncherIconStatus() {
            try {
                SharedPreferences prefs = getSharedPreferences(VocabelnWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
                int active = getActiveLauncherIconVariant();
                int selected = Math.max(1, Math.min(ICON_ALIASES.length, prefs.getInt(VocabelnWidgetProvider.KEY_ICON_VARIANT, active)));
                boolean pending = prefs.getBoolean(VocabelnWidgetProvider.KEY_ICON_CHANGE_PENDING, false)
                        || !hasExactSingleActiveAlias(selected);
                JSONObject obj = new JSONObject();
                obj.put("activeVariant", active);
                obj.put("selectedVariant", selected);
                obj.put("pending", pending);
                obj.put("activeAlias", ICON_ALIASES[Math.max(0, Math.min(ICON_ALIASES.length - 1, active - 1))]);
                obj.put("selectedAlias", ICON_ALIASES[Math.max(0, Math.min(ICON_ALIASES.length - 1, selected - 1))]);
                obj.put("totalVariants", ICON_ALIASES.length);
                return obj.toString();
            } catch (Exception e) {
                Log.w("VocabelnIcon", "getActiveLauncherIconStatus failed", e);
                return "{}";
            }
        }

        @JavascriptInterface
        public void applyAppIconNow(int iconVariant) {
            try {
                final int clampedVariant = Math.max(1, Math.min(ICON_ALIASES.length, iconVariant));
                SharedPreferences prefs = getSharedPreferences(VocabelnWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
                prefs.edit()
                        .putInt(VocabelnWidgetProvider.KEY_ICON_VARIANT, clampedVariant)
                        .putBoolean(VocabelnWidgetProvider.KEY_ICON_CHANGE_PENDING, true)
                        .commit();
                runOnUiThread(() -> {
                    boolean moved = moveTaskToBack(true);
                    if (!moved) {
                        try {
                            Intent home = new Intent(Intent.ACTION_MAIN);
                            home.addCategory(Intent.CATEGORY_HOME);
                            home.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(home);
                        } catch (Exception ignored) {
                        }
                    }
                    new Handler(Looper.getMainLooper()).postDelayed(() -> {
                        if (!hasWindowFocus()) {
                            applyPendingLauncherIconVariant();
                        }
                    }, 450);
                });
            } catch (Exception e) {
                Log.w("VocabelnIcon", "applyAppIconNow failed", e);
            }
        }

        @JavascriptInterface
        public synchronized boolean resetAppIcon() {
            return setAppIconVariant(1);
        }
    }

    /**
     * Native JavaScript bridge exposed as `window.AndroidWidget`.
     * Pushes live Daily Loop words and streak to the Samsung One UI Home-Screen Widget.
     */
    public class AndroidWidgetBridge {
        @JavascriptInterface
        public void updateWidgetPayload(String payloadJson) {
            try {
                if (payloadJson != null && !payloadJson.trim().isEmpty()) {
                    WidgetTheme.savePayload(MainActivity.this, payloadJson);
                    WidgetTheme.updateAllWidgets(MainActivity.this);
                }
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public void updateWidget(String word, String translation, String progressText, String wordsJson) {
            try {
                SharedPreferences prefs = getSharedPreferences(VocabelnWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
                prefs.edit()
                        .putString(VocabelnWidgetProvider.KEY_WORD, word != null ? word : "Vocabeln V2")
                        .putString(VocabelnWidgetProvider.KEY_TRANSLATION, translation != null ? translation : "")
                        .putString(VocabelnWidgetProvider.KEY_PROGRESS, progressText != null ? progressText : "Daily Loop")
                        .putString(VocabelnWidgetProvider.KEY_WORDS_JSON, wordsJson != null ? wordsJson : "[]")
                        .putInt(VocabelnWidgetProvider.KEY_WORD_INDEX, 0)
                        .apply();
                WidgetTheme.updateAllWidgets(MainActivity.this);
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public void updateStreakWidget(int streak, boolean securedToday, String securedDate) {
            try {
                SharedPreferences prefs = getSharedPreferences(VocabelnWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
                prefs.edit()
                        .putInt(StreakWidgetProvider.KEY_STREAK_COUNT, Math.max(0, streak))
                        .putBoolean(StreakWidgetProvider.KEY_STREAK_SECURED, securedToday)
                        .putString(StreakWidgetProvider.KEY_STREAK_SECURED_DATE, securedDate != null ? securedDate : "")
                        .apply();
                StreakWidgetProvider.updateAllWidgets(MainActivity.this);
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public void syncStreakState(int streakDays, boolean completedToday, int remainingCards) {
            String today = new java.text.SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new java.util.Date());
            updateStreakWidget(streakDays, completedToday, completedToday ? today : "");
        }

        @JavascriptInterface
        public void updateWidgetAppearance(int widgetOpacity, int whiteAlpha, int blackAlpha, int iconVariant, int iconOpacity) {
            updateWidgetAppearanceSplit(
                    widgetOpacity, whiteAlpha, blackAlpha,
                    widgetOpacity, whiteAlpha, blackAlpha,
                    iconVariant, iconOpacity
            );
        }

        @JavascriptInterface
        public void updateWidgetAppearanceSplit(
                int largeOpacity, int largeWhite, int largeBlack,
                int smallOpacity, int smallWhite, int smallBlack,
                int iconVariant, int iconOpacity
        ) {
            try {
                SharedPreferences prefs = getSharedPreferences(VocabelnWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
                SharedPreferences.Editor ed = prefs.edit()
                        .putInt(VocabelnWidgetProvider.KEY_WIDGET_OPACITY, Math.max(0, Math.min(100, largeOpacity)))
                        .putInt(VocabelnWidgetProvider.KEY_WIDGET_WHITE_ALPHA, Math.max(0, Math.min(100, largeWhite)))
                        .putInt(VocabelnWidgetProvider.KEY_WIDGET_BLACK_ALPHA, Math.max(0, Math.min(100, largeBlack)))
                        .putInt(VocabelnWidgetProvider.KEY_LARGE_OPACITY, Math.max(0, Math.min(100, largeOpacity)))
                        .putInt(VocabelnWidgetProvider.KEY_LARGE_WHITE_ALPHA, Math.max(0, Math.min(100, largeWhite)))
                        .putInt(VocabelnWidgetProvider.KEY_LARGE_BLACK_ALPHA, Math.max(0, Math.min(100, largeBlack)))
                        .putInt(VocabelnWidgetProvider.KEY_SMALL_OPACITY, Math.max(0, Math.min(100, smallOpacity)))
                        .putInt(VocabelnWidgetProvider.KEY_SMALL_WHITE_ALPHA, Math.max(0, Math.min(100, smallWhite)))
                        .putInt(VocabelnWidgetProvider.KEY_SMALL_BLACK_ALPHA, Math.max(0, Math.min(100, smallBlack)))
                        .putInt(VocabelnWidgetProvider.KEY_ICON_OPACITY, Math.max(0, Math.min(100, iconOpacity)));
                ed.apply();
                WidgetTheme.updateAllWidgets(MainActivity.this);
            } catch (Exception e) {
                Log.w("VocabelnIcon", "updateWidgetAppearanceSplit failed", e);
            }
        }

        @JavascriptInterface
        public void setAppIconVariant(int iconVariant) {
            if (iconBridge != null) {
                iconBridge.setAppIconVariant(iconVariant);
            }
        }

        @JavascriptInterface
        public int getAppIconVariant() {
            return iconBridge != null ? iconBridge.getAppIconVariant() : 1;
        }

        @JavascriptInterface
        public String getActiveLauncherIconStatus() {
            return iconBridge != null ? iconBridge.getActiveLauncherIconStatus() : "{}";
        }

        @JavascriptInterface
        public void applyAppIconNow(int iconVariant) {
            if (iconBridge != null) {
                iconBridge.applyAppIconNow(iconVariant);
            }
        }

        @JavascriptInterface
        public boolean resetAppIcon() {
            return iconBridge != null && iconBridge.resetAppIcon();
        }

        @JavascriptInterface
        public void setSmallWidgetFlameSwap(boolean swapped) {
            try {
                SharedPreferences prefs = getSharedPreferences(VocabelnWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
                prefs.edit().putBoolean(VocabelnWidgetProvider.KEY_SMALL_FLAME_SWAP, swapped).apply();
                StreakWidgetProvider.updateAllWidgets(MainActivity.this);
            } catch (Exception ignored) {
            }
        }
    }

    private ComponentName resolveIconAliasComponent(String pkg, int index) {
        String raw = ICON_ALIASES[index];
        String fullName = raw.startsWith(".") ? (pkg + raw) : raw;
        return new ComponentName(pkg, fullName);
    }

    private boolean isAliasEffectivelyEnabled(PackageManager pm, String pkg, int index) {
        int state = pm.getComponentEnabledSetting(resolveIconAliasComponent(pkg, index));
        return state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED
                || (state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT && index == 0);
    }

    private boolean hasExactSingleActiveAlias(int expectedVariant) {
        try {
            PackageManager pm = getPackageManager();
            String pkg = getPackageName();
            int targetIdx = Math.max(0, Math.min(ICON_ALIASES.length - 1, expectedVariant - 1));
            for (int i = 0; i < ICON_ALIASES.length; i++) {
                boolean enabled = isAliasEffectivelyEnabled(pm, pkg, i);
                if (i == targetIdx && !enabled) return false;
                if (i != targetIdx && enabled) return false;
            }
            return true;
        } catch (Exception e) {
            Log.w("VocabelnIcon", "hasExactSingleActiveAlias failed", e);
            return false;
        }
    }

    private void ensureAtLeastOneLauncherAliasEnabled() {
        try {
            PackageManager pm = getPackageManager();
            String pkg = getPackageName();
            for (int i = 0; i < ICON_ALIASES.length; i++) {
                if (isAliasEffectivelyEnabled(pm, pkg, i)) {
                    return;
                }
            }
            SharedPreferences prefs = getSharedPreferences(VocabelnWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            int fallbackVariant = Math.max(1, Math.min(ICON_ALIASES.length, prefs.getInt(VocabelnWidgetProvider.KEY_ICON_VARIANT, 1)));
            applyLauncherIconVariant(fallbackVariant);
        } catch (Exception e) {
            Log.w("VocabelnIcon", "ensureAtLeastOneLauncherAliasEnabled failed", e);
        }
    }

    private int getActiveLauncherIconVariant() {
        try {
            PackageManager pm = getPackageManager();
            String pkg = getPackageName();
            for (int i = 0; i < ICON_ALIASES.length; i++) {
                if (isAliasEffectivelyEnabled(pm, pkg, i)) {
                    return i + 1;
                }
            }
        } catch (Exception e) {
            Log.w("VocabelnIcon", "getActiveLauncherIconVariant failed", e);
        }
        return 1;
    }

    private synchronized void applyPendingLauncherIconVariant() {
        try {
            SharedPreferences prefs = getSharedPreferences(VocabelnWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            int variant = Math.max(1, Math.min(ICON_ALIASES.length, prefs.getInt(VocabelnWidgetProvider.KEY_ICON_VARIANT, 1)));
            boolean pending = prefs.getBoolean(VocabelnWidgetProvider.KEY_ICON_CHANGE_PENDING, false);
            if (!pending && hasExactSingleActiveAlias(variant)) {
                return;
            }
            prefs.edit().putBoolean(VocabelnWidgetProvider.KEY_ICON_CHANGE_PENDING, false).commit();
            applyLauncherIconVariant(variant);
        } catch (Exception e) {
            Log.w("VocabelnIcon", "applyPendingLauncherIconVariant failed", e);
        }
    }

    private synchronized void applyLauncherIconVariant(int variant) {
        try {
            PackageManager pm = getPackageManager();
            String pkg = getPackageName();
            int targetIdx = Math.max(0, Math.min(ICON_ALIASES.length - 1, variant - 1));
            if (hasExactSingleActiveAlias(targetIdx + 1)) {
                return;
            }

            ComponentName targetCn = resolveIconAliasComponent(pkg, targetIdx);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                try {
                    List<PackageManager.ComponentEnabledSetting> batch = new ArrayList<>(ICON_ALIASES.length);
                    batch.add(new PackageManager.ComponentEnabledSetting(
                            targetCn,
                            PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                            PackageManager.DONT_KILL_APP
                    ));
                    for (int i = 0; i < ICON_ALIASES.length; i++) {
                        if (i == targetIdx) continue;
                        batch.add(new PackageManager.ComponentEnabledSetting(
                                resolveIconAliasComponent(pkg, i),
                                PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                                PackageManager.DONT_KILL_APP
                        ));
                    }
                    pm.setComponentEnabledSettings(batch);
                    return;
                } catch (Exception batchEx) {
                    Log.w("VocabelnIcon", "Batch setComponentEnabledSettings fallback", batchEx);
                }
            }

            // Enable target alias FIRST, then explicitly disable all other aliases with DONT_KILL_APP
            pm.setComponentEnabledSetting(
                    targetCn,
                    PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                    PackageManager.DONT_KILL_APP
            );
            for (int i = 0; i < ICON_ALIASES.length; i++) {
                if (i == targetIdx) continue;
                pm.setComponentEnabledSetting(
                        resolveIconAliasComponent(pkg, i),
                        PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                        PackageManager.DONT_KILL_APP
                );
            }
        } catch (Exception e) {
            Log.w("VocabelnIcon", "applyLauncherIconVariant failed", e);
        }
    }

    /**
     * Native JavaScript bridge exposed as `window.AndroidBilling`.
     * Drop-in seam for integrating RevenueCat Android SDK / Google Play Billing later.
     */
    public class AndroidBillingBridge {
        @JavascriptInterface
        public boolean isBillingConfigured() {
            return false;
        }

        @JavascriptInterface
        public String getProviderName() {
            return "none";
        }

        @JavascriptInterface
        public String getEntitlementsJson() {
            return "{}";
        }

        @JavascriptInterface
        public boolean purchaseFeature(String featureId) {
            return false;
        }

        @JavascriptInterface
        public boolean restorePurchases() {
            return false;
        }
    }

    /**
     * Native JavaScript bridge exposed as `window.AndroidScreen`.
     * Captures a compact JPEG screenshot of the current WebView viewport using PixelCopy
     * (hardware-accelerated capture of Glass UI, PDFs, photos) with Canvas fallback.
     */
    public class AndroidScreenBridge {
        @JavascriptInterface
        public String captureViewport() {
            if (webView == null || Looper.myLooper() == Looper.getMainLooper()) {
                return "";
            }
            final String[] result = new String[]{""};
            final CountDownLatch latch = new CountDownLatch(1);
            runOnUiThread(() -> {
                if (webView == null) {
                    latch.countDown();
                    return;
                }
                final int vw = webView.getWidth();
                final int vh = webView.getHeight();
                if (vw <= 0 || vh <= 0) {
                    latch.countDown();
                    return;
                }
                int maxDim = Math.max(vw, vh);
                final float scale = maxDim > 1024 ? (1024.0f / (float) maxDim) : 1.0f;
                final int bw = Math.max(1, Math.round(vw * scale));
                final int bh = Math.max(1, Math.round(vh * scale));
                final Bitmap bmp = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && getWindow() != null) {
                    try {
                        int[] loc = new int[2];
                        webView.getLocationInWindow(loc);
                        android.view.View decor = getWindow().getDecorView();
                        Rect srcRect = new Rect(
                                Math.max(0, loc[0]),
                                Math.max(0, loc[1]),
                                Math.min(decor.getWidth(), loc[0] + vw),
                                Math.min(decor.getHeight(), loc[1] + vh)
                        );
                        if (srcRect.width() > 0 && srcRect.height() > 0) {
                            PixelCopy.request(getWindow(), srcRect, bmp, copyResult -> {
                                try {
                                    if (copyResult == PixelCopy.SUCCESS) {
                                        result[0] = encodeBitmapJpegDataUrl(bmp, 78);
                                    } else {
                                        drawWebViewToBitmap(bmp, scale);
                                        result[0] = encodeBitmapJpegDataUrl(bmp, 78);
                                    }
                                } catch (Exception ignored) {
                                } finally {
                                    bmp.recycle();
                                    latch.countDown();
                                }
                            }, new Handler(Looper.getMainLooper()));
                            return;
                        }
                    } catch (Exception ignored) {
                    }
                }

                try {
                    drawWebViewToBitmap(bmp, scale);
                    result[0] = encodeBitmapJpegDataUrl(bmp, 78);
                } catch (Exception ignored) {
                } finally {
                    bmp.recycle();
                    latch.countDown();
                }
            });

            try {
                latch.await(1600, TimeUnit.MILLISECONDS);
            } catch (InterruptedException ignored) {
            }
            return result[0];
        }

        private void drawWebViewToBitmap(Bitmap bmp, float scale) {
            Canvas canvas = new Canvas(bmp);
            canvas.drawColor(Color.parseColor("#0A0F1E"));
            canvas.scale(scale, scale);
            webView.draw(canvas);
        }
    }

    private static String encodeBitmapJpegDataUrl(Bitmap bmp, int quality) {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        bmp.compress(Bitmap.CompressFormat.JPEG, quality, bos);
        return "data:image/jpeg;base64," + Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP);
    }

    /**
     * Native JavaScript bridge exposed as `window.AndroidBackup`.
     * Writes `Vocabeln_Lernstand.json` into Android's shared Downloads folder (`MediaStore.Downloads`)
     * so a newly installed app can automatically discover & restore the saved learning progress.
     */
    public class AndroidBackupBridge {
        @JavascriptInterface
        public String saveSnapshot(String jsonContent) {
            JSONObject res = new JSONObject();
            try {
                byte[] bytes = jsonContent.getBytes(StandardCharsets.UTF_8);
                String location = "App-Speicher";

                // 1. Save into public Downloads/Vocabeln_Lernstand.json via MediaStore (Android 10+ / API 29+, zero permissions!)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver cr = getContentResolver();
                    Uri collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                    // Remove previous file with exact name owned by app so it updates cleanly in place
                    try {
                        cr.delete(collection, MediaStore.MediaColumns.DISPLAY_NAME + "=?", new String[]{BACKUP_FILENAME});
                    } catch (Exception ignored) {
                    }
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, BACKUP_FILENAME);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, "application/json");
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri itemUri = cr.insert(collection, values);
                    if (itemUri != null) {
                        try (OutputStream out = cr.openOutputStream(itemUri, "wt")) {
                            if (out != null) {
                                out.write(bytes);
                                out.flush();
                                location = "Downloads/" + BACKUP_FILENAME;
                            }
                        }
                    }
                }

                // 2. Also keep an app-external fallback copy
                File extDir = getExternalFilesDir(null);
                if (extDir != null) {
                    File f = new File(extDir, BACKUP_FILENAME);
                    try (FileOutputStream fos = new FileOutputStream(f)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                }

                res.put("ok", true);
                res.put("location", location);
            } catch (Exception e) {
                try {
                    res.put("ok", false);
                    res.put("error", e.getMessage());
                } catch (Exception ignored) {
                }
            }
            return res.toString();
        }

        @JavascriptInterface
        public String shareBackupFile(String jsonContent) {
            JSONObject res = new JSONObject();
            try {
                byte[] bytes = jsonContent.getBytes(StandardCharsets.UTF_8);
                Uri shareUri = null;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver cr = getContentResolver();
                    Uri collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                    try {
                        cr.delete(collection, MediaStore.MediaColumns.DISPLAY_NAME + "=?", new String[]{BACKUP_FILENAME});
                    } catch (Exception ignored) {
                    }
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, BACKUP_FILENAME);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, "application/json");
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri itemUri = cr.insert(collection, values);
                    if (itemUri != null) {
                        try (OutputStream out = cr.openOutputStream(itemUri, "wt")) {
                            if (out != null) {
                                out.write(bytes);
                                out.flush();
                                shareUri = itemUri;
                            }
                        }
                    }
                }

                final Uri finalUri = shareUri;
                runOnUiThread(() -> {
                    try {
                        Intent sendIntent = new Intent(Intent.ACTION_SEND);
                        if (finalUri != null) {
                            sendIntent.setType("application/json");
                            sendIntent.putExtra(Intent.EXTRA_STREAM, finalUri);
                            sendIntent.setClipData(ClipData.newRawUri(BACKUP_FILENAME, finalUri));
                            sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        } else {
                            sendIntent.setType("text/plain");
                            sendIntent.putExtra(Intent.EXTRA_TEXT, jsonContent);
                        }
                        sendIntent.putExtra(Intent.EXTRA_SUBJECT, "Vocabeln Lernstand");
                        Intent chooser = Intent.createChooser(sendIntent, "Quick Share / Lernstand teilen");
                        awaitingSystemPicker = true;
                        startActivity(chooser);
                    } catch (Exception ignored) {
                        awaitingSystemPicker = false;
                    }
                });

                res.put("ok", true);
            } catch (Exception e) {
                try {
                    res.put("ok", false);
                    res.put("error", e.getMessage());
                } catch (Exception ignored) {
                }
            }
            return res.toString();
        }

        @JavascriptInterface
        public String readLatestSnapshot() {
            // 1. Try MediaStore Downloads first (survives uninstall & visible to fresh install!)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver cr = getContentResolver();
                String[] projection = new String[]{MediaStore.MediaColumns._ID, MediaStore.MediaColumns.DATE_MODIFIED};
                String selection = MediaStore.MediaColumns.DISPLAY_NAME + " LIKE ?";
                String[] args = new String[]{"Vocabeln_Lernstand%.json"};
                try (Cursor cursor = cr.query(
                        MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                        projection,
                        selection,
                        args,
                        MediaStore.MediaColumns.DATE_MODIFIED + " DESC"
                )) {
                    if (cursor != null && cursor.moveToFirst()) {
                        long id = cursor.getLong(0);
                        Uri uri = Uri.withAppendedPath(MediaStore.Downloads.EXTERNAL_CONTENT_URI, String.valueOf(id));
                        try (InputStream in = cr.openInputStream(uri);
                             ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                            if (in != null) {
                                byte[] buf = new byte[16384];
                                int n;
                                while ((n = in.read(buf)) != -1) bos.write(buf, 0, n);
                                String text = new String(bos.toByteArray(), StandardCharsets.UTF_8);
                                if (text.trim().startsWith("{")) {
                                    return text;
                                }
                            }
                        }
                    }
                } catch (Exception ignored) {
                }
            }

            // 2. Fallback to app-external directory
            try {
                File extDir = getExternalFilesDir(null);
                if (extDir != null) {
                    File f = new File(extDir, BACKUP_FILENAME);
                    if (f.exists() && f.length() > 2) {
                        try (FileInputStream fis = new FileInputStream(f);
                             ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                            byte[] buf = new byte[16384];
                            int n;
                            while ((n = fis.read(buf)) != -1) bos.write(buf, 0, n);
                            return new String(bos.toByteArray(), StandardCharsets.UTF_8);
                        }
                    }
                }
            } catch (Exception ignored) {
            }
            return "";
        }

        @JavascriptInterface
        public void openBackupPicker() {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                    intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/json", "text/plain", "*/*"});
                    awaitingSystemPicker = true;
                    startActivityForResult(intent, REQ_PICK_BACKUP);
                } catch (Exception ignored) {
                    awaitingSystemPicker = false;
                }
            });
        }
    }

    /**
     * Lightweight loopback HTTP server (127.0.0.1) serving bundled PWA assets from `assets/www/`.
     */
    private static class LocalAssetServer {
        private final AssetManager assets;
        private final File cacheDir;
        private final int preferredPort;
        private ServerSocket serverSocket;
        private ExecutorService pool;
        private volatile boolean running = false;

        LocalAssetServer(AssetManager assets, File cacheDir, int preferredPort) {
            this.assets = assets;
            this.cacheDir = cacheDir;
            this.preferredPort = preferredPort;
        }

        int start() {
            try {
                InetAddress loopback = InetAddress.getByName("127.0.0.1");
                try {
                    serverSocket = new ServerSocket();
                    serverSocket.setReuseAddress(true);
                    serverSocket.bind(new InetSocketAddress(loopback, preferredPort), 50);
                } catch (IOException busy) {
                    serverSocket = new ServerSocket();
                    serverSocket.setReuseAddress(true);
                    serverSocket.bind(new InetSocketAddress(loopback, 0), 50);
                }
                running = true;
                pool = Executors.newCachedThreadPool();
                pool.execute(this::acceptLoop);
                return serverSocket.getLocalPort();
            } catch (IOException e) {
                return -1;
            }
        }

        void stop() {
            running = false;
            if (serverSocket != null) {
                try {
                    serverSocket.close();
                } catch (IOException ignored) {
                }
            }
            if (pool != null) {
                pool.shutdownNow();
            }
        }

        private void acceptLoop() {
            while (running && serverSocket != null && !serverSocket.isClosed()) {
                try {
                    final Socket client = serverSocket.accept();
                    pool.execute(() -> handleClient(client));
                } catch (IOException e) {
                    if (!running) break;
                }
            }
        }

        private static String readAsciiLine(InputStream in) throws IOException {
            ByteArrayOutputStream buf = new ByteArrayOutputStream(128);
            int b;
            boolean any = false;
            while ((b = in.read()) != -1) {
                any = true;
                if (b == '\n') break;
                if (b != '\r') buf.write(b);
            }
            if (!any && b == -1) return null;
            return new String(buf.toByteArray(), StandardCharsets.US_ASCII);
        }

        private void handleClient(Socket socket) {
            try (Socket s = socket) {
                s.setSoTimeout(8000);
                BufferedInputStream rawIn = new BufferedInputStream(s.getInputStream(), 32768);
                String requestLine = readAsciiLine(rawIn);
                if (requestLine == null || requestLine.isEmpty()) return;

                String[] parts = requestLine.split(" ");
                if (parts.length < 2) return;
                String method = parts[0].toUpperCase(Locale.ROOT);
                String rawTarget = parts[1];

                int contentLength = 0;
                String line;
                while ((line = readAsciiLine(rawIn)) != null && !line.isEmpty()) {
                    String lower = line.toLowerCase(Locale.ROOT);
                    if (lower.startsWith("content-length:")) {
                        try {
                            contentLength = Integer.parseInt(line.substring(15).trim());
                        } catch (NumberFormatException ignored) {
                        }
                    }
                }

                int qIdx = rawTarget.indexOf('?');
                String queryString = qIdx >= 0 ? rawTarget.substring(qIdx + 1) : "";
                String cleanPath = qIdx >= 0 ? rawTarget.substring(0, qIdx) : rawTarget;
                cleanPath = URLDecoder.decode(cleanPath, "UTF-8");

                OutputStream out = s.getOutputStream();

                if ("POST".equals(method) && "/api/render-pdf".equals(cleanPath)) {
                    s.setSoTimeout(30000);
                    handleRenderPdf(rawIn, out, queryString, contentLength);
                    return;
                }
                if ("POST".equals(method) && "/api/gemini".equals(cleanPath)) {
                    s.setSoTimeout(30000);
                    handleGeminiProxy(rawIn, out, contentLength);
                    return;
                }
                if ("POST".equals(method) && "/api/google-tts".equals(cleanPath)) {
                    s.setSoTimeout(20000);
                    handleGoogleTtsProxy(rawIn, out, contentLength);
                    return;
                }

                if (contentLength > 0 && contentLength < 1024 * 1024) {
                    byte[] discard = new byte[Math.min(contentLength, 4096)];
                    int remaining = contentLength;
                    while (remaining > 0) {
                        int n = rawIn.read(discard, 0, Math.min(discard.length, remaining));
                        if (n <= 0) break;
                        remaining -= n;
                    }
                }

                if ("GET".equals(method) && "/api/translate".equals(cleanPath)) {
                    s.setSoTimeout(12000);
                    handleTranslateProxy(out, queryString);
                    return;
                }
                if ("POST".equals(method) && "/api/feed/telemetry".equals(cleanPath)) {
                    sendResponse(out, 200, "OK", "application/json; charset=utf-8",
                            "{\"ok\":true,\"offline\":true}".getBytes(StandardCharsets.UTF_8));
                    return;
                }
                if (cleanPath.startsWith("/api/")) {
                    sendResponse(out, 404, "Not Found", "application/json; charset=utf-8",
                            "{\"error\":\"offline_apk_mode\"}".getBytes(StandardCharsets.UTF_8));
                    return;
                }

                if (cleanPath.equals("/") || cleanPath.isEmpty()) {
                    cleanPath = "/index.html";
                }
                if (cleanPath.contains("..")) {
                    sendResponse(out, 403, "Forbidden", "text/plain; charset=utf-8",
                            "Forbidden".getBytes(StandardCharsets.UTF_8));
                    return;
                }

                String relPath = cleanPath.startsWith("/") ? cleanPath.substring(1) : cleanPath;
                byte[] body = readAsset("www/" + relPath);
                if (body == null) {
                    sendResponse(out, 404, "Not Found", "text/plain; charset=utf-8",
                            ("Not found: " + relPath).getBytes(StandardCharsets.UTF_8));
                    return;
                }

                String mime = guessMimeType(relPath);
                if ("HEAD".equals(method)) {
                    sendHeadersOnly(out, 200, "OK", mime, body.length);
                } else {
                    sendResponse(out, 200, "OK", mime, body);
                }
            } catch (Exception ignored) {
            }
        }

        private void handleRenderPdf(InputStream rawIn, OutputStream out, String queryString, int contentLength) throws IOException {
            int maxPages = 12;
            if (queryString != null && !queryString.isEmpty()) {
                for (String pair : queryString.split("&")) {
                    int eq = pair.indexOf('=');
                    if (eq <= 0) continue;
                    String k = URLDecoder.decode(pair.substring(0, eq), "UTF-8");
                    String v = URLDecoder.decode(pair.substring(eq + 1), "UTF-8");
                    if ("maxPages".equals(k)) {
                        try {
                            maxPages = Math.max(1, Math.min(25, Integer.parseInt(v.trim())));
                        } catch (NumberFormatException ignored) {
                        }
                    }
                }
            }

            if (contentLength <= 0 || contentLength > 30 * 1024 * 1024) {
                sendResponse(out, 400, "Bad Request", "application/json; charset=utf-8",
                        "{\"ok\":false,\"error\":\"invalid_pdf_size\"}".getBytes(StandardCharsets.UTF_8));
                return;
            }

            File tmpPdf = null;
            try {
                File dir = (cacheDir != null && cacheDir.exists()) ? cacheDir : null;
                tmpPdf = File.createTempFile("vbr_pdf_", ".pdf", dir);
                try (FileOutputStream fos = new FileOutputStream(tmpPdf)) {
                    byte[] buf = new byte[16384];
                    int remaining = contentLength;
                    while (remaining > 0) {
                        int n = rawIn.read(buf, 0, Math.min(buf.length, remaining));
                        if (n <= 0) break;
                        fos.write(buf, 0, n);
                        remaining -= n;
                    }
                    fos.flush();
                }

                JSONArray pagesJson = new JSONArray();
                int totalPages = 0;
                try (ParcelFileDescriptor pfd = ParcelFileDescriptor.open(tmpPdf, ParcelFileDescriptor.MODE_READ_ONLY);
                     PdfRenderer renderer = new PdfRenderer(pfd)) {
                    totalPages = renderer.getPageCount();
                    int limit = Math.min(totalPages, maxPages);
                    for (int i = 0; i < limit; i++) {
                        PdfRenderer.Page page = renderer.openPage(i);
                        Bitmap bmp = null;
                        try {
                            int pw = Math.max(1, page.getWidth());
                            int ph = Math.max(1, page.getHeight());
                            int maxSide = Math.max(pw, ph);
                            float scale = Math.min(2.2f, 1280.0f / (float) maxSide);
                            int bw = Math.max(1, Math.round(pw * scale));
                            int bh = Math.max(1, Math.round(ph * scale));
                            bmp = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888);
                            bmp.eraseColor(Color.WHITE);
                            page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                            JSONObject pObj = new JSONObject();
                            pObj.put("page", i + 1);
                            pObj.put("imageDataUrl", encodeBitmapJpegDataUrl(bmp, 82));
                            pagesJson.put(pObj);
                        } finally {
                            if (bmp != null) bmp.recycle();
                            page.close();
                        }
                    }
                }

                JSONObject res = new JSONObject();
                res.put("ok", true);
                res.put("numPages", totalPages);
                res.put("pages", pagesJson);
                sendResponse(out, 200, "OK", "application/json; charset=utf-8",
                        res.toString().getBytes(StandardCharsets.UTF_8));
            } catch (Exception e) {
                String msg = e.getMessage() != null ? e.getMessage().replace("\"", "'") : "render_failed";
                sendResponse(out, 500, "Internal Server Error", "application/json; charset=utf-8",
                        ("{\"ok\":false,\"error\":\"" + msg + "\"}").getBytes(StandardCharsets.UTF_8));
            } finally {
                if (tmpPdf != null && tmpPdf.exists()) {
                    tmpPdf.delete();
                }
            }
        }

        private static byte[] readExactBytes(InputStream rawIn, int contentLength) throws IOException {
            ByteArrayOutputStream bos = new ByteArrayOutputStream(Math.min(contentLength, 65536));
            byte[] buf = new byte[16384];
            int remaining = contentLength;
            while (remaining > 0) {
                int n = rawIn.read(buf, 0, Math.min(buf.length, remaining));
                if (n <= 0) break;
                bos.write(buf, 0, n);
                remaining -= n;
            }
            return bos.toByteArray();
        }

        private void handleGeminiProxy(InputStream rawIn, OutputStream out, int contentLength) throws IOException {
            if (contentLength <= 0 || contentLength > 14 * 1024 * 1024) {
                sendResponse(out, 400, "Bad Request", "application/json; charset=utf-8",
                        "{\"error\":{\"message\":\"invalid_payload_size\"}}".getBytes(StandardCharsets.UTF_8));
                return;
            }
            try {
                byte[] rawBytes = readExactBytes(rawIn, contentLength);
                JSONObject reqJson = new JSONObject(new String(rawBytes, StandardCharsets.UTF_8));
                String apiKey = reqJson.optString("apiKey", "").trim();
                String model = reqJson.optString("model", "gemini-2.5-flash").trim();
                String requestedSurface = reqJson.optString("surface", "studio").trim();
                String surface = ("vertex".equals(requestedSurface) && apiKey.startsWith("AQ.")) ? "vertex" : "studio";
                JSONObject bodyObj = reqJson.optJSONObject("body");
                if (apiKey.isEmpty() || bodyObj == null) {
                    sendResponse(out, 400, "Bad Request", "application/json; charset=utf-8",
                            "{\"error\":{\"message\":\"missing_apiKey_or_body\"}}".getBytes(StandardCharsets.UTF_8));
                    return;
                }
                if (!model.matches("[A-Za-z0-9._-]{2,80}")) {
                    sendResponse(out, 400, "Bad Request", "application/json; charset=utf-8",
                            "{\"error\":{\"message\":\"invalid_model\"}}".getBytes(StandardCharsets.UTF_8));
                    return;
                }
                String targetUrl = "vertex".equals(surface)
                        ? "https://aiplatform.googleapis.com/v1/publishers/google/models/" + URLEncoder.encode(model, "UTF-8") + ":generateContent"
                        : "https://generativelanguage.googleapis.com/v1beta/models/" + URLEncoder.encode(model, "UTF-8") + ":generateContent";
                forwardGoogleJsonPost(out, targetUrl, apiKey, bodyObj.toString().getBytes(StandardCharsets.UTF_8), 26000);
            } catch (Exception e) {
                String msg = e.getMessage() != null ? e.getMessage().replace("\"", "'") : "gemini_proxy_error";
                sendResponse(out, 502, "Bad Gateway", "application/json; charset=utf-8",
                        ("{\"error\":{\"message\":\"" + msg + "\"}}").getBytes(StandardCharsets.UTF_8));
            }
        }

        private void handleGoogleTtsProxy(InputStream rawIn, OutputStream out, int contentLength) throws IOException {
            if (contentLength <= 0 || contentLength > 512 * 1024) {
                sendResponse(out, 400, "Bad Request", "application/json; charset=utf-8",
                        "{\"error\":{\"message\":\"invalid_tts_payload\"}}".getBytes(StandardCharsets.UTF_8));
                return;
            }
            try {
                byte[] rawBytes = readExactBytes(rawIn, contentLength);
                JSONObject reqJson = new JSONObject(new String(rawBytes, StandardCharsets.UTF_8));
                String apiKey = reqJson.optString("apiKey", "").trim();
                JSONObject bodyObj = reqJson.optJSONObject("body");
                if (apiKey.isEmpty() || bodyObj == null) {
                    sendResponse(out, 400, "Bad Request", "application/json; charset=utf-8",
                            "{\"error\":{\"message\":\"missing_apiKey_or_body\"}}".getBytes(StandardCharsets.UTF_8));
                    return;
                }
                forwardGoogleJsonPost(out, "https://texttospeech.googleapis.com/v1/text:synthesize", apiKey,
                        bodyObj.toString().getBytes(StandardCharsets.UTF_8), 14000);
            } catch (Exception e) {
                String msg = e.getMessage() != null ? e.getMessage().replace("\"", "'") : "tts_proxy_error";
                sendResponse(out, 502, "Bad Gateway", "application/json; charset=utf-8",
                        ("{\"error\":{\"message\":\"" + msg + "\"}}").getBytes(StandardCharsets.UTF_8));
            }
        }

        private void forwardGoogleJsonPost(OutputStream out, String targetUrl, String apiKey, byte[] payload, int readTimeoutMs)
                throws IOException {
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) URI.create(targetUrl).toURL().openConnection();
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setConnectTimeout(9000);
                conn.setReadTimeout(readTimeoutMs);
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                conn.setRequestProperty("x-goog-api-key", apiKey);
                try (OutputStream reqOut = conn.getOutputStream()) {
                    reqOut.write(payload);
                    reqOut.flush();
                }
                int status = conn.getResponseCode();
                InputStream respIn = (status >= 200 && status < 400) ? conn.getInputStream() : conn.getErrorStream();
                byte[] respBytes = new byte[0];
                if (respIn != null) {
                    try (InputStream in = respIn; ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                        byte[] buf = new byte[16384];
                        int n;
                        while ((n = in.read(buf)) != -1) bos.write(buf, 0, n);
                        respBytes = bos.toByteArray();
                    }
                }
                String reason = (status >= 200 && status < 300) ? "OK" : "Upstream Error";
                sendResponse(out, status, reason, "application/json; charset=utf-8", respBytes);
            } finally {
                if (conn != null) conn.disconnect();
            }
        }

        private void handleTranslateProxy(OutputStream out, String queryString) throws IOException {
            String q = "";
            String sl = "auto";
            String tl = "de";
            if (queryString != null && !queryString.isEmpty()) {
                for (String pair : queryString.split("&")) {
                    int eq = pair.indexOf('=');
                    if (eq <= 0) continue;
                    String k = URLDecoder.decode(pair.substring(0, eq), "UTF-8");
                    String v = URLDecoder.decode(pair.substring(eq + 1), "UTF-8");
                    if ("q".equals(k)) q = v.trim();
                    else if ("sl".equals(k) && !v.trim().isEmpty()) sl = v.trim();
                    else if ("tl".equals(k) && !v.trim().isEmpty()) tl = v.trim();
                }
            }
            if (q.isEmpty()) {
                sendResponse(out, 400, "Bad Request", "application/json; charset=utf-8",
                        "{\"ok\":false,\"error\":\"missing_q\"}".getBytes(StandardCharsets.UTF_8));
                return;
            }
            if (q.length() > 1200) q = q.substring(0, 1200);

            JSONObject jsonRes = new JSONObject();
            try {
                String gtxUrl = "https://translate.googleapis.com/translate_a/single?client=gtx"
                        + "&sl=" + URLEncoder.encode(sl, "UTF-8")
                        + "&tl=" + URLEncoder.encode(tl, "UTF-8")
                        + "&dt=t&q=" + URLEncoder.encode(q, "UTF-8");
                String raw = fetchRemoteString(gtxUrl);
                if (raw != null && raw.startsWith("[")) {
                    JSONArray root = new JSONArray(raw);
                    JSONArray segs = root.optJSONArray(0);
                    if (segs != null) {
                        StringBuilder sb = new StringBuilder();
                        for (int i = 0; i < segs.length(); i++) {
                            JSONArray seg = segs.optJSONArray(i);
                            if (seg != null) {
                                String part = seg.optString(0, "");
                                if (!part.isEmpty()) sb.append(part);
                            }
                        }
                        String translated = sb.toString().trim();
                        if (!translated.isEmpty()) {
                            jsonRes.put("ok", true);
                            jsonRes.put("translation", translated);
                            jsonRes.put("provider", "Google Translate");
                            sendResponse(out, 200, "OK", "application/json; charset=utf-8",
                                    jsonRes.toString().getBytes(StandardCharsets.UTF_8));
                            return;
                        }
                    }
                }
            } catch (Exception ignored) {
            }

            try {
                String src = "auto".equals(sl) ? "en" : sl;
                String mmUrl = "https://api.mymemory.translated.net/get?q="
                        + URLEncoder.encode(q, "UTF-8")
                        + "&langpair=" + URLEncoder.encode(src + "|" + tl, "UTF-8");
                String mmRaw = fetchRemoteString(mmUrl);
                if (mmRaw != null && mmRaw.startsWith("{")) {
                    JSONObject mm = new JSONObject(mmRaw);
                    JSONObject dataObj = mm.optJSONObject("responseData");
                    if (dataObj != null) {
                        String translated = dataObj.optString("translatedText", "").trim();
                        if (!translated.isEmpty()) {
                            jsonRes.put("ok", true);
                            jsonRes.put("translation", translated);
                            jsonRes.put("provider", "MyMemory");
                            sendResponse(out, 200, "OK", "application/json; charset=utf-8",
                                    jsonRes.toString().getBytes(StandardCharsets.UTF_8));
                            return;
                        }
                    }
                }
            } catch (Exception ignored) {
            }

            sendResponse(out, 502, "Bad Gateway", "application/json; charset=utf-8",
                    "{\"ok\":false,\"error\":\"offline_or_unavailable\"}".getBytes(StandardCharsets.UTF_8));
        }

        private String fetchRemoteString(String urlStr) {
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) URI.create(urlStr).toURL().openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(4500);
                conn.setReadTimeout(4500);
                conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36");
                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) return null;
                try (InputStream in = conn.getInputStream();
                     ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                    byte[] buf = new byte[8192];
                    int n;
                    while ((n = in.read(buf)) != -1) bos.write(buf, 0, n);
                    return new String(bos.toByteArray(), StandardCharsets.UTF_8);
                }
            } catch (Exception e) {
                return null;
            } finally {
                if (conn != null) conn.disconnect();
            }
        }

        private byte[] readAsset(String assetPath) {
            try (InputStream in = assets.open(assetPath);
                 ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                byte[] buf = new byte[32768];
                int n;
                while ((n = in.read(buf)) != -1) {
                    bos.write(buf, 0, n);
                }
                return bos.toByteArray();
            } catch (IOException e) {
                return null;
            }
        }

        private void sendHeadersOnly(OutputStream out, int code, String reason, String mime, int length)
                throws IOException {
            String header = "HTTP/1.1 " + code + " " + reason + "\r\n"
                    + "Content-Type: " + mime + "\r\n"
                    + "Content-Length: " + length + "\r\n"
                    + "Cache-Control: no-cache\r\n"
                    + "Connection: close\r\n\r\n";
            out.write(header.getBytes(StandardCharsets.UTF_8));
            out.flush();
        }

        private void sendResponse(OutputStream out, int code, String reason, String mime, byte[] body)
                throws IOException {
            sendHeadersOnly(out, code, reason, mime, body.length);
            out.write(body);
            out.flush();
        }

        private String guessMimeType(String path) {
            String lower = path.toLowerCase(Locale.ROOT);
            if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html; charset=utf-8";
            if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript; charset=utf-8";
            if (lower.endsWith(".css")) return "text/css; charset=utf-8";
            if (lower.endsWith(".json")) return "application/json; charset=utf-8";
            if (lower.endsWith(".webmanifest")) return "application/manifest+json; charset=utf-8";
            if (lower.endsWith(".svg")) return "image/svg+xml";
            if (lower.endsWith(".png")) return "image/png";
            if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
            if (lower.endsWith(".webp")) return "image/webp";
            if (lower.endsWith(".ico")) return "image/x-icon";
            if (lower.endsWith(".mp3")) return "audio/mpeg";
            if (lower.endsWith(".wav")) return "audio/wav";
            if (lower.endsWith(".woff2")) return "font/woff2";
            return "application/octet-stream";
        }
    }

    /**
     * Native Quick-Share bridge exposed as `window.AndroidQuickShare`.
     * Uses Android NsdManager (mDNS `_vocabeln._tcp.`) + a lightweight local HTTP push endpoint
     * so two open Vocabeln apps on the same Wi-Fi or mobile hotspot discover and sync directly.
     */
    public class AndroidQuickShareBridge {
        @JavascriptInterface
        public String getDeviceName() {
            String model = Build.MODEL != null ? Build.MODEL.trim() : "Android";
            String mfg = Build.MANUFACTURER != null ? Build.MANUFACTURER.trim() : "";
            if (!mfg.isEmpty() && !model.toLowerCase(Locale.ROOT).startsWith(mfg.toLowerCase(Locale.ROOT))) {
                return mfg + " " + model;
            }
            return model;
        }

        @JavascriptInterface
        public void startDiscovery(final String customName) {
            if (quickShareManager != null) {
                quickShareManager.start(customName != null && !customName.trim().isEmpty() ? customName.trim() : getDeviceName());
            }
        }

        @JavascriptInterface
        public void stopDiscovery() {
            if (quickShareManager != null) {
                quickShareManager.stop();
            }
        }

        @JavascriptInterface
        public String getPeersJson() {
            return quickShareManager != null ? quickShareManager.getPeersJson() : "[]";
        }

        @JavascriptInterface
        public void sendSnapshot(final String host, final int port, final String senderName, final String snapshotJson) {
            if (quickShareManager != null) {
                quickShareManager.sendSnapshot(host, port, senderName, snapshotJson);
            }
        }

        @JavascriptInterface
        public String getLocalEndpoint() {
            return quickShareManager != null ? quickShareManager.getLocalEndpointJson() : "{}";
        }

        @JavascriptInterface
        public void pingAndAddPeer(final String host, final int port) {
            if (quickShareManager != null) {
                quickShareManager.pingAndAddPeer(host, port);
            }
        }
    }

    private class QuickShareManager {
        private static final String SERVICE_TYPE = "_vocabeln._tcp.";
        private final NsdManager nsdManager = (NsdManager) getSystemService(Context.NSD_SERVICE);
        private final Map<String, PeerInfo> peers = new ConcurrentHashMap<>();
        private final ExecutorService serverPool = Executors.newCachedThreadPool();
        private final ExecutorService resolveQueue = Executors.newSingleThreadExecutor();
        private volatile boolean desiredActive = false;
        private volatile boolean running = false;
        private volatile int listenPort = -1;
        private ServerSocket syncSocket;
        private WifiManager.MulticastLock multicastLock;
        private NsdManager.RegistrationListener regListener;
        private NsdManager.DiscoveryListener discListener;
        private String ownServiceName = "";
        private String displayName = "Vocabeln";

        private class PeerInfo {
            String serviceName;
            String label;
            String host;
            int port;
            long lastSeen;
        }

        synchronized void start(String name) {
            this.displayName = name;
            this.desiredActive = true;
            if (running) {
                notifyPeersJs();
                return;
            }
            startInternal();
        }

        synchronized void stop() {
            this.desiredActive = false;
            stopInternal();
        }

        synchronized void onHostResume() {
            if (desiredActive && !running) {
                startInternal();
            }
        }

        synchronized void onHostPause() {
            if (running) {
                stopInternal();
            }
        }

        synchronized void shutdown() {
            desiredActive = false;
            stopInternal();
            serverPool.shutdownNow();
            resolveQueue.shutdownNow();
        }

        private void startInternal() {
            int port = startSyncServer();
            if (port <= 0) return;
            this.listenPort = port;
            running = true;

            if (nsdManager == null) return;
            try {
                WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wm != null) {
                    multicastLock = wm.createMulticastLock("VocabelnQuickShare");
                    multicastLock.setReferenceCounted(false);
                    multicastLock.acquire();
                }
            } catch (Exception ignored) {
            }

            String shortTag = Integer.toHexString((int) (System.currentTimeMillis() & 0xFFFF));
            String safeLabel = displayName.replaceAll("[^A-Za-z0-9 _-]", "").trim();
            if (safeLabel.isEmpty()) safeLabel = "Vocabeln";
            if (safeLabel.length() > 28) safeLabel = safeLabel.substring(0, 28).trim();
            ownServiceName = "Vocabeln-" + safeLabel + "-" + shortTag;

            NsdServiceInfo info = new NsdServiceInfo();
            info.setServiceName(ownServiceName);
            info.setServiceType(SERVICE_TYPE);
            info.setPort(port);

            regListener = new NsdManager.RegistrationListener() {
                @Override
                public void onServiceRegistered(NsdServiceInfo serviceInfo) {
                    ownServiceName = serviceInfo.getServiceName();
                }

                @Override
                public void onRegistrationFailed(NsdServiceInfo serviceInfo, int errorCode) {
                }

                @Override
                public void onServiceUnregistered(NsdServiceInfo serviceInfo) {
                }

                @Override
                public void onUnregistrationFailed(NsdServiceInfo serviceInfo, int errorCode) {
                }
            };

            discListener = new NsdManager.DiscoveryListener() {
                @Override
                public void onDiscoveryStarted(String regType) {
                }

                @Override
                public void onServiceFound(NsdServiceInfo service) {
                    if (!running) return;
                    String sName = service.getServiceName();
                    if (sName == null || sName.equals(ownServiceName)) return;
                    if (!sName.startsWith("Vocabeln-")) return;
                    enqueueResolve(service, 0);
                }

                @Override
                public void onServiceLost(NsdServiceInfo service) {
                    if (service.getServiceName() != null) {
                        peers.remove(service.getServiceName());
                        notifyPeersJs();
                    }
                }

                @Override
                public void onDiscoveryStopped(String serviceType) {
                }

                @Override
                public void onStartDiscoveryFailed(String serviceType, int errorCode) {
                }

                @Override
                public void onStopDiscoveryFailed(String serviceType, int errorCode) {
                }
            };

            try {
                nsdManager.registerService(info, NsdManager.PROTOCOL_DNS_SD, regListener);
                nsdManager.discoverServices(SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, discListener);
            } catch (Exception ignored) {
            }
        }

        private void stopInternal() {
            running = false;
            listenPort = -1;
            peers.clear();
            if (nsdManager != null) {
                if (discListener != null) {
                    try {
                        nsdManager.stopServiceDiscovery(discListener);
                    } catch (Exception ignored) {
                    }
                    discListener = null;
                }
                if (regListener != null) {
                    try {
                        nsdManager.unregisterService(regListener);
                    } catch (Exception ignored) {
                    }
                    regListener = null;
                }
            }
            if (syncSocket != null) {
                try {
                    syncSocket.close();
                } catch (IOException ignored) {
                }
                syncSocket = null;
            }
            if (multicastLock != null) {
                try {
                    if (multicastLock.isHeld()) multicastLock.release();
                } catch (Exception ignored) {
                }
                multicastLock = null;
            }
            notifyPeersJs();
        }

        @SuppressWarnings("deprecation")
        private void enqueueResolve(final NsdServiceInfo service, final int attempt) {
            resolveQueue.execute(() -> {
                if (!running || nsdManager == null) return;
                final CountDownLatch latch = new CountDownLatch(1);
                final boolean[] retryAlreadyActive = new boolean[]{false};
                try {
                    nsdManager.resolveService(service, new NsdManager.ResolveListener() {
                        @Override
                        public void onResolveFailed(NsdServiceInfo serviceInfo, int errorCode) {
                            if (errorCode == NsdManager.FAILURE_ALREADY_ACTIVE && attempt < 2) {
                                retryAlreadyActive[0] = true;
                            }
                            latch.countDown();
                        }

                        @Override
                        public void onServiceResolved(NsdServiceInfo resolved) {
                            try {
                                InetAddress host = pickPreferredAddress(resolved);
                                int port = resolved.getPort();
                                String sName = resolved.getServiceName();
                                if (host != null && port > 0 && sName != null && !sName.equals(ownServiceName)) {
                                    String addr = host.getHostAddress();
                                    if (addr != null) {
                                        int pct = addr.indexOf('%');
                                        if (pct > 0) addr = addr.substring(0, pct);
                                        PeerInfo p = new PeerInfo();
                                        p.serviceName = sName;
                                        p.label = formatPeerLabel(sName);
                                        p.host = addr;
                                        p.port = port;
                                        p.lastSeen = System.currentTimeMillis();
                                        peers.put(sName, p);
                                        notifyPeersJs();
                                    }
                                }
                            } finally {
                                latch.countDown();
                            }
                        }
                    });
                    latch.await(2500, TimeUnit.MILLISECONDS);
                    if (retryAlreadyActive[0] && running) {
                        Thread.sleep(350);
                        enqueueResolve(service, attempt + 1);
                    }
                } catch (Exception ignored) {
                    latch.countDown();
                }
            });
        }

        @SuppressWarnings("deprecation")
        private InetAddress pickPreferredAddress(NsdServiceInfo resolved) {
            if (Build.VERSION.SDK_INT >= 34) {
                try {
                    List<InetAddress> addrs = resolved.getHostAddresses();
                    if (addrs != null && !addrs.isEmpty()) {
                        for (InetAddress a : addrs) {
                            if (a instanceof Inet4Address && !a.isLoopbackAddress()) return a;
                        }
                        return addrs.get(0);
                    }
                } catch (Exception ignored) {
                }
            }
            return resolved.getHost();
        }

        private String formatPeerLabel(String serviceName) {
            String s = serviceName;
            if (s.startsWith("Vocabeln-")) s = s.substring("Vocabeln-".length());
            int lastDash = s.lastIndexOf('-');
            if (lastDash > 0) s = s.substring(0, lastDash);
            return s.isEmpty() ? "Vocabeln-Gerät" : s;
        }

        String getPeersJson() {
            JSONArray arr = new JSONArray();
            for (PeerInfo p : peers.values()) {
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("id", p.serviceName);
                    obj.put("name", p.label);
                    obj.put("host", p.host);
                    obj.put("port", p.port);
                    arr.put(obj);
                } catch (Exception ignored) {
                }
            }
            return arr.toString();
        }

        private void notifyPeersJs() {
            final String json = getPeersJson();
            runOnUiThread(() -> {
                if (webView != null) {
                    webView.evaluateJavascript(
                            "window.__onQuickSharePeers && window.__onQuickSharePeers(" + JSONObject.quote(json) + ");",
                            null
                    );
                }
            });
        }

        private int startSyncServer() {
            try {
                syncSocket = new ServerSocket();
                syncSocket.setReuseAddress(true);
                syncSocket.bind(new InetSocketAddress("0.0.0.0", 0));
                final int port = syncSocket.getLocalPort();
                serverPool.execute(() -> {
                    while (running && syncSocket != null && !syncSocket.isClosed()) {
                        try {
                            Socket client = syncSocket.accept();
                            serverPool.execute(() -> handleSyncClient(client));
                        } catch (IOException ignored) {
                            break;
                        }
                    }
                });
                return port;
            } catch (IOException e) {
                return -1;
            }
        }

        private void handleSyncClient(Socket client) {
            try (Socket s = client) {
                s.setSoTimeout(8000);
                InputStream in = s.getInputStream();
                OutputStream out = s.getOutputStream();

                ByteArrayOutputStream headerBuf = new ByteArrayOutputStream();
                int b;
                int match = 0;
                while ((b = in.read()) != -1) {
                    headerBuf.write(b);
                    if (headerBuf.size() > 16384) return;
                    if ((match == 0 || match == 2) && b == '\r') match++;
                    else if ((match == 1 || match == 3) && b == '\n') {
                        match++;
                        if (match == 4) break;
                    } else {
                        match = (b == '\r') ? 1 : 0;
                    }
                }
                String headerText = new String(headerBuf.toByteArray(), StandardCharsets.UTF_8);
                String[] lines = headerText.split("\r\n");
                if (lines.length == 0) return;
                String[] reqParts = lines[0].split(" ");
                String method = reqParts.length > 0 ? reqParts[0] : "GET";
                String reqPath = reqParts.length > 1 ? reqParts[1] : "/";

                int contentLength = 0;
                for (int i = 1; i < lines.length; i++) {
                    int col = lines[i].indexOf(':');
                    if (col > 0) {
                        String k = lines[i].substring(0, col).trim().toLowerCase(Locale.ROOT);
                        String v = lines[i].substring(col + 1).trim();
                        if ("content-length".equals(k)) {
                            try {
                                contentLength = Integer.parseInt(v);
                            } catch (NumberFormatException ignored) {
                            }
                        }
                    }
                }

                if ("GET".equals(method) && "/ping".equals(reqPath)) {
                    byte[] ok = ("{\"ok\":true,\"name\":" + JSONObject.quote(displayName) + "}").getBytes(StandardCharsets.UTF_8);
                    sendSimpleHttp(out, 200, "OK", ok);
                    return;
                }

                if ("POST".equals(method) && "/push".equals(reqPath) && contentLength > 0 && contentLength <= 6 * 1024 * 1024) {
                    byte[] bodyBytes = new byte[contentLength];
                    int read = 0;
                    while (read < contentLength) {
                        int n = in.read(bodyBytes, read, contentLength - read);
                        if (n == -1) break;
                        read += n;
                    }
                    String bodyStr = new String(bodyBytes, 0, read, StandardCharsets.UTF_8);
                    JSONObject envelope = new JSONObject(bodyStr);
                    final String fromName = envelope.optString("fromName", "Anderes Gerät");
                    final String snapshotJson = envelope.optString("snapshot", "");
                    if (snapshotJson.trim().startsWith("{")) {
                        runOnUiThread(() -> {
                            if (webView != null) {
                                webView.evaluateJavascript(
                                        "window.__onQuickShareReceived && window.__onQuickShareReceived("
                                                + JSONObject.quote(fromName) + ", " + JSONObject.quote(snapshotJson) + ");",
                                        null
                                );
                            }
                        });
                        sendSimpleHttp(out, 200, "OK", "{\"ok\":true}".getBytes(StandardCharsets.UTF_8));
                    } else {
                        sendSimpleHttp(out, 400, "Bad Request", "{\"ok\":false}".getBytes(StandardCharsets.UTF_8));
                    }
                    return;
                }
                sendSimpleHttp(out, 404, "Not Found", "{\"ok\":false}".getBytes(StandardCharsets.UTF_8));
            } catch (Exception ignored) {
            }
        }

        private void sendSimpleHttp(OutputStream out, int code, String reason, byte[] body) throws IOException {
            String h = "HTTP/1.1 " + code + " " + reason + "\r\n"
                    + "Content-Type: application/json; charset=utf-8\r\n"
                    + "Content-Length: " + body.length + "\r\n"
                    + "Connection: close\r\n\r\n";
            out.write(h.getBytes(StandardCharsets.UTF_8));
            out.write(body);
            out.flush();
        }

        private boolean isLocalLanAddress(String host) {
            if (host == null) return false;
            String h = host.trim();
            if (h.isEmpty()) return false;
            try {
                InetAddress addr = InetAddress.getByName(h);
                return addr.isSiteLocalAddress()
                        || addr.isLinkLocalAddress()
                        || addr.isLoopbackAddress();
            } catch (Exception ignored) {
                return false;
            }
        }

        private String findLocalIpv4Address() {
            try {
                Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
                String fallback = "";
                while (ifaces != null && ifaces.hasMoreElements()) {
                    NetworkInterface iface = ifaces.nextElement();
                    if (!iface.isUp() || iface.isLoopback()) continue;
                    String ifaceName = iface.getName() != null ? iface.getName().toLowerCase(Locale.ROOT) : "";
                    Enumeration<InetAddress> addrs = iface.getInetAddresses();
                    while (addrs.hasMoreElements()) {
                        InetAddress addr = addrs.nextElement();
                        if (addr instanceof Inet4Address && !addr.isLoopbackAddress()) {
                            String ip = addr.getHostAddress();
                            if (ip != null && !ip.startsWith("169.254.")) {
                                if (ifaceName.startsWith("wlan") || ifaceName.startsWith("ap") || ifaceName.startsWith("swlan")) {
                                    return ip;
                                }
                                if (fallback.isEmpty()) fallback = ip;
                            }
                        }
                    }
                }
                return fallback;
            } catch (Exception ignored) {
                return "";
            }
        }

        String getLocalEndpointJson() {
            JSONObject obj = new JSONObject();
            try {
                obj.put("host", findLocalIpv4Address());
                obj.put("port", listenPort);
                obj.put("name", displayName);
                obj.put("running", running && listenPort > 0);
            } catch (Exception ignored) {
            }
            return obj.toString();
        }

        private int readHttpStatusCode(InputStream in) throws IOException {
            ByteArrayOutputStream line = new ByteArrayOutputStream();
            int b;
            while ((b = in.read()) != -1) {
                if (b == '\n') break;
                if (b != '\r') line.write(b);
                if (line.size() > 512) break;
            }
            String statusLine = new String(line.toByteArray(), StandardCharsets.UTF_8).trim();
            String[] parts = statusLine.split(" ");
            if (parts.length >= 2) {
                try {
                    return Integer.parseInt(parts[1]);
                } catch (NumberFormatException ignored) {
                }
            }
            return -1;
        }

        private String readFullHttpResponseBody(InputStream in) throws IOException {
            ByteArrayOutputStream raw = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            while ((n = in.read(buf)) != -1) {
                raw.write(buf, 0, n);
                if (raw.size() > 65536) break;
            }
            String full = new String(raw.toByteArray(), StandardCharsets.UTF_8);
            int idx = full.indexOf("\r\n\r\n");
            return idx >= 0 ? full.substring(idx + 4).trim() : "";
        }

        void pingAndAddPeer(final String rawHost, final int port) {
            serverPool.execute(() -> {
                boolean ok = false;
                String msg = "";
                String peerName = "";
                String cleanHost = rawHost != null ? rawHost.trim() : "";
                try {
                    if (cleanHost.isEmpty() || port <= 0 || port > 65535) {
                        throw new IllegalArgumentException("Ungültige Adresse (IP:Port)");
                    }
                    if (!isLocalLanAddress(cleanHost)) {
                        throw new SecurityException("Nur lokale WLAN-/Hotspot-Adressen erlaubt");
                    }
                    try (Socket sock = new Socket()) {
                        sock.connect(new InetSocketAddress(cleanHost, port), 3500);
                        sock.setSoTimeout(4000);
                        String hostHeader = cleanHost.contains(":") ? "[" + cleanHost + "]" : cleanHost;
                        String req = "GET /ping HTTP/1.1\r\n"
                                + "Host: " + hostHeader + ":" + port + "\r\n"
                                + "Connection: close\r\n\r\n";
                        OutputStream os = sock.getOutputStream();
                        os.write(req.getBytes(StandardCharsets.UTF_8));
                        os.flush();

                        String body = readFullHttpResponseBody(sock.getInputStream());
                        JSONObject resp = new JSONObject(body);
                        if (resp.optBoolean("ok", false)) {
                            peerName = resp.optString("name", "Vocabeln-Gerät").trim();
                            if (peerName.isEmpty()) peerName = "Vocabeln-Gerät";
                            String id = "direct-" + cleanHost + ":" + port;
                            PeerInfo p = new PeerInfo();
                            p.serviceName = id;
                            p.label = peerName;
                            p.host = cleanHost;
                            p.port = port;
                            p.lastSeen = System.currentTimeMillis();
                            peers.put(id, p);
                            notifyPeersJs();
                            ok = true;
                            msg = "Verbunden mit " + peerName;
                        } else {
                            msg = "Kein Vocabeln-Gerät unter dieser Adresse";
                        }
                    }
                } catch (Exception e) {
                    msg = e.getMessage() != null ? e.getMessage() : "Gerät nicht erreichbar";
                }
                final boolean finalOk = ok;
                final String finalMsg = msg;
                final String finalName = peerName;
                final String finalHost = cleanHost;
                runOnUiThread(() -> {
                    if (webView != null) {
                        webView.evaluateJavascript(
                                "window.__onQuickShareManualConnect && window.__onQuickShareManualConnect("
                                        + finalOk + ", " + JSONObject.quote(finalMsg) + ", "
                                        + JSONObject.quote(finalHost) + ", " + port + ", "
                                        + JSONObject.quote(finalName) + ");",
                                null
                        );
                    }
                });
            });
        }

        void sendSnapshot(final String host, final int port, final String senderName, final String snapshotJson) {
            serverPool.execute(() -> {
                boolean ok = false;
                String msg = "";
                try {
                    String cleanHost = host != null ? host.trim() : "";
                    if (!isLocalLanAddress(cleanHost) || port <= 0 || port > 65535) {
                        throw new SecurityException("Nur lokale WLAN-/Hotspot-Geräte zulässig");
                    }
                    JSONObject envelope = new JSONObject();
                    envelope.put("fromName", senderName != null ? senderName : displayName);
                    envelope.put("snapshot", snapshotJson);
                    byte[] payload = envelope.toString().getBytes(StandardCharsets.UTF_8);

                    String hostHeader = cleanHost.contains(":") ? "[" + cleanHost + "]" : cleanHost;
                    String headers = "POST /push HTTP/1.1\r\n"
                            + "Host: " + hostHeader + ":" + port + "\r\n"
                            + "Content-Type: application/json; charset=utf-8\r\n"
                            + "Content-Length: " + payload.length + "\r\n"
                            + "Connection: close\r\n\r\n";

                    try (Socket sock = new Socket()) {
                        sock.connect(new InetSocketAddress(cleanHost, port), 4500);
                        sock.setSoTimeout(8000);
                        OutputStream os = sock.getOutputStream();
                        os.write(headers.getBytes(StandardCharsets.UTF_8));
                        os.write(payload);
                        os.flush();
                        int status = readHttpStatusCode(sock.getInputStream());
                        ok = (status >= 200 && status < 300);
                        msg = ok ? "Gesendet" : (status > 0 ? ("HTTP " + status) : "Keine Antwort");
                    }
                } catch (Exception e) {
                    msg = e.getMessage() != null ? e.getMessage() : "Verbindung fehlgeschlagen";
                }
                final boolean finalOk = ok;
                final String finalMsg = msg;
                runOnUiThread(() -> {
                    if (webView != null) {
                        webView.evaluateJavascript(
                                "window.__onQuickShareSendResult && window.__onQuickShareSendResult("
                                        + finalOk + ", " + JSONObject.quote(finalMsg) + ");",
                                null
                        );
                    }
                });
            });
        }
    }

    public final class AndroidHapticsBridge {
        private volatile boolean hapticsEnabled = true;

        @JavascriptInterface
        public void setEnabled(final boolean enabled) {
            this.hapticsEnabled = enabled;
            runOnUiThread(() -> {
                try {
                    if (webView != null) {
                        webView.setHapticFeedbackEnabled(enabled);
                    }
                    if (!enabled) {
                        Vibrator vibrator = null;
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                            VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                            if (vm != null) vibrator = vm.getDefaultVibrator();
                        } else {
                            vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                        }
                        if (vibrator != null) {
                            vibrator.cancel();
                        }
                    }
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public boolean vibrate(String kind, String level) {
            final String safeKind = kind == null ? "tap" : kind;
            final String safeLevel = level == null ? "soft" : level;
            if (!hapticsEnabled || "off".equals(safeLevel)) return false;

            runOnUiThread(() -> {
                try {
                    Vibrator vibrator = null;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                        if (vm != null) vibrator = vm.getDefaultVibrator();
                    } else {
                        vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                    }

                    boolean strong = "strong".equals(safeLevel);
                    if (vibrator != null && vibrator.hasVibrator()) {
                        if ("success".equals(safeKind)) {
                            long[] timings = strong ? new long[]{0, 18, 32, 26} : new long[]{0, 10, 26, 14};
                            int[] amps = strong ? new int[]{0, 185, 0, 220} : new int[]{0, 95, 0, 125};
                            vibrator.vibrate(VibrationEffect.createWaveform(timings, amps, -1));
                            return;
                        }
                        if ("warning".equals(safeKind)) {
                            long[] timings = strong ? new long[]{0, 28, 36, 28} : new long[]{0, 18, 32, 18};
                            int[] amps = strong ? new int[]{0, 210, 0, 210} : new int[]{0, 120, 0, 120};
                            vibrator.vibrate(VibrationEffect.createWaveform(timings, amps, -1));
                            return;
                        }
                        long dur = "select".equals(safeKind) ? (strong ? 20L : 11L) : (strong ? 14L : 8L);
                        int amp = strong ? 180 : 90;
                        vibrator.vibrate(VibrationEffect.createOneShot(dur, amp));
                        return;
                    }

                    if (webView != null) {
                        int flag = "select".equals(safeKind)
                                ? HapticFeedbackConstants.CLOCK_TICK
                                : HapticFeedbackConstants.KEYBOARD_TAP;
                        webView.performHapticFeedback(flag);
                    }
                } catch (Exception ignored) {
                }
            });
            return true;
        }
    }
}
