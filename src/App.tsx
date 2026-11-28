import React, { useCallback, useState } from 'react';
import { FolderUp, Search } from 'lucide-react';
import { PlayerBar } from './components/PlayerBar';
import { PlaylistModal } from './components/PlaylistModal';
import { QueuePanel } from './components/QueuePanel';
import { Sidebar } from './components/Sidebar';
import { HomeIcon, LibraryIcon } from './components/SpotifyIcons';
import { ToastContainer } from './components/Toast';
import { TopBar } from './components/TopBar';
import { AuthProvider } from './context/AuthContext';
import { LibraryProvider, useLibrary } from './context/LibraryContext';
import { PlayerProvider } from './context/PlayerContext';
import type { ActiveView, Playlist } from './types/music';
import { HomeView } from './views/HomeView';
import { LibraryManagerView } from './views/LibraryManagerView';
import { PlaylistView } from './views/PlaylistView';
import { SearchView } from './views/SearchView';

const SpotifyShell: React.FC = () => {
  const { createPlaylist, updatePlaylist, toasts, dismissToast } = useLibrary();

  const [history, setHistory] = useState<ActiveView[]>([{ type: 'home' }]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');

  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);
  const [editingPlaylist, setEditingPlaylist] = useState<Playlist | null>(null);

  const activeView = history[historyIndex] || { type: 'home' };

  const navigate = useCallback(
    (next: ActiveView) => {
      setHistory((prev) => {
        const current = prev[historyIndex];
        if (JSON.stringify(current) === JSON.stringify(next)) {
          return prev;
        }
        const sliced = prev.slice(0, historyIndex + 1);
        const updated = [...sliced, next];
        setHistoryIndex(updated.length - 1);
        return updated;
      });
    },
    [historyIndex]
  );

  const goBack = useCallback(() => {
    setHistoryIndex((i) => Math.max(0, i - 1));
  }, []);

  const goForward = useCallback(() => {
    setHistoryIndex((i) => Math.min(history.length - 1, i + 1));
  }, [history.length]);

  const handleOpenCreatePlaylist = () => {
    setEditingPlaylist(null);
    setPlaylistModalOpen(true);
  };

  const handleOpenEditPlaylist = (pl: Playlist) => {
    setEditingPlaylist(pl);
    setPlaylistModalOpen(true);
  };

  const handleSavePlaylistModal = (data: {
    name: string;
    description: string;
    accentColor: string;
    coverUrl?: string;
  }) => {
    if (editingPlaylist) {
      updatePlaylist(editingPlaylist.id, data);
    } else {
      const created = createPlaylist(data.name, data.description);
      updatePlaylist(created.id, {
        accentColor: data.accentColor,
        coverUrl: data.coverUrl,
      });
      navigate({ type: 'playlist', playlistId: created.id });
    }
  };

  const handleOpenContext = (contextId: string | null) => {
    if (!contextId) return;
    if (contextId === 'liked') {
      navigate({ type: 'liked' });
    } else if (contextId === 'downloaded') {
      navigate({ type: 'downloaded' });
    } else {
      navigate({ type: 'playlist', playlistId: contextId });
    }
  };

  return (
    <div className="h-screen w-screen sp-liquid-bg text-white flex flex-col overflow-hidden">
      <TopBar
        activeView={activeView}
        searchQuery={searchQuery}
        canGoBack={historyIndex > 0}
        canGoForward={historyIndex < history.length - 1}
        onBack={goBack}
        onForward={goForward}
        onNavigate={navigate}
        onSearchChange={setSearchQuery}
        onCreatePlaylist={handleOpenCreatePlaylist}
      />

      {/* Main 3-Pane Workspace */}
      <div className="relative flex-1 flex gap-2 px-2 overflow-hidden min-h-0">
        <div className="hidden md:flex">
          <Sidebar
            activeView={activeView}
            onNavigate={navigate}
            onCreatePlaylist={handleOpenCreatePlaylist}
          />
        </div>

        <main className="flex-1 sp-glass-panel rounded-xl overflow-y-auto sp-scroll min-w-0">
          {activeView.type === 'home' && <HomeView onNavigate={navigate} />}
          {activeView.type === 'search' && (
            <SearchView
              query={searchQuery}
              onQueryChange={setSearchQuery}
              onNavigate={navigate}
            />
          )}
          {activeView.type === 'liked' && (
            <PlaylistView mode="liked" onNavigate={navigate} />
          )}
          {activeView.type === 'downloaded' && (
            <PlaylistView mode="downloaded" onNavigate={navigate} />
          )}
          {activeView.type === 'playlist' && (
            <PlaylistView
              mode="playlist"
              playlistId={activeView.playlistId}
              onEditPlaylist={handleOpenEditPlaylist}
              onNavigate={navigate}
            />
          )}
          {activeView.type === 'library-manager' && (
            <LibraryManagerView onNavigate={navigate} />
          )}
        </main>

        <QueuePanel />
      </div>

      {/* Mobile Bottom Nav Bar */}
      <nav className="md:hidden flex items-center justify-around bg-[#121212] border-t border-white/10 py-1.5 text-[10px] font-medium text-[#b3b3b3]">
        <button
          onClick={() => navigate({ type: 'home' })}
          className={`flex flex-col items-center gap-0.5 px-3 py-1 ${
            activeView.type === 'home' ? 'text-white' : ''
          }`}
        >
          <HomeIcon active={activeView.type === 'home'} className="w-5 h-5" />
          <span>Home</span>
        </button>
        <button
          onClick={() => navigate({ type: 'search' })}
          className={`flex flex-col items-center gap-0.5 px-3 py-1 ${
            activeView.type === 'search' ? 'text-white' : ''
          }`}
        >
          <Search className="w-5 h-5" />
          <span>Search</span>
        </button>
        <button
          onClick={() => navigate({ type: 'liked' })}
          className={`flex flex-col items-center gap-0.5 px-3 py-1 ${
            activeView.type === 'liked' ? 'text-white' : ''
          }`}
        >
          <LibraryIcon active={activeView.type === 'liked'} className="w-5 h-5" />
          <span>Liked</span>
        </button>
        <button
          onClick={() => navigate({ type: 'library-manager' })}
          className={`flex flex-col items-center gap-0.5 px-3 py-1 ${
            activeView.type === 'library-manager' ? 'text-[#1DB954]' : ''
          }`}
        >
          <FolderUp className="w-5 h-5" />
          <span>Offline</span>
        </button>
      </nav>

      <PlayerBar onOpenPlaylistOrContext={handleOpenContext} />

      <PlaylistModal
        open={playlistModalOpen}
        playlist={editingPlaylist}
        onClose={() => setPlaylistModalOpen(false)}
        onSave={handleSavePlaylistModal}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};

export function App() {
  return (
    <AuthProvider>
      <LibraryProvider>
        <PlayerProvider>
          <SpotifyShell />
        </PlayerProvider>
      </LibraryProvider>
    </AuthProvider>
  );
}

export default App;
