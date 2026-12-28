package com.example.dailyapp;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.KeyEvent;
import android.view.View;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * APK 壳：把远程"每日页面"装进 WebView，并支持应用内检查更新。
 * 每日内容仍放在远端（GitHub Pages），装一次内容永远最新；
 * 壳本身有新版本时，会从 GitHub Release 下载 APK 并交给系统安装器。
 */
public class MainActivity extends Activity {

    private WebView webView;

    // 你的 GitHub Pages 地址（每日页面托管在这里）
    private static final String REMOTE_URL =
            "https://wangcyuyan.github.io/daily-apk/index.html";

    // 释放最新版本信息（GitHub Releases API）
    private static final String LATEST_RELEASE_API =
            "https://api.github.com/repos/wangcyuyan/daily-apk/releases/latest";

    // 更新包在应用缓存目录里的文件名（UpdateFileProvider 也会用到）
    static final String UPDATE_APK_NAME = "update.apk";

    // 同一个进程内两次检查之间的最小间隔，避免频繁请求 GitHub API（未登录 60 次/小时/IP）
    private static final long CHECK_INTERVAL_MS = 6L * 60L * 60L * 1000L;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private long lastCheckAt = 0L;
    private boolean updateDialogShowing = false;
    private volatile boolean downloading = false;
    private boolean pendingInstall = false;
    private ValueCallback<Uri[]> filePathCallback = null;
    private static final int REQ_FILE_CHOOSER = 41;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        webView = findViewById(R.id.webview);
        WebSettings ws = webView.getSettings();

        // 远端页面要用 JS 去 fetch data.json，所以必须开 JavaScript
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        // 关键：禁用 WebView 缓存，保证每次拿到的是当天内容，不读旧副本
        ws.setCacheMode(WebSettings.LOAD_NO_CACHE);

        // 布局：按页面 viewport meta 渲染并适配手机宽度，避免 WebView 按宽视口/桌面宽度排版
        ws.setUseWideViewPort(true);
        ws.setLoadWithOverviewMode(true);
        // 页面自带字号设置，这里锁定 WebView 文本缩放，避免系统大字体把版式撑乱
        ws.setTextZoom(100);
        // 手势留给页面（阅读器左右滑动），禁用 WebView 自带缩放与缩放按钮
        ws.setSupportZoom(false);
        ws.setBuiltInZoomControls(false);
        ws.setDisplayZoomControls(false);

        // 加载时先铺上与当前深浅色一致的底色，避免白屏一闪
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        webView.setBackgroundColor(night ? 0xFF14181B : 0xFFF4EFE4);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

        // 在 WebView 内部打开页面，而不是跳到系统浏览器
        webView.setWebViewClient(new WebViewClient());
        // 让页面里的 confirm/alert 和备份导入的「选择文件」在 WebView 里可用
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsAlert(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setMessage(message)
                        .setPositiveButton(android.R.string.ok, (d, w) -> result.confirm())
                        .setOnCancelListener(d -> result.confirm())
                        .show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setMessage(message)
                        .setPositiveButton(android.R.string.ok, (d, w) -> result.confirm())
                        .setNegativeButton(android.R.string.cancel, (d, w) -> result.cancel())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                try {
                    startActivityForResult(Intent.createChooser(intent, "选择文件"), REQ_FILE_CHOOSER);
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
                return true;
            }
        });

        loadLatest();
        maybeCheckForUpdate();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE_CHOOSER) {
            if (filePathCallback == null) return;
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getData() != null) {
                    result = new Uri[] { data.getData() };
                } else if (data.getClipData() != null) {
                    int count = data.getClipData().getItemCount();
                    result = new Uri[count];
                    for (int i = 0; i < count; i++) {
                        result[i] = data.getClipData().getItemAt(i).getUri();
                    }
                }
            }
            filePathCallback.onReceiveValue(result);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    /**
     * 加载最新内容：URL 末尾追加时间戳(?t=...)做"缓存破坏"，
     * 即使 CDN/系统有缓存，也能强制拿到最新一版。
     */
    private void loadLatest() {
        String url = REMOTE_URL + "?t=" + System.currentTimeMillis();
        webView.loadUrl(url);
    }

    /**
     * 回到前台也刷新一次——用户切走再切回，依然看到当天最新。
     * 若刚在系统设置里允许了"安装未知应用"，回来后继续完成安装。
     */
    @Override
    protected void onResume() {
        super.onResume();
        loadLatest();
        maybeCheckForUpdate();
        if (pendingInstall && Build.VERSION.SDK_INT >= 26
                && getPackageManager().canRequestPackageInstalls()) {
            pendingInstall = false;
            if (new File(getCacheDir(), UPDATE_APK_NAME).exists()) {
                installApk();
            }
        }
    }

    /**
     * 物理返回键：先在 WebView 历史里后退，避免一键直接退出 App。
     */
    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK && webView.canGoBack()) {
            webView.goBack();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    // ---------------- 应用内自更新 ----------------

    private void maybeCheckForUpdate() {
        long now = System.currentTimeMillis();
        if (updateDialogShowing || downloading) return;
        if (lastCheckAt != 0L && now - lastCheckAt < CHECK_INTERVAL_MS) return;
        lastCheckAt = now;
        new Thread(this::checkForUpdate, "update-check").start();
    }

    private void checkForUpdate() {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(LATEST_RELEASE_API);
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setRequestProperty("Accept", "application/vnd.github+json");
            conn.setRequestProperty("User-Agent", "daily-apk-android");
            if (conn.getResponseCode() != HttpURLConnection.HTTP_OK) return;
            String body = readAll(conn.getInputStream());
            JSONObject release = new JSONObject(body);
            String remoteVersion = normalizeVersion(release.optString("tag_name", ""));
            String currentVersion = currentVersionName();
            if (compareVersions(remoteVersion, currentVersion) <= 0) return;

            String downloadUrl = "";
            JSONArray assets = release.optJSONArray("assets");
            if (assets != null) {
                for (int i = 0; i < assets.length(); i++) {
                    JSONObject asset = assets.optJSONObject(i);
                    if (asset == null) continue;
                    String name = asset.optString("name", "");
                    if (name.endsWith(".apk")) {
                        downloadUrl = asset.optString("browser_download_url", "");
                        break;
                    }
                }
            }
            if (downloadUrl.isEmpty()) return;
            final String finalUrl = downloadUrl;
            mainHandler.post(() -> showUpdateDialog(remoteVersion, finalUrl));
        } catch (Exception ignored) {
            // 网络失败或解析失败都不打扰用户，下次启动再试
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private String currentVersionName() {
        try {
            PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
            return normalizeVersion(info.versionName);
        } catch (Exception e) {
            return "0.0.0";
        }
    }

    static String normalizeVersion(String version) {
        if (version == null) return "0.0.0";
        String v = version.trim();
        if (v.startsWith("v") || v.startsWith("V")) v = v.substring(1);
        int dash = v.indexOf('-');
        if (dash >= 0) v = v.substring(0, dash);
        return v.isEmpty() ? "0.0.0" : v;
    }

    static int compareVersions(String a, String b) {
        String[] pa = a.split("\\.");
        String[] pb = b.split("\\.");
        int n = Math.max(pa.length, pb.length);
        for (int i = 0; i < n; i++) {
            int x = i < pa.length ? parseIntSafe(pa[i]) : 0;
            int y = i < pb.length ? parseIntSafe(pb[i]) : 0;
            if (x != y) return x < y ? -1 : 1;
        }
        return 0;
    }

    private static int parseIntSafe(String s) {
        try {
            return Integer.parseInt(s.replaceAll("[^0-9]", ""));
        } catch (Exception e) {
            return 0;
        }
    }

    private static String readAll(InputStream in) throws Exception {
        StringBuilder sb = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(in, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) sb.append(line);
        }
        return sb.toString();
    }

    private void showUpdateDialog(String remoteVersion, String downloadUrl) {
        if (isFinishing() || updateDialogShowing) return;
        updateDialogShowing = true;
        new AlertDialog.Builder(this)
                .setTitle("发现新版本 v" + remoteVersion)
                .setMessage("当前版本 " + currentVersionName()
                        + "。\n更新包会下载到本机后交由系统安装，本地数据不会丢失。")
                .setPositiveButton("立即更新", (dialog, which) -> downloadAndInstall(downloadUrl))
                .setNegativeButton("稍后", null)
                .setOnDismissListener(dialog -> updateDialogShowing = false)
                .show();
    }

    private void downloadAndInstall(String downloadUrl) {
        if (downloading) return;
        downloading = true;
        Toast.makeText(this, "正在下载更新…", Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            HttpURLConnection conn = null;
            File apk = new File(getCacheDir(), UPDATE_APK_NAME);
            File temp = new File(getCacheDir(), UPDATE_APK_NAME + ".part");
            try {
                URL url = new URL(downloadUrl);
                conn = (HttpURLConnection) url.openConnection();
                conn.setInstanceFollowRedirects(true);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.setRequestProperty("User-Agent", "daily-apk-android");
                if (conn.getResponseCode() != HttpURLConnection.HTTP_OK) {
                    throw new IllegalStateException("HTTP " + conn.getResponseCode());
                }
                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(temp)) {
                    byte[] buf = new byte[16 * 1024];
                    int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                }
                if (temp.length() <= 0) throw new IllegalStateException("empty apk");
                if (apk.exists()) apk.delete();
                if (!temp.renameTo(apk)) throw new IllegalStateException("rename failed");
                mainHandler.post(() -> {
                    downloading = false;
                    installApk();
                });
            } catch (Exception e) {
                try { temp.delete(); } catch (Exception ignored) { }
                mainHandler.post(() -> {
                    downloading = false;
                    Toast.makeText(this, "下载更新失败，请检查网络后重试", Toast.LENGTH_LONG).show();
                });
            } finally {
                if (conn != null) conn.disconnect();
            }
        }, "update-download").start();
    }

    private void installApk() {
        File apk = new File(getCacheDir(), UPDATE_APK_NAME);
        if (!apk.exists()) {
            Toast.makeText(this, "未找到更新包", Toast.LENGTH_SHORT).show();
            return;
        }
        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            pendingInstall = true;
            new AlertDialog.Builder(this)
                    .setTitle("需要允许安装应用")
                    .setMessage("请在接下来的设置页中允许「毛选」安装未知应用，返回后会自动继续安装。")
                    .setPositiveButton("去设置", (dialog, which) -> {
                        Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                Uri.parse("package:" + getPackageName()));
                        startActivity(intent);
                    })
                    .setNegativeButton("取消", (dialog, which) -> pendingInstall = false)
                    .show();
            return;
        }
        Uri uri = Uri.parse("content://" + UpdateFileProvider.AUTHORITY + "/" + UPDATE_APK_NAME);
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(this, "无法调起系统安装程序", Toast.LENGTH_LONG).show();
        }
    }
}
