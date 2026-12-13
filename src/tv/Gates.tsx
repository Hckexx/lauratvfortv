import React from 'react';
import { Button } from './components';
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
    <div
      data-focus-trap="true"
      className="fixed inset-0 z-50 bg-[#08090d]/88 flex items-center justify-center p-8"
    >
      <div className="w-full max-w-[500px] bg-[var(--lt-bg-surface)] rounded-lg p-6 ring-1 ring-white/12 shadow-2xl">
        <h2 className="font-display text-white text-[19px] font-bold mb-2">{title}</h2>
        <p className="text-[#9ca3af] text-[13px] leading-relaxed whitespace-pre-line">{body}</p>
        <div className="flex flex-wrap items-center mt-5">{children}</div>
      </div>
    </div>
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
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - last.current > RECHECK_MS) {
        void check();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [check]);

  if (block.kind === 'maintenance') {
    return (
      <Message title={block.a.title} body={block.a.message}>
        <Button small primary preferred label={busy ? 'Checking…' : 'Try again'} onPress={() => void check()} />
      </Message>
    );
  }
  if (block.kind === 'update') {
    const { r } = block;
    return (
      <Message
        title={`Update required · ${r.versionName}`}
        body={`${r.notes ?? 'A new version of LauraTV is available.'}\n\n${
          r.link ? `Download: ${r.link}` : 'Please install the latest version.'
        }`}
      >
        {r.link ? (
          <a
            href={r.link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center min-w-[124px] h-9 px-4 rounded-md bg-[var(--lt-accent)] text-[#08090d] text-[12.5px] font-semibold mr-2.5 mb-1.5"
          >
            Open download link
          </a>
        ) : null}
        <Button small preferred={!r.link} label="Check again" onPress={() => void check()} />
      </Message>
    );
  }
  return (
    <div className="relative flex-1 h-full w-full">
      {children}
      {block.kind === 'notice' ? (
        <Message title={block.a.title} body={block.a.message}>
          <Button
            small
            primary
            preferred
            label="OK"
            onPress={() => {
              void markAnnouncementDismissed(block.a.id);
              setBlock({ kind: 'none' });
            }}
          />
        </Message>
      ) : null}
    </div>
  );
}
