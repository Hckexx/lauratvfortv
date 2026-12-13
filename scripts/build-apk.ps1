<#
  Builds the LauraTV for TV (Fire TV / Android TV) APK from a SHORT folder so Windows' 260-character path limit cannot break the
  native (CMake/ninja) step. Run from the project folder:

    powershell -ExecutionPolicy Bypass -File .\scripts\build-apk.ps1            # signed release APK (default)
    powershell -ExecutionPolicy Bypass -File .\scripts\build-apk.ps1 -Mode debug
    powershell -ExecutionPolicy Bypass -File .\scripts\build-apk.ps1 -Clean     # rebuild android\ from scratch

  The APK contains the 32-bit and 64-bit ARM libraries only (every Fire TV / Android TV uses ARM), which keeps it small.

  Release builds bundle the JavaScript inside the APK, so they open without Metro.
  Debug builds do NOT: they sit on the splash screen until Metro (npx expo start) is running.
  That is why a debug APK installed on its own "gets stuck on the splash screen".

  The finished APK is copied to .\dist-apk\
#>
param(
  [ValidateSet('release', 'debug')] [string] $Mode = 'release',
  [string] $Work = 'C:\ltv',
  [string] $Abis = 'armeabi-v7a,arm64-v8a',
  [switch] $Clean
)
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$app = Get-Content (Join-Path $root 'app.json') -Raw | ConvertFrom-Json
$version = $app.expo.version
$code = $app.expo.android.versionCode
$env:EXPO_TV = '1'
Write-Host "LauraTV TV $version (versionCode $code), $Mode build" -ForegroundColor Cyan

# --- SDK -------------------------------------------------------------------------------------
$sdk = @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, (Join-Path $env:LOCALAPPDATA 'Android\Sdk')) |
  Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $sdk) { throw 'Android SDK not found. Run scripts\setup-android-sdk.ps1 first.' }
$env:ANDROID_HOME = $sdk

# --- Java ------------------------------------------------------------------------------------
# Android builds need JDK 17 or 21. A newer JDK (24+, which recent Android Studio versions bundle) makes the
# native (CMake) step fail with "A restricted method in java.lang.System has been called".
# Look for a suitable JDK in the usual install locations and use the first one that is 17-23.
function Get-JdkMajor([string] $jdkPath) {
  if (-not $jdkPath) { return $null }
  if (-not (Test-Path -LiteralPath (Join-Path $jdkPath 'bin\java.exe'))) { return $null }
  # Read the JDK's own "release" file instead of running java (java may print extra lines, e.g. JAVA_TOOL_OPTIONS).
  $rel = Join-Path $jdkPath 'release'
  if (Test-Path -LiteralPath $rel) {
    $txt = Get-Content -LiteralPath $rel -Raw
    if ($txt -match 'JAVA_VERSION="(\d+)(\.(\d+))?') {
      $major = [int]$Matches[1]
      if ($major -eq 1) { $major = [int]$Matches[3] }
      return $major
    }
  }
  # Fallback: the folder name, e.g. jdk-21.0.12.101-hotspot
  if ((Split-Path $jdkPath -Leaf) -match '(\d+)') { return [int]$Matches[1] }
  return $null
}
$roots = @('C:\Program Files\Eclipse Adoptium', 'C:\Program Files\Microsoft', 'C:\Program Files\Java', 'C:\Program Files\Zulu',
           'C:\Program Files\Amazon Corretto', 'C:\Program Files\BellSoft', (Join-Path $env:LOCALAPPDATA 'Programs\Eclipse Adoptium'))
$candidates = @()
foreach ($r in $roots) { if (Test-Path $r) { $candidates += Get-ChildItem $r -Directory -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName } } }
$candidates += @('C:\Program Files\Android\Android Studio\jbr', (Join-Path $env:LOCALAPPDATA 'Programs\Android Studio\jbr'))
if ($env:JAVA_HOME) { $candidates += $env:JAVA_HOME }
$jdk = $null
foreach ($c in $candidates) {
  $m = Get-JdkMajor $c
  if ($m -ge 17 -and $m -le 23) { $jdk = $c; break }
}
if (-not $jdk) {
  Write-Host 'No JDK 17-23 found (your Java is too new or missing).' -ForegroundColor Red
  Write-Host 'Install JDK 21:  winget install EclipseAdoptium.Temurin.21.JDK   (then open a NEW PowerShell and run this again)'
  exit 1
}
$env:JAVA_HOME = $jdk
$env:Path = "$jdk\bin;$env:Path"
Write-Host "Using JDK $jdk" -ForegroundColor Green
Write-Host "JAVA_HOME: $env:JAVA_HOME"

# --- Copy project to the short folder --------------------------------------------------------
# node_modules and android are excluded from both copying and deleting, so they are reused between
# builds and the second build is much faster than the first.
Write-Host "Copying project to $Work ..."
New-Item -ItemType Directory -Force -Path $Work | Out-Null
# Exclude by full path: a bare "android" name would also skip modules\tv-input\android (the native tap module).
$skip = @('node_modules', 'android', '.git', '.expo', 'dist-apk', 'dist') | ForEach-Object { (Join-Path $root $_), (Join-Path $Work $_) }
robocopy $root $Work /MIR /XD $skip /XF *.apk *.aab /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy failed (exit code $LASTEXITCODE)" }
$global:LASTEXITCODE = 0

Push-Location $Work
try {
  if (-not (Test-Path (Join-Path $Work '.env'))) {
    Write-Host 'Warning: no .env in the project. The app will build without server URLs.' -ForegroundColor Yellow
  }

  Write-Host 'Installing packages ...'
  npm install --legacy-peer-deps --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw 'npm install failed' }

  Write-Host 'Checking TypeScript before the Android build ...'
  npm run lint
  if ($LASTEXITCODE -ne 0) { Write-Host 'TypeScript reported problems (shown above). Continuing the build anyway; send them to me if the app misbehaves.' -ForegroundColor Yellow }

  # --- Native project ------------------------------------------------------------------------
  $needPrebuild = $Clean -or -not (Test-Path (Join-Path $Work 'android\gradlew.bat'))
  if ($needPrebuild) {
    Write-Host 'Generating the Android project (expo prebuild) ...'
    if ($Clean -and (Test-Path (Join-Path $Work 'android'))) { Remove-Item -Recurse -Force (Join-Path $Work 'android') }
    npx expo prebuild --platform android --no-install
    if ($LASTEXITCODE -ne 0) { throw 'expo prebuild failed' }
  } else {
    # Keep version, icon and splash in sync with app.json without throwing the folder away.
    npx expo prebuild --platform android --no-install
    if ($LASTEXITCODE -ne 0) { throw 'expo prebuild failed' }
  }

  $sdkForGradle = $sdk -replace '\\', '/'
  Set-Content -Path (Join-Path $Work 'android\local.properties') -Value "sdk.dir=$sdkForGradle" -Encoding ASCII

  # --- Signing check -------------------------------------------------------------------------
  if ($Mode -eq 'release') {
    $gp = Join-Path $env:USERPROFILE '.gradle\gradle.properties'
    if (-not ((Test-Path $gp) -and (Select-String -Path $gp -Pattern 'LAURATV_STORE_FILE' -Quiet))) {
      Write-Host 'Your signing key is not set up (see SETUP-AND-RELEASE.md, steps 3-4).' -ForegroundColor Yellow
      Write-Host 'This build will be signed with the DEBUG key: fine for testing, but it cannot update an app signed with your release key.' -ForegroundColor Yellow
    }
  }

  # --- Build ---------------------------------------------------------------------------------
  Push-Location (Join-Path $Work 'android')
  try {
    .\gradlew.bat --stop | Out-Null   # make sure no old daemon (started with another Java) is reused
    if ($Mode -eq 'release') {
      .\gradlew.bat assembleRelease "-PreactNativeArchitectures=$Abis"
      $apk = Join-Path $Work 'android\app\build\outputs\apk\release\app-release.apk'
    } else {
      .\gradlew.bat assembleDebug "-PreactNativeArchitectures=$Abis"
      $apk = Join-Path $Work 'android\app\build\outputs\apk\debug\app-debug.apk'
    }
    if ($LASTEXITCODE -ne 0) { throw 'Gradle build failed' }
  } finally { Pop-Location }

  if (-not (Test-Path $apk)) { throw "Build finished but the APK was not found at $apk" }
} finally { Pop-Location }

# --- Deliver -----------------------------------------------------------------------------------
$outDir = Join-Path $root 'dist-apk'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$dest = Join-Path $outDir ("LauraTV-TV-$version-vc$code-$Mode.apk")
Copy-Item $apk $dest -Force
$mb = [math]::Round((Get-Item $dest).Length / 1MB, 1)
Write-Host ''
Write-Host "Done: $dest ($mb MB)" -ForegroundColor Green
if ($Mode -eq 'debug') {
  Write-Host 'Debug APK: start Metro on this PC (npx expo start) and keep the TV on the same Wi-Fi, or it will stay on the splash screen.' -ForegroundColor Yellow
}
