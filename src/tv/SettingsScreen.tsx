import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Button, Chip } from './components';
import { useTvCursor } from './focus';
import { hasNativeKeys, setKeyDiagnostics, subscribeRawKeys } from './keys';
import { installedVersion, fetchLatestTvRelease, type TvRelease } from './update';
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
  getServerHealthStatus,
  resetServerHealth,
  useServerHealth,
} from '../features/player/server-health';
import { clearStreamReports, useStreamReports } from '../features/player/report-store';
import { providers } from '../services/media-api/providers';
import { clearSearchHistory } from '../features/search/search-history';
import { CONTINUE_WATCHING_KEY, getContinueWatching } from '../features/progress/storage';
import { getWatchlist } from '../services/storage/watchlist';
import {
  saveThemePreset,
  THEME_PRESETS,
  useThemePreset,
  type ThemePreset,
} from '../theme/preferences';
import { setDisplayName, useDisplayName } from '../features/profile/display-name';
import { useInbox } from '../features/inbox/inbox-store';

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
    <div className="flex flex-wrap items-center justify-between gap-4 py-4 border-b border-white/8">
      <div className="flex-1 min-w-[260px]">
        <div className="text-[#f5f6f8] text-[16px] font-semibold">{label}</div>
        {hint ? (
          <div className="text-[#9ca3af] text-[13px] mt-1 max-w-[540px] whitespace-pre-line leading-relaxed">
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

  const [nameInput, setNameInput] = React.useState(displayName);
  const [counts, setCounts] = React.useState({ cw: 0, list: 0 });
  const [confirm, setConfirm] = React.useState<'continue' | 'list' | 'search' | null>(null);
  const [done, setDone] = React.useState<string>('');
  const [update, setUpdate] = React.useState<TvRelease | null | 'none' | 'checking'>(null);
  const [testing, setTesting] = React.useState(false);
  const [lastKey, setLastKey] = React.useState('');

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
      await AsyncStorage.removeItem(what === 'continue' ? CONTINUE_WATCHING_KEY : '@laura_tv_watchlist');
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
  const unstableCount = providers.filter(
    (p) => getServerHealthStatus(health[p.id]).status === 'unstable',
  ).length;

  return (
    <div className="h-full w-full bg-[var(--lt-bg-base)] overflow-y-auto no-scrollbar">
      <div className="px-12 pt-9 pb-16 max-w-[960px]">
        <div className="flex flex-wrap items-baseline justify-between gap-4 mb-2">
          <h1 className="font-display text-white text-[34px] font-bold">Settings</h1>
          <div className="text-[13px] text-[#9ca3af] tabular-nums">
            {displayName} · {counts.cw} in progress · {counts.list} in My List
          </div>
        </div>
        <p className="text-[#9ca3af] text-[14px] mb-6">
          Themes, playback automation, D-pad cursor, ambient screensaver, and device profile.
        </p>

        <Row
          label="Appearance theme"
          hint="Instant zero-lag accent & surface theme presets from LauraTV."
        >
          {(['amber', 'crimson', 'ocean'] as ThemePreset[]).map((preset) => (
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

        <Row label="Device profile name" hint="Personalize this TV’s display label.">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={nameInput}
              maxLength={28}
              onChange={(e) => setNameInput(e.target.value)}
              onBlur={() => setDisplayName(nameInput)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setDisplayName(nameInput);
                  setDone('Profile name saved.');
                }
              }}
              className="h-10 w-52 px-3.5 rounded-lg bg-[var(--lt-bg-surface)] text-white text-[14px] ring-1 ring-white/12 focus:ring-2 focus:ring-[var(--lt-accent)] outline-none"
            />
            <Button
              small
              rowId="set-profile"
              label="Save"
              onPress={() => {
                setDisplayName(nameInput);
                setDone('Profile name saved.');
              }}
            />
          </div>
        </Row>

        <Row
          label="Announcements inbox"
          hint={
            inbox.unreadCount > 0
              ? `${inbox.unreadCount} unread notice${inbox.unreadCount === 1 ? '' : 's'} from LauraAdmin.`
              : 'View maintenance notices and release updates.'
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
          hint="Shows a 10-second Up Next countdown at the end of TV and anime episodes with one-click Play Now or Cancel."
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
          hint="If the active streaming server fails to load, automatically switch to the next healthiest server."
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
          hint="Global fallback for Sub/Dub servers. Individual anime titles also remember the choice you make in the player."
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
          label="TV Cursor speed"
          hint="Accelerated 60fps virtual pointer moved with the D-pad arrows. Press ContextMenu or click Turn on."
        >
          {(['normal', 'fast', 'turbo'] as CursorSpeed[]).map((sp) => (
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
          hint="Cycles trending fanart backdrops with a clock after inactivity. Any key wakes the app immediately."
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
          <Button small rowId="set-ss" label="Preview now" onPress={onPreviewScreensaver} />
        </Row>

        <Row
          label="Block ads in the player"
          hint="Hides pop-ups and blocks redirects on TV builds. Turn off if a server stops loading."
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
              ? `Tracking ${trackedCount} servers (${unstableCount} demoted) · ${reports.length} stream report${reports.length === 1 ? '' : 's'} logged.`
              : 'Speeds and reports update automatically as you stream.'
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
            testing ? `\nLast key: ${lastKey || 'press any button on your remote or keyboard'}` : ''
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

        {done ? <div className="text-[#34d399] text-[14px] font-medium mt-3">{done}</div> : null}

        <Row
          label={`LauraTV  ${v.name}  (build ${v.code})`}
          hint={
            update === 'checking'
              ? 'Checking…'
              : update === 'none'
              ? 'You are on the latest version.'
              : typeof update === 'object' && update !== null
              ? `Version ${update.versionName} is available.${update.link ? `  ${update.link}` : ''}`
              : 'Low-RAM mode active: inactive tabs release DOM trees automatically after 45s.'
          }
        >
          <Button small rowId="set-update" label="Check for updates" onPress={() => void check()} />
        </Row>
      </div>
    </div>
  );
}
