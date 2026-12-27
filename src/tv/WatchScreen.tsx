import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Chip } from './components';
import { claimMenuKey, setSpatialNavigationPaused, useTvCursor } from './focus';
import { reportServer } from '../features/player/shared-health';
import { useRemoteKeys } from './keys';
import { nativeTap, openInputKeyboard } from './native-input';
import { SubtitleOverlay } from './SubtitleOverlay';
import {
  customSubKey,
  loadStoredCustomSub,
  parseSubtitleText,
  saveStoredCustomSub,
  type StoredCustomSub,
} from '../features/player/custom-subtitles';
import { useBackHandler, useNav, type Route } from './nav';
import { useAnime, useSeason, useShow } from './data';
import { animeProviders, providers } from '../services/media-api/providers';
import { getStillUrl } from '../services/media-api/helpers';
import { fetchAnimeTmdb } from '../services/jikan';
import { applyProviderConfig, useRemoteConfig } from '../features/config/remote-config';
import { useAnimeAudio } from '../features/player/audio-pref';
import { getRememberedServer, rememberServer } from '../features/player/server-memory';
import {
  getServerHealthStatus,
  recordServerFailure,
  recordServerSuccess,
  useServerHealth,
} from '../features/player/server-health';
import {
  getTitleAnimeAudio,
  setTitleAnimeAudio,
  SUBTITLE_LANGUAGES,
  updatePlaybackPrefs,
  usePlaybackPrefs,
  type SubBgOpacity,
  type SubFontSize,
  type SubPosition,
  type SubtitleLang,
} from '../features/player/subtitle-audio-pref';
import { ISSUE_REASONS, submitStreamReport, type IssueReason } from '../features/player/report-store';
import { useMediaSession } from '../features/player/media-session';
import {
  buildResumableProviderUrl,
  parseNormalPlaybackMessage,
} from '../features/progress/provider-progress';
import {
  getContinueWatching,
  isCompletedProgress,
  removeContinueWatching,
  upsertContinueWatching,
} from '../features/progress/storage';
import { noteWatch } from './watchtime';
import type { ContinueWatchingRecord } from '../features/progress/types';
import type { AnimeAudio, ProviderId } from '../types/provider';

type WatchRoute = Extract<Route, { name: 'watch' }>;

function formatTime(sec?: number): string {
  if (sec === undefined || !Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${m}:${String(r).padStart(2, '0')}`;
}

const RETIRED_SERVERS = new Set<string>(["poseidon", "zeus", "hades"]);

export function WatchScreen({ route }: { route: WatchRoute }) {
  const nav = useNav();
  const tvCursor = useTvCursor();
  const { kind, id, title, poster, episodeName } = route;
  const seasonNum = kind === 'tv' ? route.season : undefined;
  const episodeNum = kind === 'movie' ? undefined : route.episode;

  const remote = useRemoteConfig();
  const globalAudio = useAnimeAudio();
  const prefs = usePlaybackPrefs();
  const health = useServerHealth();

  const serverList = React.useMemo(() => {
    const all = applyProviderConfig(kind === 'mal' ? animeProviders : providers, remote);
    const tvSafe = all.filter((p) => p.id !== 'vidbolt' && !RETIRED_SERVERS.has(p.id));
    const base = tvSafe.length ? tvSafe : all;
    // Fixed order: a slow server must never reshuffle the list under the viewer.
    return base;
  }, [kind, remote]);

  const [activeId, setActiveId] = React.useState<ProviderId>(serverList[0].id);
  const [titleAudio, setTitleAudio] = React.useState<AnimeAudio | null>(null);
  const [ready, setReady] = React.useState(false);
  const [resumeAt, setResumeAt] = React.useState<number | undefined>();
  const [webKey, setWebKey] = React.useState(0);
  const [failed, setFailed] = React.useState<string | null>(null);
  const [ended, setEnded] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  const [paused, setPaused] = React.useState(false);
  const [toast, setToast] = React.useState('');
  const [hudVisible, setHudVisible] = React.useState(false);
  const [timeView, setTimeView] = React.useState<{ pos: number; dur: number } | null>(null);

  const [upNextSec, setUpNextSec] = React.useState<number | null>(null);
  const [upNextCancelled, setUpNextCancelled] = React.useState(false);
  const [reportOpen, setReportOpen] = React.useState(false);
  const [drawerTab, setDrawerTab] = React.useState<'controls' | 'subtitles' | 'episodes'>('controls');
  const [drawerSeason, setDrawerSeason] = React.useState<number | undefined>(seasonNum);
  const [sleepMinutes, setSleepMinutes] = React.useState<0 | 15 | 30 | 60>(0);
  const [sleepEndAt, setSleepEndAt] = React.useState<number | null>(null);
  const [sleepMinsLeft, setSleepMinsLeft] = React.useState<number | null>(null);
  const [muted, setMuted] = React.useState(false);
  const [playbackRate, setPlaybackRate] = React.useState(1);
  const [aspectMode, setAspectMode] = React.useState<'fit' | 'fill' | 'zoom'>('fit');
  const [scrubPos, setScrubPos] = React.useState<number | null>(null);
  const [scrubFocused, setScrubFocused] = React.useState(false);

  const subStorageKey = React.useMemo(
    () => customSubKey(kind, id, seasonNum, episodeNum),
    [kind, id, seasonNum, episodeNum],
  );
  const [customSub, setCustomSub] = React.useState<StoredCustomSub | null>(() =>
    loadStoredCustomSub(customSubKey(kind, id, seasonNum, episodeNum)),
  );
  const [subUrlInput, setSubUrlInput] = React.useState('');
  const [subLoading, setSubLoading] = React.useState(false);
  const [subError, setSubError] = React.useState('');
  const [liveSubTime, setLiveSubTime] = React.useState(0);

  React.useEffect(() => {
    setCustomSub(loadStoredCustomSub(subStorageKey));
    setSubError('');
  }, [subStorageKey]);

  React.useEffect(() => {
    setDrawerSeason(seasonNum);
  }, [seasonNum]);

  React.useEffect(() => {
    if (!menuOpen) {
      setDrawerTab('controls');
      setScrubPos(null);
      setScrubFocused(false);
    }
  }, [menuOpen]);

  React.useEffect(() => {
    if (sleepEndAt === null) {
      setSleepMinsLeft(null);
      return;
    }
    const updateLeft = () => {
      const ms = sleepEndAt - Date.now();
      if (ms <= 0) {
        setSleepEndAt(null);
        setSleepMinutes(0);
        setSleepMinsLeft(null);
        setMenuOpen(false);
        setToast('Sleep timer ended');
        void persistRef.current().finally(() => {
          setTimeout(() => nav.back(), 600);
        });
        return;
      }
      setSleepMinsLeft(Math.max(1, Math.ceil(ms / 60_000)));
    };
    updateLeft();
    const idTimer = setInterval(updateLeft, 15_000);
    return () => clearInterval(idTimer);
  }, [sleepEndAt, nav]);

  const audio: AnimeAudio = titleAudio ?? globalAudio;
  const iframeRef = React.useRef<HTMLIFrameElement>(null);
  const loadStartRef = React.useRef<number>(Date.now());
  const triedServersRef = React.useRef<Set<ProviderId>>(new Set());
  const progress = React.useRef<{ pos?: number; dur?: number }>({});
  const lastSaved = React.useRef({ at: 0, pos: undefined as number | undefined });
  const completed = React.useRef(false);
  const toastTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const hudTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTickRef = React.useRef(0);
  const resumeDoneRef = React.useRef(false);
  const seekRef = React.useRef({ dir: 0 as -1 | 0 | 1, at: 0, step: 10 });
  const scrubStepRef = React.useRef({ dir: 0 as -1 | 0 | 1, at: 0, step: 10 });
  const lastTickMetaRef = React.useRef({ t: 0, at: 0, rate: 1, paused: true });
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const scrubTrackRef = React.useRef<HTMLDivElement>(null);

  const sendCmd = React.useCallback((cmd: string, v?: number | string) => {
    try {
      iframeRef.current?.contentWindow?.postMessage({ ltc: 1, cmd, v }, '*');
    } catch {
      // ignore
    }
  }, []);

  const bridgeAlive = () => Date.now() - lastTickRef.current < 4000;

  const say = React.useCallback((text: string) => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 1400);
  }, []);

  const revealHud = React.useCallback(() => {
    setHudVisible(true);
    if (hudTimer.current) clearTimeout(hudTimer.current);
    hudTimer.current = setTimeout(() => setHudVisible(false), 3200);
  }, []);

  React.useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
      if (hudTimer.current) clearTimeout(hudTimer.current);
    },
    [],
  );

  // Turn off TV cursor automatically when leaving the player so it never lingers
  React.useEffect(() => {
    return () => {
      tvCursor.setEnabled(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Saved server + resume position + per-title anime audio (once)
  React.useEffect(() => {
    let alive = true;
    void Promise.all([
      getContinueWatching(),
      getRememberedServer(kind, id),
      kind === 'mal' ? getTitleAnimeAudio(id) : Promise.resolve(null),
    ]).then(([records, remembered, savedAudio]) => {
      if (!alive) return;
      const chosen =
        remembered && serverList.some((p) => p.id === remembered)
          ? remembered
          : serverList[0].id;
      setActiveId(chosen);
      triedServersRef.current.add(chosen);
      if (savedAudio) setTitleAudio(savedAudio);
      const exact = records.find(
        (r) =>
          r.mediaId === id &&
          r.mediaType === kind &&
          r.season === seasonNum &&
          r.episode === episodeNum,
      );
      if (exact?.positionSeconds) {
        setResumeAt(exact.positionSeconds);
        progress.current = { pos: exact.positionSeconds, dur: exact.durationSeconds };
      }
      loadStartRef.current = Date.now();
      setReady(true);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Next episode lookup
  const anime = useAnime(id, kind === 'mal');
  const show = useShow(id, kind === 'tv');
  const seasonData = useSeason(id, seasonNum, kind === 'tv');
  const browsedSeasonData = useSeason(
    id,
    drawerSeason,
    kind === 'tv' &&
      menuOpen &&
      drawerTab === 'episodes' &&
      drawerSeason !== undefined &&
      drawerSeason !== seasonNum,
  );
  const drawerEpisodes =
    drawerSeason === seasonNum ? seasonData.data?.episodes ?? [] : browsedSeasonData.data?.episodes ?? [];
  const drawerSeasons = React.useMemo(
    () =>
      (show.data?.seasons ?? []).filter(
        (s) => s.episode_count > 0 || s.season_number >= 1,
      ),
    [show.data?.seasons],
  );
  const animeTotalEps = kind === 'mal' ? anime.data?.episodes ?? 0 : 0;
  const hasEpisodesTab = (kind === 'tv' && drawerSeasons.length > 0) || (kind === 'mal' && animeTotalEps > 1);

  const next = React.useMemo(() => {
    if (kind === 'mal') {
      const total = anime.data?.episodes;
      return episodeNum !== undefined && total && episodeNum < total
        ? { season: undefined, episode: episodeNum + 1, name: undefined as string | undefined }
        : null;
    }
    if (kind !== 'tv' || seasonNum === undefined || episodeNum === undefined || !seasonData.data)
      return null;
    const later = (seasonData.data.episodes ?? [])
      .filter((e) => e.episode_number > episodeNum)
      .sort((a, b) => a.episode_number - b.episode_number)[0];
    if (later) {
      return {
        season: seasonNum,
        episode: later.episode_number,
        name: later.name as string | undefined,
      };
    }
    const nextSeason = (show.data?.seasons ?? [])
      .filter((x) => x.season_number > seasonNum && x.season_number >= 1 && x.episode_count > 0)
      .sort((a, b) => a.season_number - b.season_number)[0];
    return nextSeason
      ? { season: nextSeason.season_number, episode: 1, name: undefined as string | undefined }
      : null;
  }, [kind, anime.data?.episodes, episodeNum, seasonNum, seasonData.data, show.data?.seasons]);

  const goNext = React.useCallback(() => {
    if (!next) return;
    completed.current = true;
    setUpNextSec(null);
    nav.replace({
      name: 'watch',
      kind,
      id,
      title,
      poster,
      season: next.season,
      episode: next.episode,
      episodeName: next.name,
    });
  }, [id, kind, nav, next, poster, title]);

  // Countdown tick for Up Next auto-play
  React.useEffect(() => {
    if (upNextSec === null) return;
    if (upNextSec <= 0) {
      goNext();
      return;
    }
    const t = setTimeout(() => setUpNextSec((s) => (s === null ? null : s - 1)), 1000);
    return () => clearTimeout(t);
  }, [upNextSec, goNext]);

  // Anime MAL -> TMDB mapping for non-Iris servers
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
  const mappingUnavailable =
    !!animeMap.data && !animeMap.data.ok && animeMap.data.code === 'MAPPING_UNAVAILABLE';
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

  const url = React.useMemo(() => {
    const u = buildResumableProviderUrl(baseUrl, activeId, resumeAt);
    if (!u || u === 'about:blank') return u;
    try {
      const parsed = new URL(u);
      if (prefs.ccEnabled && prefs.subtitleLang !== 'off' && !parsed.searchParams.has('sub')) {
        parsed.searchParams.set('sub', prefs.subtitleLang);
      }
      return parsed.toString();
    } catch {
      return u;
    }
  }, [activeId, baseUrl, prefs.ccEnabled, prefs.subtitleLang, resumeAt]);

  // Saving progress
  const record = React.useCallback((): ContinueWatchingRecord | null => {
    if (completed.current || !id) return null;
    return {
      mediaId: id,
      mediaType: kind,
      title,
      posterPath: poster,
      ...(route.backdrop ? { backdropPath: route.backdrop } : {}),
      providerId: activeId,
      updatedAt: Date.now(),
      ...(seasonNum !== undefined ? { season: seasonNum } : {}),
      ...(episodeNum !== undefined ? { episode: episodeNum } : {}),
      ...(episodeName ? { episodeName } : {}),
      ...(progress.current.pos !== undefined ? { positionSeconds: progress.current.pos } : {}),
      ...(progress.current.dur !== undefined ? { durationSeconds: progress.current.dur } : {}),
    };
  }, [activeId, episodeName, episodeNum, id, kind, poster, route.backdrop, seasonNum, title]);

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

  React.useEffect(() => {
    if (ready) void persistRef.current();
  }, [ready, activeId]);

  React.useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState !== 'visible') void persistRef.current();
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      void persistRef.current();
    };
  }, []);

  const triggerUpNext = React.useCallback(() => {
    if (!next || upNextCancelled || upNextSec !== null) return;
    if (prefs.autoPlayNext) {
      setUpNextSec(10);
    } else {
      setMenuOpen(true);
    }
  }, [next, prefs.autoPlayNext, upNextCancelled, upNextSec]);

  const onEnded = React.useCallback(() => {
    completed.current = true;
    setEnded(true);
    void removeContinueWatching(id, kind);
    if (next && prefs.autoPlayNext && !upNextCancelled) {
      setUpNextSec(10);
    } else {
      setMenuOpen(true);
    }
  }, [id, kind, next, prefs.autoPlayNext, upNextCancelled]);

  // Listen to native player-bridge.js + provider postMessage events
  React.useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      const d = e.data as {
        lt?: number;
        k?: string;
        t?: number;
        d?: number;
        p?: boolean;
        m?: boolean;
        r?: number;
        f?: string;
        e?: string;
        ended?: boolean;
        text?: string;
      } | null;

      if (d && typeof d === 'object' && d.lt === 1 && d.k === 'toast') {
        if (d.text) say(d.text);
        return;
      }

      let upd: ReturnType<typeof parseNormalPlaybackMessage>;
      let fromBridge = false;

      if (d && typeof d === 'object' && d.lt === 1 && d.k === 'tick') {
        // Ignore short clips (ads / trailers inside the embed)
        if (!d.d || d.d < 60) return;
        fromBridge = true;
        lastTickRef.current = Date.now();
        upd = {
          kind: d.ended || d.e === 'ended' ? 'ended' : d.e === 'pause' ? 'pause' : 'progress',
          positionSeconds: d.t,
          durationSeconds: d.d,
        };
        setPaused(!!d.p);
        if (typeof d.m === 'boolean') setMuted(d.m);
        if (typeof d.r === 'number' && Number.isFinite(d.r)) setPlaybackRate(d.r);
        if (d.f === 'fit' || d.f === 'fill' || d.f === 'zoom') setAspectMode(d.f);
        if (typeof d.t === 'number') {
          lastTickMetaRef.current = {
            t: d.t,
            at: Date.now(),
            rate: typeof d.r === 'number' && d.r > 0 ? d.r : 1,
            paused: !!d.p,
          };
          setLiveSubTime(d.t);
        }
        if (typeof d.t === 'number' && typeof d.d === 'number') {
          setTimeView({ pos: d.t, dur: d.d });
        }
        // Servers without a resume URL parameter: jump to the saved spot once
        if (!resumeDoneRef.current) {
          resumeDoneRef.current = true;
          if (resumeAt && resumeAt > 30 && (d.t ?? 0) < resumeAt - 20) {
            sendCmd('seekTo', resumeAt);
          }
        }
      } else {
        const raw = JSON.stringify({ kind: 'lauratv-provider-message', origin: e.origin, data: e.data });
        upd = parseNormalPlaybackMessage(activeId, raw);
      }

      if (!upd || upd.kind === 'ready') return;
      const pos = upd.positionSeconds;
      const dur = upd.durationSeconds;
      const isEnd = upd.kind === 'ended';
      const isPause = upd.kind === 'pause';

      if (!fromBridge) setPaused(isPause);
      if (pos !== undefined) progress.current.pos = pos;
      if (pos !== undefined && upd.kind === 'progress') noteWatch(pos);
      if (dur !== undefined) progress.current.dur = dur;
      if (!fromBridge && pos !== undefined && dur !== undefined && dur > 0) {
        setTimeView({ pos, dur });
      }

      if (next && pos !== undefined && dur !== undefined && dur > 120 && dur - pos <= 15 && dur - pos > 1) {
        triggerUpNext();
      }

      if (isEnd || isCompletedProgress(progress.current.pos, progress.current.dur)) {
        if (!completed.current) onEnded();
        return;
      }
      const advanced =
        pos !== undefined &&
        (lastSaved.current.pos === undefined || Math.abs(pos - lastSaved.current.pos) >= 5);
      if (isPause || (advanced && Date.now() - lastSaved.current.at >= 10_000)) {
        void persistRef.current();
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [activeId, next, onEnded, triggerUpNext, say, sendCmd, resumeAt]);

  const reload = React.useCallback(() => {
    void persistRef.current();
    setResumeAt(progress.current.pos);
    setFailed(null);
    setEnded(false);
    setLoaded(false);
    setUpNextSec(null);
    loadStartRef.current = Date.now();
    resumeDoneRef.current = false;
    setWebKey((n) => n + 1);
    setMenuOpen(false);
  }, []);

  const switchServer = React.useCallback(
    (pid: ProviderId, isAuto = false) => {
      void rememberServer(kind, id, pid);
      triedServersRef.current.add(pid);
      setActiveId(pid);
      setResumeAt(progress.current.pos);
      setFailed(null);
      setEnded(false);
      setLoaded(false);
      loadStartRef.current = Date.now();
      resumeDoneRef.current = false;
      setWebKey((n) => n + 1);
      setMenuOpen(false);
      if (isAuto) {
        const targetName = serverList.find((p) => p.id === pid)?.name ?? pid;
        say(`Switched to ${targetName}`);
      }
    },
    [id, kind, say, serverList],
  );

  const handleLoadError = React.useCallback(
    (reason: string) => {
      recordServerFailure(activeId);
      reportServer(activeId, false);
      if (prefs.autoFailover) {
        const fallback = serverList.find(
          (p) => p.id !== activeId && !triedServersRef.current.has(p.id),
        );
        if (fallback) {
          switchServer(fallback.id, true);
          return;
        }
      }
      setFailed(reason);
    },
    [activeId, prefs.autoFailover, serverList, switchServer],
  );

  const subtitle =
    kind === 'tv' && episodeNum !== undefined
      ? `S${seasonNum} E${episodeNum}${episodeName ? ` · ${episodeName}` : ''}`
      : kind === 'mal' && episodeNum !== undefined
      ? `Episode ${episodeNum}${episodeName ? ` · ${episodeName}` : ''}`
      : '';

  const togglePlay = React.useCallback(() => {
    if (bridgeAlive()) {
      sendCmd('toggle');
      say(paused ? 'Playing' : 'Paused');
    } else {
      void nativeTap(0.5, 0.5);
    }
  }, [paused, say, sendCmd]);

  const stepSeek = React.useCallback(
    (dir: 1 | -1, fixed?: number) => {
      const now = Date.now();
      const prev = seekRef.current;
      const step = fixed ?? (now - prev.at < 900 && prev.dir === dir ? Math.min(prev.step * 2, 60) : 10);
      seekRef.current = { dir, at: now, step };
      if (bridgeAlive()) {
        sendCmd('seek', dir * step);
        say(`${dir > 0 ? '+' : '-'}${step}s`);
      }
    },
    [say, sendCmd],
  );

  useMediaSession({
    title,
    subtitle: subtitle || (kind === 'movie' ? 'Movie' : 'LauraTV'),
    poster,
    playbackState: paused ? 'paused' : 'playing',
    onPlay: () => {
      if (bridgeAlive()) sendCmd('toggle');
      setPaused(false);
    },
    onPause: () => {
      if (bridgeAlive()) sendCmd('toggle');
      setPaused(true);
      void persistRef.current();
    },
    onSeekBackward: () => stepSeek(-1, 10),
    onSeekForward: () => stepSeek(1, 10),
    onNextTrack: next ? goNext : undefined,
  });

  const source = failed === null && ready && !animeNoSource && !animeLoading && baseUrl !== 'about:blank';
  const showError = failed !== null || animeNoSource;

  // While streaming cleanly, arrows seek instead of shifting UI focus
  React.useEffect(() => {
    setSpatialNavigationPaused(!menuOpen && !reportOpen && upNextSec === null && !showError && !tvCursor.enabled);
    return () => setSpatialNavigationPaused(false);
  }, [menuOpen, reportOpen, upNextSec, showError, tvCursor.enabled]);

  // The Menu button belongs to this screen: it opens the player drawer and never the pointer.
  React.useEffect(() => {
    claimMenuKey(true);
    return () => claimMenuKey(false);
  }, []);

  // The drawer and the pointer are never on together (the drawer would sit on top of the pointer).
  React.useEffect(() => {
    if (menuOpen && tvCursor.enabled) tvCursor.setEnabled(false);
  }, [menuOpen, tvCursor]);

  useRemoteKeys((key) => {
    if (key === 'menu') {
      if (tvCursor.enabled) {
        tvCursor.setEnabled(false); // Menu while pointing: leave pointer mode and show the drawer
        setMenuOpen(true);
      } else {
        setMenuOpen((o) => !o);
      }
      return;
    }
    if (tvCursor.enabled) return;
    const idle = !menuOpen && !reportOpen && upNextSec === null && !showError;
    if ((key === 'up' || key === 'down') && !menuOpen && upNextSec === null && !reportOpen) {
      setMenuOpen(true);
    } else if (key === 'nextTrack' && next) {
      goNext();
    } else if (key === 'left' && idle) {
      stepSeek(-1);
    } else if (key === 'right' && idle) {
      stepSeek(1);
    } else if (key === 'select' && idle) {
      const a = document.activeElement as HTMLElement | null;
      if (!a || a === document.body || a.tagName === 'IFRAME') togglePlay();
    } else if (key === 'playPause' && !menuOpen) {
      togglePlay();
    } else if (key === 'rewind' && !menuOpen) {
      stepSeek(-1, 10);
    } else if (key === 'fastForward' && !menuOpen) {
      stepSeek(1, 10);
    }
  });

  useBackHandler(() => {
    if (reportOpen) {
      setReportOpen(false);
      return true;
    }
    if (upNextSec !== null) {
      setUpNextSec(null);
      setUpNextCancelled(true);
      return true;
    }
    if (menuOpen) {
      setMenuOpen(false);
      return true;
    }
    void persistRef.current().finally(() => nav.back());
    return true;
  });

  React.useEffect(() => {
    if (loaded) return;
    const t = setTimeout(() => setLoaded(true), 12000);
    return () => clearTimeout(t);
  }, [loaded, webKey]);

  const handleSubtitleChange = (lang: SubtitleLang) => {
    updatePlaybackPrefs({ subtitleLang: lang, ccEnabled: lang !== 'off' });
    say(lang === 'off' ? 'Subtitles off' : `Subtitles: ${SUBTITLE_LANGUAGES.find((l) => l.id === lang)?.label}`);
    reload();
  };

  // Smoothly interpolate playback time between 1s bridge ticks when custom subtitles are active
  React.useEffect(() => {
    if (!customSub?.enabled || !customSub.cues.length || paused) return;
    const timer = setInterval(() => {
      const m = lastTickMetaRef.current;
      if (m.at === 0 || m.paused) return;
      const elapsed = Math.min(2.5, (Date.now() - m.at) / 1000);
      setLiveSubTime(m.t + elapsed * m.rate);
    }, 150);
    return () => clearInterval(timer);
  }, [customSub?.enabled, customSub?.cues.length, paused]);

  const updateCustomSub = React.useCallback(
    (nextSub: StoredCustomSub | null) => {
      setCustomSub(nextSub);
      saveStoredCustomSub(subStorageKey, nextSub);
    },
    [subStorageKey],
  );

  const handleSubFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSubError('');
    setSubLoading(true);
    void file
      .text()
      .then((text) => {
        const cues = parseSubtitleText(text);
        if (!cues.length) {
          setSubError('No valid .vtt or .srt cues found in that file.');
          return;
        }
        updateCustomSub({ name: file.name, offsetSec: 0, enabled: true, cues });
        say(`Loaded ${cues.length} subtitle lines`);
      })
      .catch(() => {
        setSubError('Could not read that subtitle file.');
      })
      .finally(() => setSubLoading(false));
  };

  const handleSubUrlLoad = () => {
    const rawUrl = subUrlInput.trim();
    if (!rawUrl) {
      setSubError('Paste a direct .vtt or .srt link first.');
      return;
    }
    setSubError('');
    setSubLoading(true);
    void fetch(rawUrl)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then((text) => {
        const cues = parseSubtitleText(text);
        if (!cues.length) {
          setSubError('Link did not contain valid .vtt or .srt subtitles.');
          return;
        }
        const label = rawUrl.split('/').pop()?.split('?')[0] || 'Remote subtitles';
        updateCustomSub({ name: label, offsetSec: 0, enabled: true, cues });
        setSubUrlInput('');
        say(`Loaded ${cues.length} subtitle lines`);
      })
      .catch(() => {
        setSubError('Could not load URL (blocked by CORS or unreachable). Try a file instead.');
      })
      .finally(() => setSubLoading(false));
  };

  const adjustSubOffset = (delta: number) => {
    if (!customSub) return;
    const nextOffset = Math.max(-60, Math.min(60, Math.round((customSub.offsetSec + delta) * 2) / 2));
    updateCustomSub({ ...customSub, offsetSec: nextOffset });
    say(`Sub sync: ${nextOffset > 0 ? '+' : ''}${nextOffset.toFixed(1)}s`);
  };

  const resetSubOffset = () => {
    if (!customSub) return;
    updateCustomSub({ ...customSub, offsetSec: 0 });
    say('Sub sync reset');
  };

  const handleScrubKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!timeView || timeView.dur <= 0) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      const dir: -1 | 1 = e.key === 'ArrowRight' ? 1 : -1;
      const now = Date.now();
      const prev = scrubStepRef.current;
      const step =
        now - prev.at < 700 && prev.dir === dir ? Math.min(prev.step + 10, 60) : 10;
      scrubStepRef.current = { dir, at: now, step };
      const base = scrubPos ?? timeView.pos;
      const nextPos = Math.max(0, Math.min(timeView.dur - 1, base + dir * step));
      setScrubPos(nextPos);
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (scrubPos !== null) {
        e.preventDefault();
        e.stopPropagation();
        sendCmd('seekTo', scrubPos);
        setTimeView({ pos: scrubPos, dur: timeView.dur });
        lastTickMetaRef.current = { ...lastTickMetaRef.current, t: scrubPos, at: Date.now() };
        setLiveSubTime(scrubPos);
        say(`Jumped to ${formatTime(scrubPos)}`);
        setScrubPos(null);
      }
    }
  };

  const handleScrubClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!timeView || timeView.dur <= 0 || !scrubTrackRef.current) return;
    const rect = scrubTrackRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const target = ratio * timeView.dur;
    sendCmd('seekTo', target);
    setTimeView({ pos: target, dur: timeView.dur });
    lastTickMetaRef.current = { ...lastTickMetaRef.current, t: target, at: Date.now() };
    setLiveSubTime(target);
    say(`Jumped to ${formatTime(target)}`);
    setScrubPos(null);
  };

  const handleTitleAudioChange = (nextAudio: AnimeAudio) => {
    setTitleAudio(nextAudio);
    void setTitleAnimeAudio(id, nextAudio, false);
    say(`${nextAudio === 'dub' ? 'Dub' : 'Sub'} saved`);
    reload();
  };

  const otherServer = serverList.find((p) => p.id !== activeId);

  const errorText = animeNoSource
    ? animeMap.data && !animeMap.data.ok
      ? animeMap.data.message
      : 'No stream source available on this server.'
    : `Unable to load stream${failed && failed !== 'unknown' ? ` (${failed})` : ''}.`;

  const nextLabel = next
    ? kind === 'tv'
      ? `S${next.season} E${next.episode}${next.name ? ` · ${next.name}` : ''}`
      : `Episode ${next.episode}${next.name ? ` · ${next.name}` : ''}`
    : '';

  const showTopChrome = menuOpen || hudVisible;

  return (
    <div
      className="relative h-full w-full bg-black overflow-hidden"
      onMouseMove={revealHud}
    >
      {source ? (
        <iframe
          ref={iframeRef}
          key={webKey}
          src={url}
          title={title}
          className="w-full h-full border-0 bg-black"
          allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
          allowFullScreen
          referrerPolicy="origin"
          onLoad={() => {
            const elapsed = Date.now() - loadStartRef.current;
            recordServerSuccess(activeId, elapsed);
            reportServer(activeId, true, elapsed);
            setLoaded(true);
            void persistRef.current();
          }}
          onError={() => handleLoadError('load error')}
        />
      ) : null}

      {/* Custom .vtt / .srt subtitle overlay (zero-reload, synced to bridge clock) */}
      <SubtitleOverlay
        cues={customSub?.cues ?? []}
        timeSec={liveSubTime}
        offsetSec={customSub?.offsetSec ?? 0}
        enabled={!!customSub?.enabled}
        fontSize={prefs.subFontSize}
        position={prefs.subPosition}
        bgOpacity={prefs.subBgOpacity}
        drawerOpen={menuOpen}
      />

      {/* Auto-hiding minimal top bar (completely hidden during uninterrupted playback) */}
      <div
        className={`absolute top-0 left-0 right-0 z-20 px-6 pt-4 pb-10 bg-gradient-to-b from-black/80 via-black/35 to-transparent flex items-center justify-between transition-opacity duration-200 ${
          showTopChrome ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            tabIndex={showTopChrome ? 0 : -1}
            onClick={() => void persistRef.current().finally(() => nav.back())}
            className="h-8 px-3 rounded-md bg-white/10 hover:bg-white/20 text-white text-[12px] font-medium backdrop-blur-sm transition-colors cursor-pointer shrink-0"
          >
            ← Back
          </button>
          <div className="min-w-0">
            <div className="font-display text-white text-[14.5px] font-semibold truncate">{title}</div>
            {subtitle ? (
              <div className="text-white/60 text-[11.5px] truncate">{subtitle}</div>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            tabIndex={showTopChrome ? 0 : -1}
            onClick={() => setMenuOpen((o) => !o)}
            className="h-8 px-3 rounded-md bg-white/10 hover:bg-white/20 text-white text-[12px] font-medium backdrop-blur-sm transition-colors cursor-pointer"
          >
            {current.name} · Options
          </button>
          {next ? (
            <button
              type="button"
              tabIndex={showTopChrome ? 0 : -1}
              onClick={goNext}
              className="h-8 px-3 rounded-md bg-[#f5f6f8] hover:bg-[var(--lt-accent)] text-[#08090d] text-[12px] font-semibold transition-colors cursor-pointer"
            >
              Next ⏭
            </button>
          ) : null}
        </div>
      </div>

      {/* Whisper-clean transient seek / track toast */}
      {toast ? (
        <div className="pointer-events-none absolute top-5 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-md bg-black/75 backdrop-blur-md ring-1 ring-white/12 text-[12px] font-medium text-white tabular-nums shadow-lg">
          {toast}
        </div>
      ) : null}

      {/* Minimal cinema loading screen (zero caution clutter) */}
      {!showError && (!source || !loaded) ? (
        <div className="pointer-events-none absolute inset-0 z-10 bg-[#08090d] flex flex-col items-center justify-center">
          <div className="w-7 h-7 rounded-full border-2 border-white/15 border-t-[var(--lt-accent)] animate-spin" />
          <div className="font-display text-white text-[16px] font-semibold mt-3.5">{title}</div>
          <div className="text-[#8b92a1] text-[12px] mt-1">
            {animeLoading
              ? warming
                ? 'Waking anime index…'
                : 'Matching episode…'
              : source
              ? `Connecting to ${current.name}…`
              : 'Loading stream…'}
          </div>
        </div>
      ) : null}

      {/* Clean error recovery screen */}
      {showError ? (
        <div
          data-focus-trap="true"
          className="absolute inset-0 z-30 bg-[#08090d]/96 flex flex-col items-center justify-center px-10 text-center"
        >
          <h2 className="font-display text-white text-[22px] font-bold">{title}</h2>
          <p className="text-[#8b92a1] text-[13px] mt-1.5 max-w-md">{errorText}</p>
          <div className="flex flex-wrap justify-center mt-5">
            {otherServer ? (
              <Button
                primary
                small
                preferred
                rowId="watch-err"
                label={`Try ${otherServer.name}`}
                onPress={() => switchServer(otherServer.id)}
              />
            ) : null}
            <Button
              small
              preferred={!otherServer}
              rowId="watch-err"
              label="Retry"
              onPress={() => {
                if (animeNoSource) void animeMap.refetch();
                reload();
              }}
            />
            <Button small rowId="watch-err" label="Back" onPress={() => nav.back()} />
          </div>
        </div>
      ) : null}

      {/* Compact Up Next Auto-play Card */}
      {upNextSec !== null && next ? (
        <div
          data-focus-trap="true"
          className="absolute right-6 bottom-6 z-40 w-[288px] rounded-lg bg-[#0d1017]/96 ring-1 ring-white/14 p-4 shadow-2xl"
        >
          <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--lt-accent)] mb-1">
            <span>Up Next</span>
            <span className="tabular-nums">{upNextSec}s</span>
          </div>
          <div className="font-display text-[14.5px] font-bold text-white truncate">{title}</div>
          <div className="text-[11.5px] text-[#8b92a1] truncate mt-0.5">{nextLabel}</div>

          <div className="w-full h-[3px] rounded-full bg-white/15 overflow-hidden mt-3 mb-3.5">
            <div
              className="h-full bg-[var(--lt-accent)] transition-all duration-1000 linear"
              style={{ width: `${Math.max(0, Math.min(100, ((10 - upNextSec) / 10) * 100))}%` }}
            />
          </div>

          <div className="flex items-center">
            <Button
              small
              primary
              preferred
              rowId="upnext-actions"
              zone="modal"
              label="▶  Play Now"
              onPress={goNext}
            />
            <Button
              small
              rowId="upnext-actions"
              zone="modal"
              label="Cancel"
              onPress={() => {
                setUpNextSec(null);
                setUpNextCancelled(true);
              }}
            />
          </div>
        </div>
      ) : null}

      {/* Sleek Cinema Bottom Control Drawer (D-pad Up / Down / Menu) */}
      {menuOpen ? (
        <>
          <div
            data-cursor-dismiss="true"
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 z-20 bg-black/35"
          />
          <div
            data-focus-trap="true"
            className="absolute left-0 right-0 bottom-0 z-30 px-8 pt-12 pb-5 bg-gradient-to-t from-[#06070a] via-[#06070a]/96 to-transparent max-h-[72vh] flex flex-col"
          >
            <div className="flex items-center justify-between gap-4 mb-3 shrink-0">
              <div className="min-w-0">
                <div className="font-display text-white text-[17.5px] font-bold leading-tight truncate drop-shadow">{title}</div>
                {subtitle ? <div className="text-white/60 text-[12px] truncate">{subtitle}</div> : null}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="flex items-center gap-1 mr-1">
                  <button
                    type="button"
                    data-focusable="true"
                    data-row-id="wm-tabs"
                    data-zone="modal"
                    onClick={() => setDrawerTab('controls')}
                    className={`h-7 px-3 rounded-full text-[11.5px] font-semibold transition-colors cursor-pointer outline-none focus:ring-2 focus:ring-white ${
                      drawerTab === 'controls'
                        ? 'bg-[var(--lt-accent)] text-[#08090d]'
                        : 'bg-white/[0.08] text-[#d1d5db] hover:bg-white/[0.16]'
                    }`}
                  >
                    Controls
                  </button>
                  <button
                    type="button"
                    data-focusable="true"
                    data-row-id="wm-tabs"
                    data-zone="modal"
                    onClick={() => setDrawerTab('subtitles')}
                    className={`h-7 px-3 rounded-full text-[11.5px] font-semibold transition-colors cursor-pointer outline-none focus:ring-2 focus:ring-white ${
                      drawerTab === 'subtitles'
                        ? 'bg-[var(--lt-accent)] text-[#08090d]'
                        : 'bg-white/[0.08] text-[#d1d5db] hover:bg-white/[0.16]'
                    }`}
                  >
                    Subtitles{customSub?.enabled && customSub.cues.length ? ' · On' : ''}
                  </button>
                  {hasEpisodesTab ? (
                    <button
                      type="button"
                      data-focusable="true"
                      data-row-id="wm-tabs"
                      data-zone="modal"
                      onClick={() => setDrawerTab('episodes')}
                      className={`h-7 px-3 rounded-full text-[11.5px] font-semibold transition-colors cursor-pointer outline-none focus:ring-2 focus:ring-white ${
                        drawerTab === 'episodes'
                          ? 'bg-[var(--lt-accent)] text-[#08090d]'
                          : 'bg-white/[0.08] text-[#d1d5db] hover:bg-white/[0.16]'
                      }`}
                    >
                      Episodes
                    </button>
                  ) : null}
                </div>
                <button
                  type="button"
                  data-focusable="true"
                  data-row-id="wm-tabs"
                  data-zone="modal"
                  onClick={() => setMenuOpen(false)}
                  aria-label="Close player menu"
                  className="h-7 px-2.5 rounded-full bg-white/[0.1] hover:bg-white/[0.2] text-white text-[11.5px] font-semibold flex items-center gap-1 cursor-pointer outline-none focus:ring-2 focus:ring-white"
                >
                  <span>×</span>
                  <span>Close</span>
                </button>
              </div>
            </div>

            {/* Interactive D-pad seek bar with live scrub preview */}
            {drawerTab === 'controls' && timeView && timeView.dur > 0 ? (() => {
              const displayPos = scrubPos ?? timeView.pos;
              const displayPct = Math.min(100, Math.max(0, (displayPos / timeView.dur) * 100));
              const isScrubbing = scrubPos !== null;
              return (
                <div className="mb-3">
                  <div className="flex items-center justify-between text-[11px] tabular-nums mb-1.5">
                    <span className={isScrubbing ? 'text-[var(--lt-accent)] font-bold' : 'text-[#9ca3af]'}>
                      {formatTime(displayPos)}
                      {isScrubbing ? ' · OK to jump' : scrubFocused ? ' · ◀ ▶ to scrub' : ''}
                    </span>
                    <span className="text-[#9ca3af]">{formatTime(timeView.dur)}</span>
                  </div>
                  <button
                    type="button"
                    data-focusable="true"
                    data-scrub="true"
                    data-row-id="wm-seek"
                    data-zone="modal"
                    aria-label="Seek timeline"
                    onFocus={() => setScrubFocused(true)}
                    onBlur={() => {
                      setScrubFocused(false);
                      setScrubPos(null);
                    }}
                    onKeyDown={handleScrubKey}
                    onClick={handleScrubClick}
                    className="relative w-full py-2.5 bg-transparent border-0 cursor-pointer outline-none group"
                  >
                    <div
                      ref={scrubTrackRef}
                      className={`relative w-full rounded-full bg-white/20 transition-[height] ${
                        scrubFocused || isScrubbing ? 'h-[8px] ring-2 ring-white/80' : 'h-[5px]'
                      }`}
                    >
                      <div
                        className="h-full rounded-full bg-[var(--lt-accent)]"
                        style={{ width: `${displayPct}%` }}
                      />
                      <span
                        aria-hidden="true"
                        className={`absolute top-1/2 -translate-y-1/2 -ml-2 rounded-full bg-white transition-transform ${
                          scrubFocused || isScrubbing ? 'w-4 h-4 scale-110 ring-2 ring-[var(--lt-accent)]' : 'w-3 h-3 -ml-1.5'
                        }`}
                        style={{ left: `${displayPct}%` }}
                      />
                      {isScrubbing || scrubFocused ? (
                        <span
                          aria-hidden="true"
                          className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded bg-[var(--lt-accent)] text-[#08090d] text-[10.5px] font-bold tabular-nums whitespace-nowrap shadow-md"
                          style={{ left: `${Math.max(4, Math.min(96, displayPct))}%` }}
                        >
                          {formatTime(displayPos)}
                        </span>
                      ) : null}
                    </div>
                  </button>
                </div>
              );
            })() : null}

            {drawerTab === 'episodes' && hasEpisodesTab ? (
              <div className="overflow-y-auto no-scrollbar pb-1">
                {kind === 'tv' ? (
                  <>
                    <div className="flex overflow-x-auto no-scrollbar pb-2">
                      {drawerSeasons.map((s) => (
                        <Chip
                          key={s.season_number}
                          rowId="wm-seasons"
                          zone="modal"
                          label={s.season_number === 0 ? 'Specials' : `Season ${s.season_number}`}
                          selected={drawerSeason === s.season_number}
                          onPress={() => setDrawerSeason(s.season_number)}
                        />
                      ))}
                    </div>
                    {browsedSeasonData.isLoading && drawerSeason !== seasonNum ? (
                      <div className="text-[#8b92a1] text-[12px] py-4">Loading episodes…</div>
                    ) : (
                      <div className="flex overflow-x-auto no-scrollbar gap-2.5 pb-1">
                        {drawerEpisodes.map((ep) => {
                          const activeEp =
                            drawerSeason === seasonNum && ep.episode_number === episodeNum;
                          const still = getStillUrl(ep.still_path);
                          return (
                            <button
                              key={ep.id}
                              type="button"
                              data-focusable="true"
                              data-row-id="wm-tv-eps"
                              data-zone="modal"
                              onClick={() => {
                                setMenuOpen(false);
                                nav.replace({
                                  name: 'watch',
                                  kind: 'tv',
                                  id,
                                  title,
                                  poster,
                                  backdrop: route.backdrop,
                                  season: drawerSeason ?? 1,
                                  episode: ep.episode_number,
                                  episodeName: ep.name,
                                });
                              }}
                              className={`shrink-0 w-[168px] text-left rounded-lg overflow-hidden transition-colors cursor-pointer outline-none focus:ring-2 focus:ring-white ${
                                activeEp
                                  ? 'bg-[var(--lt-accent-muted)] ring-2 ring-[var(--lt-accent)]'
                                  : 'bg-white/[0.06] ring-1 ring-white/[0.09] hover:bg-white/[0.12]'
                              }`}
                            >
                              <div className="w-full h-[86px] bg-[#12161f] overflow-hidden">
                                {still ? (
                                  <img
                                    src={still}
                                    alt={ep.name}
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : null}
                              </div>
                              <div className="p-2">
                                <div className="text-[10.5px] font-semibold text-[var(--lt-accent)] tabular-nums">
                                  Ep {ep.episode_number}
                                  {activeEp ? ' · Playing' : ''}
                                </div>
                                <div className="text-[12px] font-medium text-white truncate">
                                  {ep.name}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex flex-wrap max-h-[160px] overflow-y-auto no-scrollbar">
                    {Array.from({ length: Math.min(animeTotalEps, 200) }, (_, i) => i + 1).map(
                      (epNum) => (
                        <Chip
                          key={epNum}
                          rowId="wm-anime-eps"
                          zone="modal"
                          label={`Ep ${epNum}`}
                          selected={epNum === episodeNum}
                          onPress={() => {
                            setMenuOpen(false);
                            nav.replace({
                              name: 'watch',
                              kind: 'mal',
                              id,
                              title,
                              poster,
                              backdrop: route.backdrop,
                              episode: epNum,
                            });
                          }}
                        />
                      ),
                    )}
                  </div>
                )}
              </div>
            ) : drawerTab === 'subtitles' ? (
              <div className="overflow-y-auto no-scrollbar flex flex-col gap-3 pb-1">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".vtt,.srt,text/vtt,text/plain"
                  onChange={handleSubFileChange}
                  className="hidden"
                />
                <div>
                  <div className="text-[#8b92a1] text-[10px] font-bold uppercase tracking-[0.14em] mb-1.5">
                    Custom overlay (.vtt / .srt)
                    {customSub ? ` · ${customSub.name} (${customSub.cues.length} lines)` : ''}
                  </div>
                  <div className="flex flex-wrap items-center">
                    <Button
                      small
                      primary={!customSub}
                      preferred={!customSub}
                      rowId="ws-load"
                      zone="modal"
                      label={subLoading ? 'Loading…' : 'Load .vtt / .srt file'}
                      onPress={() => fileInputRef.current?.click()}
                    />
                    {customSub ? (
                      <>
                        <Button
                          small
                          primary={customSub.enabled}
                          preferred={customSub.enabled}
                          rowId="ws-load"
                          zone="modal"
                          label={customSub.enabled ? 'Overlay: On' : 'Overlay: Off'}
                          onPress={() => updateCustomSub({ ...customSub, enabled: !customSub.enabled })}
                        />
                        <Button
                          small
                          rowId="ws-load"
                          zone="modal"
                          label="Clear"
                          onPress={() => {
                            updateCustomSub(null);
                            say('Custom subtitles removed');
                          }}
                        />
                      </>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2 mt-1.5 max-w-[560px]">
                    <input
                      type="text"
                      value={subUrlInput}
                      onChange={(e) => setSubUrlInput(e.target.value)}
                      onClick={(e) => openInputKeyboard(e.currentTarget)}
                      enterKeyHint="go"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSubUrlLoad();
                        }
                      }}
                      placeholder="Or paste direct .vtt / .srt URL"
                      data-focusable="true"
                      data-row-id="ws-url"
                      data-zone="modal"
                      className="flex-1 h-8 px-3 rounded-full bg-white/[0.08] ring-1 ring-white/[0.14] text-white text-[12px] placeholder:text-[#6b7280] outline-none focus:ring-2 focus:ring-[var(--lt-accent)]"
                    />
                    <Button
                      small
                      rowId="ws-url"
                      zone="modal"
                      label={subLoading ? '…' : 'Load URL'}
                      onPress={handleSubUrlLoad}
                    />
                  </div>
                  {subError ? <div className="text-[#f87171] text-[11.5px] mt-1">{subError}</div> : null}
                </div>

                {customSub ? (
                  <div>
                    <div className="text-[#8b92a1] text-[10px] font-bold uppercase tracking-[0.14em] mb-1.5 tabular-nums">
                      Timing sync · {customSub.offsetSec > 0 ? '+' : ''}
                      {customSub.offsetSec.toFixed(1)}s
                    </div>
                    <div className="flex flex-wrap">
                      <Chip rowId="ws-sync" zone="modal" label="-2.0s" onPress={() => adjustSubOffset(-2)} />
                      <Chip rowId="ws-sync" zone="modal" label="-0.5s" onPress={() => adjustSubOffset(-0.5)} />
                      <Chip
                        rowId="ws-sync"
                        zone="modal"
                        label="Reset (0s)"
                        selected={customSub.offsetSec === 0}
                        onPress={resetSubOffset}
                      />
                      <Chip rowId="ws-sync" zone="modal" label="+0.5s" onPress={() => adjustSubOffset(0.5)} />
                      <Chip rowId="ws-sync" zone="modal" label="+2.0s" onPress={() => adjustSubOffset(2)} />
                    </div>
                  </div>
                ) : null}

                <div className="flex flex-col gap-2.5">
                  <div>
                    <div className="text-[#8b92a1] text-[10px] font-bold uppercase tracking-[0.14em] mb-1.5">Font size</div>
                    <div className="flex flex-wrap">
                      {(
                        [
                          { id: 'sm', label: 'Small' },
                          { id: 'md', label: 'Medium' },
                          { id: 'lg', label: 'Large' },
                          { id: 'xl', label: 'XL' },
                        ] as { id: SubFontSize; label: string }[]
                      ).map((opt) => (
                        <Chip
                          key={opt.id}
                          rowId="ws-size"
                          zone="modal"
                          label={opt.label}
                          selected={prefs.subFontSize === opt.id}
                          onPress={() => updatePlaybackPrefs({ subFontSize: opt.id })}
                        />
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-[#8b92a1] text-[10px] font-bold uppercase tracking-[0.14em] mb-1.5">Position</div>
                    <div className="flex flex-wrap">
                      {(
                        [
                          { id: 'bottom', label: 'Bottom' },
                          { id: 'low', label: 'Low' },
                          { id: 'mid', label: 'Mid' },
                        ] as { id: SubPosition; label: string }[]
                      ).map((opt) => (
                        <Chip
                          key={opt.id}
                          rowId="ws-pos"
                          zone="modal"
                          label={opt.label}
                          selected={prefs.subPosition === opt.id}
                          onPress={() => updatePlaybackPrefs({ subPosition: opt.id })}
                        />
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-[#8b92a1] text-[10px] font-bold uppercase tracking-[0.14em] mb-1.5">Background</div>
                    <div className="flex flex-wrap">
                      {(
                        [
                          { id: 0, label: 'None' },
                          { id: 45, label: 'Light' },
                          { id: 75, label: 'Dark' },
                          { id: 92, label: 'Solid' },
                        ] as { id: SubBgOpacity; label: string }[]
                      ).map((opt) => (
                        <Chip
                          key={opt.id}
                          rowId="ws-bg"
                          zone="modal"
                          label={opt.label}
                          selected={prefs.subBgOpacity === opt.id}
                          onPress={() => updatePlaybackPrefs({ subBgOpacity: opt.id })}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-[#8b92a1] text-[10px] font-bold uppercase tracking-[0.14em] mb-1.5">
                    Server subtitles (reloads stream)
                  </div>
                  <div className="flex flex-wrap">
                    {SUBTITLE_LANGUAGES.map((lang) => (
                      <Chip
                        key={lang.id}
                        rowId="wm-subs"
                        zone="modal"
                        label={lang.label}
                        selected={prefs.subtitleLang === lang.id}
                        onPress={() => handleSubtitleChange(lang.id)}
                      />
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="overflow-y-auto no-scrollbar pb-1">
                <div className="flex flex-wrap items-center">
                  <Button
                    small
                    primary
                    preferred={!(ended && next)}
                    rowId="wm-actions"
                    zone="modal"
                    label={paused ? '▶  Play' : '▶  Resume'}
                    onPress={() => {
                      if (paused) togglePlay();
                      setMenuOpen(false);
                    }}
                  />
                  <Button
                    small
                    rowId="wm-actions"
                    zone="modal"
                    label="‹‹  10s"
                    onPress={() => stepSeek(-1, 10)}
                  />
                  <Button
                    small
                    rowId="wm-actions"
                    zone="modal"
                    label="10s  ››"
                    onPress={() => stepSeek(1, 10)}
                  />
                  <Button
                    small
                    rowId="wm-actions"
                    zone="modal"
                    label="Restart"
                    onPress={() => {
                      sendCmd('restart');
                      setTimeView((tv) => (tv ? { pos: 0, dur: tv.dur } : tv));
                      lastTickMetaRef.current = { ...lastTickMetaRef.current, t: 0, at: Date.now() };
                      setLiveSubTime(0);
                      setMenuOpen(false);
                    }}
                  />
                  <Button
                    small
                    rowId="wm-actions"
                    zone="modal"
                    label={muted ? 'Unmute' : 'Mute'}
                    onPress={() => {
                      const nextMute = !muted;
                      setMuted(nextMute);
                      sendCmd('mute', nextMute ? 1 : 0);
                    }}
                  />
                  <Button
                    small
                    rowId="wm-actions"
                    zone="modal"
                    label={tvCursor.enabled ? 'Pointer Off' : 'Pointer'}
                    onPress={() => {
                      setMenuOpen(false);
                      tvCursor.toggle();
                    }}
                  />
                  {next ? (
                    <Button
                      small
                      primary={ended}
                      preferred={ended}
                      rowId="wm-actions"
                      zone="modal"
                      label="Next Episode"
                      onPress={goNext}
                    />
                  ) : null}
                  <span aria-hidden="true" className="w-px h-6 bg-white/15 mx-2 mb-1.5" />
                  <Button
                    small
                    rowId="wm-actions"
                    zone="modal"
                    label="Cycle Subs"
                    onPress={() => {
                      sendCmd('subs');
                      setMenuOpen(false);
                    }}
                  />
                  <Button
                    small
                    rowId="wm-actions"
                    zone="modal"
                    label="Audio Track"
                    onPress={() => {
                      sendCmd('audio');
                      setMenuOpen(false);
                    }}
                  />
                  <Button small rowId="wm-actions" zone="modal" label="Reload" onPress={reload} />
                  <Button
                    small
                    rowId="wm-actions"
                    zone="modal"
                    label="Report"
                    onPress={() => {
                      setMenuOpen(false);
                      setReportOpen(true);
                    }}
                  />
                  <Button
                    small
                    rowId="wm-actions"
                    zone="modal"
                    label="Exit"
                    onPress={() => void persistRef.current().finally(() => nav.back())}
                  />
                </div>

                <div className="mt-3 flex flex-col gap-3">
                  <div>
                    <div className="text-[#8b92a1] text-[10px] font-bold uppercase tracking-[0.14em] mb-1.5">Server</div>
                    <div className="flex flex-wrap">
                      {serverList.map((p) => {
                        const st = getServerHealthStatus(health[p.id]);
                        // Detected server problems are shown in LauraAdmin, not to viewers.
                        const sub = st.latencyLabel ? st.latencyLabel : undefined;
                        return (
                          <Chip
                            key={p.id}
                            rowId="wm-servers"
                            zone="modal"
                            label={p.name}
                            sublabel={sub}
                            tone={st.status === 'unstable' ? 'unknown' : st.status}
                            selected={p.id === activeId}
                            onPress={() => (p.id === activeId ? reload() : switchServer(p.id))}
                          />
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    <div>
                      <div className="text-[#8b92a1] text-[10px] font-bold uppercase tracking-[0.14em] mb-1.5">Speed</div>
                      <div className="flex flex-wrap">
                        {([0.75, 1, 1.25, 1.5, 2] as const).map((rate) => (
                          <Chip
                            key={rate}
                            rowId="wm-speed"
                            zone="modal"
                            label={`${rate}×`}
                            selected={Math.abs(playbackRate - rate) < 0.01}
                            onPress={() => {
                              setPlaybackRate(rate);
                              sendCmd('rate', rate);
                            }}
                          />
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="text-[#8b92a1] text-[10px] font-bold uppercase tracking-[0.14em] mb-1.5">Aspect</div>
                      <div className="flex flex-wrap">
                        {(
                          [
                            { id: 'fit', label: 'Fit' },
                            { id: 'fill', label: 'Fill' },
                            { id: 'zoom', label: 'Zoom' },
                          ] as const
                        ).map((opt) => (
                          <Chip
                            key={opt.id}
                            rowId="wm-aspect"
                            zone="modal"
                            label={opt.label}
                            selected={aspectMode === opt.id}
                            onPress={() => {
                              setAspectMode(opt.id);
                              sendCmd('aspect', opt.id);
                            }}
                          />
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="text-[#8b92a1] text-[10px] font-bold uppercase tracking-[0.14em] mb-1.5">
                        Sleep timer{sleepMinsLeft ? ` · ${sleepMinsLeft}m left` : ''}
                      </div>
                      <div className="flex flex-wrap">
                        {([0, 15, 30, 60] as const).map((mins) => (
                          <Chip
                            key={mins}
                            rowId="wm-sleep"
                            zone="modal"
                            label={mins === 0 ? 'Off' : `${mins}m`}
                            selected={sleepMinutes === mins}
                            onPress={() => {
                              setSleepMinutes(mins);
                              if (mins === 0) {
                                setSleepEndAt(null);
                                say('Sleep timer off');
                              } else {
                                setSleepEndAt(Date.now() + mins * 60_000);
                                say(`Sleep timer set for ${mins} min`);
                              }
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  {viaMal && activeId === 'iris' ? (
                    <div>
                      <div className="text-[#8b92a1] text-[10px] font-bold uppercase tracking-[0.14em] mb-1.5">Audio</div>
                      <div className="flex flex-wrap">
                        <Chip
                          rowId="wm-audio"
                          zone="modal"
                          label="Sub"
                          selected={audio === 'sub'}
                          onPress={() => handleTitleAudioChange('sub')}
                        />
                        <Chip
                          rowId="wm-audio"
                          zone="modal"
                          label="Dub"
                          selected={audio === 'dub'}
                          onPress={() => handleTitleAudioChange('dub')}
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        </>
      ) : null}

      {/* Quick Issue Report Modal */}
      {reportOpen ? (
        <div
          data-focus-trap="true"
          className="fixed inset-0 z-50 bg-black/82 flex items-center justify-center p-8"
        >
          <div className="w-full max-w-[440px] rounded-lg bg-[var(--lt-bg-surface)] ring-1 ring-white/12 p-5 shadow-2xl">
            <h2 className="font-display text-white text-[17px] font-bold">Report stream issue</h2>
            <p className="text-[#8b92a1] text-[12px] mt-1">
              {title} {subtitle ? `· ${subtitle}` : ''} · {current.name}
            </p>
            <div className="flex flex-col gap-1.5 mt-4">
              {ISSUE_REASONS.map((r, idx) => (
                <Button
                  key={r.id}
                  small
                  preferred={idx === 0}
                  rowId={`rep-${idx}`}
                  zone="modal"
                  label={r.label}
                  onPress={() => {
                    void submitStreamReport({
                      mediaType: kind,
                      mediaId: id,
                      title,
                      season: seasonNum,
                      episode: episodeNum,
                      providerId: activeId,
                      reason: r.id as IssueReason,
                    });
                    setReportOpen(false);
                    if (otherServer) {
                      switchServer(otherServer.id, true);
                      say(`Switched to ${otherServer.name}`);
                    } else {
                      say('Issue reported');
                    }
                  }}
                />
              ))}
            </div>
            <div className="mt-3">
              <Button small rowId="rep-cancel" zone="modal" label="Cancel" onPress={() => setReportOpen(false)} />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
