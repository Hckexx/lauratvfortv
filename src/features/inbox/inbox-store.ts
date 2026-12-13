import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { fetchActiveAnnouncements } from '../announcement/announcement-service';
import type { AppAnnouncement } from '../announcement/types';

const KEY = '@laura_tv:inbox_read';
const MAX_IDS = 200;

type State = { loaded: boolean; ids: ReadonlySet<string> };
let state: State = { loaded: false, ids: new Set() };
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

const emit = (next: State) => {
  state = next;
  listeners.forEach((l) => l());
};

function load(): Promise<void> {
  if (state.loaded) return Promise.resolve();
  if (!loading) {
    loading = (async () => {
      let ids = new Set<string>();
      try {
        const parsed = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]');
        if (Array.isArray(parsed)) {
          ids = new Set(parsed.filter((v): v is string => typeof v === 'string'));
        }
      } catch {
        // ignore unreadable storage
      }
      emit({ loaded: true, ids });
    })();
  }
  return loading;
}

export async function markInboxRead(announcementIds: string[]): Promise<void> {
  await load();
  const next = new Set(state.ids);
  let changed = false;
  for (const id of announcementIds) {
    if (!next.has(id)) {
      next.add(id);
      changed = true;
    }
  }
  if (!changed) return;
  const trimmed = Array.from(next).slice(-MAX_IDS);
  emit({ loaded: true, ids: new Set(trimmed) });
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(trimmed));
  } catch {
    // ignore
  }
}

export function useInbox() {
  React.useEffect(() => {
    void load();
  }, []);

  const readState = React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => state,
  );

  const query = useQuery({
    queryKey: ['inbox-announcements'],
    staleTime: 1000 * 60 * 10,
    queryFn: async (): Promise<AppAnnouncement[]> => {
      return fetchActiveAnnouncements().catch(() => []);
    },
  });

  const items = query.data ?? [];
  const unreadCount = readState.loaded
    ? items.filter((a) => !readState.ids.has(a.id)).length
    : 0;

  return {
    items,
    unreadCount,
    readIds: readState.ids,
    isLoading: query.isLoading,
    refetch: query.refetch,
  };
}
