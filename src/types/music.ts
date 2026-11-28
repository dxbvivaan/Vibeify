export type TrackSource = 'catalog' | 'local' | 'stream' | 'spotify' | 'online';

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  duration: number;
  audioUrl?: string;
  coverUrl?: string;
  accentColor: string;
  fileSize?: number;
  source: TrackSource;
  addedAt: number;
  mimeType?: string;
  waveformPeaks?: number[];
}

export interface Playlist {
  id: string;
  spotifyId?: string;
  name: string;
  description: string;
  coverUrl?: string;
  accentColor: string;
  trackIds: string[];
  ownerId: string;
  ownerName: string;
  isSystem?: boolean;
  isEditable: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL: string | null;
}

export type RepeatMode = 'off' | 'all' | 'one';

export type ActiveView =
  | { type: 'home' }
  | { type: 'search' }
  | { type: 'liked' }
  | { type: 'downloaded' }
  | { type: 'library-manager' }
  | { type: 'playlist'; playlistId: string };

export interface OfflineAudioRecord {
  id: string;
  blob: Blob;
  mimeType: string;
  size: number;
  downloadedAt: number;
  sourceType: TrackSource;
  waveformPeaks: number[];
}

export interface StoredUserLibraryState {
  uid: string;
  playlists: Playlist[];
  likedSongIds: string[];
  recentlyPlayedIds: string[];
  syncedTracks?: Track[];
  updatedAt: number;
}

export interface OfflineStorageStats {
  downloadedCount: number;
  localTrackCount: number;
  totalBytes: number;
  cacheBytes: number;
}
