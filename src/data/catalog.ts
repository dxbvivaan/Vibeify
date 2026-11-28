import generatedManifest from './generatedManifest.json';
import top50HitsRaw from './top50Hits.json';
import { generateDeterministicPeaks } from '../lib/offlineStorage';
import type { Playlist, Track } from '../types/music';

interface ManifestItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  duration: number;
  audioUrl?: string;
  coverUrl: string;
  accentColor: string;
  fileSize?: number;
}

export const TOP_50_HITS_PLAYLIST_ID = 'pl-top-50-hits';

export const CATALOG_TRACKS: Track[] = (generatedManifest as ManifestItem[]).map((item, idx) => ({
  id: item.id,
  title: item.title,
  artist: item.artist,
  album: item.album,
  genre: item.genre,
  duration: item.duration,
  audioUrl: item.audioUrl,
  coverUrl: item.coverUrl,
  accentColor: item.accentColor,
  fileSize: item.fileSize,
  source: 'catalog',
  addedAt: 1700000000000 + idx * 1000,
  mimeType: 'audio/mp4',
  waveformPeaks: generateDeterministicPeaks(item.id, 72),
}));

export const TOP_50_HITS_TRACKS: Track[] = (top50HitsRaw as ManifestItem[]).map((item, idx) => ({
  id: item.id,
  title: item.title,
  artist: item.artist,
  album: item.album,
  genre: item.genre,
  duration: item.duration,
  audioUrl: item.audioUrl,
  coverUrl: item.coverUrl,
  accentColor: item.accentColor || '#1DB954',
  source: 'online',
  addedAt: 1700000500000 + idx * 1000,
  waveformPeaks: generateDeterministicPeaks(item.id, 72),
}));

export function createTop50HitsPlaylist(ownerId: string, ownerName: string): Playlist {
  const now = Date.now();
  return {
    id: TOP_50_HITS_PLAYLIST_ID,
    spotifyId: '37i9dQZF1DXcBWIGoYBM5M',
    name: 'Top 50 Hit Songs',
    description:
      "Today's 50 biggest chart hits worldwide — stream ad-free or download for offline playback.",
    coverUrl: '/covers/pl-top-50-hits.svg',
    accentColor: '#1DB954',
    trackIds: TOP_50_HITS_TRACKS.map((t) => t.id),
    ownerId,
    ownerName,
    isEditable: true,
    createdAt: now,
    updatedAt: now,
  };
}

export function createDefaultPlaylists(ownerId: string, ownerName: string): Playlist[] {
  return [createTop50HitsPlaylist(ownerId, ownerName)];
}

export interface BrowseGenreCard {
  id: string;
  title: string;
  color: string;
  coverUrl: string;
  query: string;
}

export const BROWSE_GENRES: BrowseGenreCard[] = [
  { id: 'lofi', title: 'Lo-Fi Beats', color: '#4c1d95', coverUrl: '/covers/midnight-rain-lofi.svg', query: 'Lo-Fi' },
  { id: 'synthwave', title: 'Synthwave', color: '#9d174d', coverUrl: '/covers/neon-horizon-synthwave.svg', query: 'Synthwave' },
  { id: 'ambient', title: 'Deep Focus', color: '#0f766e', coverUrl: '/covers/orbital-drift-ambient.svg', query: 'Ambient' },
  { id: 'electronic', title: 'Electronic', color: '#1d4ed8', coverUrl: '/covers/tokyo-night-drive.svg', query: 'Electronic' },
  { id: 'jazz', title: 'Jazz & Soul', color: '#92400e', coverUrl: '/covers/velvet-espresso-jazz.svg', query: 'Jazz' },
  { id: 'acoustic', title: 'Acoustic', color: '#b45309', coverUrl: '/covers/amber-coffeehouse.svg', query: 'Acoustic' },
  { id: 'house', title: 'Deep House', color: '#c2410c', coverUrl: '/covers/solar-flare-house.svg', query: 'House' },
  { id: 'classical', title: 'Piano & Solo', color: '#334155', coverUrl: '/covers/rainy-window-piano.svg', query: 'Piano' },
];
