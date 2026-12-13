# LauraTV for TV

## Build a release APK on Windows

1. Open PowerShell in this `LauraTV-TV` folder.
2. Run `npm install`.
3. Run the release build script:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build-apk.ps1
```

The script uses a short `C:\ltv` build workspace, installs the dependencies there, checks TypeScript, runs Expo prebuild and Gradle, and copies the release APK to `dist-apk`. It builds ARM32 and ARM64 variants for Fire TV / Android TV.

**Prerequisites:** Android Studio with the Android SDK installed, plus JDK 17–23 (JDK 21 recommended). If the SDK is not detected, open Android Studio and install the SDK, then run `scripts\setup-android-sdk.ps1` and open a new PowerShell window.

 (Fire TV / Android TV)

A separate, light project: the phone app is untouched. Same servers, same API, same Continue watching logic,
but a new interface built for a remote (D-pad). Package `in.lauratv.tv`, so it installs next to the phone app.

**Size:** only 32-bit + 64-bit ARM code is built and nothing heavy is included (no calls, camera, icons font,
router). Expect roughly 25–35 MB. Check the number the build script prints at the end.

**Supported TVs:** Android 7+ (API 24). Fire TV Stick Lite, 3rd gen, 4K, 4K Max, Fire TV Cube, Fire TV Omni and Android TV
boxes are fine. The very old Fire TV Stick 1st/2nd gen (Fire OS 5) cannot run it.

---

## 1. Build (Windows, same machine as the phone app)

1. Copy your phone project's `.env` into this folder (same API + Supabase values). `.env.example` shows what is used.
2. In PowerShell, inside this folder:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build-apk.ps1
```

First run is slow (it installs packages and generates the Android project in `C:\ltv`). The finished file is
`dist-apk\LauraTV-TV-1.2.0-vc4-release.apk`. If a build ever acts strangely, add `-Clean`.

It uses your existing signing key (the `LAURATV_*` lines in `~\.gradle\gradle.properties`), JDK detection and Android SDK
exactly like the phone script. `scripts\setup-android-sdk.ps1` is included in case you need it.

If `npm install` complains about a version (the project has an `.npmrc` with `legacy-peer-deps`, so peer warnings are expected) (the TV React Native fork or a package number), tell me the exact line and I
will fix it; I could not reach the npm registry from my side to confirm versions.

## 2. Put it on the Fire TV

**Easiest (Downloader app):**
1. On the Fire TV: Settings > My Fire TV > Developer options > *Install unknown apps* > allow **Downloader**
   (if you do not see Developer options: Settings > My Fire TV > About, press OK on the device name 7 times).
2. Install the free **Downloader** app, open it, and enter the direct link to the APK (for example a GitHub release link).
3. Install. Open it from Apps (it also shows in the main row as "LauraTV").

**From your PC (USB/Wi-Fi debugging):**
Settings > My Fire TV > Developer options > ADB debugging ON. Note the TV's IP (About > Network), then:

```powershell
adb connect 192.168.1.50:5555
adb install -r dist-apk\LauraTV-TV-1.2.0-vc4-release.apk
```

## 3. Remote cheat-sheet

| Where | Button | Does |
|---|---|---|
| Anywhere | Back | Go back (on Home, leaves the app) |
| Side rail | Up / Down, OK | Move, then OK opens the section and moves you into it |
| Poster | OK | Open title (Continue watching opens the video) |
| Continue watching / My list | hold OK | Remove that item |
| Anywhere | **≡ Menu key** | Cursor on/off: arrows move the dot, **OK taps**, Back turns it off |
| Player | OK | Play / pause |
| Player | Left / Right | Scrub: 10 s per press, speeds up while held; the seek happens when you stop |
| Player | Up or Down (or hold OK) | Menu: servers, Sub/Dub, next episode, Cursor, Subtitles, Audio, Reload |
| Player | Cursor (menu or ≡ key) | Click the player's own CC / audio / quality / fullscreen buttons |
| Player | Page controls | Hand the remote to the web page (its own focus navigation); Back returns |

In Settings, **Remote test** shows which keys your remote sends (useful if Menu does nothing).

The cursor sends a real screen tap (a small native module, `modules/tv-input`), so it works on the app and inside
web players, including nested frames.

## 4. What is in this first version

Home, Movies, Series, Anime, Search (on-screen keyboard), My list, Settings. Title page with seasons/episodes
(anime in groups of 50). Player with all servers except Helios (it needs a touch panel), ad shield, Sub/Dub for Iris,
server memory, resume position and Continue watching. LauraAdmin still controls server order, ad blocking, maintenance
and announcements (announcements for "all" reach the TV; a row with platform `tv` reaches only the TV).

Not in this version: Watch together, themes, reports.

**Updates on TV:** the TV looks for rows with `platform = 'tv'` in `app_releases`. Phone releases are never shown on TV.
If your table does not accept `tv`, TV updates are simply off and you share new APKs yourself.

## 5. First-test checklist (please tell me what you see)

1. Does the app appear in the Fire TV Apps row and open (banner and icon)?
2. Home: can you move through rows with the arrows, and does the big banner on top follow your selection?
3. Rail: Left from a poster goes to the side rail; Right goes back to where you were?
4. Open a movie, press Play: video starts, OK pauses, Left/Right seek?
5. Up in the player: menu opens; switching servers works; Back closes it?
6. Anime: episodes list, Sub/Dub switch on Iris.
7. Search with the keyboard.
8. Back from the player returns to the same title page and Continue watching shows the entry.

Expect a round or two of fixes on focus order and the player; that is normal for a first TV build.
