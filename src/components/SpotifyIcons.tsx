import React from 'react';

export const SpotifyLogo: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <img
    src="/vibeify-logo.jpg"
    alt="Vibeify"
    className={`rounded-full object-cover ${className}`}
  />
);

export const HomeIcon: React.FC<{ active?: boolean; className?: string }> = ({
  active,
  className = 'w-6 h-6',
}) =>
  active ? (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M13.5 1.515a3 3 0 0 0-3 0L3 5.845a2 2 0 0 0-1 1.732V21a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-6h4v6a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V7.577a2 2 0 0 0-1-1.732l-7.5-4.33z" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M12.5 3.247a1 1 0 0 0-1 0L4 7.577V20h4.5v-6a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v6H20V7.577l-7.5-4.33zm-2-1.732a3 3 0 0 1 3 0l7.5 4.33a2 2 0 0 1 1 1.732V21a1 1 0 0 1-1 1h-6.5a1 1 0 0 1-1-1v-6h-3v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7.577a2 2 0 0 1 1-1.732l7.5-4.33z" />
    </svg>
  );

export const LibraryIcon: React.FC<{ active?: boolean; className?: string }> = ({
  active,
  className = 'w-6 h-6',
}) =>
  active ? (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M3 22a1 1 0 0 1-1-1V3a1 1 0 0 1 2 0v18a1 1 0 0 1-1 1zM15.5 2.134A1 1 0 0 0 14 3v18a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V6.464a1 1 0 0 0-.5-.866l-6-3.464zM9 2a1 1 0 0 0-1 1v18a1 1 0 1 0 2 0V3a1 1 0 0 0-1-1z" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M14.5 2.134a1 1 0 0 1 1 0l6 3.464a1 1 0 0 1 .5.866V21a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1V3a1 1 0 0 1 .5-.866zM16 4.732V20h4V7.041l-4-2.309zM3 22a1 1 0 0 1-1-1V3a1 1 0 0 1 2 0v18a1 1 0 0 1-1 1zm6 0a1 1 0 0 1-1-1V3a1 1 0 0 1 2 0v18a1 1 0 0 1-1 1z" />
    </svg>
  );

export const LikedSongsArt: React.FC<{ className?: string; iconSize?: string }> = ({
  className = 'w-12 h-12 rounded',
  iconSize = 'w-5 h-5',
}) => (
  <div
    className={`flex items-center justify-center shrink-0 ${className}`}
    style={{
      background: 'linear-gradient(135deg, #450af5 0%, #8e8ee5 60%, #c4efd9 100%)',
    }}
  >
    <svg viewBox="0 0 24 24" fill="#ffffff" className={iconSize}>
      <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
    </svg>
  </div>
);

export const EqualizerBars: React.FC<{ paused?: boolean; className?: string }> = ({
  paused = false,
  className = 'h-3.5',
}) => (
  <div className={`flex items-end gap-[2px] ${className}`} aria-hidden="true">
    <span
      className={`w-[2.5px] h-full bg-[#1DB954] rounded-t-xs ${paused ? 'scale-y-50' : 'animate-eq-1'}`}
    />
    <span
      className={`w-[2.5px] h-full bg-[#1DB954] rounded-t-xs ${paused ? 'scale-y-75' : 'animate-eq-2'}`}
    />
    <span
      className={`w-[2.5px] h-full bg-[#1DB954] rounded-t-xs ${paused ? 'scale-y-40' : 'animate-eq-3'}`}
    />
    <span
      className={`w-[2.5px] h-full bg-[#1DB954] rounded-t-xs ${paused ? 'scale-y-60' : 'animate-eq-4'}`}
    />
  </div>
);

export const GoogleLogo: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" className={className}>
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
    />
  </svg>
);

export const DownloadedBadge: React.FC<{ compact?: boolean }> = ({ compact = false }) =>
  compact ? (
    <span
      title="Downloaded for offline playback"
      className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#1DB954] text-black shrink-0"
    >
      <svg viewBox="0 0 16 16" fill="currentColor" className="w-2.5 h-2.5">
        <path d="M8 1a.75.75 0 0 1 .75.75v6.69l2.22-2.22a.75.75 0 1 1 1.06 1.06l-3.5 3.5a.75.75 0 0 1-1.06 0l-3.5-3.5a.75.75 0 1 1 1.06-1.06l2.22 2.22V1.75A.75.75 0 0 1 8 1zm-4.25 11.5a.75.75 0 0 0 0 1.5h8.5a.75.75 0 0 0 0-1.5h-8.5z" />
      </svg>
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#1DB954] text-black text-[11px] font-bold tracking-tight shrink-0 shadow-xs">
      <svg viewBox="0 0 16 16" fill="currentColor" className="w-3 h-3">
        <path d="M8 15A7 7 0 1 1 8 1a7 7 0 0 1 0 14zm3.28-8.78a.75.75 0 0 0-1.06-1.06L7 8.38 5.78 7.16a.75.75 0 0 0-1.06 1.06l1.75 1.75a.75.75 0 0 0 1.06 0l3.75-3.75z" />
      </svg>
      Downloaded
    </span>
  );
