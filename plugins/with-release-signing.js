/**
 * Expo config plugin: signs Android release builds with your own keystore.
 *
 * Reads four Gradle properties (put them in ~/.gradle/gradle.properties so
 * they never end up in the project or in git):
 *   LAURATV_STORE_FILE, LAURATV_STORE_PASSWORD, LAURATV_KEY_ALIAS, LAURATV_KEY_PASSWORD
 *
 * If the properties are missing the build falls back to the debug key, so
 * `expo run:android` keeps working on machines without the keystore.
 * If the generated build.gradle has an unexpected shape the plugin leaves it
 * untouched and prints a warning instead of failing the build.
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const RELEASE_SIGNING = `
        release {
            if (project.hasProperty('LAURATV_STORE_FILE')) {
                storeFile file(LAURATV_STORE_FILE)
                storePassword LAURATV_STORE_PASSWORD
                keyAlias LAURATV_KEY_ALIAS
                keyPassword LAURATV_KEY_PASSWORD
            }
        }`;

const MARKER = 'LAURATV_STORE_FILE';

function applyReleaseSigning(contents) {
  if (contents.includes(MARKER)) return { contents, changed: false };

  // 1. add a `release` signing config right after the `debug` one
  const signingRe = /(signingConfigs\s*\{\s*debug\s*\{[^}]*\})/;
  if (!signingRe.test(contents)) return { contents, changed: false };
  let next = contents.replace(signingRe, `$1${RELEASE_SIGNING}`);

  // 2. point the release build type at it (falls back to debug without the key)
  const releaseTypeRe = /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/;
  if (!releaseTypeRe.test(next)) return { contents, changed: false };
  next = next.replace(
    releaseTypeRe,
    `$1signingConfig project.hasProperty('LAURATV_STORE_FILE') ? signingConfigs.release : signingConfigs.debug`,
  );

  return { contents: next, changed: true };
}

const withReleaseSigning = (config) =>
  withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      console.warn('[with-release-signing] build.gradle is not Groovy; skipping.');
      return mod;
    }
    const result = applyReleaseSigning(mod.modResults.contents);
    if (result.changed) {
      mod.modResults.contents = result.contents;
    } else if (!mod.modResults.contents.includes(MARKER)) {
      console.warn(
        '[with-release-signing] Unexpected build.gradle layout; release signing was not added. ' +
          'See SETUP-AND-RELEASE.md for the manual edit.',
      );
    }
    return mod;
  });

module.exports = withReleaseSigning;
module.exports.applyReleaseSigning = applyReleaseSigning;
