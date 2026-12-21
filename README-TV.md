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
- Copies the finished APK (~3–5 MB) to `dist-apk\LauraTV-TV-1.7.0-vc13-release.apk`.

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
adb install -r dist-apk\LauraTV-TV-1.7.0-vc13-release.apk
```

## 1.5.0 (versionCode 11)
- **Menu button in the player:** it now opens only the player drawer. If the pointer is on, Menu turns it off and shows the drawer. Use *Pointer* in the drawer to go back to pointing.
- **Pointer speed:** now relative to the screen size, starts slow (a tap is a small nudge) and speeds up while an arrow is held. New choices: Slow, Normal (default), Fast. Old settings are converted once.
- **Search:** movies, series and anime are mixed and ranked like the phone app and website, so exact matches (for example Loki) come first. New filters (All, Movies, Series, Anime), a Top result card, and popular titles before you type.
- **Look:** rounder posters with a rating pill, year and type under titles, pill buttons and chips, gold accent bar on row titles.

## 1.6.0 (versionCode 12)
Cinematic redesign, Netflix-style with a JioHotstar-style hero:
- **Home:** taller hero with a large title, Movie/Series pill, year and rating pills, 3-line description.
- **Title page:** big backdrop, large title with pills, an "Episodes" section, rounder episode cards with a gold glow on focus, section titles with the gold bar.
- **Player drawer:** now a floating sheet over the video with the title, a thicker progress bar with a knob, grouped buttons (playback / tracks / tools) and clearer section labels.
- **Settings:** each setting is a rounded card, with profile and counts as pills in the header.

## 1.7.0 (versionCode 13)
- **Sync:** Settings → *Sync with phone and website*. Enter the code from your phone (Profile → Sync) or create one here. Continue Watching and My List are then shared. Run `supabase/migration_010_sync_and_health.sql` (in the LauraAdmin repo) first.
- **Shared server health:** the TV reports which servers load or fail and moves servers that are failing for several people to the end of the list.
- **Report:** the player's *Report* now also reaches LauraAdmin → Reports.
- **New episodes row** on Home for shows in My List / Continue Watching.
- **Left menu** redesign and an **auto-rotating hero** with dots on Home.
