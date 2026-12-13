import React from 'react';
import { ActivityIndicator, AppState, StyleSheet, Text, TVFocusGuideView, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { useKeepAwake } from 'expo-keep-awake';
import { useQuery } from '@tanstack/react-query';
import { Button, Chip } from './components';
import { isCursorOn, setCursorFallback, useTvCursor } from './focus';
import { useKeyCapture, useRemoteKeys } from './keys';
import { hasNativeTap, nativeTap } from './native-input';
import { useBackHandler, useNav, type Route } from './nav';
import { TV_PLAYER_SCRIPT, fmtTime } from './player-script';
import { useAnime, useSeason, useShow } from './data';
import { C, FONT, SIZE, u } from './ui';
import { animeProviders, providers } from '../services/media-api/providers';
import { fetchAnimeTmdb } from '../services/jikan';
import { applyProviderConfig, useRemoteConfig } from '../features/config/remote-config';
import { useAdShieldScript } from '../features/player/adblock-pref';
import { setAnimeAudio, useAnimeAudio } from '../features/player/audio-pref';
import { PLAYER_SECURITY_BRIDGE, shouldAllowPlayerNavigation } from '../features/player/player-security';
import { getRememberedServer, rememberServer } from '../features/player/server-memory';
import { playerLog } from '../features/player/player-log';
import {
  NORMAL_PLAYER_PROGRESS_BRIDGE, buildResumableProviderUrl, parseNormalPlaybackMessage,
} from '../features/progress/provider-progress';
import {
  getContinueWatching, isCompletedProgress, removeContinueWatching, upsertContinueWatching,
} from '../features/progress/storage';
import type { ContinueWatchingRecord } from '../features/progress/types';
import { playerAdapterOrigin } from './adapter-origin';
import type { ProviderId } from '../types/provider';

type WatchRoute = Extract<Route, { name: 'watch' }>;
type Mode = 'controls' | 'menu' | 'page';

export function WatchScreen({ route }: { route: WatchRoute }) {
  useKeepAwake();
  const nav = useNav();
  const tvCursor = useTvCursor();
  const { kind, id, title, poster, episodeName } = route;
  const seasonNum = kind === 'tv' ? route.season : undefined;
  const episodeNum = kind === 'movie' ? undefined : route.episode;

  const remote = useRemoteConfig();
  const audio = useAnimeAudio();
  const adShield = useAdShieldScript();

  // ---- servers. Helios (vidbolt) needs a touch panel for its options, so it is left out on TV.
  const serverList = React.useMemo(() => {
    const all = applyProviderConfig(kind === 'mal' ? animeProviders : providers, remote);
    const tvSafe = all.filter((p) => p.id !== 'vidbolt');
    return tvSafe.length ? tvSafe : all;
  }, [kind, remote]);

  const [activeId, setActiveId] = React.useState<ProviderId>(serverList[0].id);
  const [ready, setReady] = React.useState(false);
  const [resumeAt, setResumeAt] = React.useState<number | undefined>();
  const [webKey, setWebKey] = React.useState(0);
  const [failed, setFailed] = React.useState<string | null>(null);
  const [ended, setEnded] = React.useState(false);
  const [mode, setModeState] = React.useState<Mode>('controls');
  const [toast, setToast] = React.useState('');
  const [loaded, setLoaded] = React.useState(false);
  const [paused, setPaused] = React.useState(false);
  const [bar, setBar] = React.useState<{ pos: number; dur: number; target: number | null } | null>(null);

  const modeRef = React.useRef<Mode>('controls');
  const setMode = React.useCallback((m: Mode) => { modeRef.current = m; setModeState(m); }, []);
  const webRef = React.useRef<WebView>(null);
  const progress = React.useRef<{ pos?: number; dur?: number }>({});
  const lastSaved = React.useRef({ at: 0, pos: undefined as number | undefined });
  const completed = React.useRef(false);
  const toastTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastVideoAt = React.useRef(0);
  const scrub = React.useRef<{ target: number | null; n: number; at: number; commit: ReturnType<typeof setTimeout> | null; hide: ReturnType<typeof setTimeout> | null }>({ target: null, n: 0, at: 0, commit: null, hide: null });

  const say = React.useCallback((text: string) => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 1600);
  }, []);
  React.useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  // ---- saved server + resume position (once)
  React.useEffect(() => {
    let alive = true;
    void Promise.all([getContinueWatching(), getRememberedServer(kind, id)]).then(([records, remembered]) => {
      if (!alive) return;
      setActiveId(remembered && serverList.some((p) => p.id === remembered) ? remembered : serverList[0].id);
      const exact = records.find((r) => r.mediaId === id && r.mediaType === kind && r.season === seasonNum && r.episode === episodeNum);
      if (exact?.positionSeconds) {
        setResumeAt(exact.positionSeconds);
        progress.current = { pos: exact.positionSeconds, dur: exact.durationSeconds };
      }
      setReady(true);
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- what plays next (cached from the title page, so usually no network)
  const anime = useAnime(id, kind === 'mal');
  const show = useShow(id, kind === 'tv');
  const seasonData = useSeason(id, seasonNum, kind === 'tv');
  const next = React.useMemo(() => {
    if (kind === 'mal') {
      const total = anime.data?.episodes;
      return episodeNum !== undefined && total && episodeNum < total ? { season: undefined, episode: episodeNum + 1, name: undefined as string | undefined } : null;
    }
    if (kind !== 'tv' || seasonNum === undefined || episodeNum === undefined || !seasonData.data) return null;
    const later = (seasonData.data.episodes ?? [])
      .filter((e) => e.episode_number > episodeNum)
      .sort((a, b) => a.episode_number - b.episode_number)[0];
    if (later) return { season: seasonNum, episode: later.episode_number, name: later.name as string | undefined };
    const nextSeason = (show.data?.seasons ?? [])
      .filter((x) => x.season_number > seasonNum && x.season_number >= 1 && x.episode_count > 0)
      .sort((a, b) => a.season_number - b.season_number)[0];
    return nextSeason ? { season: nextSeason.season_number, episode: 1, name: undefined as string | undefined } : null;
  }, [kind, anime.data?.episodes, episodeNum, seasonNum, seasonData.data, show.data?.seasons]);

  // ---- anime: Iris takes the MAL id directly; other servers need the TMDB match from the LauraTV server
  const current = serverList.find((p) => p.id === activeId) ?? serverList[0];
  const viaMal = kind === 'mal' && !!current.animeUrl;
  const animeMap = useQuery({
    queryKey: ['anime', 'tmdb', id, episodeNum ?? 1],
    queryFn: () => fetchAnimeTmdb(id, episodeNum ?? 1),
    enabled: kind === 'mal' && !viaMal && !!id,
    staleTime: (q) => (q.state.data?.ok ? 1000 * 60 * 30 : 0),
    retry: 1,
  });
  const [mappingPolls, setMappingPolls] = React.useState(0);
  const mappingUnavailable = !!animeMap.data && !animeMap.data.ok && animeMap.data.code === 'MAPPING_UNAVAILABLE';
  React.useEffect(() => {
    if (kind !== 'mal' || viaMal || !mappingUnavailable || mappingPolls >= 8) return;
    const timer = setTimeout(() => {
      setMappingPolls((n) => n + 1);
      void animeMap.refetch();
    }, 6000);
    return () => clearTimeout(timer);
  }, [kind, viaMal, mappingUnavailable, mappingPolls, animeMap.refetch, animeMap.dataUpdatedAt]);
  const warming = kind === 'mal' && !viaMal && mappingUnavailable && mappingPolls < 8;
  const playback = animeMap.data?.ok ? animeMap.data.playback : undefined;
  const animeNoSource = kind === 'mal' && !viaMal && !animeMap.isLoading && !warming && !playback;
  const animeLoading = kind === 'mal' && !viaMal && (animeMap.isLoading || warming);

  const baseUrl = viaMal
    ? current.animeUrl!(id, episodeNum ?? 1, audio)
    : kind === 'mal'
    ? playback
      ? current.getUrl(playback.tmdbId, playback.mediaType, playback.season, playback.episode)
      : 'about:blank'
    : current.getUrl(id, kind, seasonNum, episodeNum);
  const url = buildResumableProviderUrl(baseUrl, activeId, resumeAt);

  // ---- saving progress
  const record = React.useCallback((): ContinueWatchingRecord | null => {
    if (completed.current || !id) return null;
    return {
      mediaId: id,
      mediaType: kind,
      title,
      posterPath: poster,
      providerId: activeId,
      updatedAt: Date.now(),
      ...(seasonNum !== undefined ? { season: seasonNum } : {}),
      ...(episodeNum !== undefined ? { episode: episodeNum } : {}),
      ...(episodeName ? { episodeName } : {}),
      ...(progress.current.pos !== undefined ? { positionSeconds: progress.current.pos } : {}),
      ...(progress.current.dur !== undefined ? { durationSeconds: progress.current.dur } : {}),
    };
  }, [activeId, episodeName, episodeNum, id, kind, poster, seasonNum, title]);

  const persist = React.useCallback(async () => {
    const r = record();
    if (!r) return;
    if (isCompletedProgress(r.positionSeconds, r.durationSeconds)) {
      completed.current = true;
      await removeContinueWatching(id, kind);
      return;
    }
    await upsertContinueWatching(r);
    lastSaved.current = { at: Date.now(), pos: r.positionSeconds };
  }, [id, kind, record]);
  const persistRef = React.useRef(persist);
  persistRef.current = persist;

  React.useEffect(() => { if (ready) void persistRef.current(); }, [ready, activeId]);
  React.useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st !== 'active') void persistRef.current(); });
    return () => { sub.remove(); void persistRef.current(); };
  }, []);

  const onEnded = React.useCallback(() => {
    completed.current = true;
    setEnded(true);
    void removeContinueWatching(id, kind);
    setMode('menu');
  }, [id, kind, setMode]);

  const onMessage = React.useCallback((e: WebViewMessageEvent) => {
    const raw = e.nativeEvent.data;
    let obj: any = null;
    try { obj = JSON.parse(raw); } catch { /* not ours */ }
    if (obj && obj.kind === 'lt-control') {
      say(String(obj.message || 'Player control updated.'));
      return;
    }
    let pos: number | undefined;
    let dur: number | undefined;
    let isEnd = false;
    let isPause = false;
    if (obj && obj.kind === 'lt-video') {
      lastVideoAt.current = Date.now();
      setPaused(obj.paused === true);
      if (typeof obj.t === 'number' && obj.t > 0) pos = obj.t;
      if (typeof obj.d === 'number' && obj.d > 0) dur = obj.d;
      isEnd = obj.ended === true;
      isPause = obj.paused === true;
    } else {
      const upd = parseNormalPlaybackMessage(activeId, raw);
      if (!upd || upd.kind === 'ready') return;
      pos = upd.positionSeconds;
      dur = upd.durationSeconds;
      isEnd = upd.kind === 'ended';
      isPause = upd.kind === 'pause';
    }
    if (pos !== undefined) progress.current.pos = pos;
    if (dur !== undefined) progress.current.dur = dur;
    if (isEnd || isCompletedProgress(progress.current.pos, progress.current.dur)) {
      if (!completed.current) onEnded();
      return;
    }
    const advanced = pos !== undefined && (lastSaved.current.pos === undefined || Math.abs(pos - lastSaved.current.pos) >= 5);
    if (isPause || (advanced && Date.now() - lastSaved.current.at >= 10_000)) void persistRef.current();
  }, [activeId, onEnded, say]);

  // ---- remote control
  const run = React.useCallback((js: string) => { webRef.current?.injectJavaScript(`${js};true;`); }, []);
  const videoSeen = () => Date.now() - lastVideoAt.current < 4000;

  // When the cursor's native tap is missing from the build, clicks fall back to the page script.
  React.useEffect(() => {
    setCursorFallback((x, y) => run(`window.__ltTv&&window.__ltTv.click(${x.toFixed(3)},${y.toFixed(3)})`));
    return () => setCursorFallback(null);
  }, [run]);

  const toggle = React.useCallback(() => {
    if (videoSeen()) {
      run('window.__ltTv&&window.__ltTv.toggle()');
      say(paused ? '▶  Play' : '⏸  Pause');
    } else {
      // No <video> we can reach (the player lives in a protected frame): tap the middle of the player instead.
      void nativeTap(0.5, 0.5).then((ok) => {
        if (!ok) run('window.__ltTv&&window.__ltTv.click(0.5,0.5)');
      });
      say('Tapped the player  (use Cursor for its own buttons)');
    }
  }, [paused, run, say]);

  /**
   * Left/Right scrub: each press moves a pending target (10 s, then 20 s, then 40 s while held) and the seek is
   * applied once you pause for a moment. The bar shows where you are heading.
   */
  const nudgeSeek = React.useCallback((dir: 1 | -1, base = 10) => {
    const sc = scrub.current;
    if (!videoSeen()) {
      // Cannot see the video: ask the page to handle an arrow key, and say why nothing may happen.
      run(`window.__ltTv&&window.__ltTv.seek(${dir * base})`);
      say('Seeking inside the player page…  (use Cursor if nothing happens)');
      return;
    }
    const now = Date.now();
    sc.n = now - sc.at < 450 ? sc.n + 1 : 0;
    sc.at = now;
    const step = base * (sc.n < 3 ? 1 : sc.n < 8 ? 2 : 4);
    const dur = progress.current.dur ?? 0;
    const from = sc.target ?? progress.current.pos ?? 0;
    const target = Math.max(0, dur > 0 ? Math.min(dur - 1, from + dir * step) : from + dir * step);
    sc.target = target;
    setBar({ pos: progress.current.pos ?? 0, dur, target });
    if (sc.commit) clearTimeout(sc.commit);
    if (sc.hide) clearTimeout(sc.hide);
    sc.commit = setTimeout(() => {
      run(`window.__ltTv&&window.__ltTv.seekTo(${target.toFixed(1)})`);
      progress.current.pos = target;
      sc.target = null;
      setBar({ pos: target, dur, target: null });
    }, 650);
    sc.hide = setTimeout(() => setBar(null), 3200);
  }, [run, say]);

  React.useEffect(() => () => {
    const sc = scrub.current;
    if (sc.commit) clearTimeout(sc.commit);
    if (sc.hide) clearTimeout(sc.hide);
  }, []);

  // ---- remote keys. In "controls" the player owns the arrows and OK at the window level (swallowed, so nothing
  // else reacts); in the menu the keys are left alone so the focus ring can move across the buttons.
  const showErrorRef = React.useRef(false);
  const [selectGrace, setSelectGrace] = React.useState(false);
  useKeyCapture(!tvCursor.enabled && mode === 'controls' && !showErrorRef.current, [
    'left', 'right', 'up', 'down', 'select', 'playPause', 'rewind', 'fastForward',
  ]);
  // After opening the menu with a long OK press, keep swallowing OK until it is released (otherwise the release
  // would "press" the first menu button).
  useKeyCapture(mode === 'menu' && selectGrace, ['select']);

  useRemoteKeys((key) => {
    if (isCursorOn() || modeRef.current !== 'controls' || showErrorRef.current) return;
    if (key === 'left') nudgeSeek(-1);
    else if (key === 'right') nudgeSeek(1);
    else if (key === 'up' || key === 'down') setMode('menu');
    else if (key === 'select' || key === 'playPause') toggle();
    else if (key === 'longSelect') {
      setSelectGrace(true);
      setTimeout(() => setSelectGrace(false), 900);
      setMode('menu');
    }
    else if (key === 'rewind') nudgeSeek(-1, 30);
    else if (key === 'fastForward') nudgeSeek(1, 30);
  });

  useBackHandler(() => {
    if (modeRef.current !== 'controls') { setMode('controls'); return true; }
    void persistRef.current().finally(() => nav.back());
    return true;
  });

  // Page mode: hand the remote straight to the web page.
  React.useEffect(() => {
    if (mode === 'page') {
      const t = setTimeout(() => (webRef.current as any)?.requestFocus?.(), 80);
      return () => clearTimeout(t);
    }
  }, [mode]);

  // ---- actions
  const reload = React.useCallback(() => {
    void persistRef.current();
    setResumeAt(progress.current.pos);
    setFailed(null);
    setEnded(false);
    setLoaded(false);
    setWebKey((n) => n + 1);
    setMode('controls');
  }, [setMode]);

  const switchServer = (pid: ProviderId) => {
    void rememberServer(kind, id, pid);
    setActiveId(pid);
    reload();
  };

  const goNext = () => {
    if (!next) return;
    completed.current = true;
    nav.replace({ name: 'watch', kind, id, title, poster, season: next.season, episode: next.episode, episodeName: next.name });
  };

  const enableCursor = () => { setMode('controls'); tvCursor.setEnabled(true); };

  // Never leave the loading cover up forever.
  React.useEffect(() => {
    if (loaded) return;
    const t = setTimeout(() => setLoaded(true), 25000);
    return () => clearTimeout(t);
  }, [loaded, webKey]);

  const otherServer = serverList.find((p) => p.id !== activeId);
  const subtitle =
    kind === 'tv' && episodeNum !== undefined ? `S${seasonNum} E${episodeNum}${episodeName ? `  ·  ${episodeName}` : ''}`
    : kind === 'mal' && episodeNum !== undefined ? `Episode ${episodeNum}${episodeName ? `  ·  ${episodeName}` : ''}`
    : '';

  const source = failed === null && ready && !animeNoSource && !animeLoading && baseUrl !== 'about:blank';
  const showError = failed !== null || animeNoSource;
  showErrorRef.current = showError;
  const errorText = animeNoSource
    ? (animeMap.data && !animeMap.data.ok ? animeMap.data.message : 'No stream source for this episode on this server.')
    : `This server could not load${failed && failed !== 'unknown' ? ` (${failed})` : ''}.`;

  const barPos = bar ? (bar.target ?? bar.pos) : 0;
  const barFrac = bar && bar.dur > 0 ? Math.max(0, Math.min(1, barPos / bar.dur)) : 0;

  return (
    <View style={s.root}>
      {source ? (
        <WebView
          key={webKey}
          ref={webRef}
          source={{ uri: url }}
          style={s.web}
          javaScriptEnabled
          domStorageEnabled
          allowsFullscreenVideo
          mediaPlaybackRequiresUserAction={false}
          allowsInlineMediaPlayback
          setSupportMultipleWindows={false}
          javaScriptCanOpenWindowsAutomatically={false}
          onOpenWindow={() => {}}
          overScrollMode="never"
          onShouldStartLoadWithRequest={(req) => {
            const ok = shouldAllowPlayerNavigation(req.url, current.baseDomain, playerAdapterOrigin(activeId));
            playerLog(`${ok ? 'allow' : 'BLOCK'} ${req.url}`);
            return ok;
          }}
          injectedJavaScriptBeforeContentLoaded={`${PLAYER_SECURITY_BRIDGE}\n${adShield}`}
          injectedJavaScript={`${PLAYER_SECURITY_BRIDGE}\n${adShield}\n${NORMAL_PLAYER_PROGRESS_BRIDGE}\n${TV_PLAYER_SCRIPT}`}
          onMessage={onMessage}
          onLoadEnd={() => { setLoaded(true); void persistRef.current(); }}
          onError={(e) => setFailed(e.nativeEvent.description || 'load error')}
          onHttpError={(e) => { if (e.nativeEvent.statusCode >= 400) setFailed(`HTTP ${e.nativeEvent.statusCode}`); }}
        />
      ) : null}

      {/* Our own loading cover (the WebView's built-in one only covered part of the screen). */}
      {!showError && (!source || !loaded) ? (
        <View pointerEvents="none" style={s.loading}>
          <ActivityIndicator size="large" color={C.accent.primary} />
          <Text style={s.loadingText}>
            {animeLoading
              ? (warming ? 'Waking up the anime index…' : 'Matching this episode…')
              : source ? `Connecting to ${current.name}…` : 'Preparing your stream…'}
          </Text>
          <Text style={s.loadingHint}>Taking long? Press Up for other servers.</Text>
        </View>
      ) : null}

      {/* Everything the remote touches lives in this layer; focus can never wander out of it. */}
      <TVFocusGuideView style={StyleSheet.absoluteFill} pointerEvents="box-none" trapFocusUp trapFocusDown trapFocusLeft trapFocusRight>
        {showError ? (
          <View style={s.errorBox}>
            <Text style={s.errorTitle}>{title}</Text>
            <Text style={s.errorText}>{errorText}</Text>
            <View style={s.buttonRow}>
              {otherServer ? <Button primary preferred label={`Try ${otherServer.name}`} onPress={() => switchServer(otherServer.id)} /> : null}
              <Button preferred={!otherServer} label="Retry" onPress={() => { if (animeNoSource) void animeMap.refetch(); reload(); }} />
              <Button label="Back" onPress={() => nav.back()} />
            </View>
          </View>
        ) : null}

        {bar ? (
          <View pointerEvents="none" style={s.seekWrap}>
            <Text style={s.seekTime}>
              {fmtTime(barPos)}{bar.dur > 0 ? `  /  ${fmtTime(bar.dur)}` : ''}{bar.target !== null ? '   ⏵⏵' : ''}
            </Text>
            <View style={s.seekTrack}>
              <View style={[s.seekFill, { width: `${barFrac * 100}%` }]} />
              <View style={[s.seekKnob, { left: `${barFrac * 100}%` }]} />
            </View>
          </View>
        ) : null}

        {toast ? <View pointerEvents="none" style={s.toast}><Text style={s.toastText}>{toast}</Text></View> : null}
        {mode === 'page' ? <View pointerEvents="none" style={s.banner}><Text style={s.bannerText}>Page controls · use the player’s own buttons · Back returns</Text></View> : null}

        {mode === 'menu' ? (
          <View style={s.menu}>
            <Text style={s.menuTitle} numberOfLines={1}>{title}</Text>
            {subtitle ? <Text style={s.menuSub} numberOfLines={1}>{subtitle}</Text> : null}
            <View style={s.buttonRow}>
              <Button small primary preferred={!(ended && next)} label="▶  Resume" onPress={() => setMode('controls')} />
              {next ? <Button small primary={ended} preferred={ended} label="Next episode  ⏭" onPress={goNext} /> : null}
              <Button small label="Cursor" onPress={enableCursor} />
              <Button small label="Subtitles" onPress={() => { run('window.__ltTv&&window.__ltTv.cycleSubtitles()'); setMode('controls'); }} />
              <Button small label="Audio" onPress={() => { run('window.__ltTv&&window.__ltTv.cycleAudio()'); setMode('controls'); }} />
              <Button small label="Page controls" onPress={() => setMode('page')} />
              <Button small label="Reload" onPress={reload} />
              <Button small label="Exit" onPress={() => nav.back()} />
            </View>
            <Text style={s.menuLabel}>SERVERS</Text>
            <View style={s.chipRow}>
              {serverList.map((p) => (
                <Chip key={p.id} label={p.name} selected={p.id === activeId} onPress={() => (p.id === activeId ? reload() : switchServer(p.id))} />
              ))}
            </View>
            {viaMal && activeId === 'iris' ? (
              <>
                <Text style={s.menuLabel}>AUDIO</Text>
                <View style={s.chipRow}>
                  <Chip label="Sub" selected={audio === 'sub'} onPress={() => { setAnimeAudio('sub'); reload(); }} />
                  <Chip label="Dub" selected={audio === 'dub'} onPress={() => { setAnimeAudio('dub'); reload(); }} />
                </View>
              </>
            ) : null}
            <Text style={s.menuTip}>
              Tip: “Cursor” (or the ≡ key) lets you click the player’s own subtitle, audio and quality buttons.
              {'   '}Video detected: {videoSeen() ? 'yes' : 'no'}
            </Text>
          </View>
        ) : null}
      </TVFocusGuideView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  web: { flex: 1, backgroundColor: '#000' },
  loading: { ...StyleSheet.absoluteFill, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  loadingText: { color: C.text.primary, fontSize: FONT.h2, marginTop: u(16) },
  loadingHint: { color: C.text.faint, fontSize: FONT.small, marginTop: u(8) },
  toast: { position: 'absolute', top: u(34), left: SIZE.pad, backgroundColor: 'rgba(0,0,0,0.75)', borderRadius: u(10), paddingHorizontal: u(18), paddingVertical: u(9) },
  toastText: { color: '#fff', fontSize: FONT.h2, fontWeight: '600' },
  banner: { position: 'absolute', top: u(24), alignSelf: 'center', backgroundColor: 'rgba(0,0,0,0.75)', borderRadius: u(20), paddingHorizontal: u(18), paddingVertical: u(8) },
  bannerText: { color: C.accent.primary, fontSize: FONT.small, fontWeight: '600' },
  seekWrap: {
    position: 'absolute', left: SIZE.pad, right: SIZE.pad, bottom: u(46), paddingVertical: u(14), paddingHorizontal: u(20),
    borderRadius: u(14), backgroundColor: 'rgba(13,15,18,0.82)',
  },
  seekTime: { color: '#fff', fontSize: FONT.h2, fontWeight: '700', marginBottom: u(10) },
  seekTrack: { height: u(6), borderRadius: u(3), backgroundColor: 'rgba(255,255,255,0.22)', justifyContent: 'center' },
  seekFill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: u(3), backgroundColor: C.accent.primary },
  seekKnob: { position: 'absolute', width: u(18), height: u(18), marginLeft: -u(9), borderRadius: u(9), backgroundColor: '#fff', top: -u(6) },
  menu: {
    position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: SIZE.pad, paddingTop: u(24), paddingBottom: u(26),
    backgroundColor: 'rgba(13,15,18,0.95)', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)',
  },
  menuTitle: { color: C.text.primary, fontSize: FONT.h1, fontWeight: '800' },
  menuSub: { color: C.text.secondary, fontSize: FONT.body, marginTop: u(2) },
  menuLabel: { color: C.text.faint, fontSize: u(12), fontWeight: '700', letterSpacing: 1.2, marginTop: u(16), marginBottom: u(6) },
  menuTip: { color: C.text.faint, fontSize: u(12), marginTop: u(14) },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: u(14) },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap' },
  errorBox: { position: 'absolute', left: SIZE.pad, right: SIZE.pad, top: '30%', alignItems: 'center' },
  errorTitle: { color: C.text.primary, fontSize: FONT.h1, fontWeight: '800', textAlign: 'center' },
  errorText: { color: C.text.secondary, fontSize: FONT.body, marginTop: u(8), textAlign: 'center' },
});
