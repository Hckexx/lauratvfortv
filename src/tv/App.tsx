import React from 'react';
import { AppState, BackHandler, StatusBar, StyleSheet, Text, TVFocusGuideView, View } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Focusable, TvCursorProvider } from './focus';
import { Gates } from './Gates';
import { NavContext, runBackInterceptors, type Route, type TabId } from './nav';
import { RowsScreen } from './RowsScreen';
import { SearchScreen } from './SearchScreen';
import { SettingsScreen } from './SettingsScreen';
import { TitleScreen } from './TitleScreen';
import { WatchScreen } from './WatchScreen';
import { ANIME_ROWS, HOME_ROWS, LIBRARY_ROWS, MOVIE_ROWS, SHOW_ROWS } from './data';
import { C, FONT, SIZE, u } from './ui';
import { refreshRemoteConfig } from '../features/config/remote-config';

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 1000 * 60 * 5, retry: 2, refetchOnWindowFocus: false } },
});

const TABS: { id: TabId; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'movies', label: 'Movies' },
  { id: 'shows', label: 'Series' },
  { id: 'anime', label: 'Anime' },
  { id: 'search', label: 'Search' },
  { id: 'list', label: 'My list' },
  { id: 'settings', label: 'Settings' },
];

function Rail({ tab, onTab }: { tab: TabId; onTab: (t: TabId) => void }) {
  // Focus only previews the focus ring. A tab changes only after Select/OK,
  // so quickly browsing the rail cannot unexpectedly swap the whole screen.
  return (
    <TVFocusGuideView autoFocus style={s.rail}>
      <View style={s.brand}>
        <Text style={s.brandText}>Laura<Text style={{ color: C.accent.primary }}>TV</Text></Text>
      </View>
      {TABS.map((t) => (
        <Focusable
          key={t.id}
          preferred={t.id === tab}
          nudge={false}
          onPress={() => onTab(t.id)}
          grow={1.03}
          style={s.railItem}
          focusedStyle={s.railItemFocused}
        >
          {(f) => (
            <View style={s.railInner}>
              <View style={[s.railBar, t.id === tab && s.railBarOn]} />
              <Text style={[s.railText, t.id === tab && s.railTextOn, f && s.railTextFocused]}>{t.label}</Text>
            </View>
          )}
        </Focusable>
      ))}
      <View style={{ flex: 1 }} />
      <Text style={s.railHint}>≡  MENU key turns the cursor on</Text>
    </TVFocusGuideView>
  );
}

function Shell() {
  const [tab, setTab] = React.useState<TabId>('home');
  const [visited, setVisited] = React.useState<TabId[]>(['home']);
  const [stack, setStack] = React.useState<Route[]>([]);
  const [refreshToken, setRefreshToken] = React.useState(0);
  const tabRef = React.useRef(tab);
  const stackRef = React.useRef(stack);
  tabRef.current = tab;
  stackRef.current = stack;

  const goTab = React.useCallback((t: TabId) => {
    setTab(t);
    setVisited((v) => (v.includes(t) ? v : [...v, t]));
  }, []);

  const nav = React.useMemo(() => ({
    open: (r: Route) => setStack((st) => [...st, r]),
    replace: (r: Route) => setStack((st) => [...st.slice(0, -1), r]),
    back: () => { setStack((st) => st.slice(0, -1)); setRefreshToken((n) => n + 1); },
    refreshToken,
  }), [refreshToken]);

  React.useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (runBackInterceptors()) return true;
      if (stackRef.current.length) {
        setStack((st) => st.slice(0, -1));
        setRefreshToken((n) => n + 1);
        return true;
      }
      if (tabRef.current !== 'home') { setTab('home'); return true; }
      return false; // on Home: let Back leave the app
    });
    return () => sub.remove();
  }, []);

  const top = stack[stack.length - 1];
  const live = (id: TabId) => tab === id && !top;

  return (
    <NavContext.Provider value={nav}>
      <View style={s.root}>
        <View style={[s.layer, !!top && s.hidden]}>
          <Rail tab={tab} onTab={goTab} />
          <View style={s.content}>
            {visited.includes('home') ? <View style={[s.fill, tab !== 'home' && s.hidden]}><RowsScreen scope="home" rows={HOME_ROWS} active={live('home')} /></View> : null}
            {visited.includes('movies') ? <View style={[s.fill, tab !== 'movies' && s.hidden]}><RowsScreen scope="movies" rows={MOVIE_ROWS} active={live('movies')} /></View> : null}
            {visited.includes('shows') ? <View style={[s.fill, tab !== 'shows' && s.hidden]}><RowsScreen scope="shows" rows={SHOW_ROWS} active={live('shows')} /></View> : null}
            {visited.includes('anime') ? <View style={[s.fill, tab !== 'anime' && s.hidden]}><RowsScreen scope="anime" rows={ANIME_ROWS} active={live('anime')} /></View> : null}
            {visited.includes('search') ? <View style={[s.fill, tab !== 'search' && s.hidden]}><SearchScreen active={live('search')} /></View> : null}
            {visited.includes('list') ? <View style={[s.fill, tab !== 'list' && s.hidden]}><RowsScreen scope="list" rows={LIBRARY_ROWS} active={live('list')} /></View> : null}
            {visited.includes('settings') ? <View style={[s.fill, tab !== 'settings' && s.hidden]}><SettingsScreen active={live('settings')} /></View> : null}
          </View>
        </View>

        {top ? (
          <View style={StyleSheet.absoluteFill}>
            <TVFocusGuideView style={s.fill} trapFocusUp trapFocusDown trapFocusLeft trapFocusRight>
              {top.name === 'title' ? (
                <TitleScreen key={`t:${top.kind}:${top.id}`} kind={top.kind} id={top.id} />
              ) : (
                <WatchScreen key={`w:${top.kind}:${top.id}:${top.season}:${top.episode}`} route={top} />
              )}
            </TVFocusGuideView>
          </View>
        ) : null}
      </View>
    </NavContext.Provider>
  );
}

export default function App() {
  React.useEffect(() => {
    void refreshRemoteConfig();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') void refreshRemoteConfig(); });
    return () => sub.remove();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TvCursorProvider>
        <StatusBar hidden />
        <Gates>
          <Shell />
        </Gates>
      </TvCursorProvider>
    </QueryClientProvider>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg.base },
  layer: { ...StyleSheet.absoluteFill, flexDirection: 'row' },
  hidden: { display: 'none' },
  fill: { flex: 1 },
  content: { flex: 1 },
  rail: { width: SIZE.rail, backgroundColor: 'rgba(20,23,28,0.98)', paddingTop: u(30), paddingHorizontal: u(12), borderRightWidth: 1, borderRightColor: 'rgba(255,255,255,0.06)' },
  brand: { paddingHorizontal: u(12), marginBottom: u(22) },
  brandText: { color: C.text.primary, fontSize: u(26), fontWeight: '800' },
  railItem: { height: u(46), borderRadius: u(12), borderWidth: 0, marginBottom: u(4), justifyContent: 'center' },
  railItemFocused: { backgroundColor: C.accent.muted },
  railInner: { flexDirection: 'row', alignItems: 'center', height: u(46) },
  railBar: { width: u(4), height: u(22), borderRadius: u(2), marginHorizontal: u(8), backgroundColor: 'transparent' },
  railBarOn: { backgroundColor: C.accent.primary },
  railHint: { color: C.text.faint, fontSize: u(11), paddingHorizontal: u(8), paddingBottom: u(18) },
  railText: { color: C.text.secondary, fontSize: FONT.h2, fontWeight: '600' },
  railTextOn: { color: C.text.primary },
  railTextFocused: { color: C.accent.light },
});
