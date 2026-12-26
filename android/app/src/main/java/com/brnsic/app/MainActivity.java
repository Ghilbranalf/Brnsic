package com.brnsic.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import java.io.File;

public class MainActivity extends BridgeActivity {
    private PowerManager.WakeLock wakeLock;
    private static MainActivity instance;

    public static void notifyTrackCompleted() {
        if (instance != null && instance.bridge != null && instance.bridge.getWebView() != null) {
            instance.bridge.getWebView().post(new Runnable() {
                @Override
                public void run() {
                    instance.bridge.getWebView().evaluateJavascript(
                        "(function(){ if (window.__handleNativeTrackCompleted) { window.__handleNativeTrackCompleted(); } })();",
                        null
                    );
                }
            });
        }
    }

    public static void notifyNextTrack() {
        if (instance != null && instance.bridge != null && instance.bridge.getWebView() != null) {
            instance.bridge.getWebView().post(new Runnable() {
                @Override
                public void run() {
                    instance.bridge.getWebView().evaluateJavascript(
                        "(function(){ if (window.__handleNativeNext) { window.__handleNativeNext(); } else if (window.__handleNativeTrackCompleted) { window.__handleNativeTrackCompleted(); } })();",
                        null
                    );
                }
            });
        }
    }

    public static void notifyPrevTrack() {
        if (instance != null && instance.bridge != null && instance.bridge.getWebView() != null) {
            instance.bridge.getWebView().post(new Runnable() {
                @Override
                public void run() {
                    instance.bridge.getWebView().evaluateJavascript(
                        "(function(){ if (window.__handleNativePrev) { window.__handleNativePrev(); } })();",
                        null
                    );
                }
            });
        }
    }

    public static void notifyPlaybackState(boolean isPlaying) {
        if (instance != null && instance.bridge != null && instance.bridge.getWebView() != null) {
            instance.bridge.getWebView().post(new Runnable() {
                @Override
                public void run() {
                    instance.bridge.getWebView().evaluateJavascript(
                        "(function(){ if (window.__handleNativePlaybackState) { window.__handleNativePlaybackState(" + isPlaying + "); } })();",
                        null
                    );
                }
            });
        }
    }

    public static void notifySeekTo(int positionSeconds) {
        if (instance != null && instance.bridge != null && instance.bridge.getWebView() != null) {
            instance.bridge.getWebView().post(new Runnable() {
                @Override
                public void run() {
                    instance.bridge.getWebView().evaluateJavascript(
                        "(function(){ if (window.__handleNativeSeekTo) { window.__handleNativeSeekTo(" + positionSeconds + "); } })();",
                        null
                    );
                }
            });
        }
    }

    public static void notifyLikeTrack() {
        if (instance != null && instance.bridge != null && instance.bridge.getWebView() != null) {
            instance.bridge.getWebView().post(new Runnable() {
                @Override
                public void run() {
                    instance.bridge.getWebView().evaluateJavascript(
                        "(function(){ if (window.__handleNativeLike) { window.__handleNativeLike(); } })();",
                        null
                    );
                }
            });
        }
    }

    public class NativeAudioBridge {
        @JavascriptInterface
        public void playAudioWithDuration(String audioUrl, String title, String artist, int positionMs, String coverUrl, int durationMs) {
            try {
                Intent intent = new Intent(MainActivity.this, BackgroundAudioService.class);
                intent.setAction(BackgroundAudioService.ACTION_PLAY);
                intent.putExtra(BackgroundAudioService.EXTRA_URL, audioUrl);
                intent.putExtra(BackgroundAudioService.EXTRA_TITLE, title);
                intent.putExtra(BackgroundAudioService.EXTRA_ARTIST, artist);
                intent.putExtra(BackgroundAudioService.EXTRA_POSITION, positionMs);
                intent.putExtra(BackgroundAudioService.EXTRA_COVER, coverUrl);
                intent.putExtra(BackgroundAudioService.EXTRA_DURATION, durationMs);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    startForegroundService(intent);
                } else {
                    startService(intent);
                }
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void playAudio(String audioUrl, String title, String artist, int positionMs, String coverUrl) {
            playAudioWithDuration(audioUrl, title, artist, positionMs, coverUrl, 0);
        }

        @JavascriptInterface
        public void updateNativePlaybackState(boolean isPlaying, int positionMs, int durationMs) {
            try {
                Intent intent = new Intent(MainActivity.this, BackgroundAudioService.class);
                intent.setAction(BackgroundAudioService.ACTION_UPDATE_STATE);
                intent.putExtra(BackgroundAudioService.EXTRA_IS_PLAYING, isPlaying);
                intent.putExtra(BackgroundAudioService.EXTRA_POSITION, positionMs);
                intent.putExtra(BackgroundAudioService.EXTRA_DURATION, durationMs);
                startService(intent);
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void playAudio(String audioUrl, String title, String artist, int positionMs) {
            playAudio(audioUrl, title, artist, positionMs, "");
        }

        @JavascriptInterface
        public void pauseAudio() {
            try {
                Intent intent = new Intent(MainActivity.this, BackgroundAudioService.class);
                intent.setAction(BackgroundAudioService.ACTION_PAUSE);
                intent.putExtra(BackgroundAudioService.EXTRA_FROM_WEB, true);
                startService(intent);
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void resumeAudio() {
            try {
                Intent intent = new Intent(MainActivity.this, BackgroundAudioService.class);
                intent.setAction(BackgroundAudioService.ACTION_RESUME);
                intent.putExtra(BackgroundAudioService.EXTRA_FROM_WEB, true);
                startService(intent);
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void seekAudio(int positionMs) {
            try {
                Intent intent = new Intent(MainActivity.this, BackgroundAudioService.class);
                intent.setAction(BackgroundAudioService.ACTION_SEEK);
                intent.putExtra(BackgroundAudioService.EXTRA_POSITION, positionMs);
                intent.putExtra(BackgroundAudioService.EXTRA_FROM_WEB, true);
                startService(intent);
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void setVolume(float volume) {
            try {
                Intent intent = new Intent(MainActivity.this, BackgroundAudioService.class);
                intent.setAction(BackgroundAudioService.ACTION_VOLUME);
                intent.putExtra(BackgroundAudioService.EXTRA_VOLUME, volume);
                startService(intent);
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void stopAudio() {
            try {
                Intent intent = new Intent(MainActivity.this, BackgroundAudioService.class);
                intent.setAction(BackgroundAudioService.ACTION_STOP);
                startService(intent);
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void startPlayback(String title, String artist, String cover) {
            playAudio("", title, artist, 0, cover);
        }

        @JavascriptInterface
        public void startPlayback(String title, String artist) {
            playAudio("", title, artist, 0, "");
        }

        @JavascriptInterface
        public void stopPlayback() {
            pauseAudio();
        }

        @JavascriptInterface
        public String getAppVersion() {
            try {
                PackageInfo pInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
                return pInfo.versionName != null ? pInfo.versionName : "4.0.1";
            } catch (Exception e) {
                return "4.0.1";
            }
        }

        @JavascriptInterface
        public int getAppVersionCode() {
            try {
                PackageInfo pInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    return (int) pInfo.getLongVersionCode();
                } else {
                    return pInfo.versionCode;
                }
            } catch (Exception e) {
                return 19;
            }
        }

        @JavascriptInterface
        public void requestBatteryOptimizationExemption() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    promptBatteryOptimization();
                }
            });
        }

        @JavascriptInterface
        public void requestPermissions() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    requestBackgroundAndNotificationPermissions();
                }
            });
        }

        @JavascriptInterface
        public boolean isPermissionGranted() {
            boolean notifGranted = true;
            if (Build.VERSION.SDK_INT >= 33) {
                notifGranted = checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) == android.content.pm.PackageManager.PERMISSION_GRANTED;
            }
            boolean batteryGranted = true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
                if (pm != null) {
                    batteryGranted = pm.isIgnoringBatteryOptimizations(getPackageName());
                }
            }
            return notifGranted && batteryGranted;
        }

        @JavascriptInterface
        public void openAppSettings() {
            try {
                Intent intent = new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(android.net.Uri.parse("package:" + getPackageName()));
                startActivity(intent);
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void openExternalAuth(String authUrl) {
            try {
                Intent browserIntent = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(authUrl));
                browserIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                MainActivity.this.startActivity(browserIntent);
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void downloadAndInstallUpdate(final String urlString) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    startApkDownload(urlString);
                }
            });
        }

        @JavascriptInterface
        public boolean isOverlayPermissionGranted() {
            return DynamicIslandOverlay.canDrawOverlay(MainActivity.this);
        }

        @JavascriptInterface
        public boolean isAccessibilityOverlayEnabled() {
            return BrnsicAccessibilityService.isRunning();
        }

        @JavascriptInterface
        public void requestAccessibilityOverlayPermission() {
            runOnUiThread(() -> {
                try {
                    if (!BrnsicAccessibilityService.isRunning()) {
                        Intent intent = new Intent(android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS);
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(intent);
                    }
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void restoreDynamicIsland() {
            BackgroundAudioService.restoreDynamicIsland();
        }

        @JavascriptInterface
        public void setDynamicIslandEnabled(boolean enabled) {
            BackgroundAudioService.setDynamicIslandEnabled(enabled);
        }

        @JavascriptInterface
        public boolean isDynamicIslandEnabled() {
            android.content.SharedPreferences prefs = getSharedPreferences("brnsic_overlay_prefs", Context.MODE_PRIVATE);
            return prefs.getBoolean("overlay_enabled", true);
        }

        @JavascriptInterface
        public void setDynamicIslandPosition(String position, int offsetY) {
            BackgroundAudioService.setDynamicIslandPosition(position, offsetY);
        }

        @JavascriptInterface
        public String getDynamicIslandPosition() {
            android.content.SharedPreferences prefs = getSharedPreferences("brnsic_overlay_prefs", Context.MODE_PRIVATE);
            return prefs.getString("overlay_position", "center");
        }

        @JavascriptInterface
        public void requestOverlayPermission() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                try {
                    if (!android.provider.Settings.canDrawOverlays(MainActivity.this)) {
                        Intent intent = new Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                                android.net.Uri.parse("package:" + getPackageName()));
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(intent);
                    }
                } catch (Exception ignored) {}
            }
        }

        @JavascriptInterface
        public String consumePendingAuth() {
            try {
                android.content.SharedPreferences prefs = getSharedPreferences("brnsic_pending_auth", Context.MODE_PRIVATE);
                String token = prefs.getString("token", "");
                String user = prefs.getString("user", "");
                if (token == null || token.isEmpty()) {
                    return "";
                }
                prefs.edit().clear().apply();
                org.json.JSONObject obj = new org.json.JSONObject();
                obj.put("token", token);
                if (user != null && !user.isEmpty()) {
                    obj.put("user", user);
                }
                return obj.toString();
            } catch (Exception ignored) {
                return "";
            }
        }

        @JavascriptInterface
        public boolean isNativeApp() {
            return true;
        }
    }

    private long downloadUpdateId = -1;
    private BroadcastReceiver onDownloadCompleteReceiver = null;

    private void registerDownloadReceiver() {
        if (onDownloadCompleteReceiver != null) return;
        onDownloadCompleteReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                long id = intent.getLongExtra(android.app.DownloadManager.EXTRA_DOWNLOAD_ID, -1);
                if (id != -1 && id == downloadUpdateId) {
                    android.app.DownloadManager dm = (android.app.DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                    if (dm != null) {
                        Uri apkUri = dm.getUriForDownloadedFile(id);
                        promptInstallApk(apkUri, id);
                    }
                }
            }
        };
        IntentFilter filter = new IntentFilter(android.app.DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(onDownloadCompleteReceiver, filter, Context.RECEIVER_EXPORTED);
        } else {
            registerReceiver(onDownloadCompleteReceiver, filter);
        }
    }

    private void promptInstallApk(Uri apkUri, long downloadId) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (!getPackageManager().canRequestPackageInstalls()) {
                    Intent settingsIntent = new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + getPackageName()));
                    settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(settingsIntent);
                    Toast.makeText(this, "Izinkan instalasi dari sumber ini untuk melanjutkan pembaruan", Toast.LENGTH_LONG).show();
                    return;
                }
            }

            Uri targetUri = apkUri;

            // Query DownloadManager to get the EXACT downloaded file path (e.g. Brnsic.apk or Brnsic (1).apk)
            if (downloadId != -1) {
                try {
                    android.app.DownloadManager dm = (android.app.DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                    if (dm != null) {
                        android.app.DownloadManager.Query q = new android.app.DownloadManager.Query();
                        q.setFilterById(downloadId);
                        android.database.Cursor cursor = dm.query(q);
                        if (cursor != null) {
                            if (cursor.moveToFirst()) {
                                int uriIdx = cursor.getColumnIndex(android.app.DownloadManager.COLUMN_LOCAL_URI);
                                if (uriIdx != -1) {
                                    String localUriStr = cursor.getString(uriIdx);
                                    if (localUriStr != null && localUriStr.startsWith("file://")) {
                                        File actualFile = new File(Uri.parse(localUriStr).getPath());
                                        if (actualFile.exists()) {
                                            targetUri = androidx.core.content.FileProvider.getUriForFile(
                                                    this,
                                                    getPackageName() + ".fileprovider",
                                                    actualFile
                                            );
                                        }
                                    }
                                }
                            }
                            cursor.close();
                        }
                    }
                } catch (Exception ignored) {}
            }

            if (targetUri == null) {
                File downloadsDir = android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOWNLOADS);
                File apkFile = new File(downloadsDir, "Brnsic.apk");
                if (apkFile.exists()) {
                    try {
                        targetUri = androidx.core.content.FileProvider.getUriForFile(
                                this,
                                getPackageName() + ".fileprovider",
                                apkFile
                        );
                    } catch (Exception ignored) {}
                }
            }

            if (targetUri == null) {
                Toast.makeText(this, "File pembaruan tidak ditemukan. Buka folder Download untuk memasang.", Toast.LENGTH_LONG).show();
                return;
            }

            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(targetUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);

            java.util.List<android.content.pm.ResolveInfo> resInfoList = getPackageManager().queryIntentActivities(installIntent, android.content.pm.PackageManager.MATCH_DEFAULT_ONLY);
            for (android.content.pm.ResolveInfo resolveInfo : resInfoList) {
                String pkgName = resolveInfo.activityInfo.packageName;
                grantUriPermission(pkgName, targetUri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            }

            startActivity(installIntent);
        } catch (Exception e) {
            try {
                Intent intent = new Intent(android.app.DownloadManager.ACTION_VIEW_DOWNLOADS);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            } catch (Exception ignored) {}
        }
    }

    public void startApkDownload(String urlString) {
        try {
            String fullUrl = urlString;
            if (fullUrl == null || fullUrl.isEmpty()) {
                fullUrl = "https://brnsic.vercel.app/Brnsic.apk";
            } else if (!fullUrl.startsWith("http")) {
                fullUrl = "https://brnsic.vercel.app" + (urlString.startsWith("/") ? urlString : "/" + urlString);
            }

            // Register receiver so installer is launched automatically upon completion
            registerDownloadReceiver();

            // Clean up old Brnsic.apk in public downloads to prevent duplicates
            try {
                File downloadsDir = android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOWNLOADS);
                File oldApk = new File(downloadsDir, "Brnsic.apk");
                if (oldApk.exists()) {
                    oldApk.delete();
                }
            } catch (Exception ignored) {}

            android.app.DownloadManager.Request request = new android.app.DownloadManager.Request(android.net.Uri.parse(fullUrl));
            request.setTitle("Pembaruan Brnsic APK");
            request.setDescription("Mengunduh Brnsic.apk versi terbaru...");
            request.setNotificationVisibility(android.app.DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setMimeType("application/vnd.android.package-archive");
            request.setDestinationInExternalPublicDir(android.os.Environment.DIRECTORY_DOWNLOADS, "Brnsic.apk");

            android.app.DownloadManager downloadManager = (android.app.DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (downloadManager != null) {
                downloadUpdateId = downloadManager.enqueue(request);
                Toast.makeText(this, "Mengunduh Brnsic.apk... Paket penginstal akan terbuka otomatis saat selesai.", Toast.LENGTH_LONG).show();
            }
        } catch (Exception e) {
            // Fallback: Open browser only if DownloadManager failed
            try {
                Intent browserIntent = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://brnsic.vercel.app/Brnsic.apk"));
                browserIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(browserIntent);
            } catch (Exception ignored) {}
        }
    }

    public void requestBackgroundAndNotificationPermissions() {
        try {
            if (Build.VERSION.SDK_INT >= 33) {
                if (checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 101);
                    return;
                }
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                if (!android.provider.Settings.canDrawOverlays(this)) {
                    try {
                        Intent overlayIntent = new Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                                android.net.Uri.parse("package:" + getPackageName()));
                        overlayIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(overlayIntent);
                    } catch (Exception ignored) {}
                }
            }
            promptBatteryOptimization();
        } catch (Exception ignored) {}
    }

    public void promptBatteryOptimization() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
                if (pm != null && !pm.isIgnoringBatteryOptimizations(getPackageName())) {
                    Intent batteryIntent = new Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                    batteryIntent.setData(android.net.Uri.parse("package:" + getPackageName()));
                    startActivity(batteryIntent);
                }
            } catch (Exception e) {
                try {
                    Intent fallback = new Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                    startActivity(fallback);
                } catch (Exception ignored) {}
            }
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        instance = this;
        try {
            // Ensure Android 15+ Edge-to-Edge system bars (status bar & bottom nav bar) never overlap the WebView/navbar
            View rootContent = findViewById(android.R.id.content);
            if (rootContent != null) {
                rootContent.setBackgroundColor(android.graphics.Color.BLACK);
                ViewCompat.setOnApplyWindowInsetsListener(rootContent, (v, windowInsets) -> {
                    Insets bars = windowInsets.getInsets(
                        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                    );
                    Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                    int bottomPad = Math.max(bars.bottom, ime.bottom);
                    v.setPadding(bars.left, bars.top, bars.right, bottomPad);
                    return WindowInsetsCompat.CONSUMED;
                });
                ViewCompat.requestApplyInsets(rootContent);
            }

            PowerManager powerManager = (PowerManager) getSystemService(POWER_SERVICE);
            if (powerManager != null) {
                wakeLock = powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Brnsic:BackgroundAudioWakeLock");
                wakeLock.setReferenceCounted(false);
            }

            if (bridge != null && bridge.getWebView() != null) {
                WebView webView = bridge.getWebView();

                // Hardware GPU acceleration and buttery smooth 120fps scrolling
                webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
                webView.setVerticalScrollBarEnabled(false);
                webView.setHorizontalScrollBarEnabled(false);
                webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

                WebSettings webSettings = webView.getSettings();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    webSettings.setOffscreenPreRaster(true);
                }
                webSettings.setMediaPlaybackRequiresUserGesture(false);
                webSettings.setCacheMode(WebSettings.LOAD_DEFAULT);
                webSettings.setDomStorageEnabled(true);
                webSettings.setDatabaseEnabled(true);
                webSettings.setJavaScriptEnabled(true);
                webSettings.setAllowFileAccess(true);
                webSettings.setAllowContentAccess(true);

                // Add BrnsicNative identifier into user agent for detection
                String currentUa = webSettings.getUserAgentString();
                if (currentUa != null && !currentUa.contains("BrnsicNative")) {
                    webSettings.setUserAgentString(currentUa + " BrnsicNative/1.0 BrnsicMobile/1.0");
                }
                webView.addJavascriptInterface(new NativeAudioBridge(), "BrnsicNative");

                // DownloadListener so APK downloads trigger seamlessly
                webView.setDownloadListener(new android.webkit.DownloadListener() {
                    @Override
                    public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimeType, long contentLength) {
                        startApkDownload(url);
                    }
                });
            }
            getOnBackPressedDispatcher().addCallback(this, new androidx.activity.OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    handleBackNavigation();
                }
            });

            handleDeepLink(getIntent());
        } catch (Exception ignored) {}
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleDeepLink(intent);
    }

    private void handleDeepLink(Intent intent) {
        try {
            if (intent != null && intent.getData() != null) {
                android.net.Uri uri = intent.getData();
                if ("brnsic".equals(uri.getScheme())) {
                    final String token = uri.getQueryParameter("token");
                    final String user = uri.getQueryParameter("user");
                    if (token != null && !token.isEmpty()) {
                        // Persist token first so cold-start WebView never loses it before page finishes loading
                        try {
                            android.content.SharedPreferences prefs = getSharedPreferences("brnsic_pending_auth", Context.MODE_PRIVATE);
                            prefs.edit()
                                .putString("token", token)
                                .putString("user", user != null ? user : "")
                                .apply();
                        } catch (Exception ignored) {}

                        if (bridge != null && bridge.getWebView() != null) {
                            bridge.getWebView().post(new Runnable() {
                                @Override
                                public void run() {
                                    String safeToken = token.replace("\\", "\\\\").replace("'", "\\'");
                                    String userParam = user != null ? "'" + user.replace("\\", "\\\\").replace("'", "\\'") + "'" : "null";
                                    String script = "(function(){ " +
                                        "if (window.__handleNativeAuthToken) { " +
                                        "  try { localStorage.setItem('brnsic_auth_token', '" + safeToken + "'); } catch(e){} " +
                                        (user != null ? "  try { localStorage.setItem('brnsic_user_profile', decodeURIComponent('" + user.replace("\\", "\\\\").replace("'", "\\'") + "')); } catch(e){} " : "") +
                                        "  window.__handleNativeAuthToken('" + safeToken + "', " + userParam + "); " +
                                        "  try { window.BrnsicNative && window.BrnsicNative.consumePendingAuth && window.BrnsicNative.consumePendingAuth(); } catch(e){} " +
                                        "} })();";
                                    bridge.getWebView().evaluateJavascript(script, null);
                                }
                            });
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
    }

    private void handleBackNavigation() {
        if (bridge != null && bridge.getWebView() != null) {
            WebView webView = bridge.getWebView();
            webView.evaluateJavascript(
                "(function(){ if (window.__handleNativeBack && window.__handleNativeBack()) { return 'handled'; } return 'unhandled'; })()",
                new android.webkit.ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (value == null || !value.contains("handled") || value.contains("unhandled")) {
                            // If web did not consume back press (e.g. user is on home screen), minimize to background like Spotify
                            moveTaskToBack(true);
                        }
                    }
                }
            );
            return;
        }
        moveTaskToBack(true);
    }

    @Override
    public void onBackPressed() {
        handleBackNavigation();
    }

    @Override
    public void onResume() {
        super.onResume();
        BackgroundAudioService.setAppForegroundState(true);
        try {
            if (bridge != null && bridge.getWebView() != null) {
                bridge.getWebView().onResume();
                bridge.getWebView().resumeTimers();
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onPause() {
        super.onPause();
        BackgroundAudioService.setAppForegroundState(false);
        try {
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire(180 * 60 * 1000L); // 3 hours max wake lock while playing
            }
            if (bridge != null && bridge.getWebView() != null) {
                bridge.getWebView().onResume();
                bridge.getWebView().resumeTimers();
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onStop() {
        super.onStop();
        BackgroundAudioService.setAppForegroundState(false);
        try {
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire(180 * 60 * 1000L);
            }
            if (bridge != null && bridge.getWebView() != null) {
                bridge.getWebView().onResume();
                bridge.getWebView().resumeTimers();
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        try {
            if (!hasFocus && bridge != null && bridge.getWebView() != null) {
                bridge.getWebView().resumeTimers();
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        if (onDownloadCompleteReceiver != null) {
            try {
                unregisterReceiver(onDownloadCompleteReceiver);
            } catch (Exception ignored) {}
            onDownloadCompleteReceiver = null;
        }
        try {
            Intent intent = new Intent(this, BackgroundAudioService.class);
            intent.setAction(BackgroundAudioService.ACTION_STOP);
            startService(intent);

            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {}
    }
}
