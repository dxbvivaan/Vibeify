import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Mic2, X } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { fetchTrackLyrics, type LyricLine } from '../lib/publicPlaylistApi';
import { FALLBACK_TRACK_COVER, handleCoverImageError } from '../utils/format';

interface LyricsModalProps {
  open: boolean;
  onClose: () => void;
}

export const LyricsModal: React.FC<LyricsModalProps> = ({ open, onClose }) => {
  const { currentTrack, currentTime, seekTo } = usePlayer();
  const [lines, setLines] = useState<LyricLine[]>([]);
  const [synced, setSynced] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open || !currentTrack) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchTrackLyrics(currentTrack.title, currentTrack.artist)
      .then((res) => {
        if (cancelled) return;
        setLines(res.lines);
        setSynced(res.synced);
      })
      .catch((err) => {
        if (cancelled) return;
        setLines([]);
        setSynced(false);
        setError(err instanceof Error ? err.message : 'Unable to load lyrics');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, currentTrack?.id, currentTrack?.title, currentTrack?.artist]);

  const activeIndex = useMemo(() => {
    if (!synced || lines.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      const ts = lines[i].timeSec;
      if (ts !== null && ts <= currentTime + 0.25) {
        idx = i;
      } else if (ts !== null && ts > currentTime + 0.25) {
        break;
      }
    }
    return idx;
  }, [lines, synced, currentTime]);

  useEffect(() => {
    if (open && activeIndex >= 0 && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [open, activeIndex]);

  if (!open) return null;

  return (
    <div
      className="fixed bottom-24 right-4 z-50 w-[360px] max-w-[calc(100vw-2rem)] h-[460px] rounded-2xl liquid-glass-panel border border-white/15 shadow-2xl flex flex-col overflow-hidden"
      role="dialog"
      aria-label="Line-by-Line Lyrics"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-black/30">
        <div className="flex items-center gap-2.5 min-w-0">
          {currentTrack ? (
            <img
              src={currentTrack.coverUrl || FALLBACK_TRACK_COVER}
              onError={handleCoverImageError}
              alt={currentTrack.title}
              className="w-9 h-9 rounded-lg object-cover shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
              <Mic2 className="w-4 h-4 text-[#1DB954]" />
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-bold text-white truncate">
              {currentTrack ? currentTrack.title : 'Lyrics'}
            </p>
            <p className="text-xs text-[#b3b3b3] truncate">
              {currentTrack ? currentTrack.artist : 'Play a song to view lyrics'}
              {synced ? ' • Synced' : lines.length > 0 ? ' • Line-by-line' : ''}
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-full text-[#b3b3b3] hover:text-white hover:bg-white/10 transition cursor-pointer"
          aria-label="Close lyrics"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-2.5">
        {!currentTrack ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-[#b3b3b3] text-sm gap-2">
            <Mic2 className="w-8 h-8 text-white/30" />
            <p>Play any track to view line-by-line lyrics.</p>
          </div>
        ) : loading ? (
          <div className="h-full flex flex-col items-center justify-center text-[#b3b3b3] text-sm gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-[#1DB954]" />
            <p>Fetching lyrics...</p>
          </div>
        ) : error ? (
          <div className="h-full flex items-center justify-center text-center text-red-400 text-sm">
            {error}
          </div>
        ) : lines.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-[#b3b3b3] text-sm gap-2">
            <Mic2 className="w-8 h-8 text-white/30" />
            <p>No lyrics found for this song yet.</p>
          </div>
        ) : (
          lines.map((line, idx) => {
            const isActive = idx === activeIndex;
            const isPast = synced && activeIndex >= 0 && idx < activeIndex;
            return (
              <button
                key={`${idx}-${line.text.slice(0, 16)}`}
                ref={isActive ? activeLineRef : null}
                type="button"
                onClick={() => {
                  if (line.timeSec !== null) seekTo(line.timeSec);
                }}
                className={`w-full text-left leading-snug rounded-lg px-2 py-1 transition-all ${
                  line.timeSec !== null ? 'cursor-pointer hover:bg-white/5' : 'cursor-default'
                } ${
                  isActive
                    ? 'text-white text-lg font-extrabold bg-[#1DB954]/15 border-l-2 border-[#1DB954] pl-3'
                    : isPast
                    ? 'text-white/40 text-sm font-medium'
                    : 'text-white/75 text-sm font-semibold'
                }`}
              >
                {line.text}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
