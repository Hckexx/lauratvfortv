import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Button, Chip } from './components';
import { Focusable, useTvCursor } from './focus';
import { hasNativeKeys, setKeyDiagnostics, subscribeRawKeys } from './keys';
import { installedVersion, fetchLatestTvRelease, type TvRelease } from './update';
import { playIntroChime } from './LaunchSplash';
import { setAdblockEnabled, useAdblockEnabled } from '../features/player/adblock-pref';
import { setAnimeAudio, useAnimeAudio } from '../features/player/audio-pref';
import {
  SUBTITLE_LANGUAGES,
  updatePlaybackPrefs,
  usePlaybackPrefs,
  type CursorSpeed,
  type ScreensaverIdleMinutes,
} from '../features/player/subtitle-audio-pref';
import {
  resetServerHealth,
  useServerHealth,
} from '../features/player/server-health';
import { clearStreamReports, useStreamReports } from '../features/player/report-store';
import { clearSearchHistory } from '../features/search/search-history';
import { continueWatchingKey, getContinueWatching } from '../features/progress/storage';
import { getWatchlist, watchlistKey } from '../services/storage/watchlist';
import {
  DEFAULT_PROFILE_ID,
  PROFILE_COLORS,
  useProfiles,
} from '../features/profile/profiles';
import {
  saveThemePreset,
  THEME_PRESETS,
  useThemePreset,
  type ThemePreset,
} from '../theme/preferences';
import { setDisplayName, useDisplayName } from '../features/profile/display-name';
import { useInbox } from '../features/inbox/inbox-store';
import {
  cleanSyncCode,
  createSyncCode,
  formatSyncCode,
  joinSyncCode,
  leaveSync,
  syncNow,
  useSync,
} from '../features/sync/sync-service';

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 mb-2 rounded-2xl bg-white/[0.035] ring-1 ring-white/[0.06]">
      <div className="flex-1 min-w-[220px]">
        <div className="text-[#f3f4f6] text-[13.5px] font-semibold">{label}</div>
        {hint ? (
          <div className="text-[#8b92a1] text-[11.5px] mt-0.5 max-w-[460px] whitespace-pre-line leading-relaxed">
            {hint}
          </div>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center">{children}</div>
    </div>
  );
}

export function SettingsScreen({
  active,
  onPreviewScreensaver,
  onOpenInbox,
}: {
  active: boolean;
  onPreviewScreensaver: () => void;
  onOpenInbox: () => void;
}) {
  const ads = useAdblockEnabled();
  const audio = useAnimeAudio();
  const prefs = usePlaybackPrefs();
  const health = useServerHealth();
  const reports = useStreamReports();
  const theme = useThemePreset();
  const displayName = useDisplayName();
  const inbox = useInbox();
  const cursor = useTvCursor();
  const sync = useSync();
  const {
    profiles,
    active: activeProfile,
    switchProfile,
    renameProfile,
    updateProfileColor,
    deleteProfile,
  } = useProfiles();
  const [syncInput, setSyncInput] = React.useState('');
  const [syncBusy, setSyncBusy] = React.useState(false);
  const [syncError, setSyncError] = React.useState('');
  const runSync = async (fn: () => Promise<unknown>) => {
    setSyncBusy(true);
    setSyncError('');
    try {
      await fn();
    } catch (e) {
      setSyncError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setSyncBusy(false);
    }
  };

  const [profileNameInput, setProfileNameInput] = React.useState(activeProfile.name);
  const [confirmDeleteProfile, setConfirmDeleteProfile] = React.useState(false);
  const [nameInput, setNameInput] = React.useState(displayName);
  const [counts, setCounts] = React.useState({ cw: 0, list: 0 });
  const [confirm, setConfirm] = React.useState<'continue' | 'list' | 'search' | null>(null);
  const [done, setDone] = React.useState<string>('');
  const [update, setUpdate] = React.useState<TvRelease | null | 'none' | 'checking'>(null);
  const [testing, setTesting] = React.useState(false);
  const [lastKey, setLastKey] = React.useState('');

  React.useEffect(() => {
    setProfileNameInput(activeProfile.name);
    setConfirmDeleteProfile(false);
  }, [activeProfile.id, activeProfile.name]);

  React.useEffect(() => {
    setNameInput(displayName);
  }, [displayName]);

  React.useEffect(() => {
    if (!active) return;
    void Promise.all([getContinueWatching(), getWatchlist()]).then(([cw, list]) => {
      setCounts({ cw: cw.length, list: list.length });
    });
  }, [active, done]);

  React.useEffect(() => {
    if (!testing) return;
    setKeyDiagnostics(true);
    const off = subscribeRawKeys((k) => setLastKey(`${k.name} (${k.code})`));
    return () => {
      off();
      setKeyDiagnostics(false);
    };
  }, [testing]);

  const v = installedVersion();

  const clear = async (what: 'continue' | 'list' | 'search') => {
    if (confirm !== what) {
      setConfirm(what);
      return;
    }
    if (what === 'search') {
      clearSearchHistory();
    } else {
      await AsyncStorage.removeItem(what === 'continue' ? continueWatchingKey() : watchlistKey());
    }
    setConfirm(null);
    setDone(
      what === 'continue'
        ? 'Continue watching cleared.'
        : what === 'list'
        ? 'My list cleared.'
        : 'Search history cleared.',
    );
  };

  const check = async () => {
    setUpdate('checking');
    const r = await fetchLatestTvRelease();
    setUpdate(r && r.versionCode > v.code ? r : 'none');
  };

  const trackedCount = Object.keys(health).length;

  return (
    <div className="h-full w-full bg-[var(--lt-bg-base)] overflow-y-auto no-scrollbar">
      <div className="px-8 pt-6 pb-12 max-w-[880px]">
        <div className="flex flex-wrap items-baseline justify-between gap-3 mb-1">
          <h1 className="flex items-center gap-2.5 font-display text-white text-[24px] font-extrabold tracking-tight">
            <span aria-hidden="true" className="w-[4px] h-[22px] rounded-full bg-[var(--lt-accent)]" />
            Settings
          </h1>
          <div className="flex items-center gap-2 text-[12px] font-medium text-[#9ca3af] tabular-nums">
            <span className="text-[var(--lt-accent)] font-semibold">{activeProfile.name}</span>
            <span aria-hidden="true" className="text-white/25">·</span>
            <span>{counts.cw} in progress</span>
            <span aria-hidden="true" className="text-white/25">·</span>
            <span>{counts.list} in My List</span>
          </div>
        </div>
        <p className="text-[#8b92a1] text-[12px] mb-4">
          Theme, profiles, playback preferences, pointer speed, and screensaver.
        </p>

        <Row
          label="Household profile"
          hint={`Active: ${activeProfile.name} (${displayName}). Switch profiles from the left rail anytime.`}
        >
          {profiles.map((p) => (
            <Chip
              key={p.id}
              rowId="set-active-profile"
              label={p.name}
              selected={p.id === activeProfile.id}
              onPress={() => {
                switchProfile(p.id);
                setDone(`Switched to ${p.name}.`);
              }}
            />
          ))}
        </Row>

        <Row
          label="Edit profile name"
          hint={`Rename “${activeProfile.name}” on Who’s watching? and the left rail.`}
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              data-focusable="true"
              data-row-id="set-profile-name"
              value={profileNameInput}
              maxLength={18}
              placeholder="Profile name"
              onChange={(e) => setProfileNameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && profileNameInput.trim()) {
                  renameProfile(activeProfile.id, profileNameInput);
                  setDone(`Profile renamed to ${profileNameInput.trim().slice(0, 18)}.`);
                }
              }}
              className="h-8 w-44 px-3.5 rounded-full bg-white/[0.07] text-white text-[12px] ring-1 ring-white/10 focus:ring-2 focus:ring-[var(--lt-accent)] outline-none"
            />
            <Button
              small
              rowId="set-profile-name"
              label="Save"
              onPress={() => {
                if (!profileNameInput.trim()) {
                  setProfileNameInput(activeProfile.name);
                  return;
                }
                const saved = renameProfile(activeProfile.id, profileNameInput);
                const clean = profileNameInput.trim().slice(0, 18);
                setProfileNameInput(clean);
                if (saved) setDone(`Profile renamed to ${clean}.`);
              }}
            />
          </div>
        </Row>

        <Row
          label="Avatar color"
          hint={`Pick the medallion color for “${activeProfile.name}”.`}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            {PROFILE_COLORS.map((hex) => {
              const selected = activeProfile.color.toLowerCase() === hex.toLowerCase();
              return (
                <Focusable
                  key={hex}
                  rowId="set-profile-color"
                  grow={1.12}
                  onPress={() => {
                    if (updateProfileColor(activeProfile.id, hex)) {
                      setDone(`Avatar color updated for ${activeProfile.name}.`);
                    }
                  }}
                  title={`Set color ${hex}`}
                  className={`w-7 h-7 rounded-full transition-shadow ${
                    selected ? 'ring-2 ring-white ring-offset-2 ring-offset-[var(--lt-bg-base)]' : 'opacity-80'
                  }`}
                  focusedClassName="!ring-2 !ring-white !opacity-100"
                >
                  <span
                    className="block w-full h-full rounded-full"
                    style={{ backgroundColor: hex }}
                  />
                </Focusable>
              );
            })}
          </div>
        </Row>

        {activeProfile.id !== DEFAULT_PROFILE_ID ? (
          <Row
            label="Delete profile"
            hint={`Removes “${activeProfile.name}” and its local Continue Watching and My List on this TV.`}
          >
            <Button
              small
              rowId="set-profile-delete"
              label={confirmDeleteProfile ? 'Confirm delete' : `Delete ${activeProfile.name}`}
              onPress={() => {
                if (!confirmDeleteProfile) {
                  setConfirmDeleteProfile(true);
                  return;
                }
                const oldName = activeProfile.name;
                deleteProfile(activeProfile.id);
                setConfirmDeleteProfile(false);
                setDone(`Deleted profile “${oldName}”.`);
              }}
            />
          </Row>
        ) : null}

        <Row
          label="Appearance theme"
          hint="Instant accent and surface preset."
        >
          {(['amber', 'crimson', 'ocean', 'violet', 'emerald'] as ThemePreset[]).map((preset) => (
            <Chip
              key={preset}
              rowId="set-theme"
              label={THEME_PRESETS[preset].label}
              selected={theme === preset}
              preferred={active && preset === theme}
              onPress={() => void saveThemePreset(preset)}
            />
          ))}
        </Row>

        <Row
          label="Sync with phone and website"
          hint={
            sync.code
              ? `Code ${formatSyncCode(sync.code)} · ${
                  sync.status === 'syncing' ? 'syncing…' : sync.status === 'error' ? sync.message : 'Continue watching and My List are shared.'
                }`
              : syncError || 'Enter the code from your phone (Profile → Sync), or create one here. No account needed.'
          }
        >
          {sync.code ? (
            <div className="flex items-center">
              <Button small rowId="set-sync" label="Sync now" onPress={() => void runSync(syncNow)} />
              <Button small rowId="set-sync" label="Stop" onPress={() => void runSync(leaveSync)} />
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <input
                type="text"
                data-focusable="true"
                data-row-id="set-sync"
                value={syncInput}
                maxLength={14}
                placeholder="XXXX-XXXX-XXXX"
                onChange={(e) => setSyncInput(cleanSyncCode(e.target.value).slice(0, 12))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && syncInput.length === 12) void runSync(() => joinSyncCode(syncInput));
                }}
                className="h-8 w-40 px-3.5 rounded-full bg-white/[0.07] text-white text-[12px] tracking-wider ring-1 ring-white/10 focus:ring-2 focus:ring-[var(--lt-accent)] outline-none"
              />
              <Button small rowId="set-sync" label={syncBusy ? 'Linking…' : 'Link'} onPress={() => void runSync(() => joinSyncCode(syncInput))} />
              <Button small rowId="set-sync" label="Create code" onPress={() => void runSync(createSyncCode)} />
            </div>
          )}
        </Row>

        <Row label="TV device name" hint="Display label for this TV.">
          <div className="flex items-center gap-2">
            <input
              type="text"
              data-focusable="true"
              data-row-id="set-profile"
              value={nameInput}
              maxLength={28}
              onChange={(e) => setNameInput(e.target.value)}
              onBlur={() => setDisplayName(nameInput)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setDisplayName(nameInput);
                  setDone('TV device name saved.');
                }
              }}
              className="h-8 w-44 px-3.5 rounded-full bg-white/[0.07] text-white text-[12px] ring-1 ring-white/10 focus:ring-2 focus:ring-[var(--lt-accent)] outline-none"
            />
            <Button
              small
              rowId="set-profile"
              label="Save"
              onPress={() => {
                setDisplayName(nameInput);
                setDone('TV device name saved.');
              }}
            />
          </div>
        </Row>

        <Row
          label="Announcements inbox"
          hint={
            inbox.unreadCount > 0
              ? `${inbox.unreadCount} unread notice${inbox.unreadCount === 1 ? '' : 's'}.`
              : 'Maintenance notices and release updates.'
          }
        >
          <Button
            small
            rowId="set-inbox"
            label={inbox.unreadCount > 0 ? `Open Inbox (${inbox.unreadCount})` : 'Open Inbox'}
            onPress={onOpenInbox}
          />
        </Row>

        <Row
          label="Auto-play next episode"
          hint="Shows a 10-second Up Next card near the end of episodes."
        >
          <Chip
            rowId="set-autoplay"
            label="On"
            selected={prefs.autoPlayNext}
            onPress={() => updatePlaybackPrefs({ autoPlayNext: true })}
          />
          <Chip
            rowId="set-autoplay"
            label="Off"
            selected={!prefs.autoPlayNext}
            onPress={() => updatePlaybackPrefs({ autoPlayNext: false })}
          />
        </Row>

        <Row
          label="Automatic server failover"
          hint="Switches automatically to the next server if a stream fails."
        >
          <Chip
            rowId="set-failover"
            label="On"
            selected={prefs.autoFailover}
            onPress={() => updatePlaybackPrefs({ autoFailover: true })}
          />
          <Chip
            rowId="set-failover"
            label="Off"
            selected={!prefs.autoFailover}
            onPress={() => updatePlaybackPrefs({ autoFailover: false })}
          />
        </Row>

        <Row
          label="Ask who's watching at launch"
          hint="Off: the TV opens straight into the profile you used last."
        >
          <Chip
            rowId="set-askprofile"
            label="On"
            selected={prefs.askProfile}
            onPress={() => updatePlaybackPrefs({ askProfile: true })}
          />
          <Chip
            rowId="set-askprofile"
            label="Off"
            selected={!prefs.askProfile}
            onPress={() => updatePlaybackPrefs({ askProfile: false })}
          />
        </Row>

        <Row
          label="Default subtitles (CC)"
          hint="Remembered across movies, series, and episodes."
        >
          {SUBTITLE_LANGUAGES.map((lang) => (
            <Chip
              key={lang.id}
              rowId="set-subs"
              label={lang.label}
              selected={prefs.subtitleLang === lang.id}
              onPress={() =>
                updatePlaybackPrefs({ subtitleLang: lang.id, ccEnabled: lang.id !== 'off' })
              }
            />
          ))}
        </Row>

        <Row
          label="Default anime audio"
          hint="Global default for Sub/Dub. Individual titles remember your in-player choice."
        >
          <Chip
            rowId="set-audio"
            label="Sub"
            selected={audio === 'sub'}
            onPress={() => setAnimeAudio('sub')}
          />
          <Chip
            rowId="set-audio"
            label="Dub"
            selected={audio === 'dub'}
            onPress={() => setAnimeAudio('dub')}
          />
        </Row>

        <Row
          label="Pointer speed"
          hint="How fast the on-screen pointer moves. Tap an arrow for a small step, hold it to speed up."
        >
          {(['slow', 'normal', 'fast'] as CursorSpeed[]).map((sp) => (
            <Chip
              key={sp}
              rowId="set-cursor"
              label={sp[0].toUpperCase() + sp.slice(1)}
              selected={prefs.cursorSpeed === sp}
              onPress={() => updatePlaybackPrefs({ cursorSpeed: sp })}
            />
          ))}
          <Button
            small
            rowId="set-cursor"
            label={cursor.enabled ? 'Turn off' : 'Turn on'}
            onPress={() => cursor.toggle()}
          />
        </Row>

        <Row
          label="Ambient screensaver"
          hint="Cycles trending fanart backdrops with a clock after inactivity."
        >
          {([0, 1, 3, 5] as ScreensaverIdleMinutes[]).map((mins) => (
            <Chip
              key={mins}
              rowId="set-ss"
              label={mins === 0 ? 'Off' : `${mins} min`}
              selected={prefs.screensaverMinutes === mins}
              onPress={() => updatePlaybackPrefs({ screensaverMinutes: mins })}
            />
          ))}
          <Button small rowId="set-ss" label="Preview" onPress={onPreviewScreensaver} />
        </Row>

        <Row
          label="Intro chime"
          hint="Soft synthesized chime when the launch splash appears."
        >
          <Chip
            rowId="set-chime"
            label="On"
            selected={prefs.introChime}
            onPress={() => updatePlaybackPrefs({ introChime: true })}
          />
          <Chip
            rowId="set-chime"
            label="Off"
            selected={!prefs.introChime}
            onPress={() => updatePlaybackPrefs({ introChime: false })}
          />
          <Button small rowId="set-chime" label="Test" onPress={() => playIntroChime()} />
        </Row>

        <Row
          label="Trailer preview sound"
          hint="Default audio state when a movie or show banner preview starts playing."
        >
          <Chip
            rowId="set-preview-sound"
            label="On"
            selected={prefs.previewSoundOn}
            onPress={() => updatePlaybackPrefs({ previewSoundOn: true })}
          />
          <Chip
            rowId="set-preview-sound"
            label="Off"
            selected={!prefs.previewSoundOn}
            onPress={() => updatePlaybackPrefs({ previewSoundOn: false })}
          />
        </Row>

        <Row
          label="Block ads in player"
          hint="Blocks pop-ups and ad redirects during playback."
        >
          <Chip
            rowId="set-ads"
            label="On"
            selected={ads}
            onPress={() => void setAdblockEnabled(true)}
          />
          <Chip
            rowId="set-ads"
            label="Off"
            selected={!ads}
            onPress={() => void setAdblockEnabled(false)}
          />
        </Row>

        <Row
          label="Server health & reports"
          hint={
            trackedCount > 0 || reports.length > 0
              ? `Tracking ${trackedCount} servers · ${reports.length} report${reports.length === 1 ? '' : 's'}.`
              : 'Updates automatically as you stream.'
          }
        >
          <Button
            small
            rowId="set-health"
            label="Reset health"
            onPress={() => {
              resetServerHealth();
              setDone('Server health metrics reset.');
            }}
          />
          {reports.length > 0 ? (
            <Button
              small
              rowId="set-health"
              label="Clear reports"
              onPress={() => {
                clearStreamReports();
                setDone('Issue reports cleared.');
              }}
            />
          ) : null}
        </Row>

        <Row
          label="Remote & keyboard test"
          hint={`Input hook: ${hasNativeKeys() ? 'active' : 'unavailable'}${
            testing ? `\nLast key: ${lastKey || 'press any key'}` : ''
          }`}
        >
          <Button
            small
            rowId="set-keytest"
            label={testing ? 'Stop test' : 'Start test'}
            onPress={() => setTesting((prev) => !prev)}
          />
        </Row>

        <Row label="Local data" hint="Clear saved history stored on this device.">
          <Button
            small
            rowId="set-clear"
            label={confirm === 'continue' ? 'Confirm continue' : 'Clear continue'}
            onPress={() => void clear('continue')}
          />
          <Button
            small
            rowId="set-clear"
            label={confirm === 'list' ? 'Confirm my list' : 'Clear my list'}
            onPress={() => void clear('list')}
          />
          <Button
            small
            rowId="set-clear"
            label={confirm === 'search' ? 'Confirm searches' : 'Clear searches'}
            onPress={() => void clear('search')}
          />
        </Row>

        {done ? <div className="text-[#34d399] text-[12px] font-medium mt-2.5">{done}</div> : null}

        <Row
          label={`LauraTV ${v.name} (build ${v.code})`}
          hint={
            update === 'checking'
              ? 'Checking…'
              : update === 'none'
              ? 'You are on the latest version.'
              : typeof update === 'object' && update !== null
              ? `Version ${update.versionName} is available.${update.link ? ` ${update.link}` : ''}`
              : 'Check for TV releases.'
          }
        >
          <Button small rowId="set-update" label="Check updates" onPress={() => void check()} />
        </Row>
      </div>
    </div>
  );
}
