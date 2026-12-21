import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ProviderId } from '../../types/provider';
import { recordServerFailure } from './server-health';
import { sendRemoteReport } from './remote-report';

const KEY = '@laura_tv:issue_reports_v1';
const MAX_REPORTS = 40;

export type IssueReason =
  | 'wont_load'
  | 'wrong_episode'
  | 'audio_sub_sync'
  | 'buffering';

export const ISSUE_REASONS: { id: IssueReason; label: string }[] = [
  { id: 'wont_load', label: 'Stream won’t load' },
  { id: 'wrong_episode', label: 'Wrong episode / video' },
  { id: 'audio_sub_sync', label: 'Audio or subtitles issue' },
  { id: 'buffering', label: 'Constant buffering / slow' },
];

export type StreamIssueReport = {
  id: string;
  mediaType: 'movie' | 'tv' | 'mal';
  mediaId: number;
  title: string;
  season?: number;
  episode?: number;
  providerId: ProviderId;
  reason: IssueReason;
  createdAt: number;
};

let reports: StreamIssueReport[] = [];
let loaded = false;
const listeners = new Set<() => void>();

async function load() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) {
      reports = parsed as StreamIssueReport[];
      listeners.forEach((l) => l());
    }
  } catch {
    // ignore
  }
}

export async function submitStreamReport(
  entry: Omit<StreamIssueReport, 'id' | 'createdAt'>,
): Promise<void> {
  await load();
  const item: StreamIssueReport = {
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
  };
  void sendRemoteReport(entry);
  reports = [item, ...reports].slice(0, MAX_REPORTS);
  listeners.forEach((l) => l());
  if (entry.reason === 'wont_load' || entry.reason === 'buffering') {
    recordServerFailure(entry.providerId);
  }
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(reports));
  } catch {
    // ignore
  }
}

export function clearStreamReports() {
  reports = [];
  listeners.forEach((l) => l());
  void AsyncStorage.removeItem(KEY).catch(() => {});
}

export function useStreamReports(): StreamIssueReport[] {
  React.useEffect(() => {
    void load();
  }, []);
  return React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => reports,
  );
}
