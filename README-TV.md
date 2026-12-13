# LauraTV for TV

Modern, lightweight Android TV & Fire TV streaming app with Netflix / JioHotstar / Prime Video inspired UI, full 2D D-pad navigation, 60fps accelerated virtual cursor, Up Next auto-play, per-server health & failover, Browse by Genre, Anime Schedule & Seasons, Trailers, Themes (Champagne / Crimson / Arctic), Announcements Inbox, and Ambient Screensaver.

## Build a Release APK on Windows (PowerShell)

1. Download or clone this repository and open PowerShell in the project folder.
2. (Optional) Copy your `.env` into this folder (see `.env.example` for `VITE_API_BASE_URL` and Supabase variables).
3. Run the release build script:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build-apk.ps1
```

Options:
- Debug APK: `powershell -ExecutionPolicy Bypass -File .\scripts\build-apk.ps1 -Mode debug`
- Fresh clean build: `powershell -ExecutionPolicy Bypass -File .\scripts\build-apk.ps1 -Clean`

### What the build script does
- Runs `npm install`, `npm run lint`, and `npm run build` to produce the optimized web bundle (`dist/`).
- Generates a lightweight native Android TV Gradle shell (`in.lauratv.tv`, Leanback launcher, standard Android mobile adaptive & legacy icons across `mdpi`–`xxxhdpi` using `assets/adaptive-icon.png` + `#0D0F12`, properly scaled `320x180`/`640x360` TV banners, hardware D-pad/Media key bridge, and popup/ad blocker) inside `C:\ltv`.
- Automatically signs release builds using your existing `LAURATV_STORE_FILE`, `LAURATV_STORE_PASSWORD`, `LAURATV_KEY_ALIAS`, and `LAURATV_KEY_PASSWORD` properties from `~\.gradle\gradle.properties` (falls back to debug signing if omitted).
- Copies the finished APK (~3–5 MB) to `dist-apk\LauraTV-TV-1.4.0-vc6-release.apk`.

### Prerequisites
- Node.js 18+
- Android Studio with the Android SDK installed, plus JDK 17–23 (JDK 21 recommended).
- If the Android SDK isn't detected automatically, run:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\setup-android-sdk.ps1
```

Then open a new PowerShell window and run `.\scripts\build-apk.ps1`.

## Install on Fire TV / Android TV

```powershell
adb connect <TV_IP>:5555
adb install -r dist-apk\LauraTV-TV-1.4.0-vc6-release.apk
```

## Updating from an older build (keeps Continue Watching)

Install the new APK **over** the old one - do **not** uninstall first:

```powershell
adb install -r dist-apk\LauraTV-TV-1.4.0-vc6-release.apk
```

- Same package (`in.lauratv.tv`) + same signing key + higher versionCode = Android keeps the app data.
  Build with the same keystore you used before (`~\.gradle\gradle.properties`), or the install is refused.
- Data saved by the old React-Native build (Continue Watching, Watchlist, settings) is imported automatically on
  the first launch. Later updates keep it too (stored in the app's WebView storage).

## How the player is controlled

The native shell injects `player-bridge.js` into every embedded player frame (needs Android System WebView 91+;
update it from the Play Store on old Fire TVs). OK = play/pause, Left/Right = seek (10 -> 20 -> 40 -> 60 s on
repeat), Up/Menu = servers / subtitles / audio. Cursor mode uses a real native touch, so it can press buttons
inside the player itself.
