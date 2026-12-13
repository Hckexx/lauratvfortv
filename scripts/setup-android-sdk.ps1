<#
  One-time Android build setup for Windows. Run from the project folder:
    powershell -ExecutionPolicy Bypass -File .\scripts\setup-android-sdk.ps1

  What it does:
    1. Finds your Android SDK (%LOCALAPPDATA%\Android\Sdk)
    2. Sets ANDROID_HOME and JAVA_HOME (JDK 17-23) for your user and adds platform-tools to PATH
    3. Accepts Android SDK licences so Gradle never pauses waiting for input

  Open a NEW PowerShell window afterwards so the updated environment variables take effect.
#>

$ErrorActionPreference = 'Stop'

function Find-Sdk {
  $candidates = @(
    $env:ANDROID_HOME,
    $env:ANDROID_SDK_ROOT,
    (Join-Path $env:LOCALAPPDATA 'Android\Sdk')
  ) | Where-Object { $_ -and (Test-Path $_) }
  return $candidates | Select-Object -First 1
}

$sdk = Find-Sdk
if (-not $sdk) {
  Write-Host 'Android SDK not found.' -ForegroundColor Red
  Write-Host 'Install Android Studio (https://developer.android.com/studio), open it once, and let it download the Android SDK.'
  Write-Host 'Then run this script again.'
  exit 1
}
Write-Host "SDK found: $sdk" -ForegroundColor Green

$jdkCandidates = @(
  'C:\Program Files\Android\Android Studio\jbr',
  (Join-Path $env:LOCALAPPDATA 'Programs\Android Studio\jbr'),
  'C:\Program Files\Eclipse Adoptium\jdk-21*',
  'C:\Program Files\Eclipse Adoptium\jdk-17*',
  'C:\Program Files\Java\jdk-21*',
  'C:\Program Files\Java\jdk-17*'
) | ForEach-Object { Get-Item $_ -ErrorAction SilentlyContinue } |
  Where-Object { Test-Path (Join-Path $_.FullName 'bin\java.exe') } |
  Select-Object -ExpandProperty FullName -First 1

if ($jdkCandidates) {
  [Environment]::SetEnvironmentVariable('JAVA_HOME', $jdkCandidates, 'User')
  $env:JAVA_HOME = $jdkCandidates
  Write-Host "JAVA_HOME set to: $jdkCandidates" -ForegroundColor Green
} else {
  Write-Host 'Warning: Could not auto-detect JDK 17-21. Make sure JDK 17 or 21 is installed and JAVA_HOME is set.' -ForegroundColor Yellow
}

[Environment]::SetEnvironmentVariable('ANDROID_HOME', $sdk, 'User')
$env:ANDROID_HOME = $sdk

$platformTools = Join-Path $sdk 'platform-tools'
$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if ($userPath -notlike "*$platformTools*") {
  [Environment]::SetEnvironmentVariable('Path', "$userPath;$platformTools", 'User')
  Write-Host "Added platform-tools to user PATH: $platformTools" -ForegroundColor Green
}

$sdkManager = @(
  (Join-Path $sdk 'cmdline-tools\latest\bin\sdkmanager.bat'),
  (Join-Path $sdk 'tools\bin\sdkmanager.bat')
) | Where-Object { Test-Path $_ } | Select-Object -First 1

if ($sdkManager) {
  Write-Host 'Accepting Android SDK licenses...' -ForegroundColor Cyan
  $yes = (1..40 | ForEach-Object { 'y' }) -join "`n"
  $yes | & $sdkManager --licenses | Out-Null
}

Write-Host 'Setup complete. Open a NEW PowerShell window and run .\scripts\build-apk.ps1' -ForegroundColor Green
