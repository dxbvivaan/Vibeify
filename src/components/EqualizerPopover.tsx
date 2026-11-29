import React, { useEffect, useRef } from 'react';
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { EQ_BANDS, EQ_PRESETS } from '../lib/equalizer';
import { usePlayer } from '../context/PlayerContext';

interface EqualizerPopoverProps {
  open: boolean;
  onClose: () => void;
}

export const EqualizerPopover: React.FC<EqualizerPopoverProps> = ({ open, onClose }) => {
  const { eqEnabled, eqPreset, eqGains, toggleEq, selectEqPreset, setEqBandGain, resetEq } =
    usePlayer();
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-eq-toggle="true"]')) return;
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [onClose, open]);

  if (!open) return null;

  return (
    <div
      ref={panelRef}
      className="absolute right-3 bottom-[96px] z-50 w-[340px] sm:w-[390px] rounded-2xl sp-glass-panel p-4 shadow-2xl animate-fade-in"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-full bg-[#1DB954]/20 text-[#1DB954] flex items-center justify-center">
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </div>
          <div>
            <p className="text-sm font-bold text-white leading-tight">Equalizer</p>
            <p className="text-[11px] text-white/60">
              {eqEnabled
                ? EQ_PRESETS.find((p) => p.id === eqPreset)?.name || 'Custom'
                : 'Bypassed (Flat)'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={resetEq}
            title="Reset to Flat"
            className="p-1.5 rounded-full text-white/60 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={toggleEq}
            role="switch"
            aria-checked={eqEnabled}
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition cursor-pointer ${
              eqEnabled
                ? 'bg-[#1DB954] text-black'
                : 'bg-white/10 text-white/70 hover:bg-white/15'
            }`}
          >
            {eqEnabled ? 'ON' : 'OFF'}
          </button>

          <button
            onClick={onClose}
            aria-label="Close equalizer"
            className="p-1 rounded-full text-white/60 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-1.5 pt-3">
        {EQ_PRESETS.map((preset) => {
          const active = eqPreset === preset.id && (eqEnabled || preset.id === 'flat');
          return (
            <button
              key={preset.id}
              onClick={() => selectEqPreset(preset.id)}
              className={`px-2.5 py-1 rounded-full text-xs font-semibold transition cursor-pointer ${
                active
                  ? 'bg-[#1DB954] text-black'
                  : 'bg-white/10 text-white/80 hover:bg-white/15 hover:text-white'
              }`}
            >
              {preset.name}
            </button>
          );
        })}
        {eqPreset === 'custom' && (
          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#1DB954] text-black">
            Custom
          </span>
        )}
      </div>

      {/* 6-Band Custom Sliders */}
      <div className="mt-4 pt-2 grid grid-cols-6 gap-2">
        {EQ_BANDS.map((band, idx) => {
          const val = eqGains[idx] ?? 0;
          const formatted = val > 0 ? `+${val.toFixed(val % 1 === 0 ? 0 : 1)}` : val.toFixed(val % 1 === 0 ? 0 : 1);
          return (
            <div key={band.freq} className="flex flex-col items-center gap-2">
              <span
                className={`text-[10px] font-semibold tabular-nums ${
                  eqEnabled && val !== 0 ? 'text-[#1DB954]' : 'text-white/65'
                }`}
              >
                {formatted}dB
              </span>

              <div className="relative h-28 w-7 flex items-center justify-center">
                <div className="h-24 w-1 rounded-full bg-white/15 relative overflow-hidden">
                  <div
                    className="absolute inset-x-0 bottom-0 rounded-full transition-all"
                    style={{
                      height: `${((val + 12) / 24) * 100}%`,
                      backgroundColor: eqEnabled ? '#1DB954' : 'rgba(255,255,255,0.45)',
                    }}
                  />
                </div>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={val}
                  onChange={(e) => setEqBandGain(idx, Number(e.target.value))}
                  aria-label={`${band.label} gain`}
                  className="absolute w-24 h-7 -rotate-90 opacity-0 cursor-pointer"
                />
              </div>

              <span className="text-[10px] font-medium text-white/60">{band.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
