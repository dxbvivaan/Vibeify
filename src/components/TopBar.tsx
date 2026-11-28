import React, { useEffect, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FolderUp,
  Plus,
  Search,
  Server,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useLibrary } from '../context/LibraryContext';
import { formatBytes } from '../utils/format';
import { HomeIcon, SpotifyLogo } from './SpotifyIcons';
import type { ActiveView } from '../types/music';

interface TopBarProps {
  activeView: ActiveView;
  searchQuery: string;
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onNavigate: (view: ActiveView) => void;
  onSearchChange: (q: string) => void;
  onCreatePlaylist: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  searchQuery,
  canGoBack,
  canGoForward,
  onBack,
  onForward,
  onNavigate,
  onSearchChange,
  onCreatePlaylist,
}) => {
  const { isOnline, backendHealth, storageStats } = useLibrary();
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        e.key === '/' &&
        target?.tagName !== 'INPUT' &&
        target?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        onNavigate({ type: 'search' });
        setTimeout(() => searchInputRef.current?.focus(), 20);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onNavigate]);

  return (
    <header className="h-16 bg-transparent px-3 sm:px-4 flex items-center justify-between gap-3 shrink-0 select-none z-30">
      {/* Left: Brand & History Navigation */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={() => onNavigate({ type: 'home' })}
          className="p-1.5 text-white hover:scale-105 transition cursor-pointer"
          title="Vibeify Home"
          aria-label="Vibeify Home"
        >
          <SpotifyLogo className="w-8 h-8" />
        </button>

        <div className="hidden sm:flex items-center gap-1.5 ml-2">
          <button
            onClick={onBack}
            disabled={!canGoBack}
            className="w-8 h-8 rounded-full bg-[#121212] flex items-center justify-center text-[#b3b3b3] hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
            aria-label="Go back"
            title="Go back"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            onClick={onForward}
            disabled={!canGoForward}
            className="w-8 h-8 rounded-full bg-[#121212] flex items-center justify-center text-[#b3b3b3] hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
            aria-label="Go forward"
            title="Go forward"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Center: Home + Global Search Bar */}
      <div className="flex items-center gap-2 flex-1 max-w-[540px]">
        <button
          onClick={() => onNavigate({ type: 'home' })}
          className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition cursor-pointer ${
            activeView.type === 'home'
              ? 'bg-[#282828] text-white'
              : 'bg-[#1f1f1f] text-[#b3b3b3] hover:text-white hover:scale-105'
          }`}
          title="Home"
          aria-label="Home"
        >
          <HomeIcon active={activeView.type === 'home'} className="w-5 h-5" />
        </button>

        <div className="relative flex-1 flex items-center sp-glass-pill hover:bg-white/[0.11] focus-within:bg-white/[0.12] focus-within:ring-2 focus-within:ring-[#1DB954]/80 rounded-full h-11 px-3.5 transition">
          <Search className="w-5 h-5 text-[#b3b3b3] shrink-0 mr-2.5" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onFocus={() => {
              if (activeView.type !== 'search') onNavigate({ type: 'search' });
            }}
            onChange={(e) => {
              onSearchChange(e.target.value);
              if (activeView.type !== 'search') onNavigate({ type: 'search' });
            }}
            placeholder="Search songs, artists, or playlists..."
            className="w-full bg-transparent text-sm text-white placeholder-[#b3b3b3] focus:outline-none"
          />

          {searchQuery ? (
            <button
              onClick={() => onSearchChange('')}
              className="p-1 text-[#b3b3b3] hover:text-white cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <span className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded border border-white/15 text-[10px] font-mono text-[#a7a7a7] mr-2">
              /
            </span>
          )}

          <div className="h-5 w-[1px] bg-white/15 mx-2 shrink-0" />

          <button
            onClick={() => onNavigate({ type: 'library-manager' })}
            className={`p-1 rounded-full transition cursor-pointer ${
              activeView.type === 'library-manager'
                ? 'text-[#1DB954]'
                : 'text-[#b3b3b3] hover:text-white'
            }`}
            title="Local & Cloud Library Manager"
            aria-label="Open Local & Cloud Library Manager"
          >
            <FolderUp className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Right: Offline/Backend Status + Local & Cloud + New Playlist */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={() => onNavigate({ type: 'library-manager' })}
          className={`hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
            isOnline
              ? 'bg-[#181818] border-white/10 text-[#b3b3b3] hover:text-white hover:border-white/25'
              : 'bg-amber-500/15 border-amber-400/40 text-amber-300'
          }`}
          title={`Offline vault: ${storageStats.downloadedCount} tracks (${formatBytes(storageStats.totalBytes)})`}
        >
          {isOnline ? (
            <Wifi className="w-3.5 h-3.5 text-[#1DB954]" />
          ) : (
            <WifiOff className="w-3.5 h-3.5 text-amber-400" />
          )}
          <span>{isOnline ? `${storageStats.downloadedCount} Offline` : 'Offline Mode'}</span>
        </button>

        <button
          onClick={() => onNavigate({ type: 'library-manager' })}
          className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#1f1f1f] hover:bg-[#2a2a2a] text-white text-xs font-bold transition cursor-pointer border border-white/10"
          title={
            backendHealth.ytdlpOk
              ? `yt-dlp v${backendHealth.ytdlpVersion} ready`
              : 'Local & Cloud Library'
          }
        >
          <Server
            className={`w-3.5 h-3.5 ${backendHealth.ytdlpOk ? 'text-[#1DB954]' : 'text-amber-400'}`}
          />
          <span>Local &amp; Cloud</span>
        </button>

        <button
          onClick={onCreatePlaylist}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1DB954] hover:bg-[#1ed760] hover:scale-105 active:scale-95 text-black text-xs sm:text-sm font-bold transition cursor-pointer"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          <span>New Playlist</span>
        </button>
      </div>
    </header>
  );
};
