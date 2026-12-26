import type { ProviderId } from '../../types/provider';

export type ContinueWatchingRecord = {
  mediaId: number;
  mediaType: 'movie' | 'tv' | 'mal';
  title: string;
  posterPath: string | null;
  backdropPath?: string | null;
  season?: number;
  episode?: number;
  episodeName?: string;
  providerId: ProviderId;
  positionSeconds?: number;
  durationSeconds?: number;
  updatedAt: number;
};

export type PlaybackProgressUpdate = {
  kind: 'play' | 'pause' | 'progress' | 'ended' | 'ready';
  positionSeconds?: number;
  durationSeconds?: number;
};
