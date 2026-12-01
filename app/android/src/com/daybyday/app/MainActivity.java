package com.daybyday.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.IOException;
import java.io.ByteArrayInputStream;

public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final int PICK_IMAGE = 1;
    private static final int NOTIFICATION_PERMISSION = 2;
    private WebView webView;
    private UpdateController updateController;
    private ValueCallback<Uri[]> fileCallback;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(0xffffffff);
        getWindow().getDecorView().setSystemUiVisibility(android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        webView = new WebView(this);
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.getSettings().setAllowFileAccess(false);
        webView.getSettings().setAllowContentAccess(true);
        updateController = new UpdateController(this, webView);
        webView.addJavascriptInterface(updateController, "NativeUpdates");
        webView.addJavascriptInterface(new ReminderBridge(), "NativeReminders");
        webView.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                return !"https".equals(uri.getScheme()) || !HOST.equals(uri.getHost());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("https".equals(uri.getScheme()) && HOST.equals(uri.getHost())) {
                    String path = uri.getPath();
                    if (path != null && path.startsWith("/assets/") && !path.contains("..")) {
                        String name = path.substring(8);
                        if (name.isEmpty()) name = "index.html";
                        String mime = name.endsWith(".html") ? "text/html" : name.endsWith(".css") ? "text/css" : name.endsWith(".js") ? "application/javascript" : name.endsWith(".svg") ? "image/svg+xml" : name.endsWith(".webmanifest") ? "application/manifest+json" : "application/octet-stream";
                        try { return new WebResourceResponse(mime, "UTF-8", getAssets().open(name)); } catch (IOException ignored) { }
                    }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.setType("image/*");
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                try { startActivityForResult(Intent.createChooser(intent, "选择背景图片"), PICK_IMAGE); return true; }
                catch (ActivityNotFoundException ex) { fileCallback = null; callback.onReceiveValue(null); return true; }
            }
            @Override public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                new AlertDialog.Builder(MainActivity.this).setMessage(message).setPositiveButton("删除", (dialog, which) -> result.confirm()).setNegativeButton("取消", (dialog, which) -> result.cancel()).setOnCancelListener(dialog -> result.cancel()).show();
                return true;
            }
        });
        setContentView(webView);
        webView.loadUrl("https://" + HOST + "/assets/index.html");
    }
    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == PICK_IMAGE && fileCallback != null) {
            fileCallback.onReceiveValue(resultCode == RESULT_OK && data != null && data.getData() != null ? new Uri[]{data.getData()} : null);
            fileCallback = null;
        }
    }
    @Override protected void onDestroy() {
        if (fileCallback != null) { fileCallback.onReceiveValue(null); fileCallback = null; }
        webView.destroy();
        super.onDestroy();
    }
    @Override protected void onResume() {
        super.onResume();
        if (updateController != null) updateController.onResume();
        refreshReminderPermission();
    }

    @Override public void onBackPressed() {
        webView.evaluateJavascript("Boolean(window.goBackInTimeApp && window.goBackInTimeApp())", handled -> {
            if (!"true".equals(handled) && !isFinishing() && !isDestroyed()) super.onBackPressed();
        });
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == NOTIFICATION_PERMISSION) refreshReminderPermission();
    }

    private void refreshReminderPermission() {
        ReminderReceiver.reschedule(this);
        if (webView != null) webView.evaluateJavascript("document.dispatchEvent(new Event('reminderpermission'))", null);
    }

    public final class ReminderBridge {
        @JavascriptInterface public boolean enabled() {
            return ReminderReceiver.enabled(MainActivity.this);
        }

        @JavascriptInterface public void sync(String entries) {
            runOnUiThread(() -> {
                ReminderReceiver.preferences(MainActivity.this).edit().putString("entries", entries).apply();
                ReminderReceiver.reschedule(MainActivity.this);
            });
        }

        @JavascriptInterface public void request() {
            runOnUiThread(() -> {
                ReminderReceiver.ensureChannel(MainActivity.this);
                if (ReminderReceiver.enabled(MainActivity.this)) return;
                android.content.SharedPreferences preferences = ReminderReceiver.preferences(MainActivity.this);
                if (Build.VERSION.SDK_INT >= 33 &&
                        checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED &&
                        (!preferences.getBoolean("permission_requested", false) || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))) {
                    preferences.edit().putBoolean("permission_requested", true).apply();
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFICATION_PERMISSION);
                    return;
                }
                Intent settings = Build.VERSION.SDK_INT >= 26
                        ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())
                        : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()));
                try {
                    startActivity(settings);
                } catch (ActivityNotFoundException ignored) {
                    new AlertDialog.Builder(MainActivity.this).setMessage("请在系统设置中为时光有你开启通知。")
                            .setPositiveButton("知道了", null).show();
                }
            });
        }
    }
}
