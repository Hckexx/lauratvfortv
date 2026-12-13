import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ProviderId } from '../../types/provider';

const KEY = '@laura_tv_last_server_v1';
const MAX_ENTRIES = 200;

type Memory = Record<string, { providerId: ProviderId; at: number }>;

const keyOf = (mediaType: string, mediaId: number) => `${mediaType}:${mediaId}`;

const read = async (): Promise<Memory> => {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Memory) : {};
  } catch {
    return {};
  }
};

/** The server the viewer last used for this title, if any. */
export async function getRememberedServer(mediaType: string, mediaId: number): Promise<ProviderId | null> {
  const memory = await read();
  return memory[keyOf(mediaType, mediaId)]?.providerId ?? null;
}

export async function rememberServer(mediaType: string, mediaId: number, providerId: ProviderId) {
  try {
    const memory = await read();
    memory[keyOf(mediaType, mediaId)] = { providerId, at: Date.now() };
    const entries = Object.entries(memory).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_ENTRIES);
    await AsyncStorage.setItem(KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Remembering the server is a convenience; never block playback on it.
  }
}
