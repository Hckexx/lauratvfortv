import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Chip } from './components';
import { setSpatialNavigationPaused, useTvCursor } from './focus';
import { useRemoteKeys } from './keys';
import { nativeTap } from './native-input';
import { useBackHandler, useNav, type Route } from './nav';
import { useAnime, useSeason, useShow } from './data';
import { animeProviders, providers } from '../services/media-api/providers';
import { fetchAnimeTmdb } from '../services/jikan';
import { applyProviderConfig, useRemoteConfig } from '../features/config/remote-config';
import { useAnimeAudio } from '../features/player/audio-pref';
import { getRememberedServer, rememberServer } from '../features/player/server-memory';
import {
  getServerHealthStatus,
  recordServerFailure,
  recordServerSuccess,
  sortProvidersByHealth,
  useServerHealth,
} from '../features/player/server-health';
import {
  getTitleAnimeAudio,
  setTitleAnimeAudio,
  SUBTITLE_LANGUAGES,
  updatePlaybackPrefs,
  usePlaybackPrefs,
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
import type { ContinueWatchingRecord } from '../features/progress/types';
import type { AnimeAudio, ProviderId } from '../types/provider';

type WatchRoute = Extract<Route, { name: 'watch' }>;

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

  // Order servers by remote config + live server health (failing servers drop to bottom)
  const serverList = React.useMemo(() => {
    const all = applyProviderConfig(kind === 'mal' ? animeProviders : providers, remote);
    const tvSafe = all.filter((p) => p.id !== 'vidbolt');
    const base = tvSafe.length ? tvSafe : all;
    return sortProvidersByHealth(base, health);
  }, [kind, remote, health]);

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

  // Up Next auto-play countdown & issue reporting state
  const [upNextSec, setUpNextSec] = React.useState<number | null>(null);
  const [upNextCancelled, setUpNextCancelled] = React.useState(false);
  const [reportOpen, setReportOpen] = React.useState(false);

  const audio: AnimeAudio = titleAudio ?? globalAudio;
  const loadStartRef = React.useRef<number>(Date.now());
  const triedServersRef = React.useRef<Set<ProviderId>>(new Set());
  const progress = React.useRef<{ pos?: number; dur?: number }>({});
  const lastSaved = React.useRef({ at: 0, pos: undefined as number | undefined });
  const completed = React.useRef(false);
  const toastTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const iframeRef = React.useRef<HTMLIFrameElement>(null);
  const lastTickRef = React.useRef(0);
  const resumeDoneRef = React.useRef(false);
  const seekRef = React.useRef({ dir: 1 as 1 | -1, at: 0, step: 10 });

  const sendCmd = React.useCallback((cmd: string, v?: number) => {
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
    toastTimer.current = setTimeout(() => setToast(''), 2200);
  }, []);

  React.useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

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

  // Listen to player postMessage events for playback progress & Up Next trigger
  React.useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { lt?: number; k?: string; t?: number; d?: number; p?: boolean; e?: string; ended?: boolean; text?: string } | null;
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
        // Servers without a resume URL parameter: jump to the saved spot once
        if (!resumeDoneRef.current) {
          resumeDoneRef.current = true;
          if (resumeAt && resumeAt > 30 && (d.t ?? 0) < resumeAt - 20) sendCmd('seekTo', resumeAt);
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
      if (dur !== undefined) progress.current.dur = dur;

      // Show "Up Next in 10s" during the final 15 seconds of an episode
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

  // Bind MediaSession & hardware Bluetooth/CEC media keys
  useMediaSession({
    title,
    subtitle: subtitle || (kind === 'movie' ? 'Movie' : 'LauraTV'),
    poster,
    playbackState: paused ? 'paused' : 'playing',
    onPlay: () => {
      setPaused(false);
      say('Play');
    },
    onPause: () => {
      setPaused(true);
      void persistRef.current();
      say('Paused');
    },
    onSeekBackward: () => say('Rewind 10s'),
    onSeekForward: () => say('Forward 10s'),
    onNextTrack: next ? goNext : undefined,
  });

  const togglePlay = () => {
    if (bridgeAlive()) {
      sendCmd('toggle');
    } else {
      void nativeTap(0.5, 0.5); // real touch on the player's own play button / video
    }
  };

  const stepSeek = (dir: 1 | -1, fixed?: number) => {
    const now = Date.now();
    const prev = seekRef.current;
    const step = fixed ?? (now - prev.at < 900 && prev.dir === dir ? Math.min(prev.step * 2, 60) : 10);
    seekRef.current = { dir, at: now, step };
    if (bridgeAlive()) {
      sendCmd('seek', dir * step);
      say(`${dir > 0 ? '+' : '-'}${step}s`);
    } else {
      say('Seek not available on this server yet - try Cursor mode');
    }
  };

  useRemoteKeys((key) => {
    if (tvCursor.enabled) return;
    const idle = !menuOpen && !reportOpen && upNextSec === null && !showError;
    if (key === 'menu') {
      setMenuOpen((o) => !o);
    } else if ((key === 'up' || key === 'down') && !menuOpen && upNextSec === null) {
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

  const handleTitleAudioChange = (nextAudio: AnimeAudio) => {
    setTitleAudio(nextAudio);
    void setTitleAnimeAudio(id, nextAudio, false);
    say(`Saved ${nextAudio === 'dub' ? 'Dub' : 'Sub'} for this anime`);
    reload();
  };

  const otherServer = serverList.find((p) => p.id !== activeId);
  const currentHealth = getServerHealthStatus(health[activeId]);

  const source = failed === null && ready && !animeNoSource && !animeLoading && baseUrl !== 'about:blank';
  const showError = failed !== null || animeNoSource;

  // While just watching, arrows seek instead of moving UI focus
  React.useEffect(() => {
    setSpatialNavigationPaused(!menuOpen && !reportOpen && upNextSec === null && !showError && !tvCursor.enabled);
    return () => setSpatialNavigationPaused(false);
  }, [menuOpen, reportOpen, upNextSec, showError, tvCursor.enabled]);
  const errorText = animeNoSource
    ? animeMap.data && !animeMap.data.ok
      ? animeMap.data.message
      : 'No stream source for this episode on this server.'
    : `This server could not load${failed && failed !== 'unknown' ? ` (${failed})` : ''}.`;

  const nextLabel = next
    ? kind === 'tv'
      ? `S${next.season} E${next.episode}${next.name ? ` · ${next.name}` : ''}`
      : `Episode ${next.episode}${next.name ? ` · ${next.name}` : ''}`
    : '';

  return (
    <div className="relative h-full w-full bg-black overflow-hidden">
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
            setLoaded(true);
            void persistRef.current();
          }}
          onError={() => handleLoadError('load error')}
        />
      ) : null}

      {/* Minimal top overlay controls */}
      <div className="absolute top-4 left-6 right-6 z-20 flex items-center justify-between pointer-events-none">
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={() => void persistRef.current().finally(() => nav.back())}
            className="h-9 px-4 rounded-lg bg-[#090b0f]/80 hover:bg-[#141821] text-[#f5f6f8] text-[13px] font-semibold ring-1 ring-white/15 cursor-pointer"
          >
            ← Back
          </button>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            className="h-9 px-4 rounded-lg bg-[#090b0f]/80 hover:bg-[#141821] text-[#e5b869] text-[13px] font-semibold ring-1 ring-[#e5b869]/35 cursor-pointer flex items-center gap-2"
          >
            <span>Servers &amp; Audio</span>
            <span className="text-white/50">·</span>
            <span className="text-white">{current.name}</span>
            {currentHealth.latencyLabel ? (
              <span className="text-[#34d399] text-[11px] tabular-nums">
                {currentHealth.latencyLabel}
              </span>
            ) : null}
          </button>
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={() => tvCursor.toggle()}
            className="h-9 px-3.5 rounded-lg bg-[#090b0f]/80 hover:bg-[#141821] text-[#d1d5db] text-[13px] font-medium ring-1 ring-white/15 cursor-pointer"
          >
            {tvCursor.enabled ? 'Cursor On' : 'Cursor'}
          </button>
          {next ? (
            <button
              type="button"
              onClick={goNext}
              className="h-9 px-4 rounded-lg bg-[#f5f6f8] hover:bg-[#e5b869] text-[#090b0f] text-[13px] font-semibold cursor-pointer"
            >
              Next Episode ⏭
            </button>
          ) : null}
        </div>
      </div>

      {/* Transient toast */}
      {toast ? (
        <div className="pointer-events-none absolute top-16 left-6 z-30 px-4 py-2 rounded-lg bg-[#12161f]/95 ring-1 ring-white/15 text-[13px] font-medium text-white shadow-lg">
          {toast}
        </div>
      ) : null}

      {/* Loading cover */}
      {!showError && (!source || !loaded) ? (
        <div className="pointer-events-none absolute inset-0 z-10 bg-[#090b0f] flex flex-col items-center justify-center">
          <div className="w-10 h-10 rounded-full border-2 border-[#e5b869]/25 border-t-[#e5b869] animate-spin" />
          <div className="font-display text-[#f5f6f8] text-[20px] font-semibold mt-4">
            {animeLoading
              ? warming
                ? 'Waking up the anime index…'
                : 'Matching this episode…'
              : source
              ? `Connecting to ${current.name}…`
              : 'Preparing your stream…'}
          </div>
          <div className="text-[#9ca3af] text-[13px] mt-2">
            Press Up or M anytime to switch servers or adjust audio &amp; subtitles.
          </div>
        </div>
      ) : null}

      {/* Error overlay */}
      {showError ? (
        <div
          data-focus-trap="true"
          className="absolute inset-0 z-30 bg-[#090b0f]/95 flex flex-col items-center justify-center px-12 text-center"
        >
          <h2 className="font-display text-white text-[28px] font-bold">{title}</h2>
          <p className="text-[#9ca3af] text-[15px] mt-2 max-w-lg">{errorText}</p>
          <div className="flex flex-wrap justify-center mt-6">
            {otherServer ? (
              <Button
                primary
                preferred
                rowId="watch-err"
                label={`Try ${otherServer.name}`}
                onPress={() => switchServer(otherServer.id)}
              />
            ) : null}
            <Button
              preferred={!otherServer}
              rowId="watch-err"
              label="Retry"
              onPress={() => {
                if (animeNoSource) void animeMap.refetch();
                reload();
              }}
            />
            <Button rowId="watch-err" label="Back" onPress={() => nav.back()} />
          </div>
        </div>
      ) : null}

      {/* Up Next 10s Auto-play Overlay */}
      {upNextSec !== null && next ? (
        <div
          data-focus-trap="true"
          className="absolute right-8 bottom-8 z-40 w-[360px] rounded-xl bg-[#12161f]/95 ring-1 ring-white/15 p-5 shadow-2xl"
        >
          <div className="flex items-center justify-between text-[12px] font-semibold text-[#e5b869] mb-1">
            <span>Up Next</span>
            <span className="tabular-nums">Playing in {upNextSec}s</span>
          </div>
          <div className="font-display text-[18px] font-bold text-white truncate">{title}</div>
          <div className="text-[13px] text-[#9ca3af] truncate mt-0.5">{nextLabel}</div>

          <div className="w-full h-1 rounded-full bg-white/15 overflow-hidden mt-3.5 mb-4">
            <div
              className="h-full bg-[#e5b869] transition-all duration-1000 linear"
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

      {/* Bottom Servers, Subtitles & Audio Drawer */}
      {menuOpen ? (
        <div
          data-focus-trap="true"
          className="absolute left-0 right-0 bottom-0 z-30 px-12 pt-6 pb-7 bg-[#0b0e14]/96 border-t border-white/10"
        >
          <div className="flex items-baseline justify-between gap-4">
            <div className="min-w-0">
              <div className="font-display text-white text-[22px] font-bold truncate">{title}</div>
              {subtitle ? (
                <div className="text-[#9ca3af] text-[14px] mt-0.5 truncate">{subtitle}</div>
              ) : null}
            </div>
            <div className="text-[12px] text-[#9ca3af] shrink-0">
              Auto-failover: {prefs.autoFailover ? 'On' : 'Off'} · Auto-play next: {prefs.autoPlayNext ? 'On' : 'Off'}
            </div>
          </div>

          <div className="flex flex-wrap mt-4">
            <Button
              small
              primary
              preferred={!(ended && next)}
              rowId="wm-actions"
              zone="modal"
              label="▶  Resume"
              onPress={() => setMenuOpen(false)}
            />
            {next ? (
              <Button
                small
                primary={ended}
                preferred={ended}
                rowId="wm-actions"
                zone="modal"
                label="Next Episode ⏭"
                onPress={goNext}
              />
            ) : null}
            {next ? (
              <Button
                small
                rowId="wm-actions"
                zone="modal"
                label="Up Next Timer"
                onPress={() => {
                  setMenuOpen(false);
                  setUpNextCancelled(false);
                  setUpNextSec(10);
                }}
              />
            ) : null}
            <Button
              small
              rowId="wm-actions"
              zone="modal"
              label="Cursor"
              onPress={() => {
                setMenuOpen(false);
                tvCursor.setEnabled(true);
              }}
            />
            <Button
              small
              rowId="wm-actions"
              zone="modal"
              label="Subtitles (cycle)"
              onPress={() => {
                sendCmd('subs');
                setMenuOpen(false);
              }}
            />
            <Button
              small
              rowId="wm-actions"
              zone="modal"
              label="Audio track"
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
              label="Report Issue"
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

          <div className="mt-4">
            <div className="text-[#9ca3af] text-[12px] font-semibold mb-2">
              Servers (sorted by health &amp; speed)
            </div>
            <div className="flex flex-wrap">
              {serverList.map((p) => {
                const st = getServerHealthStatus(health[p.id]);
                const sub = st.latencyLabel ? `${st.label} · ${st.latencyLabel}` : st.label;
                return (
                  <Chip
                    key={p.id}
                    rowId="wm-servers"
                    zone="modal"
                    label={p.name}
                    sublabel={st.status === 'unknown' ? undefined : sub}
                    tone={st.status}
                    selected={p.id === activeId}
                    onPress={() => (p.id === activeId ? reload() : switchServer(p.id))}
                  />
                );
              })}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-8">
            <div>
              <div className="text-[#9ca3af] text-[12px] font-semibold mb-2">
                Subtitles / CC (remembered)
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

            {viaMal && activeId === 'iris' ? (
              <div>
                <div className="text-[#9ca3af] text-[12px] font-semibold mb-2">
                  Anime Audio {titleAudio ? '(saved for this title)' : '(global default)'}
                </div>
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
      ) : null}

      {/* Quick Issue Report Modal */}
      {reportOpen ? (
        <div
          data-focus-trap="true"
          className="fixed inset-0 z-50 bg-black/82 flex items-center justify-center p-10"
        >
          <div className="w-full max-w-[560px] rounded-xl bg-[var(--lt-bg-surface)] ring-1 ring-white/14 p-7 shadow-2xl">
            <h2 className="font-display text-white text-[22px] font-bold">Report stream issue</h2>
            <p className="text-[#9ca3af] text-[14px] mt-1">
              {title} {subtitle ? `· ${subtitle}` : ''} · Server: {current.name}
            </p>
            <div className="flex flex-col gap-2 mt-5">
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
                      say(`Reported · switching to ${otherServer.name}`);
                    } else {
                      say('Issue reported');
                    }
                  }}
                />
              ))}
            </div>
            <div className="mt-4">
              <Button small rowId="rep-cancel" zone="modal" label="Cancel" onPress={() => setReportOpen(false)} />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
