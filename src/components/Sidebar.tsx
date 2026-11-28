import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Download,
  FolderUp,
  Link2,
  ListPlus,
  Loader2,
  Plus,
  Search,
  Volume2,
  X,
} from 'lucide-react';
import { useLibrary } from '../context/LibraryContext';
import { usePlayer } from '../context/PlayerContext';
import type { ActiveView } from '../types/music';
import { PlaylistArtwork } from './PlaylistArtwork';
import { DownloadedBadge, LibraryIcon, LikedSongsArt } from './SpotifyIcons';

interface SidebarProps {
  activeView: ActiveView;
  onNavigate: (view: ActiveView) => void;
  onCreatePlaylist: () => void;
}

type LibraryFilter = 'all' | 'playlists' | 'downloaded' | 'local';

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  onNavigate,
  onCreatePlaylist,
}) => {
  const {
    playlists,
    likedSongIds,
    userTracks,
    downloadedIds,
    isTrackDownloaded,
    importLocalFiles,
    importPublicPlaylist,
  } = useLibrary();
  const { activeContextId, isPlaying } = usePlayer();

  const [collapsed, setCollapsed] = useState(false);
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [librarySearch, setLibrarySearch] = useState('');
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [sortBy, setSortBy] = useState<'recents' | 'alpha'>('recents');
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [importBoxOpen, setImportBoxOpen] = useState(false);
  const [publicUrl, setPublicUrl] = useState('');
  const [importingPublic, setImportingPublic] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const likedAllDownloaded = useMemo(
    () => likedSongIds.length > 0 && likedSongIds.every((id) => isTrackDownloaded(id)),
    [isTrackDownloaded, likedSongIds]
  );

  const filteredPlaylists = useMemo(() => {
    let list = [...playlists];
    if (librarySearch.trim()) {
      const q = librarySearch.toLowerCase();
      list = list.filter((p) => p.name.toLowerCase().includes(q));
    }
    if (filter === 'downloaded') {
      list = list.filter(
        (p) => p.trackIds.length > 0 && p.trackIds.some((id) => isTrackDownloaded(id))
      );
    } else if (filter === 'local') {
      const localIds = new Set(userTracks.filter((t) => t.source === 'local').map((t) => t.id));
      list = list.filter((p) => p.trackIds.some((id) => localIds.has(id)));
    }
    if (sortBy === 'alpha') {
      list.sort((a, b) => a.name.localeCompare(b.name));
    } else {
      list.sort((a, b) => b.updatedAt - a.updatedAt);
    }
    return list;
  }, [filter, isTrackDownloaded, librarySearch, playlists, sortBy, userTracks]);

  const handleImportFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) {
      await importLocalFiles(e.target.files);
      onNavigate({ type: 'library-manager' });
      e.target.value = '';
    }
  };

  const handleImportPublicSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!publicUrl.trim() || importingPublic) return;
    setImportingPublic(true);
    try {
      const pl = await importPublicPlaylist(publicUrl);
      if (pl) {
        setPublicUrl('');
        setImportBoxOpen(false);
        onNavigate({ type: 'playlist', playlistId: pl.id });
      }
    } finally {
      setImportingPublic(false);
    }
  };

  return (
    <aside
      className={`sp-glass-panel rounded-xl flex flex-col shrink-0 transition-all duration-200 overflow-hidden select-none ${
        collapsed ? 'w-[76px]' : 'w-72 lg:w-80'
      }`}
    >
      {/* Library Header */}
      <div className="px-4 pt-4 pb-2 flex items-center justify-between gap-2">
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="flex items-center gap-3 text-[#b3b3b3] hover:text-white transition cursor-pointer"
          title={collapsed ? 'Expand Your Library' : 'Collapse Your Library'}
        >
          <LibraryIcon active={!collapsed} className="w-6 h-6 shrink-0" />
          {!collapsed && <span className="font-bold text-base">Your Library</span>}
        </button>

        {!collapsed && (
          <div className="relative flex items-center gap-1">
            <button
              onClick={() => setPlusMenuOpen((o) => !o)}
              className="p-1.5 rounded-full text-[#b3b3b3] hover:text-white hover:bg-[#1f1f1f] transition cursor-pointer"
              title="Create playlist or import"
              aria-label="Create playlist or import"
            >
              <Plus className="w-5 h-5" />
            </button>
            <button
              onClick={() => setCollapsed(true)}
              className="hidden lg:flex p-1.5 rounded-full text-[#b3b3b3] hover:text-white hover:bg-[#1f1f1f] transition cursor-pointer"
              title="Collapse sidebar"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            {plusMenuOpen && (
              <div className="absolute right-0 top-9 z-40 w-60 rounded-md bg-[#282828] border border-white/10 shadow-2xl py-1.5 text-sm">
                <button
                  onClick={() => {
                    setPlusMenuOpen(false);
                    onCreatePlaylist();
                  }}
                  className="w-full px-3.5 py-2.5 flex items-center gap-2.5 hover:bg-white/10 text-left text-white cursor-pointer"
                >
                  <ListPlus className="w-4 h-4 text-[#1DB954]" />
                  <span>Create a new playlist</span>
                </button>
                <button
                  onClick={() => {
                    setPlusMenuOpen(false);
                    setImportBoxOpen(true);
                  }}
                  className="w-full px-3.5 py-2.5 flex items-center gap-2.5 hover:bg-white/10 text-left text-white cursor-pointer"
                >
                  <Link2 className="w-4 h-4 text-[#1DB954]" />
                  <span>Import Public Playlist URL</span>
                </button>
                <button
                  onClick={() => {
                    setPlusMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="w-full px-3.5 py-2.5 flex items-center gap-2.5 hover:bg-white/10 text-left text-white cursor-pointer"
                >
                  <FolderUp className="w-4 h-4 text-[#1DB954]" />
                  <span>Import local MP3 / WAV</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac"
        onChange={handleImportFiles}
        className="hidden"
      />

      {collapsed && (
        <div className="flex justify-center pb-2">
          <button
            onClick={() => setCollapsed(false)}
            className="p-1.5 rounded-full text-[#b3b3b3] hover:text-white hover:bg-[#1f1f1f] cursor-pointer"
            title="Expand sidebar"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter Pills + Import Public Playlist Inline Input */}
      {!collapsed && (
        <div className="px-4 py-2 space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {filter !== 'all' && (
              <button
                onClick={() => setFilter('all')}
                className="p-1.5 rounded-full bg-[#242424] text-white hover:bg-[#2a2a2a] shrink-0 cursor-pointer"
                aria-label="Clear filter"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            {(
              [
                ['playlists', 'Playlists'],
                ['downloaded', 'Downloaded'],
                ['local', 'Local Files'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setFilter(filter === key ? 'all' : key)}
                className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition cursor-pointer ${
                  filter === key
                    ? 'bg-white text-black font-semibold'
                    : 'bg-[#232323] text-white hover:bg-[#2c2c2c]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Import Public Playlist toggle / form */}
          {importBoxOpen ? (
            <form
              onSubmit={handleImportPublicSubmit}
              className="p-2.5 rounded-lg bg-[#1c1c1c] border border-white/10 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[#1DB954] uppercase tracking-wider">
                  Import Public Playlist
                </span>
                <button
                  type="button"
                  onClick={() => setImportBoxOpen(false)}
                  className="text-[#b3b3b3] hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <input
                type="text"
                value={publicUrl}
                onChange={(e) => setPublicUrl(e.target.value)}
                placeholder="Paste open.spotify.com/playlist/..."
                required
                className="w-full px-2.5 py-1.5 rounded bg-[#282828] text-xs text-white placeholder-[#8e8e8e] focus:outline-none focus:ring-1 focus:ring-[#1DB954]"
              />
              <button
                type="submit"
                disabled={importingPublic}
                className="w-full py-1.5 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {importingPublic ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Importing...
                  </>
                ) : (
                  'Import Tracks'
                )}
              </button>
            </form>
          ) : (
            <button
              onClick={() => setImportBoxOpen(true)}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-[#1b1b1b] hover:bg-[#252525] border border-white/5 text-xs font-semibold text-[#b3b3b3] hover:text-white transition cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5 text-[#1DB954]" />
              <span>Import Public Playlist</span>
            </button>
          )}

          {/* Search in library + Sort */}
          <div className="flex items-center justify-between gap-2">
            {searchExpanded ? (
              <div className="flex items-center gap-1.5 bg-[#242424] rounded px-2 py-1 flex-1">
                <Search className="w-3.5 h-3.5 text-[#b3b3b3] shrink-0" />
                <input
                  type="text"
                  autoFocus
                  value={librarySearch}
                  onChange={(e) => setLibrarySearch(e.target.value)}
                  placeholder="Search in Your Library"
                  className="bg-transparent text-xs text-white placeholder-[#a7a7a7] focus:outline-none w-full"
                />
                <button
                  onClick={() => {
                    setLibrarySearch('');
                    setSearchExpanded(false);
                  }}
                  className="text-[#b3b3b3] hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => setSearchExpanded(true)}
                className="p-1.5 rounded-full text-[#b3b3b3] hover:text-white hover:bg-[#1f1f1f] cursor-pointer"
                aria-label="Search in Your Library"
              >
                <Search className="w-4 h-4" />
              </button>
            )}

            <button
              onClick={() => setSortBy((s) => (s === 'recents' ? 'alpha' : 'recents'))}
              className="text-xs font-medium text-[#b3b3b3] hover:text-white cursor-pointer shrink-0"
            >
              {sortBy === 'recents' ? 'Recents' : 'Alphabetical'}
            </button>
          </div>
        </div>
      )}

      {/* Library Items */}
      <div className="flex-1 overflow-y-auto sp-scroll-thin px-2 pb-3 space-y-1">
        {/* Liked Songs Pinned Item */}
        {(filter === 'all' || filter === 'playlists' || (filter === 'downloaded' && likedAllDownloaded)) && (
          <button
            onClick={() => onNavigate({ type: 'liked' })}
            className={`w-full flex items-center gap-3 p-2 rounded-md transition text-left cursor-pointer ${
              activeView.type === 'liked' ? 'bg-[#282828]' : 'hover:bg-[#1f1f1f]'
            }`}
            title="Liked Songs"
          >
            <LikedSongsArt className="w-12 h-12 rounded-md" iconSize="w-5 h-5" />
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p
                  className={`text-sm font-medium truncate ${
                    activeContextId === 'liked' ? 'text-[#1DB954]' : 'text-white'
                  }`}
                >
                  Liked Songs
                </p>
                <div className="flex items-center gap-1.5 text-xs text-[#b3b3b3]">
                  {likedAllDownloaded && <DownloadedBadge compact />}
                  <span className="truncate">
                    Playlist • {likedSongIds.length} song{likedSongIds.length === 1 ? '' : 's'}
                  </span>
                </div>
              </div>
            )}
            {!collapsed && activeContextId === 'liked' && isPlaying && (
              <Volume2 className="w-4 h-4 text-[#1DB954] shrink-0" />
            )}
          </button>
        )}

        {/* Downloaded Offline Smart Collection */}
        {(filter === 'downloaded' || downloadedIds.size > 0) && (
          <button
            onClick={() => onNavigate({ type: 'downloaded' })}
            className={`w-full flex items-center gap-3 p-2 rounded-md transition text-left cursor-pointer ${
              activeView.type === 'downloaded' ? 'bg-[#282828]' : 'hover:bg-[#1f1f1f]'
            }`}
            title="Downloaded Songs"
          >
            <div className="w-12 h-12 rounded-md bg-[#1DB954]/20 text-[#1DB954] flex items-center justify-center shrink-0 border border-[#1DB954]/30">
              <Download className="w-5 h-5" />
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p
                  className={`text-sm font-medium truncate ${
                    activeContextId === 'downloaded' ? 'text-[#1DB954]' : 'text-white'
                  }`}
                >
                  Downloaded Songs
                </p>
                <div className="flex items-center gap-1.5 text-xs text-[#b3b3b3]">
                  <DownloadedBadge compact />
                  <span className="truncate">
                    Offline • {downloadedIds.size} track{downloadedIds.size === 1 ? '' : 's'}
                  </span>
                </div>
              </div>
            )}
          </button>
        )}

        {/* Local & Cloud Library Pinned Item */}
        <button
          onClick={() => onNavigate({ type: 'library-manager' })}
          className={`w-full flex items-center gap-3 p-2 rounded-md transition text-left cursor-pointer ${
            activeView.type === 'library-manager' ? 'bg-[#282828]' : 'hover:bg-[#1f1f1f]'
          }`}
          title="Local & Cloud Library"
        >
          <div className="w-12 h-12 rounded-md bg-[#123b26] text-[#1DB954] flex items-center justify-center shrink-0 border border-[#1DB954]/25">
            <FolderUp className="w-5 h-5" />
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-white truncate">Local &amp; Cloud</p>
              <p className="text-xs text-[#b3b3b3] truncate">
                {userTracks.length} local • Offline vault
              </p>
            </div>
          )}
        </button>

        {/* User Playlists */}
        {filteredPlaylists.map((pl) => {
          const isSelected = activeView.type === 'playlist' && activeView.playlistId === pl.id;
          const isCurrentlyPlayingContext = activeContextId === pl.id;
          const allDownloaded =
            pl.trackIds.length > 0 && pl.trackIds.every((id) => isTrackDownloaded(id));

          return (
            <button
              key={pl.id}
              onClick={() => onNavigate({ type: 'playlist', playlistId: pl.id })}
              className={`w-full flex items-center gap-3 p-2 rounded-md transition text-left cursor-pointer ${
                isSelected ? 'bg-[#282828]' : 'hover:bg-[#1f1f1f]'
              }`}
              title={pl.name}
            >
              <PlaylistArtwork playlist={pl} className="w-12 h-12 rounded-md" />
              {!collapsed && (
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-sm font-medium truncate ${
                      isCurrentlyPlayingContext ? 'text-[#1DB954]' : 'text-white'
                    }`}
                  >
                    {pl.name}
                  </p>
                  <div className="flex items-center gap-1.5 text-xs text-[#b3b3b3]">
                    {allDownloaded && <DownloadedBadge compact />}
                    <span className="truncate">
                      Playlist • {pl.trackIds.length} song{pl.trackIds.length === 1 ? '' : 's'}
                    </span>
                  </div>
                </div>
              )}
              {!collapsed && isCurrentlyPlayingContext && isPlaying && (
                <Volume2 className="w-4 h-4 text-[#1DB954] shrink-0" />
              )}
            </button>
          );
        })}
      </div>
    </aside>
  );
};
