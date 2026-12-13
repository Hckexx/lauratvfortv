/**
 * Makes the Android manifest correct for Fire TV / Android TV and keeps the APK small.
 *  - the app installs on devices without a touchscreen (Fire TV, Android TV boxes)
 *  - it appears in the TV launcher row (LEANBACK_LAUNCHER)
 *  - only the 32-bit and 64-bit ARM libraries are built (every Fire TV / Android TV uses ARM),
 *    which is the single biggest APK size saving
 * Every step is defensive: if the generated files look different than expected it leaves them alone.
 */
const { withAndroidManifest, withGradleProperties, withMainActivity } = require('expo/config-plugins');

function ensureFeature(manifest, name, required) {
  manifest['uses-feature'] = manifest['uses-feature'] || [];
  const found = manifest['uses-feature'].find((f) => f.$ && f.$['android:name'] === name);
  if (found) found.$['android:required'] = String(required);
  else manifest['uses-feature'].push({ $: { 'android:name': name, 'android:required': String(required) } });
}

const withTvManifest = (config) =>
  withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    ensureFeature(manifest, 'android.hardware.touchscreen', false);
    ensureFeature(manifest, 'android.software.leanback', false);

    const app = manifest.application && manifest.application[0];
    const activities = (app && app.activity) || [];
    const main = activities.find((a) => a.$ && a.$['android:name'] === '.MainActivity') || activities[0];
    if (main) {
      main['intent-filter'] = main['intent-filter'] || [];
      const launcher = main['intent-filter'].find((f) =>
        (f.category || []).some((c) => c.$['android:name'] === 'android.intent.category.LAUNCHER'),
      );
      if (launcher) {
        const has = (launcher.category || []).some(
          (c) => c.$['android:name'] === 'android.intent.category.LEANBACK_LAUNCHER',
        );
        if (!has) {
          launcher.category = launcher.category || [];
          launcher.category.push({ $: { 'android:name': 'android.intent.category.LEANBACK_LAUNCHER' } });
        }
      }
      main.$['android:screenOrientation'] = 'landscape';
    }
    return mod;
  });

const setProp = (props, key, value) => {
  const existing = props.find((p) => p.type === 'property' && p.key === key);
  if (existing) existing.value = value;
  else props.push({ type: 'property', key, value });
};

const withSmallApk = (config) =>
  withGradleProperties(config, (mod) => {
    setProp(mod.modResults, 'reactNativeArchitectures', 'armeabi-v7a,arm64-v8a');
    return mod;
  });

// Hide Android's phone-style status/navigation bars so the TV app can use the full panel.
const withImmersiveTv = (config) =>
  withMainActivity(config, (mod) => {
    let contents = mod.modResults.contents;
    if (contents.includes('SYSTEM_UI_FLAG_IMMERSIVE_STICKY')) return mod;
    if (!contents.includes('import android.view.View')) {
      const packageLine = contents.match(/^package .+$/m);
      if (packageLine) contents = contents.replace(packageLine[0], `${packageLine[0]}\n\nimport android.view.View`);
      else contents = `import android.view.View\n${contents}`;
    }
    const hideMethod = `
  private fun hideTvSystemUi() {
    window.decorView.systemUiVisibility = (
      View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        or View.SYSTEM_UI_FLAG_FULLSCREEN
        or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
        or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
        or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
        or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
    )
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) hideTvSystemUi()
  }
`;
    const onCreate = /super\.onCreate\([^)]*\)/;
    if (onCreate.test(contents)) contents = contents.replace(onCreate, (match) => `${match}\n    hideTvSystemUi()`);
    const lastBrace = contents.lastIndexOf('}');
    if (lastBrace >= 0) contents = `${contents.slice(0, lastBrace)}${hideMethod}${contents.slice(lastBrace)}`;
    mod.modResults.contents = contents;
    return mod;
  });

module.exports = (config) => withImmersiveTv(withSmallApk(withTvManifest(config)));
