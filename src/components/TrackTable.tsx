import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock3,
  Download,
  ListPlus,
  Loader2,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { useLibrary } from '../context/LibraryContext';
import { usePlayer } from '../context/PlayerContext';
import type { Track } from '../types/music';
import { FALLBACK_TRACK_COVER, formatBytes, formatDuration, handleCoverImageError } from '../utils/format';
import { DownloadedBadge, EqualizerBars } from './SpotifyIcons';

interface TrackTableProps {
  tracks: Track[];
  contextName: string;
  contextId?: string | null;
  playlistId?: string;
  canRemoveFromPlaylist?: boolean;
  showAlbumColumn?: boolean;
  emptyMessage?: string;
}

export const TrackTable: React.FC<TrackTableProps> = ({
  tracks,
  contextName,
  contextId = null,
  playlistId,
  canRemoveFromPlaylist = false,
  showAlbumColumn = true,
  emptyMessage = 'No tracks here yet.',
}) => {
  const {
    playlists,
    isTrackLiked,
    toggleLikeTrack,
    isTrackDownloaded,
    downloadProgress,
    downloadTrack,
    removeDownload,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    deleteLocalTrack,
    prefetchTracks,
  } = useLibrary();

  const { currentTrack, isPlaying, playTrack, addToQueue } = usePlayer();

  const [menuTrackId, setMenuTrackId] = useState<string | null>(null);
  const [submenuPlaylistOpen, setSubmenuPlaylistOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const hoverPrefetchTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (hoverPrefetchTimerRef.current !== null) {
        window.clearTimeout(hoverPrefetchTimerRef.current);
      }
    };
  }, []);

  const scheduleHoverPrefetch = (track: Track) => {
    if (hoverPrefetchTimerRef.current !== null) {
      window.clearTimeout(hoverPrefetchTimerRef.current);
    }
    hoverPrefetchTimerRef.current = window.setTimeout(() => {
      prefetchTracks([track]);
    }, 60);
  };

  const cancelHoverPrefetch = () => {
    if (hoverPrefetchTimerRef.current !== null) {
      window.clearTimeout(hoverPrefetchTimerRef.current);
      hoverPrefetchTimerRef.current = null;
    }
  };

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuTrackId(null);
        setSubmenuPlaylistOpen(false);
      }
    };
    if (menuTrackId) {
      document.addEventListener('mousedown', close);
    }
    return () => document.removeEventListener('mousedown', close);
  }, [menuTrackId]);

  if (tracks.length === 0) {
    return (
      <div className="py-12 text-center text-sm text-[#b3b3b3]">{emptyMessage}</div>
    );
  }

  return (
    <div className="w-full">
      {/* Table Header */}
      <div
        className={`grid items-center gap-3 px-4 py-2 border-b border-white/10 text-xs font-medium uppercase tracking-wider text-[#b3b3b3] select-none ${
          showAlbumColumn
            ? 'grid-cols-[28px_minmax(0,1.6fr)_minmax(0,1fr)_124px_88px]'
            : 'grid-cols-[28px_minmax(0,1.8fr)_124px_88px]'
        }`}
      >
        <div className="text-center">#</div>
        <div>Title</div>
        {showAlbumColumn && <div className="hidden md:block">Album</div>}
        <div className="text-center">Offline</div>
        <div className="flex items-center justify-end pr-6">
          <Clock3 className="w-4 h-4" />
        </div>
      </div>

      {/* Rows */}
      <div className="mt-2 space-y-0.5">
        {tracks.map((track, idx) => {
          const isCurrent = currentTrack?.id === track.id;
          const isRowPlaying = isCurrent && isPlaying;
          const liked = isTrackLiked(track.id);
          const downloaded = isTrackDownloaded(track.id);
          const pct = downloadProgress[track.id];
          const isMenuOpen = menuTrackId === track.id;

          return (
            <div
              key={track.id}
              onMouseEnter={() => scheduleHoverPrefetch(track)}
              onMouseLeave={cancelHoverPrefetch}
              onDoubleClick={() => playTrack(track, tracks, contextName, contextId)}
              className={`group relative grid items-center gap-3 px-4 py-2 rounded-md transition-colors ${
                showAlbumColumn
                  ? 'grid-cols-[28px_minmax(0,1.6fr)_minmax(0,1fr)_124px_88px]'
                  : 'grid-cols-[28px_minmax(0,1.8fr)_124px_88px]'
              } ${isCurrent ? 'bg-white/10' : 'hover:bg-white/10'}`}
            >
              {/* Index / Play toggle */}
              <div className="flex items-center justify-center w-7">
                <button
                  onClick={() => playTrack(track, tracks, contextName, contextId)}
                  className="w-7 h-7 flex items-center justify-center cursor-pointer"
                  aria-label={isRowPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
                >
                  <span className="group-hover:hidden flex items-center justify-center">
                    {isRowPlaying ? (
                      <EqualizerBars />
                    ) : (
                      <span
                        className={`text-sm tabular-nums ${
                          isCurrent ? 'text-[#1DB954] font-semibold' : 'text-[#b3b3b3]'
                        }`}
                      >
                        {idx + 1}
                      </span>
                    )}
                  </span>
                  <span className="hidden group-hover:flex items-center justify-center text-white">
                    {isRowPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </span>
                </button>
              </div>

              {/* Cover + Title + Artist */}
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={track.coverUrl || FALLBACK_TRACK_COVER}
                  alt={track.title}
                  onError={handleCoverImageError}
                  className="w-10 h-10 rounded object-cover shrink-0 bg-[#282828]"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      onClick={() => playTrack(track, tracks, contextName, contextId)}
                      className={`text-sm font-medium truncate text-left hover:underline cursor-pointer ${
                        isCurrent ? 'text-[#1DB954]' : 'text-white'
                      }`}
                    >
                      {track.title}
                    </button>
                    {track.source === 'local' && (
                      <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-bold uppercase tracking-wide text-[#d4d4d8] shrink-0">
                        Local
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#b3b3b3] truncate group-hover:text-white/90 transition-colors">
                    {track.artist}
                  </p>
                </div>
              </div>

              {/* Album */}
              {showAlbumColumn && (
                <div className="hidden md:block text-sm text-[#b3b3b3] truncate group-hover:text-white/90 transition-colors">
                  {track.album}
                </div>
              )}

              {/* Offline Status / Download Action */}
              <div className="flex items-center justify-center">
                {pct !== undefined ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1DB954] tabular-nums">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {pct}%
                  </span>
                ) : downloaded ? (
                  <button
                    onClick={() => {
                      if (track.source !== 'local') removeDownload(track.id);
                    }}
                    title={
                      track.source === 'local'
                        ? `Stored locally in IndexedDB (${formatBytes(track.fileSize || 0)})`
                        : `Downloaded in IndexedDB (${formatBytes(track.fileSize || 0)}) — click to remove offline cache`
                    }
                    className={track.source === 'local' ? 'cursor-default' : 'cursor-pointer hover:opacity-80'}
                  >
                    <DownloadedBadge />
                  </button>
                ) : (
                  <button
                    onClick={() => downloadTrack(track)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-white/15 hover:border-white text-xs font-semibold text-[#b3b3b3] hover:text-white transition cursor-pointer"
                    title="Download track to IndexedDB for offline playback"
                  >
                    <Download className="w-3 h-3" />
                    <span className="hidden sm:inline">Download</span>
                  </button>
                )}
              </div>

              {/* Like + Duration + More Menu */}
              <div className="flex items-center justify-end gap-2.5">
                <button
                  onClick={() => toggleLikeTrack(track.id)}
                  className={`w-4 h-4 rounded-full flex items-center justify-center transition cursor-pointer ${
                    liked
                      ? 'bg-[#1DB954] text-black opacity-100'
                      : 'border border-[#b3b3b3] text-[#b3b3b3] opacity-0 group-hover:opacity-100 hover:border-white hover:text-white'
                  }`}
                  title={liked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
                  aria-label={liked ? 'Unlike track' : 'Like track'}
                >
                  {liked ? <Check className="w-2.5 h-2.5 stroke-[3]" /> : <Plus className="w-2.5 h-2.5" />}
                </button>

                <span className="text-xs text-[#b3b3b3] tabular-nums w-9 text-right">
                  {formatDuration(track.duration)}
                </span>

                <button
                  onClick={() => {
                    setSubmenuPlaylistOpen(false);
                    setMenuTrackId(isMenuOpen ? null : track.id);
                  }}
                  className="p-1 text-[#b3b3b3] hover:text-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition cursor-pointer"
                  aria-label="More options"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              </div>

              {/* Context Menu */}
              {isMenuOpen && (
                <div
                  ref={menuRef}
                  className="absolute right-4 top-12 z-40 w-56 rounded-md bg-[#282828] border border-white/10 shadow-2xl py-1.5 text-sm text-white"
                >
                  <button
                    onClick={() => {
                      addToQueue(track);
                      setMenuTrackId(null);
                    }}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-white/10 text-left cursor-pointer"
                  >
                    <ListPlus className="w-4 h-4 text-[#b3b3b3]" />
                    <span>Add to queue</span>
                  </button>

                  <div className="relative">
                    <button
                      onClick={() => setSubmenuPlaylistOpen((p) => !p)}
                      className="w-full px-3.5 py-2 flex items-center justify-between hover:bg-white/10 text-left cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <Plus className="w-4 h-4 text-[#b3b3b3]" />
                        Add to playlist
                      </span>
                      <span className="text-xs text-[#b3b3b3]">›</span>
                    </button>

                    {submenuPlaylistOpen && (
                      <div className="sm:absolute sm:right-full sm:top-0 sm:mr-1 w-52 rounded-md bg-[#282828] border border-white/10 shadow-2xl py-1 max-h-56 overflow-y-auto sp-scroll-thin">
                        {playlists.map((pl) => (
                          <button
                            key={pl.id}
                            onClick={() => {
                              addTrackToPlaylist(pl.id, track.id);
                              setMenuTrackId(null);
                              setSubmenuPlaylistOpen(false);
                            }}
                            className="w-full px-3 py-2 text-left text-xs hover:bg-white/10 truncate cursor-pointer"
                          >
                            {pl.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {track.source !== 'local' && (
                    <button
                      onClick={() => {
                        if (downloaded) {
                          removeDownload(track.id);
                        } else {
                          downloadTrack(track);
                        }
                        setMenuTrackId(null);
                      }}
                      className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-white/10 text-left cursor-pointer"
                    >
                      <Download className="w-4 h-4 text-[#b3b3b3]" />
                      <span>{downloaded ? 'Remove offline download' : 'Download offline'}</span>
                    </button>
                  )}

                  {canRemoveFromPlaylist && playlistId && (
                    <button
                      onClick={() => {
                        removeTrackFromPlaylist(playlistId, track.id);
                        setMenuTrackId(null);
                      }}
                      className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-white/10 text-left text-[#fda4af] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Remove from this playlist</span>
                    </button>
                  )}

                  {track.source === 'local' && (
                    <button
                      onClick={() => {
                        deleteLocalTrack(track.id);
                        setMenuTrackId(null);
                      }}
                      className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-white/10 text-left text-[#fda4af] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Delete local file</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
