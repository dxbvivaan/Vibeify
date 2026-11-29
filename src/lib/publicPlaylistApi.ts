import { apiUrl } from './apiConfig';
import { generateDeterministicPeaks } from './offlineStorage';
import type { Playlist, Track } from '../types/music';

export interface ImportedPublicPlaylistResult {
  playlist: Playlist;
  tracks: Track[];
}

const STREAM_PREFETCH_TTL_MS = 15 * 60 * 1000;
const prefetchedTrackTimestamps = new Map<string, number>();

export function cleanTrackQueryTerms(title: string, artist = ''): string {
  const cleanTitle = String(title || '')
    .replace(/\s*[\[(](?:feat\.?|ft\.?|with|from|remix|remaster|deluxe)[^\])]*[\])]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  const primaryArtist = String(artist || '')
    .split(/[,;&]/)[0]
    .trim();
  return `${cleanTitle || title} ${primaryArtist}`.trim();
}

export function buildTrackStreamQuery(
  track: Pick<Track, 'title' | 'artist' | 'audioUrl' | 'source'>
): string | null {
  if (track.audioUrl && (track.audioUrl.includes('youtube.com/watch') || track.audioUrl.includes('youtu.be/'))) {
    return track.audioUrl;
  }
  if (track.source !== 'online' && track.source !== 'spotify') {
    return null;
  }
  const cleaned = cleanTrackQueryTerms(track.title, track.artist);
  return cleaned || null;
}

export function prefetchTracksBackend(tracks: Track[], downloadedIds?: Set<string>): void {
  const now = Date.now();
  const queries: string[] = [];

  for (const track of tracks) {
    if (downloadedIds?.has(track.id)) continue;
    const q = buildTrackStreamQuery(track);
    if (!q) continue;
    const key = q.toLowerCase();
    const last = prefetchedTrackTimestamps.get(key) || 0;
    if (now - last < STREAM_PREFETCH_TTL_MS) continue;
    prefetchedTrackTimestamps.set(key, now);
    queries.push(q);
    if (queries.length >= 6) break;
  }

  if (queries.length === 0) return;

  fetch(apiUrl('/api/prefetch'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ queries }),
  }).catch(() => {});
}

export async function resolveTrackCoversBackend(
  tracks: Array<Pick<Track, 'id' | 'title' | 'artist'>>
): Promise<Record<string, string>> {
  if (tracks.length === 0) return {};
  const res = await fetch(apiUrl('/api/resolve-covers'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tracks }),
  });
  if (!res.ok) return {};
  const payload = await res.json();
  return payload?.covers || {};
}

export async function importPublicSpotifyPlaylist(
  url: string
): Promise<ImportedPublicPlaylistResult> {
  const res = await fetch(apiUrl('/api/import-public-playlist'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });

  const payload = await res.json();
  if (!res.ok) {
    throw new Error(payload?.error || `Failed to import playlist (${res.status})`);
  }

  const now = Date.now();
  const tracks: Track[] = (payload.tracks || []).map(
    (t: Omit<Track, 'addedAt' | 'waveformPeaks'>) => ({
      ...t,
      addedAt: now,
      waveformPeaks: generateDeterministicPeaks(t.id, 72),
    })
  );

  const playlist: Playlist = {
    id: payload.playlist.id,
    spotifyId: payload.playlist.spotifyId,
    name: payload.playlist.name,
    description: payload.playlist.description,
    coverUrl: payload.playlist.coverUrl,
    accentColor: payload.playlist.accentColor || '#1DB954',
    trackIds: tracks.map((t) => t.id),
    ownerId: 'public-import',
    ownerName: payload.playlist.ownerName || 'Spotify',
    isEditable: true,
    createdAt: now,
    updatedAt: now,
  };

  return { playlist, tracks };
}

export interface ArtistProfile {
  name: string;
  genre: string;
  songCount: number;
  artworkUrl: string;
}

export interface LyricLine {
  timeSec: number | null;
  text: string;
}

export interface LyricsPayload {
  synced: boolean;
  lines: LyricLine[];
}

export async function searchOnlineWithArtist(
  query: string
): Promise<{ tracks: Track[]; artistProfile: ArtistProfile | null }> {
  const clean = query.trim();
  if (!clean) return { tracks: [], artistProfile: null };

  const res = await fetch(apiUrl(`/api/search?q=${encodeURIComponent(clean)}`));
  const payload = await res.json();
  if (!res.ok) {
    throw new Error(payload?.error || `Search failed (${res.status})`);
  }

  const now = Date.now();
  const tracks = (payload.tracks || []).map(
    (t: Omit<Track, 'addedAt' | 'waveformPeaks'>) => ({
      ...t,
      addedAt: now,
      waveformPeaks: generateDeterministicPeaks(t.id, 72),
    })
  );
  return {
    tracks,
    artistProfile: payload.artistProfile || null,
  };
}

export async function searchOnlineAudioTracks(query: string): Promise<Track[]> {
  const { tracks } = await searchOnlineWithArtist(query);
  return tracks;
}

export async function fetchTrackLyrics(title: string, artist: string): Promise<LyricsPayload> {
  const res = await fetch(
    apiUrl(`/api/lyrics?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`)
  );
  const payload = await res.json();
  if (!res.ok) {
    throw new Error(payload?.error || `Lyrics lookup failed (${res.status})`);
  }
  return {
    synced: Boolean(payload.synced),
    lines: Array.isArray(payload.lines) ? payload.lines : [],
  };
}
