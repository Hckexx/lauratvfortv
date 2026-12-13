import React from 'react';
import { AppState, Linking, StyleSheet, Text, View } from 'react-native';
import { Button } from './components';
import { C, FONT, SIZE, u } from './ui';
import { fetchActiveAnnouncements } from '../features/announcement/announcement-service';
import { getDismissedAnnouncementIds, markAnnouncementDismissed } from '../features/announcement/announcement-storage';
import type { AppAnnouncement } from '../features/announcement/types';
import { fetchLatestTvRelease, installedVersion, type TvRelease } from './update';

const RECHECK_MS = 30 * 60 * 1000;

type Block =
  | { kind: 'none' }
  | { kind: 'maintenance'; a: AppAnnouncement }
  | { kind: 'update'; r: TvRelease }
  | { kind: 'notice'; a: AppAnnouncement };

function Message({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  return (
    <View style={s.full}>
      <View style={s.box}>
        <Text style={s.title}>{title}</Text>
        <Text style={s.body}>{body}</Text>
        <View style={s.buttons}>{children}</View>
      </View>
    </View>
  );
}

/** Maintenance mode, mandatory updates and one-time announcements, all driven from LauraAdmin. Always fails open. */
export function Gates({ children }: { children: React.ReactNode }) {
  const [block, setBlock] = React.useState<Block>({ kind: 'none' });
  const [busy, setBusy] = React.useState(false);
  const last = React.useRef(0);

  const check = React.useCallback(async () => {
    last.current = Date.now();
    setBusy(true);
    try {
      const [anns, release] = await Promise.all([
        fetchActiveAnnouncements().catch(() => [] as AppAnnouncement[]),
        fetchLatestTvRelease(),
      ]);
      const maintenance = anns.find((a) => a.maintenanceMode);
      if (maintenance) return setBlock({ kind: 'maintenance', a: maintenance });
      if (release && release.mandatory && release.versionCode > installedVersion().code) {
        return setBlock({ kind: 'update', r: release });
      }
      const dismissed = await getDismissedAnnouncementIds();
      const unseen = anns.find((a) => !dismissed.has(a.id));
      setBlock(unseen ? { kind: 'notice', a: unseen } : { kind: 'none' });
    } finally {
      setBusy(false);
    }
  }, []);

  React.useEffect(() => {
    void check();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active' && Date.now() - last.current > RECHECK_MS) void check();
    });
    return () => sub.remove();
  }, [check]);

  if (block.kind === 'maintenance') {
    return (
      <Message title={block.a.title} body={block.a.message}>
        <Button primary preferred label={busy ? 'Checking…' : 'Try again'} onPress={() => void check()} />
      </Message>
    );
  }
  if (block.kind === 'update') {
    const { r } = block;
    return (
      <Message
        title={`Update required · ${r.versionName}`}
        body={`${r.notes ?? 'A new version of LauraTV is available.'}\n\n${r.link ? `Download: ${r.link}` : 'Please install the latest version.'}`}
      >
        {r.link ? <Button primary preferred label="Open download link" onPress={() => void Linking.openURL(r.link!).catch(() => {})} /> : null}
        <Button preferred={!r.link} label="Check again" onPress={() => void check()} />
      </Message>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      {children}
      {block.kind === 'notice' ? (
        <View style={[StyleSheet.absoluteFill, { zIndex: 100 }]}>
          <Message title={block.a.title} body={block.a.message}>
            <Button
              primary
              preferred
              label="OK"
              onPress={() => {
                void markAnnouncementDismissed(block.a.id);
                setBlock({ kind: 'none' });
              }}
            />
          </Message>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  full: { ...StyleSheet.absoluteFill, backgroundColor: C.scrim, alignItems: 'center', justifyContent: 'center', padding: SIZE.pad },
  box: { width: '62%', backgroundColor: C.bg.surface, borderRadius: u(14), padding: u(34), borderWidth: 1, borderColor: C.border.medium },
  title: { color: C.text.primary, fontSize: FONT.h1, fontWeight: '800', marginBottom: u(12) },
  body: { color: C.text.secondary, fontSize: FONT.body, lineHeight: u(24) },
  buttons: { flexDirection: 'row', marginTop: u(26) },
});
