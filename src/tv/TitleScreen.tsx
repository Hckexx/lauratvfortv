import React from 'react';
import { Button, Chip, FadeBottom, Meta, Poster, Scrim, Spinner } from './components';
import { Focusable } from './focus';
import { useBackHandler, useNav } from './nav';
import { tmdbBackdrop, type Kind } from './types';
import {
  useAnime,
  useAnimeEpisodes,
  useCast,
  useMoreLike,
  useMovie,
  useSeason,
  useShow,
  useTrailer,
} from './data';
import { getContinueWatching } from '../features/progress/storage';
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
  const more = useMoreLike(kind, id);
  const cast = useCast(kind, id);

  const [record, setRecord] = React.useState<ContinueWatchingRecord | null | undefined>(undefined);
  const [inList, setInList] = React.useState(false);
  const [season, setSeason] = React.useState<number | undefined>(undefined);
  const [range, setRange] = React.useState(0);
  const [trailerOpen, setTrailerOpen] = React.useState(false);

  useBackHandler(() => {
    if (!trailerOpen) return false;
    setTrailerOpen(false);
    return true;
  });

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
          .join('  ·  '),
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
        ].join('  ·  '),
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
          .join('  ·  '),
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
      <div className="h-full w-full bg-[var(--lt-bg-base)] flex flex-col items-center justify-center gap-4">
        <span className="text-[#9ca3af] text-[17px]">Couldn’t load this title.</span>
        <Button primary preferred label="← Back" onPress={() => nav.back()} />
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
      ? `▶  Resume  S${record.season} E${record.episode}`
      : record && kind === 'mal' && record.episode !== undefined
      ? `▶  Resume  Episode ${record.episode}`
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
    (kind === 'movie' ? '▶  Watch Now' : kind === 'tv' ? `▶  Play  S${firstSeason} E1` : '▶  Play  Episode 1');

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

  const trailerKey = trailer.data ?? null;

  return (
    <div className="relative h-full w-full bg-[var(--lt-bg-base)] overflow-hidden">
      {info.backdrop ?? info.poster ? (
        <img
          src={(info.backdrop ?? info.poster)!}
          alt={info.title}
          referrerPolicy="no-referrer"
          className={`pointer-events-none absolute top-0 left-0 right-0 w-full h-[460px] object-cover object-top ${
            !info.backdrop ? 'left-[52%] w-[48%] opacity-50' : ''
          }`}
        />
      ) : null}
      <div className="pointer-events-none absolute top-0 left-0 right-0 h-[460px]">
        <FadeBottom height={200} />
      </div>
      <Scrim />

      <div className="relative z-10 h-full w-full overflow-y-auto no-scrollbar px-12 pt-8 pb-16">
        <div className="mb-6">
          <Button small rowId="title-back" label="← Back" onPress={() => nav.back()} />
        </div>

        <div className="max-w-[660px]">
          <Meta item={{ kind, year: info.year, rating: info.rating }} />
          <h1 className="font-display text-[clamp(2.1rem,3.6vw,3.3rem)] leading-[1.08] font-bold text-white mt-2 mb-2 text-balance line-clamp-2">
            {info.title}
          </h1>
          {info.extra ? <div className="text-[#9ca3af] text-[14px]">{info.extra}</div> : null}
          {info.overview ? (
            <p className="text-[#d1d5db] text-[15px] leading-[1.6] mt-4 line-clamp-4">{info.overview}</p>
          ) : null}
          <div className="flex flex-wrap items-center mt-6">
            <Button primary preferred rowId="title-actions" label={primaryLabel} onPress={onPrimary} />
            <Button
              rowId="title-actions"
              label={inList ? '✓  In My List' : '+  My List'}
              onPress={() => void toggleList()}
            />
            {trailerKey ? (
              <Button
                rowId="title-actions"
                label="Trailer"
                onPress={() => setTrailerOpen(true)}
              />
            ) : null}
          </div>
        </div>

        {kind === 'tv' ? (
          <div className="mt-9">
            <div className="flex overflow-x-auto no-scrollbar py-2">
              {seasons.map((item) => (
                <Chip
                  key={item.season_number}
                  rowId="title-seasons"
                  label={item.season_number === 0 ? 'Specials' : `Season ${item.season_number}`}
                  selected={item.season_number === season}
                  onPress={() => setSeason(item.season_number)}
                />
              ))}
            </div>
            {seasonData.isLoading ? (
              <div className="text-[#9ca3af] text-[15px] mt-3">Loading episodes…</div>
            ) : (
              <div className="flex overflow-x-auto no-scrollbar py-3.5 gap-4">
                {episodes.map((item) => {
                  const still = getStillUrl(item.still_path);
                  const current = record?.season === season && record?.episode === item.episode_number;
                  return (
                    <Focusable
                      key={item.id}
                      rowId="title-episodes"
                      zone="row"
                      onPress={() => play(season, item.episode_number, item.name)}
                      grow={1.04}
                      className="w-[236px] shrink-0 bg-transparent border-0 p-0"
                    >
                      {(f) => (
                        <>
                          <div
                            className={`relative w-[236px] h-[133px] rounded-[10px] overflow-hidden bg-[var(--lt-bg-surface)] transition-all duration-150 ${
                              f ? 'ring-[2.5px] ring-white shadow-xl' : 'ring-1 ring-white/8'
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
                              <div className="w-full h-full flex items-center justify-center text-[#6b7280] text-sm">
                                Episode {item.episode_number}
                              </div>
                            )}
                            <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/85 to-transparent" />
                            <div className="absolute left-2.5 bottom-2 text-[12px] font-bold text-[var(--lt-accent)] tabular-nums">
                              {current ? 'Resume' : `E${item.episode_number}`}
                              {item.runtime ? (
                                <span className="text-white/70 font-normal"> · {item.runtime}m</span>
                              ) : null}
                            </div>
                          </div>
                          <div
                            className={`text-[14px] font-medium mt-2 truncate ${
                              f ? 'text-white' : 'text-[#d1d5db]'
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
          <div className="mt-9">
            {rangeCount > 1 ? (
              <div className="flex overflow-x-auto no-scrollbar py-2">
                {Array.from({ length: rangeCount }, (_, i) => (
                  <Chip
                    key={i}
                    rowId="title-anime-ranges"
                    label={`${i * RANGE + 1}–${Math.min(animeCount, (i + 1) * RANGE)}`}
                    selected={i === range}
                    onPress={() => setRange(i)}
                  />
                ))}
              </div>
            ) : null}
            <div className="flex overflow-x-auto no-scrollbar py-3.5 gap-3">
              {animeNums.map((n) => (
                <Focusable
                  key={n}
                  rowId="title-anime-eps"
                  zone="row"
                  onPress={() => play(0, n, animeNames.get(n))}
                  grow={1.04}
                  className="relative w-[166px] h-[92px] shrink-0 rounded-[10px] bg-[var(--lt-bg-surface)] p-3 ring-1 ring-white/10 flex flex-col justify-start"
                  focusedClassName="!ring-2 !ring-white !bg-white/15"
                >
                  {(f) => (
                    <>
                      <span
                        className={`font-display text-[22px] font-bold leading-tight tabular-nums ${
                          f ? 'text-[var(--lt-accent)]' : 'text-white'
                        }`}
                      >
                        {n}
                      </span>
                      <span className="text-[#9ca3af] text-[12px] mt-1 line-clamp-2">
                        {animeNames.get(n) ?? `Episode ${n}`}
                      </span>
                      {record?.episode === n ? (
                        <span className="absolute right-2.5 top-2.5 text-[var(--lt-accent)] text-[11px] font-semibold">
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
          <div className="mt-9">
            <h3 className="font-display text-[19px] font-semibold text-white mb-2">
              {kind === 'mal' ? 'Popular anime' : 'More like this'}
            </h3>
            <div className="flex overflow-x-auto no-scrollbar py-3">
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
          <div className="mt-8">
            <h3 className="font-display text-[19px] font-semibold text-white mb-2">Cast</h3>
            <div className="flex overflow-x-auto no-scrollbar py-3 gap-4">
              {cast.data!.map((item) => (
                <Focusable
                  key={item.id}
                  rowId="title-cast"
                  zone="row"
                  grow={1.06}
                  className="w-[104px] shrink-0 flex flex-col items-center bg-transparent border-0 p-0"
                >
                  {(f) => (
                    <>
                      <div
                        className={`w-[86px] h-[86px] rounded-full overflow-hidden bg-[var(--lt-bg-surface)] flex items-center justify-center transition-all duration-150 ${
                          f ? 'ring-[2.5px] ring-white' : 'ring-1 ring-white/10'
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
                          <span className="text-[#9ca3af] text-[26px] font-bold">
                            {item.name.slice(0, 1)}
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-[12px] font-medium mt-2 text-center truncate w-full ${
                          f ? 'text-white' : 'text-[#d1d5db]'
                        }`}
                      >
                        {item.name}
                      </span>
                      <span className="text-[#6b7280] text-[11px] text-center truncate w-full">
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

      {/* Fullscreen Trailer Modal */}
      {trailerOpen && trailerKey ? (
        <div
          data-focus-trap="true"
          className="fixed inset-0 z-[95] bg-black/92 flex flex-col items-center justify-center p-10"
        >
          <div className="w-full max-w-[1040px] flex items-center justify-between mb-3">
            <div className="font-display text-white text-[20px] font-semibold truncate">
              {info.title} · Trailer
            </div>
            <Button
              small
              primary
              preferred
              rowId="trailer-close"
              label="Close"
              onPress={() => setTrailerOpen(false)}
            />
          </div>
          <div className="w-full max-w-[1040px] aspect-video rounded-xl overflow-hidden bg-black ring-1 ring-white/15 shadow-2xl">
            <iframe
              src={`https://www.youtube.com/embed/${trailerKey}?autoplay=1&rel=0`}
              title={`${info.title} trailer`}
              className="w-full h-full border-0"
              allow="autoplay; fullscreen; encrypted-media"
              allowFullScreen
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
