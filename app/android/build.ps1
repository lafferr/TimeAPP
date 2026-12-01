$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $env:JAVA_HOME -or -not (Test-Path (Join-Path $env:JAVA_HOME 'bin\javac.exe'))) {
    throw 'Set JAVA_HOME to a JDK 21 installation containing bin\javac.exe.'
}
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
$sdkRoot = if ($env:TIMEAPP_SDK_ROOT) { $env:TIMEAPP_SDK_ROOT } elseif ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT } elseif ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $PSScriptRoot 'sdk' }
$tools = Join-Path $sdkRoot 'build-tools\35.0.0'
if (-not (Test-Path (Join-Path $tools 'aapt.exe'))) { $tools = Join-Path $sdkRoot 'build-tools\android-15' }
$platform = Join-Path $sdkRoot 'platforms\android-35\android.jar'
if (-not (Test-Path $platform)) { $platform = Join-Path $sdkRoot 'platform\android-35\android.jar' }
if (-not (Test-Path (Join-Path $tools 'aapt.exe')) -or -not (Test-Path $platform)) {
    throw 'Android SDK Platform 35 and Build-Tools 35.0.0 are required. Set ANDROID_HOME or TIMEAPP_SDK_ROOT.'
}
$build = Join-Path $PSScriptRoot 'build'
New-Item -ItemType Directory -Force "$build\assets", "$build\classes", "$build\dex" | Out-Null
Copy-Item (Join-Path $root 'index.html'), (Join-Path $root 'style.css'), (Join-Path $root 'app.js'), (Join-Path $root 'photos.js'), (Join-Path $root 'lunar-months.js'), (Join-Path $root 'icon.svg'), (Join-Path $root 'manifest.webmanifest') "$build\assets" -Force
& "$env:JAVA_HOME\bin\javac.exe" -encoding UTF-8 -source 8 -target 8 -classpath $platform -d "$build\classes" (Get-ChildItem "$PSScriptRoot\src\com\daybyday\app" -Filter "*.java").FullName
if ($LASTEXITCODE -ne 0) { throw 'Java compilation failed' }
& "$tools\d8.bat" --min-api 24 --lib $platform --output "$build\dex" (Get-ChildItem "$build\classes" -Recurse -Filter '*.class').FullName
if ($LASTEXITCODE -ne 0) { throw 'DEX compilation failed' }
& "$tools\aapt.exe" package -f -M "$PSScriptRoot\AndroidManifest.xml" -S "$PSScriptRoot\res" -A "$build\assets" -I $platform -F "$build\unsigned.apk"
if ($LASTEXITCODE -ne 0) { throw 'Resource packaging failed' }
Push-Location "$build\dex"
try { & "$tools\aapt.exe" add "$build\unsigned.apk" classes.dex; if ($LASTEXITCODE -ne 0) { throw 'DEX packaging failed' } } finally { Pop-Location }
& "$tools\zipalign.exe" -f 4 "$build\unsigned.apk" "$build\aligned.apk"
if ($LASTEXITCODE -ne 0) { throw 'APK alignment failed' }
$signingDir = if ($env:TIMEAPP_SIGNING_DIR) { $env:TIMEAPP_SIGNING_DIR } else { Join-Path $PSScriptRoot 'signing' }
$passwordFile = Join-Path $signingDir 'password.txt'
$keyFile = Join-Path $signingDir 'personal.jks'
if (-not (Test-Path $keyFile) -or -not (Test-Path $passwordFile)) { throw 'Signing key or password is missing. Restore the original signing files before building an update.' }
$env:DAYBYDAY_KEY_PASSWORD = Get-Content -Raw -LiteralPath $passwordFile
& "$tools\apksigner.bat" sign --ks $keyFile --ks-pass env:DAYBYDAY_KEY_PASSWORD --key-pass env:DAYBYDAY_KEY_PASSWORD --out "$root\时光有你.apk" "$build\aligned.apk"
if ($LASTEXITCODE -ne 0) { throw 'APK signing failed' }
& "$tools\apksigner.bat" verify --verbose "$root\时光有你.apk"
if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed' }
Remove-Item Env:DAYBYDAY_KEY_PASSWORD
