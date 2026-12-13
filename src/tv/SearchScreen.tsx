import React from 'react';
import { FlatList, StyleSheet, Text, TVFocusGuideView, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Focusable } from './focus';
import { Poster } from './components';
import { useNav } from './nav';
import { C, FONT, SIZE, u } from './ui';
import { dedupe, fromAnime, fromMedia, type TvItem } from './types';
import { searchMulti } from '../services/media-api';
import { searchAnime } from '../services/jikan';

const KEYS = 'abcdefghijklmnopqrstuvwxyz0123456789'.split('');
const COLS = 6;
const KEY = u(48);
const RESULT_COLS = 4;

function Key({ label, onPress, wide, preferred }: { label: string; onPress: () => void; wide?: number; preferred?: boolean }) {
  return (
    <Focusable
      onPress={onPress}
      preferred={preferred}
      grow={1.08}
      style={[s.key, wide ? { width: KEY * wide + u(6) * (wide - 1) } : null]}
      focusedStyle={s.keyFocused}
    >
      {(f) => <Text style={[s.keyText, f && s.keyTextFocused]}>{label}</Text>}
    </Focusable>
  );
}

export function SearchScreen({ active }: { active: boolean }) {
  const nav = useNav();
  const [q, setQ] = React.useState('');
  const [debounced, setDebounced] = React.useState('');

  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 450);
    return () => clearTimeout(t);
  }, [q]);

  const results = useQuery({
    queryKey: ['tv-search', debounced],
    enabled: debounced.length >= 2,
    staleTime: 1000 * 60 * 5,
    queryFn: async (): Promise<TvItem[]> => {
      const [multi, anime] = await Promise.all([
        searchMulti(debounced).catch(() => ({ results: [] })),
        searchAnime(debounced).catch(() => []),
      ]);
      return dedupe([...multi.results.map((m) => fromMedia(m)), ...anime.map(fromAnime)]).slice(0, 40);
    },
  });

  const open = React.useCallback((it: TvItem) => nav.open({ name: 'title', kind: it.kind, id: it.id }), [nav]);
  const type = (ch: string) => setQ((prev) => (prev.length < 40 ? prev + ch : prev));

  const rows: string[][] = [];
  for (let i = 0; i < KEYS.length; i += COLS) rows.push(KEYS.slice(i, i + COLS));

  const items = results.data ?? [];
  const searching = debounced.length >= 2 && (results.isLoading || results.isFetching) && !items.length;

  return (
    <View style={s.screen}>
      <TVFocusGuideView autoFocus style={s.left}>
        <View style={s.queryBox}>
          <Text style={[s.query, !q && s.queryHint]} numberOfLines={1}>{q || 'Search movies, series, anime'}</Text>
        </View>
        {rows.map((r, ri) => (
          <View key={ri} style={s.keyRow}>
            {r.map((k, ki) => <Key key={k} label={k.toUpperCase()} onPress={() => type(k)} preferred={active && ri === 0 && ki === 0 && !q} />)}
          </View>
        ))}
        <View style={s.keyRow}>
          <Key label="SPACE" wide={3} onPress={() => type(' ')} />
          <Key label="⌫" wide={1.5} onPress={() => setQ((p) => p.slice(0, -1))} />
          <Key label="CLEAR" wide={1.5} onPress={() => setQ('')} />
        </View>
      </TVFocusGuideView>

      <TVFocusGuideView autoFocus style={s.right}>
        {items.length ? (
          <FlatList
            data={items}
            numColumns={RESULT_COLS}
            keyExtractor={(it) => it.key}
            showsVerticalScrollIndicator={false}
            initialNumToRender={12}
            windowSize={5}
            contentContainerStyle={{ paddingVertical: u(20), paddingBottom: u(60) }}
            columnWrapperStyle={{ marginBottom: u(10) }}
            renderItem={({ item }) => <Poster item={item} scope="search" fid={item.key} onPress={open} />}
          />
        ) : (
          <View style={s.hintBox}>
            <Text style={s.hint}>
              {debounced.length < 2
                ? 'Use the keys to type a title.'
                : searching
                ? 'Searching…'
                : results.isError
                ? 'Search failed. Check your connection and try again.'
                : `No results for “${debounced}”.`}
            </Text>
          </View>
        )}
      </TVFocusGuideView>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, flexDirection: 'row', backgroundColor: C.bg.base, paddingLeft: SIZE.pad },
  left: { width: KEY * COLS + u(6) * (COLS - 1) + u(10), paddingTop: u(34) },
  right: { flex: 1, paddingLeft: u(30), paddingRight: SIZE.pad },
  queryBox: {
    height: u(50), borderRadius: u(10), backgroundColor: C.bg.raised, justifyContent: 'center',
    paddingHorizontal: u(14), marginBottom: u(14), width: KEY * COLS + u(6) * (COLS - 1),
  },
  query: { color: C.text.primary, fontSize: FONT.h2 },
  queryHint: { color: C.text.faint },
  keyRow: { flexDirection: 'row', marginBottom: u(6), paddingTop: u(2) },
  key: {
    width: KEY, height: KEY, marginRight: u(6), borderRadius: u(8), backgroundColor: C.bg.elevated,
    alignItems: 'center', justifyContent: 'center', borderWidth: u(2), borderColor: 'transparent',
  },
  keyFocused: { borderColor: C.accent.primary, backgroundColor: C.accent.muted },
  keyText: { color: C.text.primary, fontSize: FONT.body, fontWeight: '600' },
  keyTextFocused: { color: C.accent.light },
  hintBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  hint: { color: C.text.faint, fontSize: FONT.h2, textAlign: 'center' },
});
