import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { apiUrl } from '../lib/apiConfig';
import {
  CATALOG_TRACKS,
  TOP_50_HITS_PLAYLIST_ID,
  TOP_50_HITS_TRACKS,
  createDefaultPlaylists,
  createTop50HitsPlaylist,
} from '../data/catalog';
import {
  clearCatalogDownloads,
  deleteUserTrack,
  downloadTrackToOffline,
  downloadTrackViaBackend,
  generateDeterministicPeaks,
  getAllOfflineAudioRecords,
  getAllUserTracks,
  getOfflineStorageStats,
  getUserLibraryState,
  importLocalAudioFile,
  removeOfflineAudio,
  saveUserLibraryState,
  saveUserTrack,
} from '../lib/offlineStorage';
import {
  importPublicSpotifyPlaylist,
  prefetchTracksBackend,
  resolveTrackCoversBackend,
  searchOnlineAudioTracks,
} from '../lib/publicPlaylistApi';
import type { OfflineStorageStats, Playlist, Track } from '../types/music';
import { useAuth } from './AuthContext';
import type { ToastItem } from '../components/Toast';

export interface BackendHealth {
  reachable: boolean;
  ytdlpOk: boolean;
  ytdlpVersion: string | null;
}

interface LibraryContextValue {
  catalogTracks: Track[];
  userTracks: Track[];
  syncedTracks: Track[];
  allTracks: Track[];
  tracksById: Map<string, Track>;
  playlists: Playlist[];
  likedSongIds: string[];
  recentlyPlayedIds: string[];
  downloadedIds: Set<string>;
  downloadProgress: Record<string, number>;
  backendHealth: BackendHealth;
  waveformMap: Record<string, number[]>;
  storageStats: OfflineStorageStats;
  isOnline: boolean;
  toasts: ToastItem[];
  pushToast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
  isTrackLiked: (trackId: string) => boolean;
  isTrackDownloaded: (trackId: string) => boolean;
  toggleLikeTrack: (trackId: string) => void;
  createPlaylist: (name?: string, description?: string, initialTrackIds?: string[]) => Playlist;
  updatePlaylist: (
    playlistId: string,
    patch: Partial<Pick<Playlist, 'name' | 'description' | 'coverUrl' | 'accentColor'>>
  ) => void;
  deletePlaylist: (playlistId: string) => void;
  addTrackToPlaylist: (playlistId: string, trackId: string, trackObject?: Track) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  importPublicPlaylist: (url: string) => Promise<Playlist | null>;
  searchOnline: (query: string) => Promise<Track[]>;
  registerTracks: (tracks: Track[]) => void;
  prefetchTracks: (tracks: Track[]) => void;
  downloadTrack: (track: Track) => Promise<void>;
  downloadPlaylist: (trackIds: string[], label?: string) => Promise<void>;
  removeDownload: (trackId: string) => Promise<void>;
  importLocalFiles: (files: FileList | File[]) => Promise<Track[]>;
  addCustomStreamTrack: (input: {
    title: string;
    artist: string;
    album?: string;
    genre?: string;
    audioUrl: string;
  }) => Promise<Track>;
  deleteLocalTrack: (trackId: string) => Promise<void>;
  clearAllCatalogOffline: () => Promise<void>;
  recordPlay: (trackId: string) => void;
  refreshOfflineState: () => Promise<void>;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

const DEFAULT_LIKED_IDS = ['midnight-rain-lofi', 'neon-horizon-synthwave', 'orbital-drift-ambient'];

function mergeTracks(existing: Track[], incoming: Track[]): Track[] {
  const map = new Map<string, Track>();
  for (const t of existing) map.set(t.id, t);
  for (const t of incoming) {
    const prev = map.get(t.id);
    map.set(t.id, prev ? { ...prev, ...t, waveformPeaks: prev.waveformPeaks || t.waveformPeaks } : t);
  }
  return Array.from(map.values());
}

export const LibraryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { activeUid, user } = useAuth();
  const ownerName = user.displayName;

  const [userTracks, setUserTracks] = useState<Track[]>([]);
  const [syncedTracks, setSyncedTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>(() =>
    createDefaultPlaylists('guest', 'You')
  );
  const [likedSongIds, setLikedSongIds] = useState<string[]>(DEFAULT_LIKED_IDS);
  const [recentlyPlayedIds, setRecentlyPlayedIds] = useState<string[]>([
    'midnight-rain-lofi',
    'neon-horizon-synthwave',
    'amber-coffeehouse',
  ]);
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(new Set());
  const [downloadProgress, setDownloadProgress] = useState<Record<string, number>>({});
  const [backendHealth, setBackendHealth] = useState<BackendHealth>({
    reachable: false,
    ytdlpOk: false,
    ytdlpVersion: null,
  });
  const [waveformMap, setWaveformMap] = useState<Record<string, number[]>>({});
  const [storageStats, setStorageStats] = useState<OfflineStorageStats>({
    downloadedCount: 0,
    localTrackCount: 0,
    totalBytes: 0,
    cacheBytes: 0,
  });
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const hydratedUidRef = useRef<string | null>(null);
  const repairedCoverIdsRef = useRef<Set<string>>(new Set());

  const pushToast = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshOfflineState = useCallback(async () => {
    const [records, imported, stats] = await Promise.all([
      getAllOfflineAudioRecords(),
      getAllUserTracks(),
      getOfflineStorageStats(),
    ]);
    const idSet = new Set<string>();
    const peaks: Record<string, number[]> = {};
    for (const r of records) {
      idSet.add(r.id);
      if (r.waveformPeaks?.length) {
        peaks[r.id] = r.waveformPeaks;
      }
    }
    for (const t of imported) {
      if (t.waveformPeaks?.length && !peaks[t.id]) {
        peaks[t.id] = t.waveformPeaks;
      }
    }
    setUserTracks(imported.sort((a, b) => b.addedAt - a.addedAt));
    setDownloadedIds(idSet);
    setWaveformMap((prev) => ({ ...prev, ...peaks }));
    setStorageStats(stats);
  }, []);

  // Check local Node + yt-dlp backend availability
  useEffect(() => {
    fetch(apiUrl('/api/health'))
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.ok) {
          setBackendHealth({
            reachable: true,
            ytdlpOk: Boolean(data.ytdlpOk),
            ytdlpVersion: data.ytdlpVersion || null,
          });
        }
      })
      .catch(() => {
        setBackendHealth({ reachable: false, ytdlpOk: false, ytdlpVersion: null });
      });
  }, []);

  // Track browser online / offline events
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      pushToast('Back online', 'info');
    };
    const handleOffline = () => {
      setIsOnline(false);
      pushToast('Offline mode — downloaded & local tracks ready', 'info');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [pushToast]);

  // Initial load of offline audio blobs & imported files
  useEffect(() => {
    let mounted = true;
    Promise.all([
      getAllOfflineAudioRecords(),
      getAllUserTracks(),
      getOfflineStorageStats(),
    ])
      .then(([records, imported, stats]) => {
        if (!mounted) return;
        const idSet = new Set<string>();
        const peaks: Record<string, number[]> = {};
        for (const r of records) {
          idSet.add(r.id);
          if (r.waveformPeaks?.length) peaks[r.id] = r.waveformPeaks;
        }
        for (const t of imported) {
          if (t.waveformPeaks?.length && !peaks[t.id]) peaks[t.id] = t.waveformPeaks;
        }
        setUserTracks(imported.sort((a, b) => b.addedAt - a.addedAt));
        setDownloadedIds(idSet);
        setWaveformMap((prev) => ({ ...prev, ...peaks }));
        setStorageStats(stats);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Hydrate playlists, likes, and imported tracks from IndexedDB
  useEffect(() => {
    let active = true;
    hydratedUidRef.current = null;

    getUserLibraryState(activeUid)
      .then((localState) => {
        if (!active) return;
        const seedKey = `sp_seeded_top50_v1_${activeUid}`;
        const demoCleanKey = `sp_cleaned_demo_pls_v1_${activeUid}`;
        const DEMO_PLAYLIST_IDS = new Set([
          'pl-daily-mix',
          'pl-night-drive',
          'pl-deep-focus',
          'pl-lofi-study',
        ]);
        let nextPlaylists =
          localState?.playlists ?? createDefaultPlaylists(activeUid, ownerName);

        if (localState?.playlists && !localStorage.getItem(demoCleanKey)) {
          nextPlaylists = nextPlaylists.filter((p) => !DEMO_PLAYLIST_IDS.has(p.id));
        }

        if (
          localState?.playlists &&
          !nextPlaylists.some((p) => p.id === TOP_50_HITS_PLAYLIST_ID) &&
          !localStorage.getItem(seedKey)
        ) {
          nextPlaylists = [createTop50HitsPlaylist(activeUid, ownerName), ...nextPlaylists];
        }
        try {
          localStorage.setItem(seedKey, '1');
          localStorage.setItem(demoCleanKey, '1');
        } catch {
          // ignore storage quota
        }

        const nextLiked = localState?.likedSongIds ?? DEFAULT_LIKED_IDS;
        const nextRecent = localState?.recentlyPlayedIds ?? ['midnight-rain-lofi'];
        const nextSynced = localState?.syncedTracks ?? [];

        setPlaylists(nextPlaylists);
        setLikedSongIds(nextLiked);
        setRecentlyPlayedIds(nextRecent);
        setSyncedTracks(nextSynced);
        hydratedUidRef.current = activeUid;
      })
      .catch(() => {
        hydratedUidRef.current = activeUid;
      });

    return () => {
      active = false;
    };
  }, [activeUid, ownerName]);

  // Persist changes locally in IndexedDB
  useEffect(() => {
    if (hydratedUidRef.current !== activeUid) return;
    saveUserLibraryState({
      uid: activeUid,
      playlists,
      likedSongIds,
      recentlyPlayedIds,
      syncedTracks,
      updatedAt: Date.now(),
    }).catch(() => {});
  }, [activeUid, playlists, likedSongIds, recentlyPlayedIds, syncedTracks]);

  const registerTracks = useCallback((tracks: Track[]) => {
    if (tracks.length === 0) return;
    setSyncedTracks((prev) => mergeTracks(prev, tracks));
  }, []);

  const prefetchTracks = useCallback(
    (tracks: Track[]) => {
      if (!backendHealth.reachable || !isOnline || tracks.length === 0) return;
      prefetchTracksBackend(tracks, downloadedIds);
    },
    [backendHealth.reachable, downloadedIds, isOnline]
  );

  // Auto-upgrade any previously saved online/imported tracks that still carry playlist-level or placeholder covers
  useEffect(() => {
    if (!backendHealth.reachable || !isOnline || syncedTracks.length === 0) return;
    const playlistCovers = new Set(
      playlists.map((p) => p.coverUrl).filter((u): u is string => Boolean(u))
    );
    const needsRepair = syncedTracks.filter((t) => {
      if (repairedCoverIdsRef.current.has(t.id)) return false;
      if (t.source !== 'online' && t.source !== 'spotify') return false;
      return (
        !t.coverUrl ||
        t.coverUrl.startsWith('/covers/') ||
        playlistCovers.has(t.coverUrl) ||
        t.coverUrl.includes('ab67706f') ||
        t.coverUrl.includes('=w120-h120')
      );
    });

    if (needsRepair.length === 0) return;
    const batch = needsRepair.slice(0, 45);
    for (const t of batch) repairedCoverIdsRef.current.add(t.id);

    resolveTrackCoversBackend(
      batch.map((t) => ({ id: t.id, title: t.title, artist: t.artist }))
    )
      .then((covers) => {
        const entries = Object.entries(covers);
        if (entries.length === 0) return;
        setSyncedTracks((prev) =>
          prev.map((t) => (covers[t.id] ? { ...t, coverUrl: covers[t.id] } : t))
        );
      })
      .catch(() => {});
  }, [backendHealth.reachable, isOnline, playlists, syncedTracks]);

  const importPublicPlaylist = useCallback(
    async (url: string): Promise<Playlist | null> => {
      try {
        const { playlist, tracks } = await importPublicSpotifyPlaylist(url);
        setSyncedTracks((prev) => mergeTracks(prev, tracks));
        setPlaylists((prev) => {
          const filtered = prev.filter((p) => p.id !== playlist.id);
          return [playlist, ...filtered];
        });
        pushToast(`Imported "${playlist.name}" (${tracks.length} tracks)`, 'success');
        return playlist;
      } catch (err) {
        const raw = err instanceof Error ? err.message : 'Could not import public playlist';
        const msg = raw.includes('Failed to fetch')
          ? 'Local backend not reachable — run "npm run dev" first.'
          : raw;
        pushToast(msg, 'error');
        return null;
      }
    },
    [pushToast]
  );

  const searchOnline = useCallback(
    async (query: string): Promise<Track[]> => {
      const results = await searchOnlineAudioTracks(query);
      if (results.length > 0) {
        setSyncedTracks((prev) => mergeTracks(prev, results));
      }
      return results;
    },
    []
  );

  const allTracks = useMemo(() => {
    return mergeTracks([...userTracks, ...CATALOG_TRACKS, ...TOP_50_HITS_TRACKS], syncedTracks);
  }, [userTracks, syncedTracks]);

  const tracksById = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of allTracks) {
      map.set(t.id, t);
    }
    return map;
  }, [allTracks]);

  const isTrackLiked = useCallback(
    (trackId: string) => likedSongIds.includes(trackId),
    [likedSongIds]
  );

  const isTrackDownloaded = useCallback(
    (trackId: string) => downloadedIds.has(trackId),
    [downloadedIds]
  );

  const toggleLikeTrack = useCallback(
    (trackId: string) => {
      setLikedSongIds((prev) => {
        const exists = prev.includes(trackId);
        const next = exists ? prev.filter((id) => id !== trackId) : [trackId, ...prev];
        pushToast(exists ? 'Removed from Liked Songs' : 'Added to Liked Songs', 'success');
        return next;
      });
    },
    [pushToast]
  );

  const createPlaylist = useCallback(
    (name?: string, description?: string, initialTrackIds: string[] = []): Playlist => {
      const now = Date.now();
      const newPlaylist: Playlist = {
        id: `pl-${now}-${Math.random().toString(36).slice(2, 6)}`,
        name: name?.trim() || `My Playlist #${playlists.length + 1}`,
        description: description?.trim() || 'Custom offline-capable playlist.',
        accentColor: '#1DB954',
        trackIds: initialTrackIds,
        ownerId: activeUid,
        ownerName,
        isEditable: true,
        createdAt: now,
        updatedAt: now,
      };
      setPlaylists((prev) => [newPlaylist, ...prev]);
      pushToast(`Created "${newPlaylist.name}"`, 'success');
      return newPlaylist;
    },
    [activeUid, ownerName, playlists.length, pushToast]
  );

  const updatePlaylist = useCallback(
    (
      playlistId: string,
      patch: Partial<Pick<Playlist, 'name' | 'description' | 'coverUrl' | 'accentColor'>>
    ) => {
      setPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId ? { ...pl, ...patch, updatedAt: Date.now() } : pl
        )
      );
      pushToast('Playlist details updated', 'success');
    },
    [pushToast]
  );

  const deletePlaylist = useCallback(
    (playlistId: string) => {
      setPlaylists((prev) => prev.filter((pl) => pl.id !== playlistId));
      pushToast('Playlist removed from Your Library', 'info');
    },
    [pushToast]
  );

  const addTrackToPlaylist = useCallback(
    (playlistId: string, trackId: string, trackObject?: Track) => {
      if (trackObject) {
        setSyncedTracks((prev) => mergeTracks(prev, [trackObject]));
      }
      let targetName = 'playlist';
      let alreadyIn = false;
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          targetName = pl.name;
          if (pl.trackIds.includes(trackId)) {
            alreadyIn = true;
            return pl;
          }
          return {
            ...pl,
            trackIds: [...pl.trackIds, trackId],
            updatedAt: Date.now(),
          };
        })
      );
      if (alreadyIn) {
        pushToast(`Already in ${targetName}`, 'info');
      } else {
        pushToast(`Added to ${targetName}`, 'success');
      }
    },
    [pushToast]
  );

  const removeTrackFromPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      setPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId
            ? {
                ...pl,
                trackIds: pl.trackIds.filter((id) => id !== trackId),
                updatedAt: Date.now(),
              }
            : pl
        )
      );
      pushToast('Removed from playlist', 'info');
    },
    [pushToast]
  );

  const downloadTrack = useCallback(
    async (track: Track) => {
      if (downloadedIds.has(track.id)) return;
      if (track.source === 'local') {
        pushToast('Local files are already stored offline.', 'info');
        return;
      }
      if (!isOnline && (track.source === 'online' || track.source === 'spotify')) {
        pushToast('You are offline — reconnect to download tracks.', 'info');
        return;
      }
      setDownloadProgress((prev) => ({ ...prev, [track.id]: 5 }));
      try {
        const useBackend = track.source === 'online' || track.source === 'spotify';
        const record = useBackend
          ? await downloadTrackViaBackend(track, (pct) =>
              setDownloadProgress((prev) => ({ ...prev, [track.id]: pct }))
            )
          : await downloadTrackToOffline(track, (pct) =>
              setDownloadProgress((prev) => ({ ...prev, [track.id]: pct }))
            );

        setDownloadedIds((prev) => {
          const next = new Set(prev);
          next.add(track.id);
          return next;
        });
        setWaveformMap((prev) => ({ ...prev, [track.id]: record.waveformPeaks }));
        const stats = await getOfflineStorageStats();
        setStorageStats(stats);
        pushToast(`Downloaded "${track.title}" to IndexedDB`, 'success');
      } catch (err) {
        const raw = err instanceof Error ? err.message : 'Download failed';
        const msg = raw.includes('Failed to fetch')
          ? 'Local yt-dlp backend is not running. Start with "npm run dev".'
          : raw;
        pushToast(`Download failed for "${track.title}": ${msg}`, 'error');
      } finally {
        setDownloadProgress((prev) => {
          const next = { ...prev };
          delete next[track.id];
          return next;
        });
      }
    },
    [downloadedIds, isOnline, pushToast]
  );

  const downloadPlaylist = useCallback(
    async (trackIds: string[], label = 'playlist') => {
      const pending = trackIds
        .map((id) => tracksById.get(id))
        .filter(
          (t): t is Track =>
            Boolean(
              t &&
                (t.audioUrl || t.source === 'online' || t.source === 'spotify') &&
                !downloadedIds.has(t.id)
            )
        );

      if (pending.length === 0) {
        pushToast(`All tracks in ${label} are already saved offline`, 'success');
        return;
      }

      pushToast(
        `Downloading ${pending.length} track${pending.length > 1 ? 's' : ''} to IndexedDB...`,
        'info'
      );
      for (const track of pending) {
        await downloadTrack(track);
      }
    },
    [downloadTrack, downloadedIds, pushToast, tracksById]
  );

  const removeDownload = useCallback(
    async (trackId: string) => {
      const track = tracksById.get(trackId);
      if (track?.source === 'local') {
        pushToast('Use delete in Local & Cloud Library to remove an imported file.', 'info');
        return;
      }
      await removeOfflineAudio(trackId, track?.audioUrl);
      await refreshOfflineState();
      pushToast('Removed offline download', 'info');
    },
    [pushToast, refreshOfflineState, tracksById]
  );

  const importLocalFiles = useCallback(
    async (files: FileList | File[]): Promise<Track[]> => {
      const fileArray = Array.from(files).filter(
        (f) =>
          f.type.startsWith('audio/') ||
          /\.(mp3|wav|m4a|ogg|flac|aac|webm)$/i.test(f.name)
      );
      if (fileArray.length === 0) {
        pushToast('Please select valid audio files (MP3, WAV, M4A, OGG, FLAC).', 'error');
        return [];
      }

      const imported: Track[] = [];
      for (const file of fileArray) {
        const track = await importLocalAudioFile(file);
        imported.push(track);
      }
      await refreshOfflineState();
      pushToast(
        `Imported ${imported.length} local track${imported.length > 1 ? 's' : ''} into IndexedDB`,
        'success'
      );
      return imported;
    },
    [pushToast, refreshOfflineState]
  );

  const addCustomStreamTrack = useCallback(
    async (input: {
      title: string;
      artist: string;
      album?: string;
      genre?: string;
      audioUrl: string;
    }): Promise<Track> => {
      const id = `stream-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const track: Track = {
        id,
        title: input.title.trim(),
        artist: input.artist.trim() || 'Independent Artist',
        album: input.album?.trim() || 'Cloud Stream',
        genre: input.genre?.trim() || 'Stream',
        duration: 180,
        audioUrl: input.audioUrl.trim(),
        coverUrl: '/covers/stargazer-cinematic.svg',
        accentColor: '#1d4ed8',
        source: 'stream',
        addedAt: Date.now(),
        waveformPeaks: generateDeterministicPeaks(id, 72),
      };
      await saveUserTrack(track);
      await refreshOfflineState();
      pushToast(`Added "${track.title}" to Cloud Library`, 'success');

      if (backendHealth.reachable && isOnline) {
        resolveTrackCoversBackend([{ id: track.id, title: track.title, artist: track.artist }])
          .then(async (covers) => {
            if (covers[track.id]) {
              await saveUserTrack({ ...track, coverUrl: covers[track.id] });
              await refreshOfflineState();
            }
          })
          .catch(() => {});
      }

      return track;
    },
    [backendHealth.reachable, isOnline, pushToast, refreshOfflineState]
  );

  const deleteLocalTrack = useCallback(
    async (trackId: string) => {
      await deleteUserTrack(trackId);
      setPlaylists((prev) =>
        prev.map((pl) => ({
          ...pl,
          trackIds: pl.trackIds.filter((id) => id !== trackId),
        }))
      );
      setLikedSongIds((prev) => prev.filter((id) => id !== trackId));
      await refreshOfflineState();
      pushToast('Removed track from Local Library', 'info');
    },
    [pushToast, refreshOfflineState]
  );

  const clearAllCatalogOffline = useCallback(async () => {
    await clearCatalogDownloads();
    await refreshOfflineState();
    pushToast('Cleared all downloaded offline caches', 'info');
  }, [pushToast, refreshOfflineState]);

  const recordPlay = useCallback((trackId: string) => {
    setRecentlyPlayedIds((prev) => [trackId, ...prev.filter((id) => id !== trackId)].slice(0, 12));
  }, []);

  return (
    <LibraryContext.Provider
      value={{
        catalogTracks: CATALOG_TRACKS,
        userTracks,
        syncedTracks,
        allTracks,
        tracksById,
        playlists,
        likedSongIds,
        recentlyPlayedIds,
        downloadedIds,
        downloadProgress,
        backendHealth,
        waveformMap,
        storageStats,
        isOnline,
        toasts,
        pushToast,
        dismissToast,
        isTrackLiked,
        isTrackDownloaded,
        toggleLikeTrack,
        createPlaylist,
        updatePlaylist,
        deletePlaylist,
        addTrackToPlaylist,
        removeTrackFromPlaylist,
        importPublicPlaylist,
        searchOnline,
        registerTracks,
        prefetchTracks,
        downloadTrack,
        downloadPlaylist,
        removeDownload,
        importLocalFiles,
        addCustomStreamTrack,
        deleteLocalTrack,
        clearAllCatalogOffline,
        recordPlay,
        refreshOfflineState,
      }}
    >
      {children}
    </LibraryContext.Provider>
  );
};

export function useLibrary(): LibraryContextValue {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error('useLibrary must be used inside LibraryProvider');
  return ctx;
}
