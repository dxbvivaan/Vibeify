import React, { useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { useLibrary } from '../context/LibraryContext';
import { usePlayer } from '../context/PlayerContext';
import type { Track } from '../types/music';
import { FALLBACK_TRACK_COVER, handleCoverImageError } from '../utils/format';
import { DownloadedBadge, EqualizerBars } from './SpotifyIcons';

export const QueuePanel: React.FC = () => {
  const { tracksById, recentlyPlayedIds, isTrackDownloaded } = useLibrary();
  const {
    queueOpen,
    setQueueOpen,
    currentTrack,
    activeContextName,
    isPlaying,
    manualQueue,
    upNextTracks,
    playTrack,
    removeFromQueue,
    clearManualQueue,
  } = usePlayer();

  const [tab, setTab] = useState<'queue' | 'recent'>('queue');

  if (!queueOpen) return null;

  const recentTracks = recentlyPlayedIds
    .map((id) => tracksById.get(id))
    .filter((t): t is Track => Boolean(t));

  return (
    <aside className="absolute right-2 inset-y-0 z-40 w-80 bg-[#121212] rounded-lg flex flex-col shrink-0 overflow-hidden border border-white/10 shadow-2xl lg:static lg:border-white/5 lg:shadow-none">
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/5">
        <div className="flex items-center gap-4">
          <button
            onClick={() => setTab('queue')}
            className={`text-sm font-bold pb-1 border-b-2 transition cursor-pointer ${
              tab === 'queue'
                ? 'text-white border-[#1DB954]'
                : 'text-[#b3b3b3] border-transparent hover:text-white'
            }`}
          >
            Queue
          </button>
          <button
            onClick={() => setTab('recent')}
            className={`text-sm font-bold pb-1 border-b-2 transition cursor-pointer ${
              tab === 'recent'
                ? 'text-white border-[#1DB954]'
                : 'text-[#b3b3b3] border-transparent hover:text-white'
            }`}
          >
            Recently played
          </button>
        </div>

        <button
          onClick={() => setQueueOpen(false)}
          className="p-1.5 rounded-full text-[#b3b3b3] hover:text-white hover:bg-[#242424] transition cursor-pointer"
          aria-label="Close queue"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto sp-scroll-thin p-4 space-y-6">
        {tab === 'queue' ? (
          <>
            {currentTrack && (
              <section className="space-y-2.5">
                <h3 className="text-sm font-bold text-white">Now playing</h3>
                <div className="flex items-center gap-3 p-2 rounded-md bg-[#242424]/70">
                  <img
                    src={currentTrack.coverUrl || FALLBACK_TRACK_COVER}
                    alt={currentTrack.title}
                    onError={handleCoverImageError}
                    className="w-11 h-11 rounded object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#1DB954] truncate">
                      {currentTrack.title}
                    </p>
                    <p className="text-xs text-[#b3b3b3] truncate">{currentTrack.artist}</p>
                  </div>
                  <EqualizerBars paused={!isPlaying} />
                </div>
              </section>
            )}

            {manualQueue.length > 0 && (
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">Next in queue</h3>
                  <button
                    onClick={clearManualQueue}
                    className="text-xs font-semibold text-[#b3b3b3] hover:text-white cursor-pointer"
                  >
                    Clear queue
                  </button>
                </div>
                <div className="space-y-1">
                  {manualQueue.map((track, idx) => (
                    <div
                      key={`${track.id}-${idx}`}
                      className="group flex items-center gap-3 p-2 rounded-md hover:bg-[#242424] transition"
                    >
                      <img
                        src={track.coverUrl || FALLBACK_TRACK_COVER}
                        alt={track.title}
                        onError={handleCoverImageError}
                        className="w-10 h-10 rounded object-cover shrink-0"
                      />
                      <button
                        onClick={() => {
                          removeFromQueue(idx);
                          playTrack(track, upNextTracks, activeContextName);
                        }}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-medium text-white truncate">{track.title}</p>
                          {isTrackDownloaded(track.id) && <DownloadedBadge compact />}
                        </div>
                        <p className="text-xs text-[#b3b3b3] truncate">{track.artist}</p>
                      </button>
                      <button
                        onClick={() => removeFromQueue(idx)}
                        className="opacity-0 group-hover:opacity-100 p-1 text-[#b3b3b3] hover:text-white transition cursor-pointer"
                        title="Remove from queue"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="space-y-2">
              <h3 className="text-sm font-bold text-white truncate">
                Next from: {activeContextName}
              </h3>
              {upNextTracks.length === 0 ? (
                <p className="text-xs text-[#a7a7a7]">End of current playlist queue.</p>
              ) : (
                <div className="space-y-1">
                  {upNextTracks.map((track) => (
                    <button
                      key={track.id}
                      onClick={() => playTrack(track, upNextTracks, activeContextName)}
                      className="w-full flex items-center gap-3 p-2 rounded-md hover:bg-[#242424] transition text-left cursor-pointer"
                    >
                      <img
                        src={track.coverUrl || FALLBACK_TRACK_COVER}
                        alt={track.title}
                        onError={handleCoverImageError}
                        className="w-10 h-10 rounded object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-medium text-white truncate">{track.title}</p>
                          {isTrackDownloaded(track.id) && <DownloadedBadge compact />}
                        </div>
                        <p className="text-xs text-[#b3b3b3] truncate">{track.artist}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : (
          <section className="space-y-2">
            <h3 className="text-sm font-bold text-white">Recently played</h3>
            {recentTracks.map((track) => (
              <button
                key={track.id}
                onClick={() => playTrack(track, recentTracks, 'Recently Played')}
                className="w-full flex items-center gap-3 p-2 rounded-md hover:bg-[#242424] transition text-left cursor-pointer"
              >
                <img
                  src={track.coverUrl}
                  alt={track.title}
                  className="w-10 h-10 rounded object-cover shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p
                      className={`text-sm font-medium truncate ${
                        currentTrack?.id === track.id ? 'text-[#1DB954]' : 'text-white'
                      }`}
                    >
                      {track.title}
                    </p>
                    {isTrackDownloaded(track.id) && <DownloadedBadge compact />}
                  </div>
                  <p className="text-xs text-[#b3b3b3] truncate">{track.artist}</p>
                </div>
              </button>
            ))}
          </section>
        )}
      </div>
    </aside>
  );
};
