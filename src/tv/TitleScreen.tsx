import React from 'react';
import { FlatList, ScrollView, StyleSheet, Text, TVFocusGuideView, View } from 'react-native';
import { Image } from 'expo-image';
import { Button, Chip, FadeBottom, Meta, Poster, Scrim, Spinner } from './components';
import { Focusable } from './focus';
import { useNav } from './nav';
import { C, FONT, SIZE, u } from './ui';
import { tmdbBackdrop, type Kind } from './types';
import { useAnime, useAnimeEpisodes, useCast, useMoreLike, useMovie, useSeason, useShow } from './data';
import { getContinueWatching } from '../features/progress/storage';
import type { ContinueWatchingRecord } from '../features/progress/types';
import { isInWatchlist, toggleWatchlist } from '../services/storage/watchlist';
import { getPosterUrl, getStillUrl } from '../services/media-api/helpers';

const EP_W = SIZE.still + u(14);
const RANGE = 50;

export function TitleScreen({ kind, id }: { kind: Kind; id: number }) {
  const nav = useNav();
  const movie = useMovie(id, kind === 'movie');
  const show = useShow(id, kind === 'tv');
  const anime = useAnime(id, kind === 'mal');
  const animeEps = useAnimeEpisodes(id, kind === 'mal');
  const more = useMoreLike(kind, id);
  const cast = useCast(kind, id);

  const [record, setRecord] = React.useState<ContinueWatchingRecord | null | undefined>(undefined);
  const [inList, setInList] = React.useState(false);
  const [season, setSeason] = React.useState<number | undefined>(undefined);
  const [range, setRange] = React.useState(0);

  React.useEffect(() => {
    let alive = true;
    void getContinueWatching().then((all) => {
      if (alive) setRecord(all.find((r) => r.mediaId === id && r.mediaType === kind) ?? null);
    });
    if (kind !== 'mal') void isInWatchlist(id, kind).then((v) => { if (alive) setInList(v); });
    return () => { alive = false; };
  }, [id, kind]);

  // Pick the season to show once we know the show and the viewer's history.
  React.useEffect(() => {
    if (kind !== 'tv' || season !== undefined || !show.data || record === undefined) return;
    const nums = show.data.seasons.map((x) => x.season_number).filter((n) => n >= 1);
    const fallback = nums.length ? Math.min(...nums) : show.data.seasons[0]?.season_number ?? 1;
    setSeason(record?.season !== undefined && show.data.seasons.some((x) => x.season_number === record.season) ? record.season : fallback);
  }, [kind, season, show.data, record]);

  const seasonData = useSeason(id, season, kind === 'tv');

  const info = React.useMemo(() => {
    if (kind === 'movie' && movie.data) {
      const m = movie.data;
      return {
        title: m.title, overview: m.overview, poster: getPosterUrl(m.poster_path), backdrop: tmdbBackdrop(m.backdrop_path),
        year: m.release_date?.slice(0, 4), rating: m.vote_average > 0 ? m.vote_average : undefined,
        extra: [m.runtime ? `${m.runtime} min` : '', ...(m.genres ?? []).slice(0, 3).map((g) => g.name)].filter(Boolean).join('  ·  '),
      };
    }
    if (kind === 'tv' && show.data) {
      const m = show.data;
      return {
        title: m.name, overview: m.overview, poster: getPosterUrl(m.poster_path), backdrop: tmdbBackdrop(m.backdrop_path),
        year: m.first_air_date?.slice(0, 4), rating: m.vote_average > 0 ? m.vote_average : undefined,
        extra: [`${m.number_of_seasons} season${m.number_of_seasons === 1 ? '' : 's'}`, ...(m.genres ?? []).slice(0, 3).map((g) => g.name)].join('  ·  '),
      };
    }
    if (kind === 'mal' && anime.data) {
      const m = anime.data;
      return {
        title: m.title, overview: m.synopsis, poster: m.posterUrl, backdrop: m.bannerUrl,
        year: m.year ? String(m.year) : undefined, rating: m.score && m.score > 0 ? m.score : undefined,
        extra: [m.episodes ? `${m.episodes} episodes` : m.status ?? '', ...(m.genres ?? []).slice(0, 3)].filter(Boolean).join('  ·  '),
      };
    }
    return null;
  }, [kind, movie.data, show.data, anime.data]);

  const loadError = (kind === 'movie' ? movie : kind === 'tv' ? show : anime).isError;

  const play = React.useCallback((s?: number, e?: number, name?: string) => {
    if (!info) return;
    nav.open({ name: 'watch', kind, id, title: info.title, poster: info.poster, season: s, episode: e, episodeName: name });
  }, [info, kind, id, nav]);

  const toggleList = async () => {
    if (!info || kind === 'mal') return;
    const res = await toggleWatchlist({
      id, mediaType: kind, title: info.title, posterPath: kind === 'movie' ? movie.data?.poster_path ?? null : show.data?.poster_path ?? null,
      rating: info.rating, year: info.year, addedAt: new Date().toISOString(),
    });
    setInList(res.added);
  };

  if (loadError) {
    return (
      <View style={s.screen}>
        <Spinner text="Couldn’t load this title. Press Back, then try again." />
      </View>
    );
  }
  if (!info || record === undefined) {
    return <View style={s.screen}><Spinner /></View>;
  }

  // ---- what the primary button does
  const resumeLabel =
    record && kind === 'tv' && record.season !== undefined && record.episode !== undefined
      ? `Resume  S${record.season} E${record.episode}`
      : record && kind === 'mal' && record.episode !== undefined
      ? `Resume  episode ${record.episode}`
      : record
      ? 'Resume'
      : null;
  const firstSeason = season ?? 1;
  const onPrimary = () => {
    if (record) return play(record.season, record.episode, record.episodeName);
    if (kind === 'movie') return play();
    if (kind === 'tv') return play(firstSeason, 1);
    return play(0, 1);
  };
  const primaryLabel = resumeLabel ?? (kind === 'movie' ? 'Play' : kind === 'tv' ? `Play  S${firstSeason} E1` : 'Play  episode 1');

  // ---- episode lists
  const seasons = (show.data?.seasons ?? []).filter((x) => x.episode_count > 0 || x.season_number >= 1);
  const episodes = seasonData.data?.episodes ?? [];

  const total = anime.data?.episodes ?? 0;
  const apiEps = animeEps.data ?? [];
  const animeCount = apiEps.length ? Math.max(...apiEps.map((e) => e.number)) : total;
  const animeNames = new Map(apiEps.map((e) => [e.number, e.title]));
  const rangeCount = Math.ceil(animeCount / RANGE);
  const rangeStart = range * RANGE + 1;
  const rangeEnd = Math.min(animeCount, rangeStart + RANGE - 1);
  const animeNums = animeCount > 0 ? Array.from({ length: rangeEnd - rangeStart + 1 }, (_, i) => rangeStart + i) : [];

  return (
    <View style={s.screen}>
      {info.backdrop ?? info.poster ? (
        <Image source={{ uri: (info.backdrop ?? info.poster)! }} style={[s.bg, !info.backdrop && s.bgPoster]} contentFit="cover" />
      ) : null}
      <View pointerEvents="none" style={s.bgFade}><FadeBottom height={u(170)} /></View>
      <Scrim />
      <TVFocusGuideView autoFocus style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          <View style={s.top}>
            <Text style={s.title} numberOfLines={2}>{info.title}</Text>
            <Meta item={{ kind, year: info.year, rating: info.rating }} />
            {info.extra ? <Text style={s.extra}>{info.extra}</Text> : null}
            {info.overview ? <Text style={s.overview} numberOfLines={4}>{info.overview}</Text> : null}
            <View style={s.buttons}>
              <Button primary preferred label={primaryLabel} onPress={onPrimary} />
              {kind !== 'mal' ? (
                <Button label={inList ? '✓ In my list' : '+ Add to my list'} onPress={() => void toggleList()} />
              ) : null}
            </View>
          </View>

          {kind === 'tv' ? (
            <View style={s.section}>
              <FlatList
                horizontal
                data={seasons}
                keyExtractor={(x) => String(x.season_number)}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={s.chipRow}
                renderItem={({ item }) => (
                  <Chip
                    label={item.season_number === 0 ? 'Specials' : `Season ${item.season_number}`}
                    selected={item.season_number === season}
                    onPress={() => setSeason(item.season_number)}
                    onFocus={() => { if (item.season_number !== season) setSeason(item.season_number); }}
                  />
                )}
              />
              {seasonData.isLoading ? (
                <Text style={s.hint}>Loading episodes…</Text>
              ) : (
                <FlatList
                  horizontal
                  data={episodes}
                  keyExtractor={(e) => String(e.id)}
                  showsHorizontalScrollIndicator={false}
                  initialNumToRender={6}
                  windowSize={5}
                  getItemLayout={(_, index) => ({ length: EP_W, offset: EP_W * index, index })}
                  contentContainerStyle={s.epRow}
                  renderItem={({ item }) => {
                    const still = getStillUrl(item.still_path);
                    const current = record?.season === season && record?.episode === item.episode_number;
                    return (
                      <Focusable
                        onPress={() => play(season, item.episode_number, item.name)}
                        grow={1.05}
                        style={s.epCard}
                      >
                        {(f) => (
                          <>
                            <View style={[s.epImg, f && s.epImgFocused]}>
                              {still ? <Image source={{ uri: still }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={String(item.id)} /> : null}
                              <View style={s.epBadge}><Text style={s.epBadgeText}>{current ? 'RESUME' : `E${item.episode_number}`}</Text></View>
                            </View>
                            <Text style={s.epTitle} numberOfLines={1}>{item.name}</Text>
                            {item.runtime ? <Text style={s.epSub}>{item.runtime} min</Text> : null}
                          </>
                        )}
                      </Focusable>
                    );
                  }}
                />
              )}
            </View>
          ) : null}

          {kind === 'mal' && animeCount > 0 ? (
            <View style={s.section}>
              {rangeCount > 1 ? (
                <FlatList
                  horizontal
                  data={Array.from({ length: rangeCount }, (_, i) => i)}
                  keyExtractor={(i) => String(i)}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={s.chipRow}
                  renderItem={({ item: i }) => (
                    <Chip
                      label={`${i * RANGE + 1}–${Math.min(animeCount, (i + 1) * RANGE)}`}
                      selected={i === range}
                      onPress={() => setRange(i)}
                      onFocus={() => { if (i !== range) setRange(i); }}
                    />
                  )}
                />
              ) : null}
              <FlatList
                horizontal
                data={animeNums}
                keyExtractor={(n) => String(n)}
                showsHorizontalScrollIndicator={false}
                initialNumToRender={10}
                windowSize={5}
                contentContainerStyle={s.epRow}
                renderItem={({ item: n }) => (
                  <Focusable onPress={() => play(0, n, animeNames.get(n))} grow={1.05} style={s.numCard} focusedStyle={s.numCardFocused}>
                    {(f) => (
                      <>
                        <Text style={[s.numText, f && s.numTextFocused]}>{n}</Text>
                        <Text style={s.numName} numberOfLines={2}>{animeNames.get(n) ?? `Episode ${n}`}</Text>
                        {record?.episode === n ? <Text style={s.numResume}>RESUME</Text> : null}
                      </>
                    )}
                  </Focusable>
                )}
              />
            </View>
          ) : null}

          {(more.data?.length ?? 0) > 0 ? (
            <View style={s.section}>
              <View style={s.secHead}><View style={s.secBar} /><Text style={s.secTitle}>{kind === 'mal' ? 'Popular anime' : 'More like this'}</Text></View>
              <FlatList
                horizontal
                data={more.data}
                keyExtractor={(x) => x.key}
                showsHorizontalScrollIndicator={false}
                initialNumToRender={20}
                windowSize={21}
                contentContainerStyle={s.moreRow}
                renderItem={({ item }) => (
                  <Poster
                    item={item}
                    scope="title-more"
                    fid={item.key}
                    onPress={(it) => nav.open({ name: 'title', kind: it.kind, id: it.id })}
                  />
                )}
              />
            </View>
          ) : null}

          {(cast.data?.length ?? 0) > 0 ? (
            <View style={s.section}>
              <View style={s.secHead}><View style={s.secBar} /><Text style={s.secTitle}>Cast</Text></View>
              <FlatList
                horizontal
                data={cast.data}
                keyExtractor={(c) => String(c.id)}
                showsHorizontalScrollIndicator={false}
                initialNumToRender={16}
                windowSize={17}
                contentContainerStyle={s.moreRow}
                renderItem={({ item }) => (
                  <Focusable grow={1.08} style={s.castCard} focusedStyle={s.castCard}>
                    {(f) => (
                      <>
                        <View style={[s.castPhoto, f && s.castPhotoFocused]}>
                          {item.photo ? <Image source={{ uri: item.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Text style={s.castInitial}>{item.name.slice(0, 1)}</Text>}
                        </View>
                        <Text style={s.castName} numberOfLines={1}>{item.name}</Text>
                        <Text style={s.castRole} numberOfLines={1}>{item.role}</Text>
                      </>
                    )}
                  </Focusable>
                )}
              />
            </View>
          ) : null}
        </ScrollView>
      </TVFocusGuideView>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg.base },
  bg: { position: 'absolute', top: 0, left: 0, right: 0, height: u(420) },
  bgFade: { position: 'absolute', top: 0, left: 0, right: 0, height: u(420) },
  secHead: { flexDirection: 'row', alignItems: 'center' },
  secBar: { width: u(4), height: u(18), borderRadius: u(2), backgroundColor: C.accent.primary, marginRight: u(10) },
  secTitle: { color: C.text.primary, fontSize: FONT.h2, fontWeight: '700' },
  moreRow: { paddingVertical: u(14), paddingRight: SIZE.pad },
  castCard: { width: u(104), marginRight: u(14), alignItems: 'center', borderWidth: 0, backgroundColor: 'transparent' },
  castPhoto: {
    width: u(88), height: u(88), borderRadius: u(44), overflow: 'hidden', backgroundColor: C.bg.raised,
    alignItems: 'center', justifyContent: 'center', borderWidth: u(3), borderColor: 'transparent',
  },
  castPhotoFocused: { borderColor: C.accent.primary },
  castInitial: { color: C.text.secondary, fontSize: u(28), fontWeight: '700' },
  castName: { color: C.text.primary, fontSize: u(12), fontWeight: '600', marginTop: u(8), textAlign: 'center' },
  castRole: { color: C.text.faint, fontSize: u(11), textAlign: 'center' },
  bgPoster: { left: '55%', opacity: 0.5 },
  content: { paddingHorizontal: SIZE.pad, paddingTop: u(44), paddingBottom: u(60) },
  top: { width: '58%' },
  title: { color: C.text.primary, fontSize: u(38), fontWeight: '800', marginBottom: u(8) },
  extra: { color: C.text.secondary, fontSize: FONT.small, marginTop: u(6) },
  overview: { color: C.text.secondary, fontSize: FONT.body, lineHeight: u(23), marginTop: u(14) },
  buttons: { flexDirection: 'row', marginTop: u(22) },
  section: { marginTop: u(28) },
  chipRow: { paddingVertical: u(10) },
  hint: { color: C.text.faint, fontSize: FONT.body, marginTop: u(14) },
  epRow: { paddingVertical: u(14) },
  epCard: { width: SIZE.still, marginRight: u(14) },
  epImg: {
    width: SIZE.still, height: SIZE.stillH, borderRadius: u(8), overflow: 'hidden',
    backgroundColor: C.bg.raised, borderWidth: u(3), borderColor: 'transparent',
  },
  epImgFocused: { borderColor: C.accent.primary },
  epBadge: { position: 'absolute', left: u(6), bottom: u(6), backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: u(4), paddingHorizontal: u(6), paddingVertical: u(2) },
  epBadgeText: { color: C.accent.primary, fontSize: u(12), fontWeight: '700' },
  epTitle: { color: C.text.primary, fontSize: FONT.small, marginTop: u(6) },
  epSub: { color: C.text.faint, fontSize: u(12) },
  numCard: {
    width: u(150), height: u(84), marginRight: u(10), borderRadius: u(8), backgroundColor: C.bg.raised,
    padding: u(10), borderWidth: u(2), borderColor: 'transparent',
  },
  numCardFocused: { borderColor: C.accent.primary, backgroundColor: C.accent.muted },
  numText: { color: C.text.primary, fontSize: u(22), fontWeight: '800' },
  numTextFocused: { color: C.accent.light },
  numName: { color: C.text.secondary, fontSize: u(12), marginTop: u(2) },
  numResume: { position: 'absolute', right: u(8), top: u(8), color: C.accent.primary, fontSize: u(11), fontWeight: '700' },
});
