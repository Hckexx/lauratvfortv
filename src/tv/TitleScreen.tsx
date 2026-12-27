import React from 'react';
import { Button, Chip, FadeBottom, Meta, Poster, Scrim, SectionTitle, Spinner } from './components';
import { Focusable } from './focus';
import { useNav } from './nav';
import { tmdbBackdrop, type Kind } from './types';
import {
  useAnime,
  useAnimeEpisodes,
  useCast,
  useMoreLike,
  useMovie,
  useSeason,
  useShow,
  useTitleLogo,
  useTrailer,
} from './data';
import { getContinueWatching } from '../features/progress/storage';
import {
  updatePlaybackPrefs,
  usePlaybackPrefs,
} from '../features/player/subtitle-audio-pref';
import type { ContinueWatchingRecord } from '../features/progress/types';
import { isInWatchlist, toggleWatchlist } from '../services/storage/watchlist';
import { getPosterUrl, getStillUrl } from '../services/media-api/helpers';

const RANGE = 50;

export function TitleScreen({ kind, id }: { kind: Kind; id: number }) {
  const nav = useNav();
  const movie = useMovie(id, kind === 'movie');
  const show = useShow(id, kind === 'tv');
  const anime = useAnime(id, kind === 'mal');
  const animeEps = useAnimeEpisodes(id, kind === 'mal');
  const trailer = useTrailer(kind, id);
  const logoQuery = useTitleLogo(kind, id);
  const more = useMoreLike(kind, id);
  const cast = useCast(kind, id);

  const prefs = usePlaybackPrefs();
  const [record, setRecord] = React.useState<ContinueWatchingRecord | null | undefined>(undefined);
  const [inList, setInList] = React.useState(false);
  const [season, setSeason] = React.useState<number | undefined>(undefined);
  const [range, setRange] = React.useState(0);
  const [logoFailed, setLogoFailed] = React.useState(false);
  const [showPreview, setShowPreview] = React.useState(false);
  const [previewReady, setPreviewReady] = React.useState(false);
  const [scrolledPast, setScrolledPast] = React.useState(false);
  const [muted, setMuted] = React.useState(!prefs.previewSoundOn);
  const initialMuteRef = React.useRef(!prefs.previewSoundOn);
  const previewSoundOnRef = React.useRef(prefs.previewSoundOn);
  previewSoundOnRef.current = prefs.previewSoundOn;
  const previewRef = React.useRef<HTMLIFrameElement>(null);

  const trailerKey = trailer.data ?? null;

  React.useEffect(() => {
    const startMuted = !previewSoundOnRef.current;
    initialMuteRef.current = startMuted;
    setLogoFailed(false);
    setShowPreview(false);
    setPreviewReady(false);
    setScrolledPast(false);
    setMuted(startMuted);
  }, [kind, id]);

  React.useEffect(() => {
    if (!trailerKey || kind === 'mal' || scrolledPast) {
      setShowPreview(false);
      setPreviewReady(false);
      return;
    }
    initialMuteRef.current = !previewSoundOnRef.current;
    setMuted(!previewSoundOnRef.current);
    setShowPreview(false);
    setPreviewReady(false);
    const t = setTimeout(() => setShowPreview(true), 2000);
    return () => clearTimeout(t);
  }, [trailerKey, kind, id, scrolledPast]);

  const toggleMute = React.useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      updatePlaybackPrefs({ previewSoundOn: !next });
      try {
        previewRef.current?.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func: next ? 'mute' : 'unMute', args: [] }),
          '*',
        );
      } catch {
        // ignore postMessage errors
      }
      return next;
    });
  }, []);

  React.useEffect(() => {
    let alive = true;
    void getContinueWatching().then((all) => {
      if (alive) setRecord(all.find((r) => r.mediaId === id && r.mediaType === kind) ?? null);
    });
    void isInWatchlist(id, kind).then((v) => {
      if (alive) setInList(v);
    });
    return () => {
      alive = false;
    };
  }, [id, kind]);

  React.useEffect(() => {
    if (kind !== 'tv' || season !== undefined || !show.data || record === undefined) return;
    const nums = show.data.seasons.map((x) => x.season_number).filter((n) => n >= 1);
    const fallback = nums.length ? Math.min(...nums) : show.data.seasons[0]?.season_number ?? 1;
    setSeason(
      record?.season !== undefined && show.data.seasons.some((x) => x.season_number === record.season)
        ? record.season
        : fallback,
    );
  }, [kind, season, show.data, record]);

  const seasonData = useSeason(id, season, kind === 'tv');

  const info = React.useMemo(() => {
    if (kind === 'movie' && movie.data) {
      const m = movie.data;
      return {
        title: m.title,
        overview: m.overview,
        poster: getPosterUrl(m.poster_path),
        rawPosterPath: m.poster_path ?? null,
        backdrop: tmdbBackdrop(m.backdrop_path),
        year: m.release_date?.slice(0, 4),
        rating: m.vote_average > 0 ? m.vote_average : undefined,
        extra: [m.runtime ? `${m.runtime} min` : '', ...(m.genres ?? []).slice(0, 3).map((g) => g.name)]
          .filter(Boolean)
          .join(' · '),
      };
    }
    if (kind === 'tv' && show.data) {
      const m = show.data;
      return {
        title: m.name,
        overview: m.overview,
        poster: getPosterUrl(m.poster_path),
        rawPosterPath: m.poster_path ?? null,
        backdrop: tmdbBackdrop(m.backdrop_path),
        year: m.first_air_date?.slice(0, 4),
        rating: m.vote_average > 0 ? m.vote_average : undefined,
        extra: [
          `${m.number_of_seasons} season${m.number_of_seasons === 1 ? '' : 's'}`,
          ...(m.genres ?? []).slice(0, 3).map((g) => g.name),
        ].join(' · '),
      };
    }
    if (kind === 'mal' && anime.data) {
      const m = anime.data;
      return {
        title: m.title,
        overview: m.synopsis,
        poster: m.posterUrl,
        rawPosterPath: m.posterUrl ?? null,
        backdrop: m.bannerUrl,
        year: m.year ? String(m.year) : undefined,
        rating: m.score && m.score > 0 ? m.score : undefined,
        extra: [m.episodes ? `${m.episodes} episodes` : m.status ?? '', ...(m.genres ?? []).slice(0, 3)]
          .filter(Boolean)
          .join(' · '),
      };
    }
    return null;
  }, [kind, movie.data, show.data, anime.data]);

  const loadError = (kind === 'movie' ? movie : kind === 'tv' ? show : anime).isError;

  const play = React.useCallback(
    (s?: number, e?: number, name?: string) => {
      if (!info) return;
      nav.open({
        name: 'watch',
        kind,
        id,
        title: info.title,
        poster: info.poster,
        backdrop: info.backdrop,
        season: s,
        episode: e,
        episodeName: name,
      });
    },
    [info, kind, id, nav],
  );

  const toggleList = async () => {
    if (!info) return;
    const res = await toggleWatchlist({
      id,
      mediaType: kind,
      title: info.title,
      posterPath: info.rawPosterPath,
      rating: info.rating,
      year: info.year,
      addedAt: new Date().toISOString(),
    });
    setInList(res.added);
  };

  if (loadError) {
    return (
      <div className="h-full w-full bg-[var(--lt-bg-base)] flex flex-col items-center justify-center gap-3">
        <span className="text-[#8b92a1] text-[13.5px]">Couldn’t load this title.</span>
        <Button small primary preferred label="← Back" onPress={() => nav.back()} />
      </div>
    );
  }
  if (!info || record === undefined) {
    return (
      <div className="h-full w-full bg-[var(--lt-bg-base)] flex">
        <Spinner />
      </div>
    );
  }

  const resumeLabel =
    record && kind === 'tv' && record.season !== undefined && record.episode !== undefined
      ? `▶  Resume S${record.season} E${record.episode}`
      : record && kind === 'mal' && record.episode !== undefined
      ? `▶  Resume Ep ${record.episode}`
      : record
      ? '▶  Resume'
      : null;

  const firstSeason = season ?? 1;
  const onPrimary = () => {
    if (record) return play(record.season, record.episode, record.episodeName);
    if (kind === 'movie') return play();
    if (kind === 'tv') return play(firstSeason, 1);
    return play(0, 1);
  };
  const primaryLabel =
    resumeLabel ??
    (kind === 'movie' ? '▶  Watch Now' : kind === 'tv' ? `▶  Play S${firstSeason} E1` : '▶  Play Ep 1');

  const seasons = (show.data?.seasons ?? []).filter((x) => x.episode_count > 0 || x.season_number >= 1);
  const episodes = seasonData.data?.episodes ?? [];

  const total = anime.data?.episodes ?? 0;
  const apiEps = animeEps.data ?? [];
  const animeCount = apiEps.length ? Math.max(...apiEps.map((e) => e.number)) : total;
  const animeNames = new Map(apiEps.map((e) => [e.number, e.title]));
  const rangeCount = Math.ceil(animeCount / RANGE);
  const rangeStart = range * RANGE + 1;
  const rangeEnd = Math.min(animeCount, rangeStart + RANGE - 1);
  const animeNums =
    animeCount > 0 ? Array.from({ length: rangeEnd - rangeStart + 1 }, (_, i) => rangeStart + i) : [];

  return (
    <div className="relative h-full w-full bg-[var(--lt-bg-base)] overflow-hidden">
      <div className="pointer-events-none absolute top-0 left-0 right-0 h-[72vh] min-h-[330px] overflow-hidden bg-[#0b0d13]">
        {info.backdrop ?? info.poster ? (
          <img
            src={(info.backdrop ?? info.poster)!}
            alt={info.title}
            referrerPolicy="no-referrer"
            className={`absolute top-0 h-full object-cover object-top transition-opacity duration-500 ${
              info.backdrop
                ? `left-0 right-0 w-full ${previewReady ? 'opacity-0' : 'opacity-100'}`
                : `right-0 w-[46%] ${previewReady ? 'opacity-0' : 'opacity-45'}`
            }`}
          />
        ) : null}
        {showPreview && !scrolledPast && trailerKey && kind !== 'mal' ? (
          <iframe
            ref={previewRef}
            key={`prev:${trailerKey}`}
            src={`https://www.youtube.com/embed/${trailerKey}?autoplay=1&mute=${initialMuteRef.current ? 1 : 0}&loop=1&playlist=${trailerKey}&controls=0&modestbranding=1&rel=0&playsinline=1&iv_load_policy=3&disablekb=1&enablejsapi=1`}
            title={`${info.title} preview`}
            allow="autoplay; encrypted-media"
            onLoad={() => setPreviewReady(true)}
            className={`absolute inset-0 w-full h-full border-0 scale-[1.22] origin-center transition-opacity duration-700 ${
              previewReady ? 'opacity-100' : 'opacity-0'
            }`}
          />
        ) : null}
        <FadeBottom height={220} />
      </div>
      <Scrim />

      <div
        onScroll={(e) => {
          const y = e.currentTarget.scrollTop;
          if (!scrolledPast && y > 180) setScrolledPast(true);
          else if (scrolledPast && y < 40) setScrolledPast(false);
        }}
        className="relative z-10 h-full w-full overflow-y-auto no-scrollbar px-8 pt-5 pb-12"
      >
        <div className="mb-[13vh] flex items-center justify-between">
          <Button small rowId="title-back" label="← Back" onPress={() => nav.back()} />
          {showPreview && trailerKey && kind !== 'mal' ? (
            <Button
              small
              rowId="title-back"
              label={muted ? '🔇  Sound Off' : '🔊  Sound On'}
              onPress={toggleMute}
            />
          ) : null}
        </div>

        <div className="max-w-[580px]">
          <Meta item={{ kind, year: info.year, rating: info.rating }} />
          {kind !== 'mal' && logoQuery.data && !logoFailed ? (
            <img
              key={logoQuery.data}
              src={logoQuery.data}
              alt={info.title}
              referrerPolicy="no-referrer"
              onError={() => setLogoFailed(true)}
              className="mt-2.5 mb-2.5 max-h-[76px] max-w-[360px] w-auto object-contain object-left drop-shadow-[0_4px_16px_rgba(0,0,0,0.8)]"
            />
          ) : (
            <h1 className="font-display text-[clamp(1.75rem,3vw,2.75rem)] leading-[1.06] font-extrabold tracking-tight text-white mt-2 mb-2 text-balance line-clamp-2 drop-shadow-[0_3px_14px_rgba(0,0,0,0.7)]">
              {info.title}
            </h1>
          )}
          {info.extra ? <div className="text-[#aab0bc] text-[12.5px] font-medium">{info.extra}</div> : null}
          {info.overview ? (
            <p className="text-[#d4d8df] text-[13px] leading-[1.6] mt-2.5 line-clamp-3">{info.overview}</p>
          ) : null}
          <div className="flex flex-wrap items-center mt-4">
            <Button primary preferred rowId="title-actions" label={primaryLabel} onPress={onPrimary} />
            <Button
              rowId="title-actions"
              label={inList ? '✓  In My List' : '+  My List'}
              onPress={() => void toggleList()}
            />
          </div>
        </div>

        {kind === 'tv' ? (
          <div className="mt-7">
            <div className="mb-1.5">
              <SectionTitle>Episodes</SectionTitle>
            </div>
            <div className="flex overflow-x-auto no-scrollbar py-1">
              {seasons.map((item) => (
                <Chip
                  key={item.season_number}
                  rowId="title-seasons"
                  label={item.season_number === 0 ? 'Specials' : `Season ${item.season_number}`}
                  selected={item.season_number === season}
                  entry={item.season_number === season}
                  onPress={() => setSeason(item.season_number)}
                />
              ))}
            </div>
            {seasonData.isLoading ? (
              <div className="text-[#8b92a1] text-[12.5px] mt-2.5">Loading episodes…</div>
            ) : (
              <div className="flex overflow-x-auto no-scrollbar py-2.5 gap-3">
                {episodes.map((item, idx) => {
                  const still = getStillUrl(item.still_path);
                  const inRecordSeason = record?.season === season && record?.episode !== undefined;
                  const current = inRecordSeason && record?.episode === item.episode_number;
                  // Episodes before the one you are on count as watched.
                  const watched = inRecordSeason && item.episode_number < (record?.episode ?? 0);
                  const isEntry = inRecordSeason ? current : idx === 0;
                  const pct =
                    current && record?.durationSeconds && record.positionSeconds
                      ? Math.min(100, Math.max(0, (record.positionSeconds / record.durationSeconds) * 100))
                      : 0;
                  return (
                    <Focusable
                      key={item.id}
                      rowId="title-episodes"
                      zone="row"
                      entry={isEntry}
                      onPress={() => play(season, item.episode_number, item.name)}
                      grow={1.04}
                      className="w-[186px] shrink-0 bg-transparent border-0 p-0"
                    >
                      {(f) => (
                        <>
                          <div
                            className={`relative w-[186px] h-[105px] rounded-xl overflow-hidden bg-[var(--lt-bg-surface)] transition-all duration-150 ${
                              f ? 'ring-[2px] ring-white shadow-[0_14px_32px_rgba(0,0,0,0.8),0_0_20px_var(--lt-accent-muted)]' : 'ring-1 ring-white/[0.08]'
                            }`}
                          >
                            {still ? (
                              <img
                                src={still}
                                alt={item.name}
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[#6b7280] text-[12px]">
                                Episode {item.episode_number}
                              </div>
                            )}
                            <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/85 to-transparent" />
                            {watched ? (
                              <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-[11px] font-bold text-[var(--lt-accent)] ring-1 ring-white/20">
                                ✓
                              </span>
                            ) : null}
                            {pct > 0 ? (
                              <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/20">
                                <div className="h-full bg-[var(--lt-accent)]" style={{ width: `${pct}%` }} />
                              </div>
                            ) : null}
                            <div className="absolute left-2.5 bottom-2 text-[11px] font-bold text-[var(--lt-accent)] tabular-nums drop-shadow">
                              {current ? 'Resume' : `E${item.episode_number}`}
                              {item.runtime ? (
                                <span className="text-white/70 font-normal"> · {item.runtime}m</span>
                              ) : null}
                            </div>
                          </div>
                          <div
                            className={`text-[12px] font-medium mt-1.5 truncate ${
                              f ? 'text-white' : 'text-[#c8cdd6]'
                            }`}
                          >
                            {item.name}
                          </div>
                        </>
                      )}
                    </Focusable>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}

        {kind === 'mal' && animeCount > 0 ? (
          <div className="mt-6">
            {rangeCount > 1 ? (
              <div className="flex overflow-x-auto no-scrollbar py-1">
                {Array.from({ length: rangeCount }, (_, i) => (
                  <Chip
                    key={i}
                    rowId="title-anime-ranges"
                    label={`${i * RANGE + 1}–${Math.min(animeCount, (i + 1) * RANGE)}`}
                    selected={i === range}
                    entry={i === range}
                    onPress={() => setRange(i)}
                  />
                ))}
              </div>
            ) : null}
            <div className="flex overflow-x-auto no-scrollbar py-2.5 gap-2.5">
              {animeNums.map((n) => (
                <Focusable
                  key={n}
                  rowId="title-anime-eps"
                  zone="row"
                  entry={record?.episode === n}
                  onPress={() => play(0, n, animeNames.get(n))}
                  grow={1.04}
                  className="relative w-[132px] h-[72px] shrink-0 rounded-xl bg-white/[0.05] p-3 ring-1 ring-white/[0.08] flex flex-col justify-start"
                  focusedClassName="!ring-2 !ring-white !bg-white/15"
                >
                  {(f) => (
                    <>
                      <span
                        className={`font-display text-[17px] font-bold leading-tight tabular-nums ${
                          f ? 'text-[var(--lt-accent)]' : 'text-white'
                        }`}
                      >
                        {n}
                      </span>
                      <span className="text-[#8b92a1] text-[11px] mt-0.5 line-clamp-2">
                        {animeNames.get(n) ?? `Episode ${n}`}
                      </span>
                      {record?.episode === n ? (
                        <span className="absolute right-2 top-2 text-[var(--lt-accent)] text-[10px] font-semibold">
                          Resume
                        </span>
                      ) : null}
                    </>
                  )}
                </Focusable>
              ))}
            </div>
          </div>
        ) : null}

        {(more.data?.length ?? 0) > 0 ? (
          <div className="mt-6">
            <div className="mb-1.5">
              <SectionTitle>{kind === 'mal' ? 'Popular anime' : 'More like this'}</SectionTitle>
            </div>
            <div className="flex overflow-x-auto no-scrollbar py-2">
              {more.data!.map((item) => (
                <Poster
                  key={item.key}
                  item={item}
                  scope="title-more"
                  fid={item.key}
                  rowId="title-more"
                  onPress={(it) => nav.open({ name: 'title', kind: it.kind, id: it.id })}
                />
              ))}
            </div>
          </div>
        ) : null}

        {(cast.data?.length ?? 0) > 0 ? (
          <div className="mt-5">
            <div className="mb-1.5">
              <SectionTitle>Cast</SectionTitle>
            </div>
            <div className="flex overflow-x-auto no-scrollbar py-2 gap-3">
              {cast.data!.map((item) => (
                <Focusable
                  key={item.id}
                  rowId="title-cast"
                  zone="row"
                  grow={1.05}
                  className="w-[82px] shrink-0 flex flex-col items-center bg-transparent border-0 p-0"
                >
                  {(f) => (
                    <>
                      <div
                        className={`w-[64px] h-[64px] rounded-full overflow-hidden bg-[var(--lt-bg-surface)] flex items-center justify-center transition-all duration-150 ${
                          f ? 'ring-[2px] ring-white' : 'ring-1 ring-white/10'
                        }`}
                      >
                        {item.photo ? (
                          <img
                            src={item.photo}
                            alt={item.name}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-[#8b92a1] text-[18px] font-bold">
                            {item.name.slice(0, 1)}
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-[11px] font-medium mt-1.5 text-center truncate w-full ${
                          f ? 'text-white' : 'text-[#c8cdd6]'
                        }`}
                      >
                        {item.name}
                      </span>
                      <span className="text-[#6b7280] text-[10px] text-center truncate w-full">
                        {item.role}
                      </span>
                    </>
                  )}
                </Focusable>
              ))}
            </div>
          </div>
        ) : null}
      </div>

    </div>
  );
}
