import AsyncStorage from '@react-native-async-storage/async-storage';
import type { WatchlistItem } from '../../types/watchlist';

import { syncHooks } from '../../features/sync/sync-hooks';
import { DEFAULT_PROFILE_ID, getActiveProfileId, scopedStorageKey } from '../../features/profile/profiles';

export const WATCHLIST_KEY = '@laura_tv_watchlist';
export const watchlistKey = () => scopedStorageKey(WATCHLIST_KEY);

export async function getWatchlist(): Promise<WatchlistItem[]> {
  try {
    const data = await AsyncStorage.getItem(watchlistKey());
    return data ? JSON.parse(data) : [];
  } catch (error) {
    console.warn('Failed to read watchlist from storage:', error);
    return [];
  }
}

export async function addToWatchlist(item: WatchlistItem): Promise<WatchlistItem[]> {
  try {
    const current = await getWatchlist();
    const exists = current.some((i) => i.id === item.id && i.mediaType === item.mediaType);

    if (!exists) {
      const updated = [item, ...current];
      await AsyncStorage.setItem(watchlistKey(), JSON.stringify(updated));
      if (getActiveProfileId() === DEFAULT_PROFILE_ID) syncHooks.changed();
      return updated;
    }
    return current;
  } catch (error) {
    console.warn('Failed to add item to watchlist:', error);
    return [];
  }
}

export async function removeFromWatchlist(
  id: number,
  mediaType: 'movie' | 'tv' | 'mal',
): Promise<WatchlistItem[]> {
  try {
    const current = await getWatchlist();
    const updated = current.filter((i) => !(i.id === id && i.mediaType === mediaType));
    await AsyncStorage.setItem(watchlistKey(), JSON.stringify(updated));
    if (getActiveProfileId() === DEFAULT_PROFILE_ID) syncHooks.deleted('list', `${mediaType}:${id}`);
    return updated;
  } catch (error) {
    console.warn('Failed to remove item from watchlist:', error);
    return [];
  }
}

export async function isInWatchlist(
  id: number,
  mediaType: 'movie' | 'tv' | 'mal',
): Promise<boolean> {
  const current = await getWatchlist();
  return current.some((i) => i.id === id && i.mediaType === mediaType);
}

export async function toggleWatchlist(
  item: WatchlistItem,
): Promise<{ added: boolean; list: WatchlistItem[] }> {
  const isAdded = await isInWatchlist(item.id, item.mediaType);

  if (isAdded) {
    const list = await removeFromWatchlist(item.id, item.mediaType);
    return { added: false, list };
  } else {
    const list = await addToWatchlist(item);
    return { added: true, list };
  }
}
