<#
  One-time Android build setup for Windows. Run from the project folder:
    powershell -ExecutionPolicy Bypass -File .\scripts\setup-android-sdk.ps1

  What it does:
    1. Finds your Android SDK (Android Studio installs it to %LOCALAPPDATA%\Android\Sdk)
    2. Sets ANDROID_HOME and JAVA_HOME for your user and adds platform-tools to PATH
    3. Accepts the SDK licences so Gradle never stops to ask
    4. Turns on long-path support for Git if possible
  Open a NEW PowerShell window afterwards so the new variables are picked up.
#>
$ErrorActionPreference = 'Stop'

function Find-Sdk {
  $candidates = @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, (Join-Path $env:LOCALAPPDATA 'Android\Sdk')) |
    Where-Object { $_ -and (Test-Path $_) }
  return $candidates | Select-Object -First 1
}

$sdk = Find-Sdk
if (-not $sdk) {
  Write-Host 'Android SDK not found.' -ForegroundColor Red
  Write-Host 'Install Android Studio (https://developer.android.com/studio), open it once, and let it download the SDK.'
  Write-Host 'Then run this script again.'
  exit 1
}
Write-Host "SDK found: $sdk" -ForegroundColor Green

# JDK: Android Studio ships one (jbr). Gradle needs JDK 17 or newer.
$jbrCandidates = @(
  'C:\Program Files\Android\Android Studio\jbr',
  (Join-Path $env:LOCALAPPDATA 'Programs\Android Studio\jbr')
) | Where-Object { Test-Path (Join-Path $_ 'bin\java.exe') }
$jdk = $jbrCandidates | Select-Object -First 1
if ($jdk) {
  [Environment]::SetEnvironmentVariable('JAVA_HOME', $jdk, 'User')
  Write-Host "JAVA_HOME set to $jdk" -ForegroundColor Green
} elseif ($env:JAVA_HOME) {
  Write-Host "Using existing JAVA_HOME: $env:JAVA_HOME"
} else {
  Write-Host 'No JDK found. Install Android Studio (it bundles one) or JDK 17.' -ForegroundColor Yellow
}

[Environment]::SetEnvironmentVariable('ANDROID_HOME', $sdk, 'User')
$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
$platformTools = Join-Path $sdk 'platform-tools'
if ($userPath -notlike "*$platformTools*") {
  [Environment]::SetEnvironmentVariable('Path', "$userPath;$platformTools", 'User')
  Write-Host 'Added platform-tools (adb) to PATH' -ForegroundColor Green
}

# Licences
$sdkmanager = Get-ChildItem -Path (Join-Path $sdk 'cmdline-tools') -Filter 'sdkmanager.bat' -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
if ($sdkmanager) {
  if ($jdk) { $env:JAVA_HOME = $jdk }
  Write-Host 'Accepting SDK licences...'
  (1..30 | ForEach-Object { 'y' }) | & $sdkmanager.FullName --sdk_root=$sdk --licenses | Out-Null
  Write-Host 'Licences accepted' -ForegroundColor Green
} else {
  Write-Host 'cmdline-tools not installed. In Android Studio: Settings > Languages & Frameworks > Android SDK > SDK Tools > tick "Android SDK Command-line Tools", Apply, then run this script again.' -ForegroundColor Yellow
}

# Long paths (the 260-character limit is what broke the earlier CMake build)
try {
  New-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' -Name 'LongPathsEnabled' -Value 1 -PropertyType DWORD -Force | Out-Null
  Write-Host 'Windows long paths enabled' -ForegroundColor Green
} catch {
  Write-Host 'Could not enable Windows long paths (needs an Administrator PowerShell). Not a problem: build-apk.ps1 builds from a short folder instead.' -ForegroundColor Yellow
}

Write-Host ''
Write-Host 'Done. Close this window and open a new PowerShell before building.' -ForegroundColor Cyan
