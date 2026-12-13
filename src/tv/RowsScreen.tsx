import React from 'react';
import { FlatList, ScrollView, StyleSheet, Text, TVFocusGuideView, View } from 'react-native';
import { Image } from 'expo-image';
import { useQuery } from '@tanstack/react-query';
import { Button, FadeBottom, Meta, Poster, Scrim } from './components';
import { recalledFocus } from './focus';
import { useNav } from './nav';
import { C, FONT, SIZE, u } from './ui';
import type { RowDef } from './data';
import type { TvItem } from './types';
import { removeContinueWatching } from '../features/progress/storage';
import { removeFromWatchlist } from '../services/storage/watchlist';

const ROW_ITEM_W = SIZE.poster + u(14);

/**
 * The hero banner follows the focus. It listens to a tiny event bus instead of living in the parent's state,
 * so moving the focus never re-renders the rows (re-rendering rows while you navigate is what made the
 * focus ring skip around).
 */
type Bus = { listeners: Set<(it: TvItem) => void>; emit: (it: TvItem) => void };
const makeBus = (): Bus => {
  const listeners = new Set<(it: TvItem) => void>();
  return { listeners, emit: (it) => listeners.forEach((l) => l(it)) };
};

function PosterRow({
  row, scope, restore, isDefault, bus, onLoaded, refreshToken, onUserFocus,
}: {
  row: RowDef;
  scope: string;
  /** 'default' = focus the first poster, a poster id = bring the ring back there, null = leave the focus alone. */
  restore: string | 'default' | null;
  isDefault: boolean;
  bus: Bus;
  onLoaded: (id: string, items: TvItem[]) => void;
  refreshToken: number;
  onUserFocus: () => void;
}) {
  const nav = useNav();
  const [bump, setBump] = React.useState(0);
  const q = useQuery({
    queryKey: ['tv-row', row.id, row.volatile ? refreshToken + bump : 0],
    queryFn: row.load,
    staleTime: row.volatile ? 0 : 1000 * 60 * 10,
    retry: 1,
  });
  const items = q.data ?? [];

  React.useEffect(() => { if (q.data) onLoaded(row.id, q.data); }, [q.data, row.id, onLoaded]);

  const open = React.useCallback((it: TvItem) => {
    nav.open(
      it.resume
        ? { name: 'watch', kind: it.kind, id: it.id, title: it.title, poster: it.poster, season: it.resume.season, episode: it.resume.episode }
        : { name: 'title', kind: it.kind, id: it.id },
    );
  }, [nav]);

  const remove = React.useCallback(async (it: TvItem) => {
    if (row.removable === 'continue') await removeContinueWatching(it.id, it.kind);
    else if (row.removable === 'list' && it.kind !== 'mal') await removeFromWatchlist(it.id, it.kind);
    setBump((n) => n + 1);
  }, [row.removable]);

  const focusTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => { if (focusTimer.current) clearTimeout(focusTimer.current); }, []);
  const onFocusItem = React.useCallback((it: TvItem) => {
    onUserFocus();
    if (focusTimer.current) clearTimeout(focusTimer.current);
    focusTimer.current = setTimeout(() => bus.emit(it), 160);
  }, [bus, onUserFocus]);

  if (!q.data && q.isLoading) {
    return (
      <View style={s.rowWrap}>
        <Text style={s.rowTitle}>{row.title}</Text>
        <View style={s.skelRow}>
          {Array.from({ length: 9 }).map((_, i) => <View key={i} style={s.skel} />)}
        </View>
      </View>
    );
  }
  if (q.isError && !items.length) {
    return (
      <View style={s.rowWrap}>
        <Text style={s.rowTitle}>{row.title}</Text>
        <View style={s.errorRow}>
          <Text style={s.errorText}>Couldn’t load this row.</Text>
          <Button small label="Retry" onPress={() => void q.refetch()} />
        </View>
      </View>
    );
  }
  if (!items.length) {
    if (!row.emptyText) return null;
    return (
      <View style={s.rowWrap}>
        <Text style={s.rowTitle}>{row.title}</Text>
        <Text style={s.emptyText}>{row.emptyText}</Text>
      </View>
    );
  }

  return (
    <View style={s.rowWrap}>
      <View style={s.rowHead}>
        <View style={s.rowBar} />
        <Text style={s.rowTitleHead}>{row.title}</Text>
      </View>
      <FlatList
        horizontal
        data={items}
        keyExtractor={(it) => it.key}
        showsHorizontalScrollIndicator={false}
        // A row is at most ~20 posters: render them all so the TV's focus search always finds the next one.
        // (Virtualised rows have no neighbour to move to, which is what sent the focus ring back to the start.)
        initialNumToRender={items.length}
        maxToRenderPerBatch={items.length}
        windowSize={21}
        removeClippedSubviews={false}
        getItemLayout={(_, index) => ({ length: ROW_ITEM_W, offset: ROW_ITEM_W * index, index })}
        contentContainerStyle={s.listContent}
        renderItem={({ item, index }) => {
          const fid = `${row.id}|${item.key}`;
          const preferred = restore === 'default' ? isDefault && index === 0 : restore === fid;
          return (
            <Poster
              item={item}
              scope={scope}
              fid={fid}
              preferred={preferred}
              onFocus={onFocusItem}
              onPress={open}
              onLongPress={row.removable ? remove : undefined}
            />
          );
        }}
      />
    </View>
  );
}

export function Hero({ bus, initial }: { bus: Bus; initial: TvItem | null }) {
  const [item, setItem] = React.useState<TvItem | null>(null);
  React.useEffect(() => {
    bus.listeners.add(setItem);
    return () => { bus.listeners.delete(setItem); };
  }, [bus]);
  const shown = item ?? initial;
  const bg = shown?.backdrop ?? shown?.poster ?? null;
  return (
    <View style={s.hero}>
      {bg ? (
        <Image
          source={{ uri: bg }}
          style={[s.heroImg, !shown?.backdrop && s.heroPosterOnly]}
          contentFit="cover"
          transition={300}
        />
      ) : null}
      <Scrim />
      <FadeBottom height={u(90)} />
      {shown ? (
        <View style={s.heroText}>
          <Meta item={shown} />
          <Text style={s.heroTitle} numberOfLines={2}>{shown.title}</Text>
          {shown.resume ? <Text style={s.heroResume}>{shown.resume.label}  ·  press OK to continue</Text> : null}
          {shown.overview ? <Text style={s.heroOverview} numberOfLines={3}>{shown.overview}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

/** A hero banner that follows the focus, and rows of posters beneath it. Used by Home, Movies, Shows, Anime and My List. */
export function RowsScreen({ scope, rows, active }: { scope: string; rows: RowDef[]; active: boolean }) {
  const nav = useNav();
  const bus = React.useMemo(makeBus, []);
  const [loaded, setLoaded] = React.useState<Record<string, TvItem[]>>({});
  // One-shot focus placement: when the screen becomes active we ask for focus once (first poster, or the one you
  // left), and stop asking as soon as you move or after a couple of seconds. It must never keep following you.
  const [restore, setRestore] = React.useState<string | 'default' | null>(null);
  const restoreRef = React.useRef<typeof restore>(null);
  restoreRef.current = restore;

  React.useEffect(() => {
    if (!active) { setRestore(null); return; }
    setRestore(recalledFocus(scope) ?? 'default');
    const t = setTimeout(() => setRestore(null), 2500);
    return () => clearTimeout(t);
  }, [active, scope]);

  const onUserFocus = React.useCallback(() => {
    if (restoreRef.current !== null) setRestore(null);
  }, []);

  const onLoaded = React.useCallback((id: string, items: TvItem[]) => {
    setLoaded((prev) => (prev[id] === items ? prev : { ...prev, [id]: items }));
  }, []);

  const defaultRow = rows.find((r) => (loaded[r.id]?.length ?? 0) > 0)?.id;
  const firstItem = defaultRow ? loaded[defaultRow][0] : null;

  return (
    <View style={s.screen}>
      <Hero bus={bus} initial={firstItem} />
      <TVFocusGuideView autoFocus style={s.rowsArea}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: u(60) }}>
          {rows.map((row) => (
            <PosterRow
              key={row.id}
              row={row}
              scope={scope}
              restore={restore}
              isDefault={defaultRow === row.id}
              bus={bus}
              onLoaded={onLoaded}
              refreshToken={nav.refreshToken}
              onUserFocus={onUserFocus}
            />
          ))}
        </ScrollView>
      </TVFocusGuideView>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg.base },
  hero: { height: u(290), backgroundColor: C.bg.surface, overflow: 'hidden' },
  heroImg: { ...StyleSheet.absoluteFill },
  heroPosterOnly: { left: '48%', opacity: 0.55 },
  heroText: { position: 'absolute', left: SIZE.pad, top: u(40), width: '54%' },
  heroTitle: { color: C.text.primary, fontSize: u(40), fontWeight: '800', marginTop: u(10), marginBottom: u(4) },
  heroResume: { color: C.accent.primary, fontSize: FONT.body, fontWeight: '700', marginTop: u(2) },
  heroOverview: { color: C.text.secondary, fontSize: FONT.body, lineHeight: u(22), marginTop: u(8) },
  rowsArea: { flex: 1 },
  rowWrap: { marginBottom: u(8) },
  rowHead: { flexDirection: 'row', alignItems: 'center', marginLeft: SIZE.pad, marginTop: u(10) },
  rowBar: { width: u(4), height: u(18), borderRadius: u(2), backgroundColor: C.accent.primary, marginRight: u(10) },
  rowTitle: { color: C.text.primary, fontSize: FONT.h2, fontWeight: '700', marginLeft: SIZE.pad, marginTop: u(10) },
  rowTitleHead: { color: C.text.primary, fontSize: FONT.h2, fontWeight: '700' },
  listContent: { paddingHorizontal: SIZE.pad, paddingVertical: u(14) },
  skelRow: { flexDirection: 'row', paddingHorizontal: SIZE.pad, paddingVertical: u(12), overflow: 'hidden' },
  skel: { width: SIZE.poster, height: SIZE.posterH, borderRadius: u(14), backgroundColor: C.bg.skeleton, marginRight: u(14) },
  errorRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SIZE.pad, paddingVertical: u(14) },
  errorText: { color: C.text.secondary, fontSize: FONT.body, marginRight: u(18) },
  emptyText: { color: C.text.faint, fontSize: FONT.body, marginLeft: SIZE.pad, marginTop: u(8) },
});
