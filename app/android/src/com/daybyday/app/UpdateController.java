package com.daybyday.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.text.InputType;
import android.webkit.JavascriptInterface;
import android.widget.EditText;
import org.json.JSONObject;
import org.json.JSONException;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.security.MessageDigest;
import javax.net.ssl.HttpsURLConnection;

public final class UpdateController {
    private static final String DEFAULT_UPDATE_URL = "https://lafferr.github.io/TimeAPP/update.json";
    private static final String UPDATE_URL_KEY = "update_url";
    private static final int MAX_INFO = 65536;
    private static final long MAX_APK = 150L * 1024 * 1024;
    private final Activity activity;
    private boolean awaitingPermission;
    public UpdateController(Activity activity) { this.activity = activity; }

    @JavascriptInterface public void open() { activity.runOnUiThread(() -> check(activeAddress())); }

    @JavascriptInterface public void settings() { activity.runOnUiThread(this::askAddress); }

    @JavascriptInterface public String versionName() {
        try {
            return activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException ignored) {
            return "";
        }
    }

    private SharedPreferences preferences() {
        return activity.getPreferences(Activity.MODE_PRIVATE);
    }

    private String activeAddress() {
        String saved = preferences().getString(UPDATE_URL_KEY, "");
        return saved == null || saved.trim().isEmpty() ? DEFAULT_UPDATE_URL : saved.trim();
    }

    private void askAddress() {
        EditText input = new EditText(activity);
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setHint("https://…/update.json");
        input.setText(activeAddress());
        AlertDialog dialog = new AlertDialog.Builder(activity).setTitle("更新设置")
                .setMessage("当前版本 " + versionName() + "\n更新地址仅保存在本机。")
                .setView(input)
                .setNegativeButton("取消", null)
                .setNeutralButton("恢复默认", null)
                .setPositiveButton("保存", null)
                .show();
        dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(button -> input.setText(DEFAULT_UPDATE_URL));
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(button -> {
            String address = input.getText().toString().trim();
            try {
                requireHttps(address);
            } catch (IOException invalid) {
                input.setError("请输入有效的 HTTPS 更新地址");
                return;
            }
            SharedPreferences.Editor editor = preferences().edit();
            if (DEFAULT_UPDATE_URL.equals(address)) editor.remove(UPDATE_URL_KEY);
            else editor.putString(UPDATE_URL_KEY, address);
            editor.apply();
            dialog.dismiss();
        });
    }
    private static URL requireHttps(String address) throws IOException {
        URL url = new URL(address);
        if (!"https".equalsIgnoreCase(url.getProtocol()) || url.getHost().isEmpty() || url.getUserInfo() != null) throw new IOException("HTTPS required");
        return url;
    }
    private static HttpsURLConnection connect(String address, boolean refresh) throws IOException {
        URL url = requireHttps(address);
        for (int redirects = 0; redirects <= 5; redirects++) {
            HttpsURLConnection connection = (HttpsURLConnection) url.openConnection();
            connection.setInstanceFollowRedirects(false); connection.setConnectTimeout(15000); connection.setReadTimeout(30000);
            if (refresh) {
                connection.setUseCaches(false);
                connection.setRequestProperty("Cache-Control", "no-cache");
            }
            int code = connection.getResponseCode();
            if (code >= 300 && code < 400) {
                String location = connection.getHeaderField("Location"); connection.disconnect();
                if (location == null) throw new IOException("Invalid redirect");
                url = requireHttps(new URL(url, location).toExternalForm()); continue;
            }
            if (code != 200) { connection.disconnect(); throw new IOException("HTTP " + code); }
            return connection;
        }
        throw new IOException("Too many redirects");
    }
    private void check(String address) {
        AlertDialog progress = new AlertDialog.Builder(activity).setMessage("正在检查更新…").setCancelable(false).create(); progress.show();
        new Thread(() -> {
            try {
                HttpsURLConnection connection = connect(address, true);
                byte[] bytes;
                try (InputStream in = connection.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    byte[] buffer = new byte[4096]; int count, total = 0;
                    while ((count = in.read(buffer)) != -1) { total += count; if (total > MAX_INFO) throw new JSONException("Update information too large"); out.write(buffer, 0, count); }
                    bytes = out.toByteArray();
                } finally { connection.disconnect(); }
                JSONObject json = new JSONObject(new String(bytes, "UTF-8"));
                int versionCode = json.getInt("versionCode");
                String versionName = json.getString("versionName").trim();
                String apkUrl = json.getString("apkUrl").trim();
                String sha256 = json.getString("sha256").trim();
                String notes = json.optString("notes", "").trim();
                if (versionCode < 1 || versionName.isEmpty() || versionName.length() > 80 || notes.length() > 4000 || !sha256.matches("(?i)[0-9a-f]{64}")) throw new JSONException("Invalid update information");
                try { requireHttps(apkUrl); }
                catch (IOException invalid) { throw new JSONException("Invalid APK address"); }
                int current = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0).versionCode;
                activity.runOnUiThread(() -> {
                    progress.dismiss(); if (activity.isFinishing()) return;
                    if (versionCode <= current) { new AlertDialog.Builder(activity).setTitle("检查更新").setMessage("当前已是最新版本（" + versionName() + "）。").setPositiveButton("知道了", null).show(); return; }
                    new AlertDialog.Builder(activity).setTitle("发现新版本 " + versionName)
                        .setMessage(notes.isEmpty() ? "发现新版本，是否下载？" : notes)
                        .setNegativeButton("以后再说", null).setPositiveButton("下载更新", (d, w) -> download(apkUrl, sha256, versionCode)).show();
                });
            } catch (JSONException invalid) {
                checkFailed(progress, "更新信息格式有误，请在“更新设置”确认地址指向 update.json。");
            } catch (IOException unavailable) {
                checkFailed(progress, "无法连接更新站点，请检查网络后重试，或在“更新设置”确认地址。");
            } catch (PackageManager.NameNotFoundException unavailable) {
                checkFailed(progress, "无法读取当前版本，请重新打开应用后重试。");
            }
        }).start();
    }

    private void checkFailed(AlertDialog progress, String message) {
        activity.runOnUiThread(() -> {
            progress.dismiss();
            if (!activity.isFinishing()) showError(message);
        });
    }
    private void download(String url, String expectedHash, int expectedVersion) {
        AlertDialog progress = new AlertDialog.Builder(activity).setMessage("正在下载更新，请稍候…").setCancelable(false).create(); progress.show();
        new Thread(() -> {
            File temp = new File(activity.getCacheDir(), "update-download.apk");
            File output = new File(activity.getCacheDir(), "update.apk");
            try {
                HttpsURLConnection connection = connect(url, false);
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(temp)) {
                    byte[] buffer = new byte[16384]; int count; long total = 0;
                    while ((count = in.read(buffer)) != -1) { total += count; if (total > MAX_APK) throw new IOException("APK too large"); digest.update(buffer, 0, count); out.write(buffer, 0, count); }
                } finally { connection.disconnect(); }
                StringBuilder hash = new StringBuilder(); for (byte b : digest.digest()) hash.append(String.format(java.util.Locale.ROOT, "%02x", b & 255));
                if (!hash.toString().equalsIgnoreCase(expectedHash)) throw new IOException("APK checksum mismatch");
                android.content.pm.PackageInfo info = activity.getPackageManager().getPackageArchiveInfo(temp.getAbsolutePath(), 0);
                int current = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0).versionCode;
                if (info == null || !activity.getPackageName().equals(info.packageName) || info.versionCode != expectedVersion || info.versionCode <= current) throw new IOException("Wrong APK or version");
                if (output.exists() && !output.delete()) throw new IOException("Cannot replace APK");
                if (!temp.renameTo(output)) throw new IOException("Cannot save APK");
                activity.runOnUiThread(() -> { progress.dismiss(); if (!activity.isFinishing()) new AlertDialog.Builder(activity).setTitle("下载完成").setMessage("请通过安卓系统界面确认安装更新。") .setNegativeButton("稍后", null).setPositiveButton("安装", (d, w) -> install()).show(); });
            } catch (Exception e) { temp.delete(); activity.runOnUiThread(() -> { progress.dismiss(); if (!activity.isFinishing()) showError("下载或校验失败，请检查网络、APK 和 SHA-256 是否正确。"); }); }
        }).start();
    }
    private void install() {
        if (Build.VERSION.SDK_INT >= 26 && !activity.getPackageManager().canRequestPackageInstalls()) {
            new AlertDialog.Builder(activity).setTitle("允许安装更新").setMessage("请在系统设置中允许本应用安装未知应用，然后返回。")
                .setNegativeButton("取消", null).setPositiveButton("前往设置", (d, w) -> {
                    try { awaitingPermission = true; activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.getPackageName()))); }
                    catch (Exception e) { awaitingPermission = false; showError("无法打开安装权限设置，请手动前往系统设置。"); }
                }).show(); return;
        }
        try {
            Uri uri = Uri.parse("content://" + activity.getPackageName() + ".updates/update.apk");
            Intent intent = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            activity.startActivity(intent);
        } catch (Exception e) { showError("无法打开系统安装界面，请检查手机设置。"); }
    }
    public void onResume() {
        if (awaitingPermission) {
            awaitingPermission = false;
            if (Build.VERSION.SDK_INT < 26 || activity.getPackageManager().canRequestPackageInstalls()) install();
            else showError("尚未允许安装更新，可再次检查更新并重试。");
        }
    }
    private void showError(String message) { new AlertDialog.Builder(activity).setTitle("检查更新").setMessage(message).setPositiveButton("知道了", null).show(); }
}
