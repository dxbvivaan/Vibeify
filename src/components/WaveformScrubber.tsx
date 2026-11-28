import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatDuration } from '../utils/format';

interface WaveformScrubberProps {
  peaks: number[];
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  analyserRef: React.MutableRefObject<AnalyserNode | null>;
  onSeek: (seconds: number) => void;
}

export const WaveformScrubber: React.FC<WaveformScrubberProps> = ({
  peaks,
  currentTime,
  duration,
  isPlaying,
  analyserRef,
  onSeek,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const barRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const [isHovering, setIsHovering] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [dragRatio, setDragRatio] = useState<number | null>(null);

  const normalizedPeaks = useMemo(() => {
    if (peaks && peaks.length > 0) return peaks;
    return Array.from({ length: 64 }, (_, i) => 0.35 + Math.abs(Math.sin(i * 0.45)) * 0.55);
  }, [peaks]);

  const progressRatio = useMemo(() => {
    if (dragRatio !== null) return dragRatio;
    if (!duration || duration <= 0) return 0;
    return Math.max(0, Math.min(1, currentTime / duration));
  }, [currentTime, dragRatio, duration]);

  const progressRatioRef = useRef(progressRatio);
  progressRatioRef.current = progressRatio;

  // Real-time Web Audio API frequency energy animation on bars near/under playback
  useEffect(() => {
    if (!isPlaying) {
      normalizedPeaks.forEach((p, idx) => {
        const el = barRefs.current[idx];
        if (el) {
          el.style.transform = `scaleY(${Math.max(0.18, p)})`;
        }
      });
      return;
    }

    let rafId = 0;
    const freqData = new Uint8Array(64);

    const tick = () => {
      const analyser = analyserRef.current;
      let hasLiveFreq = false;
      if (analyser) {
        analyser.getByteFrequencyData(freqData);
        for (let i = 0; i < 16; i++) {
          if (freqData[i] > 0) {
            hasLiveFreq = true;
            break;
          }
        }
      }

      const activeIdx = Math.floor(progressRatioRef.current * normalizedPeaks.length);
      const tNow = performance.now() * 0.008;

      for (let i = 0; i < normalizedPeaks.length; i++) {
        const el = barRefs.current[i];
        if (!el) continue;
        const base = normalizedPeaks[i];
        let boost = 0;

        if (hasLiveFreq) {
          const bin = Math.min(freqData.length - 1, Math.floor((i / normalizedPeaks.length) * 44));
          const energy = freqData[bin] / 255;
          const dist = Math.abs(i - activeIdx);
          const locality = Math.max(0.18, 1 - dist / 24);
          boost = energy * 0.42 * locality;
        } else {
          const wave = Math.sin(tNow + i * 0.4) * 0.5 + 0.5;
          const dist = Math.abs(i - activeIdx);
          if (dist < 10) boost = wave * 0.25 * (1 - dist / 10);
        }

        const scale = Math.max(0.18, Math.min(1.08, base * 0.85 + boost));
        el.style.transform = `scaleY(${scale.toFixed(3)})`;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [analyserRef, isPlaying, normalizedPeaks]);

  const computeRatioFromClientX = useCallback((clientX: number) => {
    const el = containerRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const ratio = computeRatioFromClientX(e.clientX);
    setIsDragging(true);
    setDragRatio(ratio);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ratio = computeRatioFromClientX(e.clientX);
    setHoverRatio(ratio);
    if (isDragging) {
      setDragRatio(ratio);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const ratio = computeRatioFromClientX(e.clientX);
    setIsDragging(false);
    setDragRatio(null);
    if (duration > 0) {
      onSeek(ratio * duration);
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const hoverTime = hoverRatio !== null && duration > 0 ? hoverRatio * duration : null;
  const isActiveHighlight = isHovering || isDragging;

  return (
    <div
      ref={containerRef}
      role="slider"
      aria-label="Audio waveform scrubber"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration || 0)}
      aria-valuenow={Math.round(currentTime || 0)}
      tabIndex={0}
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => {
        setIsHovering(false);
        setHoverRatio(null);
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      className="relative flex-1 h-7 flex items-center cursor-pointer select-none group touch-none"
    >
      {/* Hover timestamp pill */}
      {isHovering && hoverRatio !== null && hoverTime !== null && (
        <div
          className="absolute -top-7 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[#282828] text-white text-[10px] font-semibold shadow-md pointer-events-none tabular-nums border border-white/10"
          style={{ left: `${hoverRatio * 100}%` }}
        >
          {formatDuration(hoverTime)}
        </div>
      )}

      {/* Real-time Waveform Bars */}
      <div className="w-full h-5 flex items-center justify-between gap-[2px] px-0.5">
        {normalizedPeaks.map((peak, idx) => {
          const barRatio = (idx + 0.5) / normalizedPeaks.length;
          const isPlayed = barRatio <= progressRatio;
          const isHoverPreview =
            hoverRatio !== null && !isPlayed && barRatio <= hoverRatio && isHovering;

          return (
            <span
              key={idx}
              ref={(el) => {
                barRefs.current[idx] = el;
              }}
              style={{ transform: `scaleY(${Math.max(0.18, peak)})` }}
              className={`flex-1 h-full rounded-full transition-colors duration-75 origin-center ${
                isPlayed
                  ? isActiveHighlight
                    ? 'bg-[#1ED760]'
                    : 'bg-[#1DB954]'
                  : isHoverPreview
                  ? 'bg-white/60'
                  : 'bg-white/25'
              }`}
            />
          );
        })}
      </div>

      {/* Classic Spotify thin baseline track + draggable white scrubber thumb */}
      <div className="absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-white/15 overflow-visible pointer-events-none">
        <div
          className={`h-full rounded-full ${isActiveHighlight ? 'bg-[#1ED760]' : 'bg-white/75'}`}
          style={{ width: `${progressRatio * 100}%` }}
        />
        <div
          className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white shadow-md transition-opacity ${
            isActiveHighlight ? 'opacity-100 scale-100' : 'opacity-0 scale-75'
          }`}
          style={{ left: `${progressRatio * 100}%` }}
        />
      </div>
    </div>
  );
};
