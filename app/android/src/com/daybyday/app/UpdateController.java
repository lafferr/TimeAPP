package com.daybyday.app;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONException;
import org.json.JSONObject;

public final class UpdateController {
    private static final String DEFAULT_UPDATE_URL = "https://lafferr.github.io/TimeAPP/update.json";
    private static final String UPDATE_URL_KEY = "update_url";
    private static final int MAX_INFO = 65536;
    private static final long MAX_APK = 150L * 1024 * 1024;
    private final Activity activity;
    private final WebView webView;
    private boolean awaitingPermission;
    private String phase = "idle";
    private String checkedAddress;
    private String detail = "";
    private Release release;

    public UpdateController(Activity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
    }

    @JavascriptInterface public void open() {
        activity.runOnUiThread(() -> {
            String address = address();
            if ("checking".equals(phase) || "downloading".equals(phase) ||
                    (address.equals(checkedAddress) && ("ready".equals(phase) || "permission".equals(phase)))) {
                publish();
                return;
            }
            check(address);
        });
    }

    @JavascriptInterface public void downloadUpdate() {
        activity.runOnUiThread(() -> {
            if (!"available".equals(phase) || release == null) return;
            if (!address().equals(checkedAddress)) {
                report("error", "更新地址已更改，请重新检查。");
                return;
            }
            download(release);
        });
    }

    @JavascriptInterface public void installUpdate() {
        activity.runOnUiThread(() -> {
            if ("ready".equals(phase)) install();
            else if ("permission".equals(phase)) openSystemSettings();
        });
    }

    @JavascriptInterface public String versionName() {
        try {
            return installedPackage().versionName;
        } catch (PackageManager.NameNotFoundException ignored) {
            return "";
        }
    }

    @JavascriptInterface public String defaultAddress() {
        return DEFAULT_UPDATE_URL;
    }

    @JavascriptInterface public String address() {
        String saved = preferences().getString(UPDATE_URL_KEY, "");
        return saved == null || saved.trim().isEmpty() ? DEFAULT_UPDATE_URL : saved.trim();
    }

    @JavascriptInterface public boolean saveAddress(String value) {
        if (value == null || value.length() > 2048) return false;
        String address = value.trim();
        try {
            requireHttps(address);
        } catch (IOException invalid) {
            return false;
        }
        SharedPreferences.Editor editor = preferences().edit();
        if (DEFAULT_UPDATE_URL.equals(address)) editor.remove(UPDATE_URL_KEY);
        else editor.putString(UPDATE_URL_KEY, address);
        editor.apply();
        return true;
    }

    private SharedPreferences preferences() {
        return activity.getPreferences(Activity.MODE_PRIVATE);
    }

    private PackageInfo installedPackage() throws PackageManager.NameNotFoundException {
        return activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
    }

    private boolean active() {
        return !activity.isFinishing() && !activity.isDestroyed();
    }

    private void report(String phase, String detail) {
        this.phase = phase;
        this.detail = detail;
        publish();
    }

    private void publish() {
        if (!active()) return;
        JSONObject message = new JSONObject();
        try {
            message.put("phase", phase);
            message.put("detail", detail);
            if ("available".equals(phase) && release != null) {
                message.put("version", release.name);
                message.put("notes", release.notes);
            }
        } catch (JSONException invalid) {
            throw new IllegalStateException("Could not create update status", invalid);
        }
        String serialized = JSONObject.quote(message.toString()).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
        webView.evaluateJavascript("window.receiveTimeAppUpdate?.(" + serialized + ")", null);
    }

    private static URL requireHttps(String address) throws IOException {
        URL url = new URL(address);
        if (!"https".equalsIgnoreCase(url.getProtocol()) || url.getHost().isEmpty() || url.getUserInfo() != null) {
            throw new IOException("HTTPS required");
        }
        return url;
    }

    private static HttpsURLConnection connect(String address, boolean refresh) throws IOException {
        URL url = requireHttps(address);
        for (int redirects = 0; redirects <= 5; redirects++) {
            HttpsURLConnection connection = (HttpsURLConnection) url.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(30000);
            if (refresh) {
                connection.setUseCaches(false);
                connection.setRequestProperty("Cache-Control", "no-cache");
            }
            try {
                int code = connection.getResponseCode();
                if (code == 200) return connection;
                if (code < 300 || code >= 400) throw new IOException("HTTP " + code);
                String target = connection.getHeaderField("Location");
                if (target == null) throw new IOException("Invalid redirect");
                url = requireHttps(new URL(url, target).toExternalForm());
            } catch (IOException error) {
                connection.disconnect();
                throw error;
            }
            connection.disconnect();
        }
        throw new IOException("Too many redirects");
    }

    private static Release readRelease(String address) throws IOException, JSONException {
        HttpsURLConnection connection = connect(address, true);
        try (InputStream in = connection.getInputStream(); ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            int count;
            while ((count = in.read(buffer)) != -1) {
                if (bytes.size() + count > MAX_INFO) throw new JSONException("Update information too large");
                bytes.write(buffer, 0, count);
            }
            return new Release(new JSONObject(new String(bytes.toByteArray(), StandardCharsets.UTF_8)));
        } finally {
            connection.disconnect();
        }
    }

    private void check(String address) {
        checkedAddress = address;
        release = null;
        report("checking", "正在获取最新版本信息。");
        new Thread(() -> {
            try {
                Release result = readRelease(address);
                int current = installedPackage().versionCode;
                activity.runOnUiThread(() -> {
                    if (!address.equals(address())) {
                        report("error", "更新地址已更改，请重新检查。");
                    } else if (result.code <= current) {
                        report("current", "当前版本 " + versionName() + "，无需更新。");
                    } else {
                        release = result;
                        report("available", "当前版本 " + versionName());
                    }
                });
            } catch (JSONException invalid) {
                reportFailure("更新信息格式有误。请在更新设置中检查地址。");
            } catch (IOException unavailable) {
                reportFailure("无法连接更新站点。请检查网络或更新地址后重试。");
            } catch (PackageManager.NameNotFoundException unavailable) {
                reportFailure("无法读取当前版本。请重新打开应用后重试。");
            }
        }, "timeapp-update-check").start();
    }

    private void reportFailure(String message) {
        activity.runOnUiThread(() -> report("error", message));
    }

    private void download(Release selected) {
        report("downloading", "下载完成后即可安装新版本。");
        new Thread(() -> {
            File temp = null;
            try {
                temp = File.createTempFile("update-download-", ".apk", activity.getCacheDir());
                downloadVerified(selected, temp);
                File verified = temp;
                activity.runOnUiThread(() -> finishDownload(verified, selected));
            } catch (Exception error) {
                if (temp != null) temp.delete();
                reportFailure("下载或校验失败。请检查网络后重试。");
            }
        }, "timeapp-update-download").start();
    }

    private void downloadVerified(Release selected, File temp) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        HttpsURLConnection connection = connect(selected.url, false);
        try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(temp)) {
            byte[] buffer = new byte[16384];
            int count;
            long total = 0;
            while ((count = in.read(buffer)) != -1) {
                total += count;
                if (total > MAX_APK) throw new IOException("APK too large");
                digest.update(buffer, 0, count);
                out.write(buffer, 0, count);
            }
        } finally {
            connection.disconnect();
        }
        StringBuilder hash = new StringBuilder();
        for (byte value : digest.digest()) hash.append(String.format(Locale.ROOT, "%02x", value & 255));
        if (!hash.toString().equalsIgnoreCase(selected.sha256)) throw new IOException("APK checksum mismatch");
        PackageInfo candidate = activity.getPackageManager().getPackageArchiveInfo(temp.getAbsolutePath(), 0);
        if (candidate == null || !activity.getPackageName().equals(candidate.packageName) ||
                candidate.versionCode != selected.code || candidate.versionCode <= installedPackage().versionCode) {
            throw new IOException("Wrong APK or version");
        }
    }

    private File cachedApk() {
        return new File(activity.getCacheDir(), "update.apk");
    }

    private void finishDownload(File temp, Release selected) {
        if (!active()) {
            temp.delete();
            return;
        }
        if (!address().equals(checkedAddress)) {
            temp.delete();
            report("error", "更新地址已更改，请重新检查。");
            return;
        }
        File output = cachedApk();
        if ((output.exists() && !output.delete()) || !temp.renameTo(output)) {
            temp.delete();
            report("error", "无法保存安装包。请检查设备存储空间后重试。");
            return;
        }
        report("ready", "版本 " + selected.name + " 已就绪，请在系统界面确认安装。");
    }

    private boolean canInstall() {
        return Build.VERSION.SDK_INT < 26 || activity.getPackageManager().canRequestPackageInstalls();
    }

    private void install() {
        if (!address().equals(checkedAddress) || !cachedApk().isFile()) {
            report("error", "安装包已失效，请重新检查更新。");
            return;
        }
        if (!canInstall()) {
            report("permission", "请在系统设置中允许时光有你安装应用，然后返回。");
            return;
        }
        try {
            Uri uri = Uri.parse("content://" + activity.getPackageName() + ".updates/update.apk");
            Intent intent = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            activity.startActivity(intent);
        } catch (Exception error) {
            report("error", "无法打开系统安装界面。请检查手机设置。");
        }
    }

    private void openSystemSettings() {
        if (canInstall()) {
            report("ready", "安装包已就绪，请在系统界面确认安装。");
            install();
            return;
        }
        try {
            awaitingPermission = true;
            activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.getPackageName())));
        } catch (Exception error) {
            awaitingPermission = false;
            report("permission", "无法打开设置。请在手机设置中允许时光有你安装应用。");
        }
    }

    public void onResume() {
        if (!awaitingPermission) return;
        awaitingPermission = false;
        if (canInstall()) {
            report("ready", "安装包已就绪，请在系统界面确认安装。");
            install();
        } else {
            report("permission", "尚未获得安装权限。可以再次打开系统设置。");
        }
    }

    private static final class Release {
        final int code;
        final String name;
        final String url;
        final String sha256;
        final String notes;

        Release(JSONObject json) throws JSONException {
            code = json.getInt("versionCode");
            name = json.getString("versionName").trim();
            url = json.getString("apkUrl").trim();
            sha256 = json.getString("sha256").trim();
            notes = json.optString("notes", "").trim();
            if (code < 1 || name.isEmpty() || name.length() > 80 || notes.length() > 4000 ||
                    !sha256.matches("(?i)[0-9a-f]{64}")) throw new JSONException("Invalid update information");
            try {
                requireHttps(url);
            } catch (IOException invalid) {
                throw new JSONException("Invalid APK address");
            }
        }
    }
}
