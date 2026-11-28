import React, { useMemo, useState } from 'react';
import { Download, FolderUp, Loader2, Pause, Play, Repeat, SkipForward, Sparkles } from 'lucide-react';
import { useLibrary } from '../context/LibraryContext';
import { usePlayer } from '../context/PlayerContext';
import type { ActiveView, Playlist, Track } from '../types/music';
import { getTimeOfDayGreeting } from '../utils/format';
import { PlaylistArtwork } from '../components/PlaylistArtwork';
import { DownloadedBadge, LikedSongsArt } from '../components/SpotifyIcons';

interface HomeViewProps {
  onNavigate: (view: ActiveView) => void;
}

type HomeChip = 'all' | 'music' | 'offline' | 'local';

export const HomeView: React.FC<HomeViewProps> = ({ onNavigate }) => {
  const {
    catalogTracks,
    userTracks,
    allTracks,
    tracksById,
    playlists,
    likedSongIds,
    isTrackDownloaded,
    downloadProgress,
    downloadTrack,
  } = useLibrary();

  const {
    currentTrack,
    activeContextId,
    isPlaying,
    repeatMode,
    playTrack,
    togglePlayPause,
    nextTrack,
    cycleRepeat,
  } = usePlayer();

  const [chip, setChip] = useState<HomeChip>('all');
  const [heroAccent, setHeroAccent] = useState<string>('#1e3a2f');

  const likedTracks = useMemo(
    () => likedSongIds.map((id) => tracksById.get(id)).filter((t): t is Track => Boolean(t)),
    [likedSongIds, tracksById]
  );

  const offlineTracks = useMemo(
    () => allTracks.filter((t) => isTrackDownloaded(t.id)),
    [allTracks, isTrackDownloaded]
  );

  const handlePlayPlaylist = (e: React.MouseEvent, pl: Playlist) => {
    e.stopPropagation();
    if (activeContextId === pl.id && currentTrack) {
      togglePlayPause();
      return;
    }
    const tracks = pl.trackIds
      .map((id) => tracksById.get(id))
      .filter((t): t is Track => Boolean(t));
    if (tracks.length > 0) {
      playTrack(tracks[0], tracks, pl.name, pl.id);
    } else {
      onNavigate({ type: 'playlist', playlistId: pl.id });
    }
  };

  const handlePlayLiked = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (activeContextId === 'liked' && currentTrack) {
      togglePlayPause();
      return;
    }
    if (likedTracks.length > 0) {
      playTrack(likedTracks[0], likedTracks, 'Liked Songs', 'liked');
    } else {
      onNavigate({ type: 'liked' });
    }
  };

  return (
    <div
      className="min-h-full pb-10 transition-colors duration-500"
      style={{
        background: `linear-gradient(180deg, ${heroAccent}44 0%, transparent 300px, transparent 100%)`,
      }}
    >
      <div className="px-4 sm:px-6 pt-5 space-y-8">
        {/* Top Filter Pills */}
        <div className="flex items-center gap-2">
          {(
            [
              ['all', 'All'],
              ['music', 'Music'],
              ['offline', 'Offline Ready'],
              ['local', 'Local Imports'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setChip(id)}
              className={`px-3.5 py-1.5 rounded-full text-sm font-medium transition cursor-pointer ${
                chip === id
                  ? 'bg-white text-black font-semibold'
                  : 'bg-white/10 text-white hover:bg-white/15'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Liquid Glass Featured / Now Playing Hero Card */}
        <section className="relative overflow-hidden rounded-2xl sp-glass-panel p-5 sm:p-6">
          {/* Flowing emerald liquid glass wave backdrop */}
          <svg
            viewBox="0 0 900 260"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 w-full h-full opacity-55"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="liq-wave-1" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#1DB954" stopOpacity="0.45" />
                <stop offset="50%" stopColor="#2dd4bf" stopOpacity="0.25" />
                <stop offset="100%" stopColor="#0f766e" stopOpacity="0.05" />
              </linearGradient>
            </defs>
            <path
              d="M260,180 C410,60 520,240 680,105 C775,28 845,75 910,35 L910,260 L220,260 Z"
              fill="url(#liq-wave-1)"
            />
            <path
              d="M340,210 C490,115 595,250 760,135 C830,85 875,115 915,90"
              fill="none"
              stroke="rgba(167, 243, 208, 0.35)"
              strokeWidth="2.5"
            />
          </svg>

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-2 min-w-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full sp-glass-pill text-[11px] font-bold uppercase tracking-wider text-[#6ee7b7]">
                <Sparkles className="w-3 h-3" />
                {currentTrack ? 'Now Playing' : 'Featured Mix'}
              </span>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white truncate">
                {currentTrack ? currentTrack.title : 'Fluids in Motion'}
              </h2>
              <p className="text-xs sm:text-sm text-white/75 truncate">
                {currentTrack
                  ? `${currentTrack.artist} • ${currentTrack.album}`
                  : 'Seamless offline & ad-free listening with Liquid Glass clarity.'}
              </p>

              <div className="pt-2 flex items-center gap-2.5">
                <button
                  onClick={() => {
                    if (currentTrack) {
                      togglePlayPause();
                    } else if (catalogTracks[0]) {
                      playTrack(catalogTracks[0], catalogTracks, 'Royalty-Free Originals', null);
                    }
                  }}
                  className="w-10 h-10 rounded-full bg-white text-black hover:scale-105 transition flex items-center justify-center shadow-lg cursor-pointer"
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                >
                  {isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </button>
                <button
                  onClick={nextTrack}
                  className="w-9 h-9 rounded-full sp-glass-pill text-white/90 hover:text-white hover:scale-105 transition flex items-center justify-center cursor-pointer"
                  title="Next track"
                  aria-label="Next track"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
                <button
                  onClick={cycleRepeat}
                  className={`w-9 h-9 rounded-full sp-glass-pill hover:scale-105 transition flex items-center justify-center cursor-pointer ${
                    repeatMode !== 'off' ? 'text-[#1DB954]' : 'text-white/80 hover:text-white'
                  }`}
                  title={`Repeat: ${repeatMode}`}
                  aria-label="Toggle repeat"
                >
                  <Repeat className="w-4 h-4" />
                </button>
              </div>
            </div>

            {currentTrack?.coverUrl && (
              <img
                src={currentTrack.coverUrl}
                alt={currentTrack.title}
                className="w-24 h-24 sm:w-28 sm:h-28 rounded-xl object-cover shadow-2xl border border-white/20 shrink-0"
              />
            )}
          </div>
        </section>

        {/* Greeting + 6 Quick-Access Tiles */}
        <section className="space-y-4">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            {getTimeOfDayGreeting()}
          </h1>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {/* Liked Songs Quick Tile */}
            <div
              onClick={() => onNavigate({ type: 'liked' })}
              onMouseEnter={() => setHeroAccent('#5038a0')}
              className="group relative flex items-center gap-3.5 rounded bg-white/10 hover:bg-white/20 transition overflow-hidden cursor-pointer pr-3"
            >
              <LikedSongsArt className="w-16 h-16 shrink-0" iconSize="w-6 h-6" />
              <div className="min-w-0 flex-1">
                <p className="text-sm sm:text-base font-bold text-white truncate">Liked Songs</p>
                <p className="text-xs text-[#b3b3b3]">{likedTracks.length} songs</p>
              </div>
              <button
                onClick={handlePlayLiked}
                className={`w-11 h-11 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black flex items-center justify-center shadow-xl transition-all cursor-pointer ${
                  activeContextId === 'liked' && isPlaying
                    ? 'opacity-100 translate-y-0'
                    : 'opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0'
                }`}
                aria-label="Play Liked Songs"
              >
                {activeContextId === 'liked' && isPlaying ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                )}
              </button>
            </div>

            {/* Local & Cloud Vault Tile */}
            <div
              onClick={() => onNavigate({ type: 'library-manager' })}
              onMouseEnter={() => setHeroAccent('#14532d')}
              className="group relative flex items-center gap-3.5 rounded bg-white/10 hover:bg-white/20 transition overflow-hidden cursor-pointer pr-3"
            >
              <div className="w-16 h-16 bg-[#123b26] text-[#1DB954] flex items-center justify-center shrink-0">
                <FolderUp className="w-7 h-7" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm sm:text-base font-bold text-white truncate">
                  Local &amp; Cloud
                </p>
                <p className="text-xs text-[#b3b3b3]">
                  {offlineTracks.length} offline • {userTracks.length} local
                </p>
              </div>
            </div>

            {/* Top 4 Playlists */}
            {playlists.slice(0, 4).map((pl) => {
              const isPlPlaying = activeContextId === pl.id && isPlaying;
              return (
                <div
                  key={pl.id}
                  onClick={() => onNavigate({ type: 'playlist', playlistId: pl.id })}
                  onMouseEnter={() => setHeroAccent(pl.accentColor || '#1DB954')}
                  className="group relative flex items-center gap-3.5 rounded bg-white/10 hover:bg-white/20 transition overflow-hidden cursor-pointer pr-3"
                >
                  <PlaylistArtwork playlist={pl} className="w-16 h-16 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm sm:text-base font-bold text-white truncate">{pl.name}</p>
                    <p className="text-xs text-[#b3b3b3] truncate">
                      {pl.trackIds.length} songs
                    </p>
                  </div>
                  <button
                    onClick={(e) => handlePlayPlaylist(e, pl)}
                    className={`w-11 h-11 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black flex items-center justify-center shadow-xl transition-all cursor-pointer ${
                      isPlPlaying
                        ? 'opacity-100 translate-y-0'
                        : 'opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0'
                    }`}
                    aria-label={`Play ${pl.name}`}
                  >
                    {isPlPlaying ? (
                      <Pause className="w-5 h-5 fill-current" />
                    ) : (
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Made For You (Playlists Shelf) */}
        {(chip === 'all' || chip === 'music') && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                Made For You
              </h2>
              <span className="text-xs font-semibold text-[#b3b3b3]">Ad-Free Mixes</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
              {playlists.map((pl) => {
                const isPlPlaying = activeContextId === pl.id && isPlaying;
                const allOffline =
                  pl.trackIds.length > 0 && pl.trackIds.every((id) => isTrackDownloaded(id));

                return (
                  <div
                    key={pl.id}
                    onClick={() => onNavigate({ type: 'playlist', playlistId: pl.id })}
                    className="group p-3.5 rounded-xl sp-glass-card transition cursor-pointer space-y-3"
                  >
                    <div className="relative aspect-square rounded-md overflow-hidden shadow-lg bg-[#282828]">
                      <PlaylistArtwork playlist={pl} className="w-full h-full" />
                      <button
                        onClick={(e) => handlePlayPlaylist(e, pl)}
                        className={`absolute bottom-2.5 right-2.5 w-12 h-12 rounded-full bg-[#1DB954] hover:bg-[#1ed760] hover:scale-105 text-black flex items-center justify-center shadow-2xl transition-all duration-200 cursor-pointer ${
                          isPlPlaying
                            ? 'opacity-100 translate-y-0'
                            : 'opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0'
                        }`}
                        aria-label={`Play ${pl.name}`}
                      >
                        {isPlPlaying ? (
                          <Pause className="w-5 h-5 fill-current" />
                        ) : (
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        )}
                      </button>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <p className="text-sm font-bold text-white truncate">{pl.name}</p>
                        {allOffline && <DownloadedBadge compact />}
                      </div>
                      <p className="text-xs text-[#b3b3b3] line-clamp-2 leading-relaxed">
                        {pl.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Royalty-Free Streamable & Downloadable Catalog */}
        {(chip === 'all' || chip === 'music') && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                Royalty-Free Originals
              </h2>
              <button
                onClick={() => onNavigate({ type: 'library-manager' })}
                className="text-xs font-bold text-[#b3b3b3] hover:text-white hover:underline cursor-pointer"
              >
                Manage offline &amp; local files
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
              {catalogTracks.map((track) => {
                const isThisPlaying = currentTrack?.id === track.id && isPlaying;
                const downloaded = isTrackDownloaded(track.id);
                const pct = downloadProgress[track.id];

                return (
                  <div
                    key={track.id}
                    onClick={() =>
                      playTrack(track, catalogTracks, 'Royalty-Free Originals', null)
                    }
                    className="group p-3.5 rounded-xl sp-glass-card transition cursor-pointer space-y-3"
                  >
                    <div className="relative aspect-square rounded-md overflow-hidden shadow-lg bg-[#282828]">
                      <img
                        src={track.coverUrl}
                        alt={track.title}
                        className="w-full h-full object-cover"
                      />
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          playTrack(track, catalogTracks, 'Royalty-Free Originals', null);
                        }}
                        className={`absolute bottom-2.5 right-2.5 w-12 h-12 rounded-full bg-[#1DB954] hover:bg-[#1ed760] hover:scale-105 text-black flex items-center justify-center shadow-2xl transition-all duration-200 cursor-pointer ${
                          isThisPlaying
                            ? 'opacity-100 translate-y-0'
                            : 'opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0'
                        }`}
                        aria-label={`Play ${track.title}`}
                      >
                        {isThisPlaying ? (
                          <Pause className="w-5 h-5 fill-current" />
                        ) : (
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        )}
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <p
                        className={`text-sm font-bold truncate ${
                          currentTrack?.id === track.id ? 'text-[#1DB954]' : 'text-white'
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="text-xs text-[#b3b3b3] truncate">{track.artist}</p>
                      <div className="pt-1 flex items-center justify-between">
                        {pct !== undefined ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1DB954]">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            {pct}%
                          </span>
                        ) : downloaded ? (
                          <DownloadedBadge />
                        ) : (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              downloadTrack(track);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#b3b3b3] hover:text-white cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            Save offline
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Offline Ready / Local Imports Section */}
        {(chip === 'offline' || chip === 'local' || offlineTracks.length > 0) && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                {chip === 'local' ? 'Local Audio Imports' : 'Offline Ready (IndexedDB)'}
              </h2>
              <button
                onClick={() => onNavigate({ type: 'library-manager' })}
                className="text-xs font-bold text-[#1DB954] hover:underline cursor-pointer"
              >
                Import MP3 / WAV
              </button>
            </div>

            {(chip === 'local' ? userTracks : offlineTracks).length === 0 ? (
              <div className="p-6 rounded-xl bg-[#181818] border border-white/5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-white">No tracks cached offline yet</p>
                  <p className="text-xs text-[#b3b3b3] mt-1">
                    Click Download on any song or import your own MP3/WAV files in Local &amp; Cloud Library.
                  </p>
                </div>
                <button
                  onClick={() => onNavigate({ type: 'library-manager' })}
                  className="px-4 py-2 rounded-full bg-[#1DB954] text-black font-bold text-xs cursor-pointer"
                >
                  Open Local &amp; Cloud
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
                {(chip === 'local' ? userTracks : offlineTracks).map((track) => {
                  const isThisPlaying = currentTrack?.id === track.id && isPlaying;
                  return (
                    <div
                      key={track.id}
                      onClick={() => playTrack(track, offlineTracks, 'Offline Vault', null)}
                      className="group p-3.5 rounded-lg bg-[#181818] hover:bg-[#242424] transition cursor-pointer space-y-3"
                    >
                      <div className="relative aspect-square rounded-md overflow-hidden bg-[#282828]">
                        <img
                          src={track.coverUrl}
                          alt={track.title}
                          className="w-full h-full object-cover"
                        />
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            playTrack(track, offlineTracks, 'Offline Vault', null);
                          }}
                          className={`absolute bottom-2.5 right-2.5 w-12 h-12 rounded-full bg-[#1DB954] text-black flex items-center justify-center shadow-2xl transition-all cursor-pointer ${
                            isThisPlaying
                              ? 'opacity-100 translate-y-0'
                              : 'opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0'
                          }`}
                        >
                          {isThisPlaying ? (
                            <Pause className="w-5 h-5 fill-current" />
                          ) : (
                            <Play className="w-5 h-5 fill-current ml-0.5" />
                          )}
                        </button>
                      </div>
                      <div className="space-y-1">
                        <p className="text-sm font-bold text-white truncate">{track.title}</p>
                        <p className="text-xs text-[#b3b3b3] truncate">{track.artist}</p>
                        <div className="pt-0.5">
                          <DownloadedBadge />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
};
