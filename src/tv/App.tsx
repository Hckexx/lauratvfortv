import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Focusable, TvCursorProvider } from './focus';
import { Gates } from './Gates';
import { NavContext, runBackInterceptors, type Route, type TabId } from './nav';
import { RowsScreen, type HubTarget } from './RowsScreen';
import { BrowseScreen } from './BrowseScreen';
import { AnimeScreen } from './AnimeScreen';
import { SearchScreen } from './SearchScreen';
import { SettingsScreen } from './SettingsScreen';
import { TitleScreen } from './TitleScreen';
import { WatchScreen } from './WatchScreen';
import { AmbientScreensaver } from './Screensaver';
import { InboxModal } from './InboxModal';
import { ProfileModal } from './ProfileModal';
import { LaunchSplash } from './LaunchSplash';
import { useServerStatus } from '../services/media-api/server-status';
import { HOME_ROWS, LIBRARY_ROWS, MOVIE_ROWS, SHOW_ROWS } from './data';
import { refreshRemoteConfig } from '../features/config/remote-config';
import { usePlaybackPrefs } from '../features/player/subtitle-audio-pref';
import { loadThemePreset } from '../theme/preferences';
import { useInbox } from '../features/inbox/inbox-store';
import { useProfiles, type LocalProfile } from '../features/profile/profiles';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 1000 * 60 * 5, gcTime: 1000 * 60 * 15, retry: 2, refetchOnWindowFocus: false },
  },
});

const TAB_EVICT_MS = 45_000;
const MAX_MOUNTED_TABS = 2;

const TABS: { id: TabId; label: string; icon: React.ReactNode }[] = [
  {
    id: 'home',
    label: 'Home',
    icon: (
      <svg className="w-[17px] h-[17px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 10.5L12 3l9 7.5" />
        <path d="M5 9.5V20h14V9.5" />
      </svg>
    ),
  },
  {
    id: 'browse',
    label: 'Browse',
    icon: (
      <svg className="w-[17px] h-[17px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    ),
  },
  {
    id: 'movies',
    label: 'Movies',
    icon: (
      <svg className="w-[17px] h-[17px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="4" width="20" height="16" rx="2" />
        <path d="M7 4v16M17 4v16M2 9h5M17 9h5M2 15h5M17 15h5" />
      </svg>
    ),
  },
  {
    id: 'shows',
    label: 'Series',
    icon: (
      <svg className="w-[17px] h-[17px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="7" width="20" height="13" rx="2" />
        <path d="M8 21h8M9 3l3 4 3-4" />
      </svg>
    ),
  },
  {
    id: 'anime',
    label: 'Anime',
    icon: (
      <svg className="w-[17px] h-[17px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2" />
      </svg>
    ),
  },
  {
    id: 'search',
    label: 'Search',
    icon: (
      <svg className="w-[17px] h-[17px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="11" cy="11" r="7" />
        <path d="M21 21l-4.35-4.35" />
      </svg>
    ),
  },
  {
    id: 'list',
    label: 'My List',
    icon: (
      <svg className="w-[17px] h-[17px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
      </svg>
    ),
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: (
      <svg className="w-[17px] h-[17px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    ),
  },
];

function Rail({
  tab,
  onTab,
  unreadInbox,
  onOpenInbox,
  profile,
  onOpenProfiles,
}: {
  tab: TabId;
  onTab: (t: TabId) => void;
  unreadInbox: number;
  onOpenInbox: () => void;
  profile: LocalProfile;
  onOpenProfiles: () => void;
}) {
  const [expanded, setExpanded] = React.useState(false);

  return (
    <div className="relative w-[56px] shrink-0 h-full z-30">
      <aside
        onMouseEnter={() => setExpanded(true)}
        onMouseLeave={() => setExpanded(false)}
        onFocusCapture={() => setExpanded(true)}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setExpanded(false);
          }
        }}
        className={`absolute top-0 left-0 bottom-0 flex flex-col pt-5 px-2 border-r border-white/[0.06] transition-[width,background-color] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          expanded
            ? 'w-[184px] bg-gradient-to-r from-[#0c0e14] via-[#0c0e14]/98 to-[#0c0e14]/92 shadow-[18px_0_44px_rgba(0,0,0,0.75)]'
            : 'w-[56px] bg-[var(--lt-bg-base)]'
        }`}
      >
        <div className="h-8 flex items-center px-2 mb-4 overflow-hidden">
          {expanded ? (
            <span className="font-display text-white text-[18px] font-extrabold tracking-tight whitespace-nowrap">
              Laura<span className="text-[var(--lt-accent)]">TV</span>
            </span>
          ) : (
            <span className="mx-auto flex items-center justify-center w-7 h-7 rounded-lg bg-[var(--lt-accent)] font-display text-[15px] font-extrabold text-[#08090d]">
              L
            </span>
          )}
        </div>

        <nav className="flex flex-col gap-0.5">
          {TABS.map((t) => {
            const active = t.id === tab;
            return (
              <Focusable
                key={t.id}
                zone="rail"
                rowId="app-rail"
                activeTab={active}
                preferred={active}
                onPress={() => onTab(t.id)}
                grow={1.02}
                className={`relative w-full h-10 rounded-xl px-2.5 flex items-center gap-3 transition-colors duration-150 ${
                  active ? 'bg-white/[0.09] text-white' : 'bg-transparent text-[#8b92a1]'
                }`}
                focusedClassName="!bg-[var(--lt-accent)] !text-[#08090d] shadow-[0_6px_18px_rgba(0,0,0,0.5)]"
              >
                {(f) => (
                  <>
                    {active && !f ? (
                      <span aria-hidden="true" className="absolute -left-2 top-2.5 bottom-2.5 w-[3px] rounded-full bg-[var(--lt-accent)]" />
                    ) : null}
                    <span className={f ? 'text-[#08090d]' : active ? 'text-[var(--lt-accent)]' : 'text-[#8b92a1]'}>
                      {t.icon}
                    </span>
                    <span
                      className={`text-[12.5px] font-medium whitespace-nowrap transition-opacity duration-150 ${
                        expanded ? 'opacity-100' : 'opacity-0 pointer-events-none'
                      } ${f ? 'text-[#08090d] font-semibold' : active ? 'text-white' : 'text-[#c8cdd6]'}`}
                    >
                      {t.label}
                    </span>
                  </>
                )}
              </Focusable>
            );
          })}
        </nav>

        <div className="flex-1" />

        <div className="pb-4 flex flex-col gap-0.5">
          <Focusable
            zone="rail"
            rowId="app-rail"
            onPress={onOpenProfiles}
            grow={1.02}
            className="w-full h-10 rounded-xl px-2 flex items-center gap-3 bg-transparent text-[#8b92a1] transition-colors duration-150"
            focusedClassName="!bg-[var(--lt-accent)] !text-[#08090d]"
          >
            {(f) => (
              <>
                <span
                  className="w-[22px] h-[22px] rounded-full shrink-0 flex items-center justify-center text-[11px] font-extrabold text-[#08090d]"
                  style={{ backgroundColor: profile.color }}
                >
                  {profile.name.slice(0, 1).toUpperCase()}
                </span>
                <span
                  className={`text-[12.5px] font-medium whitespace-nowrap truncate transition-opacity duration-150 ${
                    expanded ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  } ${f ? 'text-[#08090d] font-semibold' : 'text-[#c8cdd6]'}`}
                >
                  {profile.name}
                </span>
              </>
            )}
          </Focusable>

          <Focusable
            zone="rail"
            rowId="app-rail"
            onPress={onOpenInbox}
            grow={1.02}
            className="w-full h-10 rounded-xl px-2.5 flex items-center gap-3 bg-transparent text-[#8b92a1] transition-colors duration-150"
            focusedClassName="!bg-[var(--lt-accent)] !text-[#08090d]"
          >
            {(f) => (
              <>
                <span className={f ? 'text-[#08090d]' : unreadInbox > 0 ? 'text-[var(--lt-accent)]' : 'text-[#8b92a1]'}>
                  <svg className="w-[17px] h-[17px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </svg>
                </span>
                <span
                  className={`text-[12.5px] font-medium whitespace-nowrap transition-opacity duration-150 ${
                    expanded ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  } ${f ? 'text-[#08090d] font-semibold' : 'text-[#c8cdd6]'}`}
                >
                  Inbox{unreadInbox > 0 ? ` (${unreadInbox})` : ''}
                </span>
              </>
            )}
          </Focusable>
        </div>
      </aside>
    </div>
  );
}

function Shell() {
  const prefs = usePlaybackPrefs();
  const inbox = useInbox();
  const { active: activeProfile } = useProfiles();
  const [tab, setTab] = React.useState<TabId>('home');
  const [mountedTabs, setMountedTabs] = React.useState<Partial<Record<TabId, number>>>({
    home: Date.now(),
  });
  const [stack, setStack] = React.useState<Route[]>([]);
  const [refreshToken, setRefreshToken] = React.useState(0);
  const [screensaverOn, setScreensaverOn] = React.useState(false);
  const [inboxOpen, setInboxOpen] = React.useState(false);
  const [profilesOpen, setProfilesOpen] = React.useState(false);
  const [entered, setEntered] = React.useState(false);
  const [browseTarget, setBrowseTarget] = React.useState<{
    kind: 'movie' | 'tv';
    genreId: number | null;
    token: number;
  } | null>(null);

  const tabRef = React.useRef(tab);
  const stackRef = React.useRef(stack);
  tabRef.current = tab;
  stackRef.current = stack;

  const goTab = React.useCallback((t: TabId) => {
    setTab(t);
    setMountedTabs((prev) => {
      const next: Partial<Record<TabId, number>> = { ...prev, [t]: Date.now() };
      const entries = Object.entries(next) as [TabId, number][];
      if (entries.length > MAX_MOUNTED_TABS) {
        entries.sort((a, b) => b[1] - a[1]);
        const kept: Partial<Record<TabId, number>> = {};
        for (const [k, ts] of entries.slice(0, MAX_MOUNTED_TABS)) {
          kept[k] = ts;
        }
        return kept;
      }
      return next;
    });
  }, []);

  const openHub = React.useCallback(
    (target: HubTarget) => {
      if (target.kind === 'anime') {
        goTab('anime');
        return;
      }
      setBrowseTarget({
        kind: target.kind,
        genreId: target.genreId,
        token: Date.now(),
      });
      goTab('browse');
    },
    [goTab],
  );

  React.useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setMountedTabs((prev) => {
        let changed = false;
        const next: Partial<Record<TabId, number>> = {};
        for (const [k, ts] of Object.entries(prev) as [TabId, number][]) {
          if (k === tabRef.current || now - ts < TAB_EVICT_MS) {
            next[k] = ts;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 15_000);
    return () => clearInterval(timer);
  }, []);

  const top = stack[stack.length - 1];
  const isWatching = top?.name === 'watch';

  React.useEffect(() => {
    if (prefs.screensaverMinutes === 0 || isWatching || screensaverOn) return;
    let timer = setTimeout(() => setScreensaverOn(true), prefs.screensaverMinutes * 60_000);
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setScreensaverOn(true), prefs.screensaverMinutes * 60_000);
    };
    window.addEventListener('keydown', reset, { passive: true });
    window.addEventListener('mousemove', reset, { passive: true });
    window.addEventListener('mousedown', reset, { passive: true });
    window.addEventListener('wheel', reset, { passive: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', reset);
      window.removeEventListener('mousemove', reset);
      window.removeEventListener('mousedown', reset);
      window.removeEventListener('wheel', reset);
    };
  }, [prefs.screensaverMinutes, isWatching, screensaverOn]);

  const nav = React.useMemo(
    () => ({
      open: (r: Route) => setStack((st) => [...st, r]),
      replace: (r: Route) => setStack((st) => [...st.slice(0, -1), r]),
      back: () => {
        setStack((st) => st.slice(0, -1));
        setRefreshToken((n) => n + 1);
      },
      refreshToken,
    }),
    [refreshToken],
  );

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (screensaverOn) {
        e.preventDefault();
        setScreensaverOn(false);
        return;
      }
      if (runBackInterceptors()) {
        e.preventDefault();
        return;
      }
      if (stackRef.current.length) {
        e.preventDefault();
        setStack((st) => st.slice(0, -1));
        setRefreshToken((n) => n + 1);
        return;
      }
      if (tabRef.current !== 'home') {
        e.preventDefault();
        goTab('home');
        return;
      }
      (window as unknown as { LauraTVNative?: { exitApp?: () => void } }).LauraTVNative?.exitApp?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goTab, screensaverOn]);

  const live = (id: TabId) => entered && tab === id && !top && !inboxOpen && !profilesOpen;
  const isMounted = (id: TabId) => mountedTabs[id] !== undefined;

  return (
    <NavContext.Provider value={nav}>
      <div className="relative h-screen w-screen bg-[var(--lt-bg-base)] overflow-hidden">
        <div className={`absolute inset-0 flex flex-row ${top ? 'hidden' : ''}`}>
          <Rail
            tab={tab}
            onTab={goTab}
            unreadInbox={inbox.unreadCount}
            onOpenInbox={() => setInboxOpen(true)}
            profile={activeProfile}
            onOpenProfiles={() => setProfilesOpen(true)}
          />
          <main className="flex-1 h-full overflow-hidden relative">
            {isMounted('home') ? (
              <div className={`h-full w-full ${tab !== 'home' ? 'hidden' : ''}`}>
                <RowsScreen
                  scope="home"
                  rows={HOME_ROWS}
                  active={live('home')}
                  onOpenHub={openHub}
                />
              </div>
            ) : null}
            {isMounted('browse') ? (
              <div className={`h-full w-full ${tab !== 'browse' ? 'hidden' : ''}`}>
                <BrowseScreen
                  active={live('browse')}
                  initialKind={browseTarget?.kind}
                  initialGenreId={browseTarget?.genreId}
                  selectionToken={browseTarget?.token}
                />
              </div>
            ) : null}
            {isMounted('movies') ? (
              <div className={`h-full w-full ${tab !== 'movies' ? 'hidden' : ''}`}>
                <RowsScreen scope="movies" rows={MOVIE_ROWS} active={live('movies')} />
              </div>
            ) : null}
            {isMounted('shows') ? (
              <div className={`h-full w-full ${tab !== 'shows' ? 'hidden' : ''}`}>
                <RowsScreen scope="shows" rows={SHOW_ROWS} active={live('shows')} />
              </div>
            ) : null}
            {isMounted('anime') ? (
              <div className={`h-full w-full ${tab !== 'anime' ? 'hidden' : ''}`}>
                <AnimeScreen active={live('anime')} />
              </div>
            ) : null}
            {isMounted('search') ? (
              <div className={`h-full w-full ${tab !== 'search' ? 'hidden' : ''}`}>
                <SearchScreen active={live('search')} />
              </div>
            ) : null}
            {isMounted('list') ? (
              <div className={`h-full w-full ${tab !== 'list' ? 'hidden' : ''}`}>
                <RowsScreen scope="list" rows={LIBRARY_ROWS} active={live('list')} />
              </div>
            ) : null}
            {isMounted('settings') ? (
              <div className={`h-full w-full ${tab !== 'settings' ? 'hidden' : ''}`}>
                <SettingsScreen
                  active={live('settings')}
                  onPreviewScreensaver={() => setScreensaverOn(true)}
                  onOpenInbox={() => setInboxOpen(true)}
                />
              </div>
            ) : null}
          </main>
        </div>

        {top ? (
          <div className="absolute inset-0 z-40">
            {top.name === 'title' ? (
              <TitleScreen key={`t:${top.kind}:${top.id}`} kind={top.kind} id={top.id} />
            ) : (
              <WatchScreen
                key={`w:${top.kind}:${top.id}:${top.season}:${top.episode}`}
                route={top}
              />
            )}
          </div>
        ) : null}

        <NetworkToast />
        <InboxModal open={inboxOpen} onClose={() => setInboxOpen(false)} />
        <ProfileModal
          open={profilesOpen}
          onClose={() => setProfilesOpen(false)}
          onSwitched={() => setRefreshToken((n) => n + 1)}
        />
        <AmbientScreensaver active={entered && screensaverOn} onDismiss={() => setScreensaverOn(false)} />
        {!entered ? (
          <LaunchSplash
            onEnter={() => {
              setRefreshToken((n) => n + 1);
              setEntered(true);
            }}
          />
        ) : null}
      </div>
    </NavContext.Provider>
  );
}

/** Small corner toast: slow loading or no network. Server details go to LauraAdmin, not to viewers. */
function NetworkToast() {
  const { waking, offline } = useServerStatus();
  if (!waking && !offline) return null;
  return (
    <div
      role="status"
      className="pointer-events-none absolute right-8 top-6 z-[60] flex items-center gap-2.5 rounded-full bg-black/80 px-4 py-2 ring-1 ring-white/15 backdrop-blur-md"
    >
      <span
        aria-hidden="true"
        className={`h-2 w-2 rounded-full ${offline ? 'bg-red-400' : 'bg-[var(--lt-accent)] animate-pulse'}`}
      />
      <span className="text-[13px] font-semibold text-white">
        {offline ? 'No internet connection' : 'Slow connection. Still loading…'}
      </span>
    </div>
  );
}

export default function App() {
  React.useEffect(() => {
    void loadThemePreset();
    void refreshRemoteConfig();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshRemoteConfig();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TvCursorProvider>
        <Gates>
          <Shell />
        </Gates>
      </TvCursorProvider>
    </QueryClientProvider>
  );
}
