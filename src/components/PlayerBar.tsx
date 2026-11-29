import React, { useState } from 'react';
import {
  Check,
  Download,
  ListMusic,
  Loader2,
  Mic2,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useLibrary } from '../context/LibraryContext';
import { usePlayer } from '../context/PlayerContext';
import { formatDuration, handleCoverImageError } from '../utils/format';
import { EqualizerPopover } from './EqualizerPopover';
import { LyricsModal } from './LyricsModal';
import { DownloadedBadge } from './SpotifyIcons';
import { WaveformScrubber } from './WaveformScrubber';

interface PlayerBarProps {
  onOpenPlaylistOrContext?: (contextId: string | null) => void;
}

export const PlayerBar: React.FC<PlayerBarProps> = ({ onOpenPlaylistOrContext }) => {
  const {
    isTrackLiked,
    toggleLikeTrack,
    isTrackDownloaded,
    downloadProgress,
    downloadTrack,
    waveformMap,
  } = useLibrary();

  const {
    currentTrack,
    activeContextId,
    isPlaying,
    isLoadingAudio,
    playingFromOffline,
    currentTime,
    duration,
    volume,
    isMuted,
    shuffle,
    repeatMode,
    manualQueue,
    queueOpen,
    eqEnabled,
    analyserRef,
    setQueueOpen,
    togglePlayPause,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
  } = usePlayer();

  const liked = currentTrack ? isTrackLiked(currentTrack.id) : false;
  const downloaded = currentTrack
    ? playingFromOffline || isTrackDownloaded(currentTrack.id)
    : false;
  const dlPct = currentTrack ? downloadProgress[currentTrack.id] : undefined;
  const activePeaks = currentTrack
    ? waveformMap[currentTrack.id] || currentTrack.waveformPeaks || []
    : [];

  const [eqOpen, setEqOpen] = useState(false);
  const [lyricsOpen, setLyricsOpen] = useState(false);

  const effectiveVol = isMuted ? 0 : volume;
  const VolumeIcon = effectiveVol === 0 ? VolumeX : effectiveVol < 0.5 ? Volume1 : Volume2;

  return (
    <footer className="h-[84px] sp-glass-panel rounded-2xl mx-2 mb-1.5 px-3 sm:px-4 flex items-center justify-between gap-2 sm:gap-4 shrink-0 select-none z-30">
      {/* Left: Track Info */}
      <div className="flex items-center gap-3 w-[32%] min-w-[160px] max-w-[340px]">
        {currentTrack ? (
          <>
            <button
              onClick={() => onOpenPlaylistOrContext?.(activeContextId)}
              className="relative w-14 h-14 rounded overflow-hidden shrink-0 bg-[#282828] shadow-md group cursor-pointer"
              title="Go to playlist"
            >
              {currentTrack.coverUrl ? (
                <img
                  src={currentTrack.coverUrl}
                  alt={currentTrack.title}
                  onError={handleCoverImageError}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                />
              ) : (
                <div className="w-full h-full bg-[#282828]" />
              )}
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  onClick={() => onOpenPlaylistOrContext?.(activeContextId)}
                  className="text-sm font-medium text-white hover:underline truncate cursor-pointer text-left"
                >
                  {currentTrack.title}
                </button>
                {downloaded && <DownloadedBadge compact />}
              </div>
              <p className="text-xs text-[#b3b3b3] truncate hover:text-white transition-colors">
                {currentTrack.artist}
              </p>
            </div>

            <button
              onClick={() => toggleLikeTrack(currentTrack.id)}
              className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition cursor-pointer ${
                liked
                  ? 'bg-[#1DB954] text-black hover:scale-105'
                  : 'border border-[#b3b3b3] text-[#b3b3b3] hover:border-white hover:text-white'
              }`}
              title={liked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
              aria-label={liked ? 'Unlike song' : 'Like song'}
            >
              {liked ? <Check className="w-3 h-3 stroke-[3]" /> : <Plus className="w-3 h-3" />}
            </button>
          </>
        ) : (
          <div className="text-xs text-[#b3b3b3]">Select a track to start playing</div>
        )}
      </div>

      {/* Center: Playback Controls & Real-Time Waveform Scrubber */}
      <div className="flex flex-col items-center justify-center flex-1 max-w-[660px] gap-1.5">
        <div className="flex items-center gap-4 sm:gap-5">
          <button
            onClick={toggleShuffle}
            className={`relative p-1 transition cursor-pointer ${
              shuffle ? 'text-[#1DB954]' : 'text-[#b3b3b3] hover:text-white'
            }`}
            title={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
            aria-label="Toggle shuffle"
          >
            <Shuffle className="w-4 h-4" />
            {shuffle && (
              <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[#1DB954]" />
            )}
          </button>

          <button
            onClick={prevTrack}
            className="p-1 text-[#b3b3b3] hover:text-white transition cursor-pointer"
            title="Previous (Shift + Left)"
            aria-label="Previous track"
          >
            <SkipBack className="w-5 h-5 fill-current" />
          </button>

          <button
            onClick={togglePlayPause}
            disabled={isLoadingAudio}
            className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 active:scale-95 transition cursor-pointer disabled:opacity-70"
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isLoadingAudio ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          <button
            onClick={nextTrack}
            className="p-1 text-[#b3b3b3] hover:text-white transition cursor-pointer"
            title="Next (Shift + Right)"
            aria-label="Next track"
          >
            <SkipForward className="w-5 h-5 fill-current" />
          </button>

          <button
            onClick={cycleRepeat}
            className={`relative p-1 transition cursor-pointer ${
              repeatMode !== 'off' ? 'text-[#1DB954]' : 'text-[#b3b3b3] hover:text-white'
            }`}
            title={`Repeat: ${repeatMode}`}
            aria-label={`Cycle repeat (current: ${repeatMode})`}
          >
            {repeatMode === 'one' ? (
              <Repeat1 className="w-4 h-4" />
            ) : (
              <Repeat className="w-4 h-4" />
            )}
            {repeatMode !== 'off' && (
              <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[#1DB954]" />
            )}
          </button>
        </div>

        {/* Scrubber row */}
        <div className="w-full flex items-center gap-2.5">
          <span className="text-[11px] text-[#a7a7a7] tabular-nums w-9 text-right shrink-0">
            {formatDuration(currentTime)}
          </span>
          <WaveformScrubber
            peaks={activePeaks}
            currentTime={currentTime}
            duration={duration || currentTrack?.duration || 0}
            isPlaying={isPlaying}
            analyserRef={analyserRef}
            onSeek={seekTo}
          />
          <span className="text-[11px] text-[#a7a7a7] tabular-nums w-9 shrink-0">
            {formatDuration(duration || currentTrack?.duration || 0)}
          </span>
        </div>
      </div>

      {/* Right: Download Action, Queue & Volume Controls */}
      <div className="hidden sm:flex items-center justify-end gap-3 w-[30%] max-w-[300px]">
        {currentTrack && (
          <button
            onClick={() => {
              if (!downloaded && dlPct === undefined) {
                downloadTrack(currentTrack);
              }
            }}
            disabled={downloaded || dlPct !== undefined}
            title={
              downloaded
                ? 'Saved offline in IndexedDB'
                : 'Download current track for offline playback'
            }
            className={`p-1.5 rounded-full transition cursor-pointer ${
              downloaded
                ? 'text-[#1DB954] cursor-default'
                : 'text-[#b3b3b3] hover:text-white'
            }`}
            aria-label="Download current track"
          >
            {dlPct !== undefined ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#1DB954]" />
            ) : downloaded ? (
              <DownloadedBadge compact />
            ) : (
              <Download className="w-4 h-4" />
            )}
          </button>
        )}

        <button
          data-lyrics-toggle="true"
          onClick={() => setLyricsOpen((prev) => !prev)}
          className={`relative p-1.5 transition cursor-pointer ${
            lyricsOpen ? 'text-[#1DB954]' : 'text-[#b3b3b3] hover:text-white'
          }`}
          title="Line-by-Line Lyrics"
          aria-label="Toggle lyrics"
        >
          <Mic2 className="w-4 h-4" />
          {lyricsOpen && (
            <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[#1DB954]" />
          )}
        </button>

        <button
          data-eq-toggle="true"
          onClick={() => setEqOpen((prev) => !prev)}
          className={`relative p-1.5 transition cursor-pointer ${
            eqOpen || eqEnabled ? 'text-[#1DB954]' : 'text-[#b3b3b3] hover:text-white'
          }`}
          title="Equalizer & Presets"
          aria-label="Toggle equalizer"
        >
          <SlidersHorizontal className="w-4 h-4" />
          {eqEnabled && (
            <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[#1DB954]" />
          )}
        </button>

        <button
          onClick={() => setQueueOpen((prev) => !prev)}
          className={`relative p-1.5 transition cursor-pointer ${
            queueOpen ? 'text-[#1DB954]' : 'text-[#b3b3b3] hover:text-white'
          }`}
          title="Queue"
          aria-label="Toggle queue panel"
        >
          <ListMusic className="w-4 h-4" />
          {manualQueue.length > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[#1DB954] text-black text-[9px] font-bold flex items-center justify-center">
              {manualQueue.length}
            </span>
          )}
          {queueOpen && (
            <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[#1DB954]" />
          )}
        </button>

        {/* Volume control */}
        <div className="flex items-center gap-2 w-28 md:w-32 group">
          <button
            onClick={toggleMute}
            className="text-[#b3b3b3] hover:text-white transition cursor-pointer"
            title={isMuted ? 'Unmute (M)' : 'Mute (M)'}
            aria-label={isMuted ? 'Unmute' : 'Mute'}
          >
            <VolumeIcon className="w-4 h-4" />
          </button>

          <div className="relative flex-1 h-4 flex items-center">
            <div className="w-full h-1 rounded-full bg-white/25 overflow-hidden">
              <div
                className="h-full bg-white group-hover:bg-[#1DB954] rounded-full transition-colors"
                style={{ width: `${effectiveVol * 100}%` }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={effectiveVol}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label="Volume"
              className="absolute inset-0 w-full opacity-0 cursor-pointer"
            />
          </div>
        </div>
      </div>

      <EqualizerPopover open={eqOpen} onClose={() => setEqOpen(false)} />
      <LyricsModal open={lyricsOpen} onClose={() => setLyricsOpen(false)} />
    </footer>
  );
};
