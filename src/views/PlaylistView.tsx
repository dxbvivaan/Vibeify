import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  Edit3,
  Globe,
  Loader2,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Search,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLibrary } from '../context/LibraryContext';
import { usePlayer } from '../context/PlayerContext';
import type { ActiveView, Playlist, Track } from '../types/music';
import { FALLBACK_TRACK_COVER, formatLongDuration, handleCoverImageError } from '../utils/format';
import { PlaylistArtwork } from '../components/PlaylistArtwork';
import { TrackTable } from '../components/TrackTable';
import { DownloadedBadge, LikedSongsArt } from '../components/SpotifyIcons';

interface PlaylistViewProps {
  mode: 'liked' | 'playlist' | 'downloaded';
  playlistId?: string;
  onEditPlaylist?: (playlist: Playlist) => void;
  onNavigate: (view: ActiveView) => void;
}

export const PlaylistView: React.FC<PlaylistViewProps> = ({
  mode,
  playlistId,
  onEditPlaylist,
  onNavigate,
}) => {
  const { user } = useAuth();
  const {
    allTracks,
    tracksById,
    playlists,
    likedSongIds,
    downloadedIds,
    isTrackDownloaded,
    downloadProgress,
    downloadPlaylist,
    removeDownload,
    addTrackToPlaylist,
    deletePlaylist,
    searchOnline,
    prefetchTracks,
    pushToast,
  } = useLibrary();

  const {
    currentTrack,
    activeContextId,
    isPlaying,
    shuffle,
    toggleShuffle,
    playTrack,
    togglePlayPause,
  } = usePlayer();

  const [filterText, setFilterText] = useState('');
  const [addSearch, setAddSearch] = useState('');
  const [onlineAddResults, setOnlineAddResults] = useState<Track[]>([]);
  const [searchingOnline, setSearchingOnline] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const playlist = useMemo(
    () => (mode === 'playlist' ? playlists.find((p) => p.id === playlistId) ?? null : null),
    [mode, playlistId, playlists]
  );

  const rawTracks = useMemo(() => {
    if (mode === 'downloaded') {
      return allTracks.filter((t) => downloadedIds.has(t.id));
    }
    const ids = mode === 'liked' ? likedSongIds : playlist?.trackIds ?? [];
    return ids.map((id) => tracksById.get(id)).filter((t): t is Track => Boolean(t));
  }, [allTracks, downloadedIds, likedSongIds, mode, playlist?.trackIds, tracksById]);

  const visibleTracks = useMemo(() => {
    if (!filterText.trim()) return rawTracks;
    const q = filterText.toLowerCase();
    return rawTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
    );
  }, [filterText, rawTracks]);

  // Pre-warm the top tracks when opening a playlist so playback starts immediately
  useEffect(() => {
    if (visibleTracks.length > 0) {
      prefetchTracks(visibleTracks.slice(0, 4));
    }
  }, [playlist?.id, mode, prefetchTracks, visibleTracks]);

  const candidateTracksToAdd = useMemo(() => {
    if (mode !== 'playlist' || !playlist || !playlist.isEditable) return [];
    const existing = new Set(playlist.trackIds);
    const localMatches = allTracks.filter((t) => !existing.has(t.id));
    if (!addSearch.trim()) return localMatches.slice(0, 6);
    const q = addSearch.toLowerCase();
    const filteredLocal = localMatches.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.genre.toLowerCase().includes(q)
    );
    const merged = new Map<string, Track>();
    for (const t of onlineAddResults) {
      if (!existing.has(t.id)) merged.set(t.id, t);
    }
    for (const t of filteredLocal) {
      if (!merged.has(t.id)) merged.set(t.id, t);
    }
    return Array.from(merged.values());
  }, [addSearch, allTracks, mode, onlineAddResults, playlist]);

  const handleSearchOnlineForPlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addSearch.trim() || searchingOnline) return;
    setSearchingOnline(true);
    try {
      const res = await searchOnline(addSearch.trim());
      setOnlineAddResults(res);
      if (res.length > 0) {
        prefetchTracks(res.slice(0, 3));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Online search failed';
      pushToast(
        msg.includes('Failed to fetch')
          ? 'Local yt-dlp backend offline — start with "npm run dev".'
          : msg,
        'error'
      );
    } finally {
      setSearchingOnline(false);
    }
  };

  if (mode === 'playlist' && !playlist) {
    return (
      <div className="p-10 text-center space-y-3">
        <p className="text-lg font-bold text-white">Playlist not found</p>
        <button
          onClick={() => onNavigate({ type: 'home' })}
          className="px-5 py-2 rounded-full bg-white text-black font-bold text-sm cursor-pointer"
        >
          Back Home
        </button>
      </div>
    );
  }

  const contextId =
    mode === 'liked' ? 'liked' : mode === 'downloaded' ? 'downloaded' : playlist!.id;
  const title =
    mode === 'liked'
      ? 'Liked Songs'
      : mode === 'downloaded'
      ? 'Downloaded Songs'
      : playlist!.name;
  const description =
    mode === 'liked'
      ? 'Your personal liked collection — stream ad-free or download tracks into IndexedDB.'
      : mode === 'downloaded'
      ? 'Tracks saved in IndexedDB for instant, ad-free, 100% offline playback.'
      : playlist!.description;
  const accentColor =
    mode === 'liked'
      ? '#5038a0'
      : mode === 'downloaded'
      ? '#15803d'
      : playlist!.accentColor || '#1DB954';
  const ownerName =
    mode === 'liked' || mode === 'downloaded' ? user.displayName : playlist!.ownerName;

  const totalDuration = rawTracks.reduce((sum, t) => sum + (t.duration || 0), 0);
  const downloadedCount = rawTracks.filter((t) => isTrackDownloaded(t.id)).length;
  const allDownloaded = rawTracks.length > 0 && downloadedCount === rawTracks.length;
  const anyDownloading = rawTracks.some((t) => downloadProgress[t.id] !== undefined);
  const isContextPlaying = activeContextId === contextId && isPlaying;

  const handlePlayAll = () => {
    if (activeContextId === contextId && currentTrack) {
      togglePlayPause();
      return;
    }
    if (visibleTracks.length > 0) {
      playTrack(visibleTracks[0], visibleTracks, title, contextId);
    }
  };

  return (
    <div className="min-h-full pb-12">
      {/* Spotify Gradient Hero Header */}
      <div
        className="px-4 sm:px-6 pt-8 pb-6 flex flex-col sm:flex-row items-center sm:items-end gap-6"
        style={{
          background: `linear-gradient(180deg, ${accentColor}cc 0%, ${accentColor}55 68%, #121212 100%)`,
        }}
      >
        {mode === 'liked' ? (
          <LikedSongsArt
            className="w-44 h-44 sm:w-52 sm:h-52 rounded-md shadow-2xl"
            iconSize="w-20 h-20"
          />
        ) : mode === 'downloaded' ? (
          <div className="w-44 h-44 sm:w-52 sm:h-52 rounded-md shadow-2xl bg-gradient-to-br from-[#1DB954] to-[#064e3b] flex items-center justify-center shrink-0">
            <Download className="w-20 h-20 text-black stroke-[2.2]" />
          </div>
        ) : (
          <button
            onClick={() => playlist?.isEditable && onEditPlaylist?.(playlist)}
            className="relative group w-44 h-44 sm:w-52 sm:h-52 rounded-md overflow-hidden shadow-2xl shrink-0 cursor-pointer"
            title="Edit playlist details"
          >
            <PlaylistArtwork playlist={playlist!} className="w-full h-full" iconClassName="w-16 h-16" />
            <div className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition flex flex-col items-center justify-center gap-1.5 text-white text-xs font-semibold">
              <Edit3 className="w-6 h-6" />
              <span>Edit details</span>
            </div>
          </button>
        )}

        <div className="flex-1 min-w-0 text-center sm:text-left space-y-2.5">
          <span className="text-xs font-bold uppercase tracking-wider text-white/90">
            {mode === 'downloaded' ? 'Offline Vault' : 'Playlist'}
          </span>

          <h1
            onClick={() =>
              mode === 'playlist' && playlist?.isEditable && onEditPlaylist?.(playlist)
            }
            className={`font-black tracking-tight text-white leading-none break-words ${
              mode === 'playlist' && playlist?.isEditable
                ? 'cursor-pointer hover:underline decoration-white/30'
                : ''
            }`}
            style={{ fontSize: 'clamp(2rem, 5vw, 4.25rem)' }}
          >
            {title}
          </h1>

          {description && (
            <p className="text-sm text-white/80 max-w-2xl line-clamp-2">{description}</p>
          )}

          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs sm:text-sm text-white/90 pt-1">
            <span className="font-bold text-white">{ownerName}</span>
            <span className="text-white/60">•</span>
            <span>
              {rawTracks.length} song{rawTracks.length === 1 ? '' : 's'},{' '}
              <span className="text-white/75">{formatLongDuration(totalDuration)}</span>
            </span>
            {rawTracks.length > 0 && (
              <>
                <span className="text-white/60">•</span>
                {allDownloaded ? (
                  <DownloadedBadge />
                ) : (
                  <span className="text-xs text-white/75">
                    {downloadedCount}/{rawTracks.length} offline
                  </span>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Action Bar */}
      <div className="px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-4 bg-gradient-to-b from-[#121212]/40 to-[#121212]">
        <div className="flex items-center gap-3.5">
          <button
            onClick={handlePlayAll}
            disabled={visibleTracks.length === 0}
            className="w-14 h-14 rounded-full bg-[#1DB954] hover:bg-[#1ed760] hover:scale-105 active:scale-95 text-black flex items-center justify-center shadow-xl transition cursor-pointer disabled:opacity-40"
            aria-label={isContextPlaying ? 'Pause playlist' : 'Play playlist'}
          >
            {isContextPlaying ? (
              <Pause className="w-6 h-6 fill-current" />
            ) : (
              <Play className="w-6 h-6 fill-current ml-0.5" />
            )}
          </button>

          <button
            onClick={toggleShuffle}
            className={`p-2 transition cursor-pointer ${
              shuffle ? 'text-[#1DB954]' : 'text-[#b3b3b3] hover:text-white'
            }`}
            title={shuffle ? 'Shuffle on' : 'Shuffle off'}
          >
            <Shuffle className="w-6 h-6" />
          </button>

          {/* Download All Button */}
          {rawTracks.length > 0 && (
            <button
              onClick={() => {
                if (allDownloaded) {
                  rawTracks.forEach((t) => {
                    if (t.source !== 'local') removeDownload(t.id);
                  });
                } else {
                  downloadPlaylist(
                    rawTracks.map((t) => t.id),
                    title
                  );
                }
              }}
              disabled={anyDownloading}
              title={
                allDownloaded
                  ? 'All tracks downloaded in IndexedDB — click to remove offline cache'
                  : 'Download all tracks in this playlist into IndexedDB'
              }
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold border transition cursor-pointer ${
                allDownloaded
                  ? 'bg-[#1DB954] border-[#1DB954] text-black hover:opacity-90'
                  : 'border-white/25 text-white hover:border-white hover:bg-white/10'
              }`}
              aria-label="Download All"
            >
              {anyDownloading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#1DB954]" />
                  <span>Downloading...</span>
                </>
              ) : allDownloaded ? (
                <>
                  <Check className="w-4 h-4 stroke-[2.5]" />
                  <span>All Downloaded</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>Download All</span>
                </>
              )}
            </button>
          )}

          {mode === 'playlist' && playlist && (
            <div className="relative">
              <button
                onClick={() => setMenuOpen((o) => !o)}
                className="p-2 text-[#b3b3b3] hover:text-white cursor-pointer"
                aria-label="Playlist options"
              >
                <MoreHorizontal className="w-6 h-6" />
              </button>

              {menuOpen && (
                <div className="absolute left-0 top-10 z-40 w-52 rounded-md bg-[#282828] border border-white/10 shadow-2xl py-1.5 text-sm">
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onEditPlaylist?.(playlist);
                    }}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-white/10 text-left cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4 text-[#b3b3b3]" />
                    <span>Edit details</span>
                  </button>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      downloadPlaylist(playlist.trackIds, playlist.name);
                    }}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-white/10 text-left cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-[#b3b3b3]" />
                    <span>Download All offline</span>
                  </button>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      deletePlaylist(playlist.id);
                      onNavigate({ type: 'home' });
                    }}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-white/10 text-left text-[#fda4af] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete playlist</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Inline Filter in Playlist */}
        <div className="flex items-center gap-2 bg-[#242424] rounded-full px-3 py-1.5 w-full sm:w-64">
          <Search className="w-4 h-4 text-[#b3b3b3] shrink-0" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Find in playlist"
            className="bg-transparent text-xs text-white placeholder-[#a7a7a7] focus:outline-none w-full"
          />
          {filterText && (
            <button
              onClick={() => setFilterText('')}
              className="text-[#b3b3b3] hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Track Table */}
      <div className="px-2 sm:px-6">
        <TrackTable
          tracks={visibleTracks}
          contextName={title}
          contextId={contextId}
          playlistId={playlist?.id}
          canRemoveFromPlaylist={mode === 'playlist' && Boolean(playlist?.isEditable)}
          emptyMessage={
            mode === 'liked'
              ? 'Songs you like will appear here. Click + on any track to save it.'
              : mode === 'downloaded'
              ? 'No songs downloaded yet. Click Download on any song to store it offline in IndexedDB.'
              : 'This playlist is empty. Search for any song below to add it!'
          }
        />
      </div>

      {/* Add Tracks Section (Local + Online yt-dlp Search!) */}
      {mode === 'playlist' && playlist && playlist.isEditable && (
        <div className="px-4 sm:px-6 mt-10 pt-6 border-t border-white/10 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-white">
                Let&apos;s find something for your playlist
              </h2>
              <p className="text-xs text-[#b3b3b3]">
                Filter local songs or press Enter / click Search Online to find any track via yt-dlp.
              </p>
            </div>

            <form
              onSubmit={handleSearchOnlineForPlaylist}
              className="flex items-center gap-2 w-full sm:w-auto"
            >
              <div className="flex items-center gap-2 bg-[#242424] rounded-md px-3 py-2 flex-1 sm:w-72">
                <Search className="w-4 h-4 text-[#b3b3b3] shrink-0" />
                <input
                  type="text"
                  value={addSearch}
                  onChange={(e) => setAddSearch(e.target.value)}
                  placeholder="Search any song or artist..."
                  className="bg-transparent text-xs text-white placeholder-[#a7a7a7] focus:outline-none w-full"
                />
              </div>
              <button
                type="submit"
                disabled={!addSearch.trim() || searchingOnline}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black font-bold text-xs shrink-0 cursor-pointer disabled:opacity-50"
              >
                {searchingOnline ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Globe className="w-3.5 h-3.5" />
                )}
                <span>Search Online</span>
              </button>
            </form>
          </div>

          {candidateTracksToAdd.length === 0 ? (
            <p className="text-xs text-[#a7a7a7]">
              Type a song name and click &ldquo;Search Online&rdquo; to find tracks to add.
            </p>
          ) : (
            <div className="space-y-1">
              {candidateTracksToAdd.map((track) => (
                <div
                  key={track.id}
                  className="flex items-center justify-between gap-3 px-3 py-2 rounded-md hover:bg-white/10 transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={track.coverUrl || FALLBACK_TRACK_COVER}
                      alt={track.title}
                      onError={handleCoverImageError}
                      className="w-10 h-10 rounded object-cover shrink-0 bg-[#282828]"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">{track.title}</p>
                      <p className="text-xs text-[#b3b3b3] truncate">
                        {track.artist} • {track.album}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => addTrackToPlaylist(playlist.id, track.id, track)}
                    className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full border border-white/25 hover:border-white text-xs font-bold text-white hover:scale-105 transition cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
