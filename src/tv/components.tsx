import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Focusable } from './focus';
import { C, FONT, SIZE, u } from './ui';
import type { TvItem } from './types';

export const Poster = React.memo(function Poster({
  item, scope, fid, preferred, onFocus, onPress, onLongPress,
}: {
  item: TvItem;
  scope: string;
  fid: string;
  preferred?: boolean;
  onFocus?: (item: TvItem) => void;
  onPress: (item: TvItem) => void;
  onLongPress?: (item: TvItem) => void;
}) {
  return (
    <Focusable
      scope={scope}
      fid={fid}
      preferred={preferred}
      onFocus={() => onFocus?.(item)}
      onPress={() => onPress(item)}
      onLongPress={onLongPress ? () => onLongPress(item) : undefined}
      style={s.card}
      focusedStyle={s.cardFocused}
      grow={1.1}
    >
      {(f) => (<>
      <View style={[s.posterBox, f && s.posterRing]}>
        {item.poster ? (
          <Image source={{ uri: item.poster }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={item.key} transition={120} />
        ) : (
          <View style={s.noPoster}><Text style={s.noPosterText} numberOfLines={3}>{item.title}</Text></View>
        )}
        {item.resume ? (
          <View style={s.resumeBar}>
            <View style={[s.resumeFill, { width: `${Math.round((item.resume.percent ?? 0.04) * 100)}%` }]} />
          </View>
        ) : null}
      </View>
      <Text style={s.cardTitle} numberOfLines={1}>{item.title}</Text>
      {item.resume ? <Text style={s.cardSub} numberOfLines={1}>{item.resume.label}</Text> : null}
      </>)}
    </Focusable>
  );
});

export function Button({
  label, onPress, primary, preferred, onFocus, small,
}: { label: string; onPress: () => void; primary?: boolean; preferred?: boolean; onFocus?: () => void; small?: boolean }) {
  return (
    <Focusable
      onPress={onPress}
      onFocus={onFocus}
      preferred={preferred}
      grow={1.05}
      style={[s.btn, small && s.btnSmall, primary && s.btnPrimary]}
      focusedStyle={primary ? s.btnPrimaryFocused : s.btnFocused}
    >
      {(f) => <Text style={[s.btnText, primary && s.btnTextPrimary, f && !primary && s.btnTextFocused]} numberOfLines={1}>{label}</Text>}
    </Focusable>
  );
}

export function Chip({
  label, selected, onPress, onFocus, preferred,
}: { label: string; selected?: boolean; onPress: () => void; onFocus?: () => void; preferred?: boolean }) {
  return (
    <Focusable
      onPress={onPress}
      onFocus={onFocus}
      preferred={preferred}
      grow={1.05}
      style={[s.chip, selected && s.chipSelected]}
      focusedStyle={s.chipFocused}
    >
      <Text style={[s.chipText, selected && s.chipTextSelected]} numberOfLines={1}>{label}</Text>
    </Focusable>
  );
}

export function Scrim() {
  // A cheap left-to-right fade (no gradient library needed): ten strips that get more see-through.
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {Array.from({ length: 12 }).map((_, i) => (
        <View
          key={i}
          style={{
            position: 'absolute', top: 0, bottom: 0, left: `${(i / 12) * 78}%`, width: `${100 / 12 + 8}%`,
            backgroundColor: `rgba(13,15,18,${Math.max(0.12, 0.97 - i * 0.085).toFixed(2)})`,
          }}
        />
      ))}
    </View>
  );
}

/** Soft fade from transparent to the page colour along the bottom edge. */
export function FadeBottom({ height }: { height: number }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height }}>
      {Array.from({ length: 8 }).map((_, i) => (
        <View key={i} style={{ flex: 1, backgroundColor: `rgba(13,15,18,${((i + 1) / 8) * 0.98})` }} />
      ))}
    </View>
  );
}

export function Pill({ text, accent }: { text: string; accent?: boolean }) {
  return (
    <View style={[s.pill, accent && s.pillAccent]}>
      <Text style={[s.pillText, accent && s.pillTextAccent]}>{text}</Text>
    </View>
  );
}

export function Meta({ item }: { item: Pick<TvItem, 'kind' | 'year' | 'rating'> }) {
  return (
    <View style={s.metaRow}>
      <Pill accent text={item.kind === 'movie' ? 'MOVIE' : item.kind === 'tv' ? 'SERIES' : 'ANIME'} />
      {item.year ? <Text style={s.meta}>{item.year}</Text> : null}
      {item.rating ? <Text style={s.metaRating}>★ {item.rating.toFixed(1)}</Text> : null}
    </View>
  );
}

export function Spinner({ text }: { text?: string }) {
  return (
    <View style={s.center}>
      <Text style={s.spinText}>{text ?? 'Loading…'}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  card: { width: SIZE.poster, borderWidth: 0, backgroundColor: 'transparent', marginRight: u(14) },
  cardFocused: { borderWidth: 0 },
  posterBox: {
    width: SIZE.poster, height: SIZE.posterH, borderRadius: u(14), overflow: 'hidden',
    backgroundColor: C.bg.raised, borderWidth: u(3), borderColor: 'transparent',
  },
  posterRing: { borderColor: C.accent.primary, elevation: 14 },
  noPoster: { flex: 1, padding: u(8), justifyContent: 'center' },
  noPosterText: { color: C.text.secondary, fontSize: FONT.small, textAlign: 'center' },
  resumeBar: { position: 'absolute', left: 0, right: 0, bottom: 0, height: u(5), backgroundColor: 'rgba(0,0,0,0.6)' },
  resumeFill: { height: u(5), backgroundColor: C.accent.primary },
  cardTitle: { color: C.text.secondary, fontSize: FONT.small, marginTop: u(8), paddingHorizontal: u(2) },
  cardSub: { color: C.accent.primary, fontSize: u(12), marginTop: u(1) },

  btn: {
    minWidth: u(150), height: u(48), paddingHorizontal: u(24), borderRadius: u(24), alignItems: 'center',
    justifyContent: 'center', backgroundColor: C.bg.elevated, borderWidth: u(2), borderColor: 'transparent', marginRight: u(12),
  },
  btnSmall: { minWidth: u(110), height: u(40), borderRadius: u(20), paddingHorizontal: u(16) },
  btnPrimary: { backgroundColor: C.accent.primary },
  btnFocused: { borderColor: '#fff', backgroundColor: 'rgba(255,255,255,0.16)' },
  btnPrimaryFocused: { borderColor: '#fff', backgroundColor: C.accent.hover },
  btnText: { color: C.text.primary, fontSize: FONT.body, fontWeight: '600' },
  btnTextPrimary: { color: C.bg.base },
  btnTextFocused: { color: '#fff' },

  chip: {
    height: u(36), paddingHorizontal: u(16), borderRadius: u(18), alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.bg.raised, borderWidth: u(2), borderColor: 'transparent', marginRight: u(10),
  },
  chipSelected: { backgroundColor: 'rgba(229,184,105,0.22)' },
  chipFocused: { borderColor: C.accent.primary },
  chipText: { color: C.text.secondary, fontSize: FONT.small, fontWeight: '600' },
  chipTextSelected: { color: C.accent.primary },

  metaRow: { flexDirection: 'row', alignItems: 'center' },
  meta: { color: C.text.secondary, fontSize: FONT.body, marginLeft: u(12), fontWeight: '600' },
  metaRating: { color: C.accent.primary, fontSize: FONT.body, marginLeft: u(12), fontWeight: '700' },
  pill: { borderRadius: u(6), paddingHorizontal: u(9), paddingVertical: u(3), backgroundColor: 'rgba(255,255,255,0.12)' },
  pillAccent: { backgroundColor: 'rgba(229,184,105,0.2)' },
  pillText: { color: C.text.secondary, fontSize: u(11), fontWeight: '800', letterSpacing: 1 },
  pillTextAccent: { color: C.accent.primary },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  spinText: { color: C.text.secondary, fontSize: FONT.body },
});
