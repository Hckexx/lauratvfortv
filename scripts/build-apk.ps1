<#
  Builds a lightweight, signed Android TV / Fire TV APK for LauraTV from a short Windows workspace (C:\ltv).

  Usage (from the project root in PowerShell):
    powershell -ExecutionPolicy Bypass -File .\scripts\build-apk.ps1            # signed release APK (default)
    powershell -ExecutionPolicy Bypass -File .\scripts\build-apk.ps1 -Mode debug
    powershell -ExecutionPolicy Bypass -File .\scripts\build-apk.ps1 -Clean     # wipe C:\ltv and rebuild fresh

  Signing:
    Reads your existing release keystore properties from ~\.gradle\gradle.properties:
      LAURATV_STORE_FILE, LAURATV_STORE_PASSWORD, LAURATV_KEY_ALIAS, LAURATV_KEY_PASSWORD
    If those are not present, falls back cleanly to debug signing.

  Output:
    .\dist-apk\LauraTV-TV-<version>-vc<versionCode>-<mode>.apk
#>

param(
  [ValidateSet('release', 'debug')] [string] $Mode = 'release',
  [string] $Work = 'C:\ltv',
  [int] $VersionCode = 26,
  [switch] $Clean
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$pkg = Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
$version = $pkg.version
$gradleVersion = '8.9'

function Write-Utf8NoBom([string] $Path, [string] $Content) {
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($Path, $Content, $utf8NoBom)
}

Write-Host "=== LauraTV for TV $version (versionCode $VersionCode) - $Mode APK ===" -ForegroundColor Cyan

# --- 1. Detect Android SDK --------------------------------------------------------------------
$sdk = @(
  $env:ANDROID_HOME,
  $env:ANDROID_SDK_ROOT,
  (Join-Path $env:LOCALAPPDATA 'Android\Sdk')
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1

if (-not $sdk) {
  throw 'Android SDK not found. Install Android Studio SDK and run .\scripts\setup-android-sdk.ps1 first.'
}
$env:ANDROID_HOME = $sdk
Write-Host "Android SDK: $sdk" -ForegroundColor DarkGray

# --- 2. Detect JDK 17-23 ----------------------------------------------------------------------
function Get-JdkMajor([string] $jdkPath) {
  if (-not $jdkPath) { return $null }
  if (-not (Test-Path -LiteralPath (Join-Path $jdkPath 'bin\java.exe'))) { return $null }
  $rel = Join-Path $jdkPath 'release'
  if (Test-Path $rel) {
    $line = Get-Content $rel | Where-Object { $_ -like 'JAVA_VERSION=*' } | Select-Object -First 1
    if ($line -match '"(\d+)') { return [int]$Matches[1] }
  }
  return $null
}

$jdkSearch = @(
  $env:JAVA_HOME,
  'C:\Program Files\Android\Android Studio\jbr',
  (Join-Path $env:LOCALAPPDATA 'Programs\Android Studio\jbr')
) + (
  @(
    'C:\Program Files\Eclipse Adoptium\jdk-*',
    'C:\Program Files\Java\jdk-*',
    'C:\Program Files\Microsoft\jdk-*'
  ) | ForEach-Object { Get-Item $_ -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FullName }
)

$chosenJdk = $null
foreach ($cand in ($jdkSearch | Where-Object { $_ } | Select-Object -Unique)) {
  $maj = Get-JdkMajor $cand
  if ($maj -ge 17 -and $maj -le 23) {
    $chosenJdk = $cand
    break
  }
}
if (-not $chosenJdk) {
  throw 'No compatible JDK (17-23) found. Install Android Studio or Adoptium JDK 21 and set JAVA_HOME.'
}
$env:JAVA_HOME = $chosenJdk
$env:Path = "$(Join-Path $chosenJdk 'bin');$env:Path"
Write-Host "JDK: $chosenJdk" -ForegroundColor DarkGray

# --- 3. Build Vite Web Bundle -----------------------------------------------------------------
Push-Location $root
try {
  if (-not (Test-Path (Join-Path $root 'node_modules'))) {
    Write-Host 'Installing npm dependencies...' -ForegroundColor Cyan
    npm install
    if ($LASTEXITCODE -ne 0) { throw 'npm install failed.' }
  }

  # Without .env the app is built with NO server settings: no update check, no active-user count, no watch time.
  $envFile = Join-Path $root '.env'
  $envText = if (Test-Path $envFile) { Get-Content $envFile -Raw } else { '' }
  if ($envText -notmatch '(?m)^\s*VITE_RELEASES_SUPABASE_URL\s*=\s*\S+' -or $envText -notmatch '(?m)^\s*VITE_RELEASES_SUPABASE_ANON_KEY\s*=\s*\S+') {
    throw "STOP: .env is missing or has no VITE_RELEASES_SUPABASE_URL / VITE_RELEASES_SUPABASE_ANON_KEY. Copy your .env into $root and build again (an APK built without it cannot check updates or report anything)."
  }

  Write-Host 'Running TypeScript check...' -ForegroundColor Cyan
  npm run lint
  if ($LASTEXITCODE -ne 0) { throw 'TypeScript check failed.' }

  Write-Host 'Building optimized production web bundle (dist/)...' -ForegroundColor Cyan
  npm run build
  if ($LASTEXITCODE -ne 0) { throw 'npm run build failed.' }
} finally {
  Pop-Location
}

$distDir = Join-Path $root 'dist'
if (-not (Test-Path (Join-Path $distDir 'index.html'))) {
  throw "Expected dist\index.html was not produced."
}

# --- 4. Prepare Short Android Gradle Workspace (C:\ltv) ---------------------------------------
if ($Clean -and (Test-Path $Work)) {
  Write-Host "Cleaning workspace $Work..." -ForegroundColor Yellow
  Remove-Item -Recurse -Force $Work
}

$appDir = Join-Path $Work 'app'
$srcMain = Join-Path $appDir 'src\main'
$javaDir = Join-Path $srcMain 'java\in\lauratv\tv'
$assetsWww = Join-Path $srcMain 'assets\www'
$resDir = Join-Path $srcMain 'res'
$resValues = Join-Path $resDir 'values'
$resAnyDpi = Join-Path $resDir 'mipmap-anydpi-v26'
$resDrawXhdpi = Join-Path $resDir 'drawable-xhdpi'
$resDrawXxxhdpi = Join-Path $resDir 'drawable-xxxhdpi'

$densities = @(
  @{ Name = 'mdpi';    Legacy = 48;  Adaptive = 108 },
  @{ Name = 'hdpi';    Legacy = 72;  Adaptive = 162 },
  @{ Name = 'xhdpi';   Legacy = 96;  Adaptive = 216 },
  @{ Name = 'xxhdpi';  Legacy = 144; Adaptive = 324 },
  @{ Name = 'xxxhdpi'; Legacy = 192; Adaptive = 432 }
)

$dirsToCreate = @($Work, $appDir, $javaDir, $assetsWww, $resValues, $resAnyDpi, $resDrawXhdpi, $resDrawXxxhdpi)
foreach ($d in $densities) {
  $dirsToCreate += (Join-Path $resDir ("mipmap-" + $d.Name))
}
foreach ($dir in $dirsToCreate) {
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
}

# Copy Vite dist/ -> Android assets/www/
Write-Host 'Bundling dist/ into Android TV assets...' -ForegroundColor Cyan
Remove-Item -Recurse -Force $assetsWww
New-Item -ItemType Directory -Force -Path $assetsWww | Out-Null
Copy-Item -Recurse -Force (Join-Path $distDir '*') $assetsWww

# --- 5. Generate Proper Mobile-Dimension Adaptive Icons & Leanback TV Banner ------------------
Write-Host 'Generating standard Android mobile icons (mdpi-xxxhdpi + adaptive) and TV banners...' -ForegroundColor Cyan
Add-Type -AssemblyName System.Drawing

function Save-ResizedPng([string] $SrcPath, [string] $DestPath, [int] $Width, [int] $Height) {
  $srcImg = [System.Drawing.Image]::FromFile($SrcPath)
  try {
    $bmp = New-Object System.Drawing.Bitmap($Width, $Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    try {
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      try {
        $g.Clear([System.Drawing.Color]::Transparent)
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
        $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
        $g.DrawImage($srcImg, 0, 0, $Width, $Height)
      } finally { $g.Dispose() }
      $bmp.Save($DestPath, [System.Drawing.Imaging.ImageFormat]::Png)
    } finally { $bmp.Dispose() }
  } finally { $srcImg.Dispose() }
}

function Save-LegacyLauncherIcon([string] $AdaptiveSrc, [string] $DestPath, [int] $Size, [bool] $Round) {
  # Composites the 1024x1024 mobile adaptive foreground onto #0D0F12 with safe mobile padding
  # (cropping the centered 74% region so the logo matches Android's 72dp/108dp adaptive scale
  # and never appears zoomed-in or clipped on TV or mobile launchers).
  $srcImg = [System.Drawing.Image]::FromFile($AdaptiveSrc)
  try {
    $bmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    try {
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      try {
        $g.Clear([System.Drawing.Color]::Transparent)
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
        $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality

        $clipPath = $null
        if ($Round) {
          $clipPath = New-Object System.Drawing.Drawing2D.GraphicsPath
          $clipPath.AddEllipse(0, 0, $Size, $Size)
          $g.SetClip($clipPath)
        }

        $bgColor = [System.Drawing.Color]::FromArgb(255, 13, 15, 18) # #0D0F12 (same as mobile app)
        $bgBrush = New-Object System.Drawing.SolidBrush($bgColor)
        try {
          $g.FillRectangle($bgBrush, 0, 0, $Size, $Size)
        } finally { $bgBrush.Dispose() }

        $cropSize = [int]([math]::Round([math]::Min($srcImg.Width, $srcImg.Height) * 0.74))
        $cropX = [int]([math]::Round(($srcImg.Width - $cropSize) / 2))
        $cropY = [int]([math]::Round(($srcImg.Height - $cropSize) / 2))
        $srcRect = New-Object System.Drawing.Rectangle($cropX, $cropY, $cropSize, $cropSize)
        $dstRect = New-Object System.Drawing.Rectangle(0, 0, $Size, $Size)
        $g.DrawImage($srcImg, $dstRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)

        if ($clipPath) { $clipPath.Dispose() }
      } finally { $g.Dispose() }
      $bmp.Save($DestPath, [System.Drawing.Imaging.ImageFormat]::Png)
    } finally { $bmp.Dispose() }
  } finally { $srcImg.Dispose() }
}

$adaptiveSrc = Join-Path $root 'assets\adaptive-icon.png'
$iconSrc = Join-Path $root 'assets\icon.png'
$bannerSrc = Join-Path $root 'assets\tv-banner.png'

$hasIcon = $false
if (Test-Path $adaptiveSrc) {
  $hasIcon = $true
  foreach ($d in $densities) {
    $mipDir = Join-Path $resDir ("mipmap-" + $d.Name)
    # 108dp adaptive icon foreground (exact mobile standard: 108/162/216/324/432 px)
    Save-ResizedPng $adaptiveSrc (Join-Path $mipDir 'ic_launcher_foreground.png') $d.Adaptive $d.Adaptive
    # 48dp legacy square & round icons (exact mobile standard: 48/72/96/144/192 px)
    Save-LegacyLauncherIcon $adaptiveSrc (Join-Path $mipDir 'ic_launcher.png') $d.Legacy $false
    Save-LegacyLauncherIcon $adaptiveSrc (Join-Path $mipDir 'ic_launcher_round.png') $d.Legacy $true
  }

  $adaptiveXml = @'
<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
'@
  Write-Utf8NoBom (Join-Path $resAnyDpi 'ic_launcher.xml') $adaptiveXml
  Write-Utf8NoBom (Join-Path $resAnyDpi 'ic_launcher_round.xml') $adaptiveXml
} elseif (Test-Path $iconSrc) {
  $hasIcon = $true
  foreach ($d in $densities) {
    $mipDir = Join-Path $resDir ("mipmap-" + $d.Name)
    Save-ResizedPng $iconSrc (Join-Path $mipDir 'ic_launcher.png') $d.Legacy $d.Legacy
    Save-ResizedPng $iconSrc (Join-Path $mipDir 'ic_launcher_round.png') $d.Legacy $d.Legacy
  }
}

$hasBanner = $false
if (Test-Path $bannerSrc) {
  $hasBanner = $true
  # Official Android TV Leanback banner dimensions: 320x180 (xhdpi) and 640x360 (xxxhdpi)
  Save-ResizedPng $bannerSrc (Join-Path $resDrawXhdpi 'tv_banner.png') 320 180
  Save-ResizedPng $bannerSrc (Join-Path $resDrawXxxhdpi 'tv_banner.png') 640 360
}

# --- 6. Write Gradle & Android Resources ------------------------------------------------------
$escapedSdk = $sdk.Replace('\', '\\')
Write-Utf8NoBom (Join-Path $Work 'local.properties') "sdk.dir=$escapedSdk`n"

Write-Utf8NoBom (Join-Path $Work 'gradle.properties') @'
org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
android.nonTransitiveRClass=true
'@

Write-Utf8NoBom (Join-Path $Work 'settings.gradle.kts') @'
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "LauraTV-TV"
include(":app")
'@

Write-Utf8NoBom (Join-Path $Work 'build.gradle.kts') @'
plugins {
    id("com.android.application") version "8.7.3" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
}
'@

Write-Utf8NoBom (Join-Path $appDir 'build.gradle.kts') @"
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "in.lauratv.tv"
    compileSdk = 35

    defaultConfig {
        applicationId = "in.lauratv.tv"
        minSdk = 24
        targetSdk = 35
        versionCode = $VersionCode
        versionName = "$version"
    }

    signingConfigs {
        create("release") {
            val store = project.findProperty("LAURATV_STORE_FILE")?.toString()
            if (!store.isNullOrBlank()) {
                storeFile = file(store)
                storePassword = project.findProperty("LAURATV_STORE_PASSWORD")?.toString() ?: ""
                keyAlias = project.findProperty("LAURATV_KEY_ALIAS")?.toString() ?: ""
                keyPassword = project.findProperty("LAURATV_KEY_PASSWORD")?.toString() ?: ""
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            val hasReleaseKey = !project.findProperty("LAURATV_STORE_FILE")?.toString().isNullOrBlank()
            signingConfig = if (hasReleaseKey) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
        }
        debug {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.webkit:webkit:1.12.1")
}
"@

Write-Utf8NoBom (Join-Path $resValues 'strings.xml') @'
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">LauraTV</string>
</resources>
'@

Write-Utf8NoBom (Join-Path $resValues 'colors.xml') @'
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#0D0F12</color>
</resources>
'@

Write-Utf8NoBom (Join-Path $resValues 'styles.xml') @'
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.LauraTV" parent="@android:style/Theme.NoTitleBar.Fullscreen">
        <item name="android:windowBackground">#090B0F</item>
    </style>
</resources>
'@

$iconAttr = if ($hasIcon) { 'android:icon="@mipmap/ic_launcher"' } else { '' }
$roundIconAttr = if ($hasIcon) { 'android:roundIcon="@mipmap/ic_launcher_round"' } else { '' }
$bannerAttr = if ($hasBanner) { 'android:banner="@drawable/tv_banner"' } else { '' }

Write-Utf8NoBom (Join-Path $srcMain 'AndroidManifest.xml') @"
<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />

    <uses-feature android:name="android.software.leanback" android:required="false" />
    <uses-feature android:name="android.hardware.touchscreen" android:required="false" />

    <application
        android:label="@string/app_name"
        $iconAttr
        $roundIconAttr
        $bannerAttr
        android:hardwareAccelerated="true"
        android:usesCleartextTraffic="true"
        android:theme="@style/Theme.LauraTV">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:screenOrientation="sensorLandscape"
            android:launchMode="singleTask"
            android:windowSoftInputMode="adjustPan|stateHidden"
            android:configChanges="keyboard|keyboardHidden|navigation|orientation|screenSize|screenLayout|smallestScreenSize|uiMode">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
                <category android:name="android.intent.category.LEANBACK_LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
"@

# Single-quoted here-string so Kotlin backticks (`in`) and $template strings stay 100% verbatim
Write-Utf8NoBom (Join-Path $javaDir 'MainActivity.kt') @'
package `in`.lauratv.tv

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.graphics.Color
import android.os.Bundle
import android.os.Build
import android.os.SystemClock
import android.text.InputFilter
import android.text.InputType
import android.view.Gravity
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.inputmethod.InputMethodManager
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

class MainActivity : Activity() {
    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null

    private val adBlockedHosts = listOf(
        "doubleclick.net", "googlesyndication.com", "popads.net", "popcash.net",
        "exoclick.com", "juicyads.com", "trafficjunky.com", "propellerads.com",
        "adsterra.com", "hilltopads.net", "onclickads.net", "monetag.com"
    )

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        hideSystemUi()

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#090B0F"))
        }

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#090B0F"))
            isFocusable = true
            isFocusableInTouchMode = true
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                mediaPlaybackRequiresUserGesture = false
                mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
                setSupportMultipleWindows(false)
                javaScriptCanOpenWindowsAutomatically = false
                loadWithOverviewMode = true
                useWideViewPort = true
                cacheMode = WebSettings.LOAD_DEFAULT
            }

            addJavascriptInterface(object {
                @JavascriptInterface
                fun exitApp() {
                    this@MainActivity.runOnUiThread { finish() }
                }

                // The real installed version, so update checks never depend on a hard-coded number
                @JavascriptInterface
                fun appVersion(): String {
                    return try {
                        val pi = this@MainActivity.packageManager.getPackageInfo(this@MainActivity.packageName, 0)
                        val code = if (Build.VERSION.SDK_INT >= 28) pi.longVersionCode else pi.versionCode.toLong()
                        "$code|${pi.versionName}"
                    } catch (e: Throwable) {
                        ""
                    }
                }

                // The D-pad reaches the page as fake key events, so Android never opens the keyboard by itself
                @JavascriptInterface
                fun showKeyboard() {
                    this@MainActivity.runOnUiThread {
                        if (!webView.hasFocus()) {
                            webView.requestFocus()
                        }
                        val imm = this@MainActivity.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
                        imm.showSoftInput(webView, InputMethodManager.SHOW_IMPLICIT)
                        // Some Fire TV builds ignore the first request while focus settles, so retry once without toggling closed.
                        webView.postDelayed({
                            if (!imm.isActive(webView)) {
                                imm.showSoftInput(webView, InputMethodManager.SHOW_FORCED)
                            }
                        }, 200)
                    }
                }

                // A native text box. The WebView keyboard is unreliable with a D-pad remote, so the page asks
                // Android for the text instead and gets the answer back through __nativeTextResult.
                @JavascriptInterface
                fun promptText(requestId: String, title: String, initial: String, hintText: String, maxLen: Int, kind: String) {
                    this@MainActivity.runOnUiThread {
                        val pad = (24 * resources.displayMetrics.density).toInt()
                        val input = EditText(this@MainActivity).apply {
                            setText(initial)
                            setSelection(text.length)
                            hint = hintText
                            setSingleLine(true)
                            inputType = when (kind) {
                                "password" -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
                                "number" -> InputType.TYPE_CLASS_NUMBER
                                "url" -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
                                "search" -> InputType.TYPE_CLASS_TEXT
                                else -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_WORDS
                            }
                            imeOptions = EditorInfo.IME_ACTION_DONE
                            if (maxLen > 0) filters = arrayOf(InputFilter.LengthFilter(maxLen))
                            textSize = 22f
                            gravity = Gravity.START
                        }
                        val box = FrameLayout(this@MainActivity).apply {
                            setPadding(pad, pad / 2, pad, 0)
                            addView(input, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
                        }
                        var answered = false
                        fun answer(text: String?) {
                            if (answered) return
                            answered = true
                            val js = if (text == null) "null" else JSONObject.quote(text)
                            webView.evaluateJavascript("window.__nativeTextResult && window.__nativeTextResult(" + JSONObject.quote(requestId) + "," + js + ")", null)
                        }
                        val dialog = AlertDialog.Builder(this@MainActivity, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                            .setTitle(title)
                            .setView(box)
                            .setPositiveButton("OK") { _, _ -> answer(input.text.toString()) }
                            .setNegativeButton("Cancel") { _, _ -> answer(null) }
                            .setOnDismissListener { answer(null) }
                            .create()
                        input.setOnEditorActionListener { _, actionId, _ ->
                            if (actionId == EditorInfo.IME_ACTION_DONE || actionId == EditorInfo.IME_ACTION_GO || actionId == EditorInfo.IME_ACTION_SEARCH) {
                                answer(input.text.toString())
                                dialog.dismiss()
                                true
                            } else false
                        }
                        dialog.window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE)
                        dialog.show()
                        input.requestFocus()
                        input.postDelayed({
                            val imm = this@MainActivity.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
                            imm.showSoftInput(input, InputMethodManager.SHOW_IMPLICIT)
                        }, 200)
                    }
                }

                @JavascriptInterface
                fun hideKeyboard() {
                    this@MainActivity.runOnUiThread {
                        val imm = this@MainActivity.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
                        imm.hideSoftInputFromWindow(webView.windowToken, 0)
                    }
                }

                // Real touch tap at a fraction of the screen (reaches inside cross-origin player iframes & activates WebView IME)
                @JavascriptInterface
                fun tap(fx: Double, fy: Double) {
                    this@MainActivity.runOnUiThread {
                        if (webView.width <= 0 || webView.height <= 0) return@runOnUiThread
                        val x = (fx * webView.width).toFloat()
                        val y = (fy * webView.height).toFloat()
                        val t = SystemClock.uptimeMillis()
                        val down = MotionEvent.obtain(t, t, MotionEvent.ACTION_DOWN, x, y, 0)
                        down.source = InputDevice.SOURCE_TOUCHSCREEN
                        webView.dispatchTouchEvent(down)
                        down.recycle()
                        webView.postDelayed({
                            val t2 = SystemClock.uptimeMillis()
                            val up = MotionEvent.obtain(t2 - 70, t2, MotionEvent.ACTION_UP, x, y, 0)
                            up.source = InputDevice.SOURCE_TOUCHSCREEN
                            webView.dispatchTouchEvent(up)
                            up.recycle()
                        }, 70)
                    }
                }

                // One-time import of data saved by the old React-Native build
                @JavascriptInterface
                fun legacyStorage(): String {
                    val prefs = this@MainActivity.getSharedPreferences("lauratv_migration", Context.MODE_PRIVATE)
                    if (prefs.getBoolean("rn_done", false)) return ""
                    val out = JSONObject()
                    try {
                        val f = this@MainActivity.getDatabasePath("RKStorage")
                        if (f.exists()) {
                            val db = SQLiteDatabase.openDatabase(f.path, null, SQLiteDatabase.OPEN_READONLY)
                            try {
                                val c = db.rawQuery("SELECT key, value FROM catalystLocalStorage", null)
                                try {
                                    while (c.moveToNext()) out.put(c.getString(0), c.getString(1))
                                } finally { c.close() }
                            } finally { db.close() }
                        }
                    } catch (e: Throwable) {
                    }
                    prefs.edit().putBoolean("rn_done", true).apply()
                    return out.toString()
                }
            }, "LauraTVNative")

            webViewClient = object : WebViewClient() {
                // If Android kills the WebView's renderer (low memory on cheap sticks), reload instead of crashing
                override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                    this@MainActivity.runOnUiThread { view.loadUrl("https://appassets.androidplatform.net/assets/www/index.html") }
                    return true
                }

                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest
                ): WebResourceResponse? {
                    val host = request.url.host?.lowercase() ?: ""
                    if (adBlockedHosts.any { host == it || host.endsWith(".$it") }) {
                        return WebResourceResponse("text/plain", "utf-8", null)
                    }
                    return assetLoader.shouldInterceptRequest(request.url)
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest
                ): Boolean {
                    val url = request.url
                    // Player embeds (iframes) may navigate/redirect freely; top frame stays in-app
                    if (!request.isForMainFrame) return false
                    if (url.host == "appassets.androidplatform.net") return false
                    return true
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                    if (customView != null) {
                        callback?.onCustomViewHidden()
                        return
                    }
                    customView = view
                    customViewCallback = callback
                    rootContainer.addView(
                        view,
                        FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                        )
                    )
                    webView.visibility = View.GONE
                    hideSystemUi()
                }

                override fun onHideCustomView() {
                    customView?.let { rootContainer.removeView(it) }
                    customView = null
                    customViewCallback?.onCustomViewHidden()
                    customViewCallback = null
                    webView.visibility = View.VISIBLE
                    webView.requestFocus()
                    hideSystemUi()
                }
            }
        }

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)

        // Inject the player bridge (progress ticks, seek, subtitles) into every frame, incl. cross-origin embeds
        try {
            if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
                val js = assets.open("www/player-bridge.js").bufferedReader().use { it.readText() }
                WebViewCompat.addDocumentStartJavaScript(webView, js, setOf("*"))
            }
        } catch (e: Throwable) {
        }

        rootContainer.addView(
            webView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )
        setContentView(rootContainer)
        webView.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")
        webView.requestFocus()
    }

    private fun hideSystemUi() {
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = (
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                or View.SYSTEM_UI_FLAG_FULLSCREEN
                or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
        )
    }

    private fun dispatchWebKey(jsKey: String, keyCode: Int, type: String = "keydown", repeat: Boolean = false) {
        val js = "window.dispatchEvent(new KeyboardEvent('$type',{key:'$jsKey',keyCode:$keyCode,repeat:$repeat,bubbles:true,cancelable:true}));"
        webView.evaluateJavascript(js, null)
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val type = when (event.action) {
            KeyEvent.ACTION_DOWN -> "keydown"
            KeyEvent.ACTION_UP -> "keyup"
            else -> return super.dispatchKeyEvent(event)
        }

        val mapped: Pair<String, Int>? = when (event.keyCode) {
            KeyEvent.KEYCODE_DPAD_LEFT -> "ArrowLeft" to 37
            KeyEvent.KEYCODE_DPAD_UP -> "ArrowUp" to 38
            KeyEvent.KEYCODE_DPAD_RIGHT -> "ArrowRight" to 39
            KeyEvent.KEYCODE_DPAD_DOWN -> "ArrowDown" to 40
            KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> "Enter" to 13
            KeyEvent.KEYCODE_BACK -> "Escape" to 27
            KeyEvent.KEYCODE_MENU -> "ContextMenu" to 93
            KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> "MediaPlayPause" to 179
            KeyEvent.KEYCODE_MEDIA_REWIND -> "MediaRewind" to 227
            KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> "MediaFastForward" to 228
            KeyEvent.KEYCODE_MEDIA_NEXT -> "MediaTrackNext" to 176
            KeyEvent.KEYCODE_MEDIA_PREVIOUS -> "MediaTrackPrevious" to 177
            else -> null
        }

        if (mapped != null) {
            if (event.keyCode == KeyEvent.KEYCODE_BACK && customView != null && event.action == KeyEvent.ACTION_DOWN) {
                webView.webChromeClient?.onHideCustomView()
                return true
            }
            val isRepeat = event.action == KeyEvent.ACTION_DOWN && event.repeatCount > 0
            // Holding OK / Back / media keys must not fire the action again and again; arrows may repeat.
            val arrow = event.keyCode in KeyEvent.KEYCODE_DPAD_UP..KeyEvent.KEYCODE_DPAD_RIGHT
            if (isRepeat && !arrow) return true
            dispatchWebKey(mapped.first, mapped.second, type, isRepeat)
            return true
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onResume() {
        super.onResume()
        hideSystemUi()
        webView.onResume()
    }

    override fun onPause() {
        webView.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }
}
'@

# --- 7. Locate or Bootstrap Gradle 8.9 --------------------------------------------------------
$gradleCmd = Get-Command gradle -ErrorAction SilentlyContinue
$gradleBin = if ($gradleCmd) { $gradleCmd.Source } else { $null }
if (-not $gradleBin) {
  $gradleDistRoot = Join-Path $Work ".gradle-dist"
  $gradleHome = Join-Path $gradleDistRoot "gradle-$gradleVersion"
  $gradleBin = Join-Path $gradleHome 'bin\gradle.bat'
  if (-not (Test-Path $gradleBin)) {
    Write-Host "Downloading Gradle $gradleVersion (one-time)..." -ForegroundColor Cyan
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    New-Item -ItemType Directory -Force -Path $gradleDistRoot | Out-Null
    $zipPath = Join-Path $gradleDistRoot "gradle-$gradleVersion-bin.zip"
    Invoke-WebRequest -Uri "https://services.gradle.org/distributions/gradle-$gradleVersion-bin.zip" -OutFile $zipPath -UseBasicParsing
    Expand-Archive -Path $zipPath -DestinationPath $gradleDistRoot -Force
    Remove-Item -Force $zipPath
  }
}

# --- 8. Build APK -----------------------------------------------------------------------------
$task = if ($Mode -eq 'release') { 'assembleRelease' } else { 'assembleDebug' }
Write-Host "Running Gradle $task..." -ForegroundColor Cyan

Push-Location $Work
try {
  & $gradleBin $task --no-daemon
  if ($LASTEXITCODE -ne 0) { throw "Gradle $task failed." }
} finally {
  Pop-Location
}

# --- 9. Copy Finished APK to dist-apk\ --------------------------------------------------------
$apkOutDir = Join-Path $Work "app\build\outputs\apk\$Mode"
$apkFile = Get-ChildItem -Path $apkOutDir -Filter '*.apk' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $apkFile) {
  throw "APK output not found in $apkOutDir"
}

$distApkDir = Join-Path $root 'dist-apk'
if (-not (Test-Path $distApkDir)) { New-Item -ItemType Directory -Force -Path $distApkDir | Out-Null }

$targetName = "LauraTV-TV-$version-vc$VersionCode-$Mode.apk"
$targetPath = Join-Path $distApkDir $targetName
Copy-Item -Force $apkFile.FullName $targetPath

$sizeMb = [math]::Round((Get-Item $targetPath).Length / 1MB, 2)
Write-Host ""
Write-Host "SUCCESS! APK built ($sizeMb MB):" -ForegroundColor Green
Write-Host "  $targetPath" -ForegroundColor White
Write-Host ""
Write-Host "Install on Fire TV / Android TV via ADB:" -ForegroundColor DarkGray
Write-Host "  adb install -r `"$targetPath`"" -ForegroundColor Gray
