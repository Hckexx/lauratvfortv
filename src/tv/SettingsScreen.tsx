import React from 'react';
import { ScrollView, StyleSheet, Text, TVFocusGuideView, View } from 'react-native';
import { Button, Chip } from './components';
import { C, FONT, SIZE, u } from './ui';
import { useTvCursor } from './focus';
import { hasNativeKeys, setKeyDiagnostics, subscribeRawKeys } from './keys';
import { hasNativeTap } from './native-input';
import { installedVersion, fetchLatestTvRelease, type TvRelease } from './update';
import { setAdblockEnabled, useAdblockEnabled } from '../features/player/adblock-pref';
import { setAnimeAudio, useAnimeAudio } from '../features/player/audio-pref';
import { CONTINUE_WATCHING_KEY } from '../features/progress/storage';
import AsyncStorage from '@react-native-async-storage/async-storage';

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <View style={s.row}>
      <View style={{ flex: 1 }}>
        <Text style={s.label}>{label}</Text>
        {hint ? <Text style={s.hint}>{hint}</Text> : null}
      </View>
      <View style={s.controls}>{children}</View>
    </View>
  );
}

export function SettingsScreen({ active }: { active: boolean }) {
  const ads = useAdblockEnabled();
  const audio = useAnimeAudio();
  const [confirm, setConfirm] = React.useState<'continue' | 'list' | null>(null);
  const [done, setDone] = React.useState<string>('');
  const [update, setUpdate] = React.useState<TvRelease | null | 'none' | 'checking'>(null);
  const cursor = useTvCursor();
  const [testing, setTesting] = React.useState(false);
  const [lastKey, setLastKey] = React.useState('');
  React.useEffect(() => {
    if (!testing) return;
    setKeyDiagnostics(true);
    const off = subscribeRawKeys((k) => setLastKey(`${k.name}  (${k.code})`));
    return () => { off(); setKeyDiagnostics(false); };
  }, [testing]);
  const v = installedVersion();

  const clear = async (what: 'continue' | 'list') => {
    if (confirm !== what) { setConfirm(what); return; }
    await AsyncStorage.removeItem(what === 'continue' ? CONTINUE_WATCHING_KEY : '@laura_tv_watchlist');
    setConfirm(null);
    setDone(what === 'continue' ? 'Continue watching cleared.' : 'My list cleared.');
  };

  const check = async () => {
    setUpdate('checking');
    const r = await fetchLatestTvRelease();
    setUpdate(r && r.versionCode > v.code ? r : 'none');
  };

  return (
    <TVFocusGuideView autoFocus style={s.screen}>
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <Text style={s.h1}>Settings</Text>

        <Row label="Block ads in the player" hint="Hides pop-ups and stops redirects inside the video page. Turn off if a server stops loading.">
          <Chip label="On" selected={ads} preferred={active} onPress={() => void setAdblockEnabled(true)} />
          <Chip label="Off" selected={!ads} onPress={() => void setAdblockEnabled(false)} />
        </Row>

        <Row label="Anime audio" hint="Used by servers that offer both. Subtitles or English dub.">
          <Chip label="Sub" selected={audio === 'sub'} onPress={() => setAnimeAudio('sub')} />
          <Chip label="Dub" selected={audio === 'dub'} onPress={() => setAnimeAudio('dub')} />
        </Row>

        <Row label="Cursor" hint="A pointer you move with the arrows; OK taps. Handy inside players. You can also press the ≡ Menu key anywhere.">
          <Button small label="Turn on cursor" onPress={() => cursor.setEnabled(true)} />
        </Row>

        <Row
          label="Remote test"
          hint={`Native key hook: ${hasNativeKeys() ? 'on' : 'missing'}  ·  Native tap: ${hasNativeTap() ? 'on' : 'missing'}${testing ? `\nLast key: ${lastKey || 'press any button on the remote'}` : ''}`}
        >
          <Button small label={testing ? 'Stop test' : 'Start test'} onPress={() => setTesting((v) => !v)} />
        </Row>

        <Row label="Continue watching" hint="Removes your saved positions on this TV.">
          <Button small label={confirm === 'continue' ? 'Press again to confirm' : 'Clear'} onPress={() => void clear('continue')} />
        </Row>
        <Row label="My list" hint="Removes every title you saved on this TV.">
          <Button small label={confirm === 'list' ? 'Press again to confirm' : 'Clear'} onPress={() => void clear('list')} />
        </Row>
        {done ? <Text style={s.done}>{done}</Text> : null}

        <Row
          label={`LauraTV for TV  ${v.name}  (build ${v.code})`}
          hint={
            update === 'checking' ? 'Checking…'
            : update === 'none' ? 'You are on the latest version.'
            : typeof update === 'object' && update !== null ? `Version ${update.versionName} is available.${update.link ? `  ${update.link}` : ''}`
            : 'Tip: in the player press Up for servers and tools, Back to leave.'
          }
        >
          <Button small label="Check for updates" onPress={() => void check()} />
        </Row>
      </ScrollView>
    </TVFocusGuideView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg.base },
  content: { paddingHorizontal: SIZE.pad, paddingTop: u(34), paddingBottom: u(60), maxWidth: u(900) },
  h1: { color: C.text.primary, fontSize: FONT.hero, fontWeight: '800', marginBottom: u(18) },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: u(16), borderBottomWidth: 1, borderBottomColor: C.border.subtle },
  label: { color: C.text.primary, fontSize: FONT.h2, fontWeight: '600' },
  hint: { color: C.text.faint, fontSize: FONT.small, marginTop: u(4), maxWidth: u(520) },
  controls: { flexDirection: 'row', alignItems: 'center' },
  done: { color: C.status.success, fontSize: FONT.body, marginTop: u(10) },
});
