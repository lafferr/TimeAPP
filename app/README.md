# 时光有你：源码与构建

这个目录包含 APP 源码、安卓外壳、图标资源、电脑预览和测试。当前发布版本以仓库根目录的 `update.json` 为准。

## 在另一台 Windows 电脑上修改

1. 从 GitHub 下载仓库 ZIP，或克隆仓库；进入本目录 `app`。安装 Node.js 以便预览和测试。
2. 修改 `index.html`、`style.css`、`app.js`；安卓代码位于 `android/src`，图标位于 `android/res`。
3. 双击 `启动电脑预览.cmd`，或在 `app` 目录执行 `node preview.js`，访问 http://127.0.0.1:37841/。电脑预览和手机各自保存数据。
4. 运行 `node --test app.test.js app.integration.test.js`。

## 在 Windows 上构建安卓 APK

需要安装 JDK 21、PowerShell 7 和 Android SDK Platform 35、Android SDK Build-Tools 35.0.0。可使用 Android Studio 的 SDK Manager 安装这两个组件。下面的路径仅作示例，应替换成自己电脑的实际路径。

1. 从安全的私人备份恢复原来的 `personal.jks` 和 `password.txt` 到本机一个私人目录。它们没有上传到 GitHub，也绝对不要上传。没有原签名，生成的应用无法覆盖更新原来的 APP。
2. 在 PowerShell 中进入 `app` 目录，设置路径（当前窗口有效）：

```powershell
$env:JAVA_HOME = 'C:\实际路径\jdk-21'
$env:ANDROID_HOME = 'C:\实际路径\Android\Sdk'
$env:TIMEAPP_SIGNING_DIR = 'C:\实际路径\私人的签名备份'
pwsh -NoProfile -File .\android\build.ps1
```

`JAVA_HOME` 下须有 `bin\javac.exe`；`ANDROID_HOME` 下须有 `platforms\android-35\android.jar` 和 `build-tools\35.0.0`。也可以使用 `ANDROID_SDK_ROOT`，或设置 `TIMEAPP_SDK_ROOT` 覆盖默认 SDK 路径。签名目录也可以恢复为 `app/android/signing`，此时无需设置 `TIMEAPP_SIGNING_DIR`。不要重新生成签名。

3. 构建输出为本目录的 `时光有你.apk`。它应与已安装应用包名、签名一致，且正式发布新版时 `android/AndroidManifest.xml` 的 `versionCode` 必须增加。

## 手动发布新版本

1. 修改 `android/AndroidManifest.xml` 中的 `versionCode` 和 `versionName`，在本地验证并用原密钥构建 APK。
2. 将生成的 APK 复制到仓库根目录下 `releases/`，例如 `releases/app-1.6.apk`。
3. 用 `Get-FileHash -Algorithm SHA256 -LiteralPath .\时光有你.apk` 取得文件哈希。修改仓库根目录 `update.json`：填写与 APK 相同的版本号、APK HTTPS 地址、哈希和更新说明。例如 `https://lafferr.github.io/TimeAPP/releases/app-1.6.apk`。
4. 更新仓库根目录 `index.html` 中的显示版本与下载链接。将本次源码改动同步到 `app/`，一起提交 APK、`update.json` 和首页，推送后等 GitHub Pages 部署。
5. 在浏览器检查 `https://lafferr.github.io/TimeAPP/update.json`，并在手机上点击“检查更新”。安装由安卓系统确认。

根目录旧的 `app-1.4.apk`、`app-1.5.apk` 和 `update.json` 保留以兼容已有链接；新安装包统一放 `releases/`。版本信息、APK 和本仓库均公开，不要上传签名材料、密码或个人记录。手机纪念日数据保存在手机本地，不包含在这个仓库。
