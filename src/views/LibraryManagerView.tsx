import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Download,
  FileAudio,
  FolderUp,
  HardDrive,
  Link2,
  Loader2,
  Plus,
  Server,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useLibrary } from '../context/LibraryContext';
import type { ActiveView } from '../types/music';
import { formatBytes } from '../utils/format';
import { TrackTable } from '../components/TrackTable';

type ManagerTab = 'catalog' | 'local' | 'offline' | 'custom-url';

interface LibraryManagerViewProps {
  onNavigate?: (view: ActiveView) => void;
}

export const LibraryManagerView: React.FC<LibraryManagerViewProps> = ({ onNavigate }) => {
  const {
    catalogTracks,
    userTracks,
    allTracks,
    downloadedIds,
    downloadProgress,
    storageStats,
    backendHealth,
    isOnline,
    importLocalFiles,
    importPublicPlaylist,
    addCustomStreamTrack,
    downloadPlaylist,
    clearAllCatalogOffline,
  } = useLibrary();

  const [tab, setTab] = useState<ManagerTab>('catalog');
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [publicPlaylistUrl, setPublicPlaylistUrl] = useState('');
  const [importingPublic, setImportingPublic] = useState(false);

  const [streamTitle, setStreamTitle] = useState('');
  const [streamArtist, setStreamArtist] = useState('');
  const [streamUrl, setStreamUrl] = useState('');
  const [streamGenre, setStreamGenre] = useState('Electronic');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const localTracks = useMemo(
    () => userTracks.filter((t) => t.source === 'local'),
    [userTracks]
  );

  const offlineTracks = useMemo(
    () => allTracks.filter((t) => downloadedIds.has(t.id)),
    [allTracks, downloadedIds]
  );

  const handleFiles = async (files: FileList | File[]) => {
    setImporting(true);
    try {
      const added = await importLocalFiles(files);
      if (added.length > 0) {
        setTab('local');
      }
    } finally {
      setImporting(false);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      await handleFiles(e.dataTransfer.files);
    }
  };

  const handleAddStream = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!streamTitle.trim() || !streamUrl.trim()) return;
    await addCustomStreamTrack({
      title: streamTitle,
      artist: streamArtist,
      genre: streamGenre,
      audioUrl: streamUrl,
    });
    setStreamTitle('');
    setStreamArtist('');
    setStreamUrl('');
    setTab('offline');
  };

  const handleImportPublicPlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!publicPlaylistUrl.trim() || importingPublic) return;
    setImportingPublic(true);
    try {
      const imported = await importPublicPlaylist(publicPlaylistUrl);
      if (imported) {
        setPublicPlaylistUrl('');
        onNavigate?.({ type: 'playlist', playlistId: imported.id });
      }
    } finally {
      setImportingPublic(false);
    }
  };

  const isDownloadingAny = Object.keys(downloadProgress).length > 0;

  return (
    <div className="min-h-full pb-12">
      {/* Header */}
      <div
        className="px-4 sm:px-6 pt-8 pb-6 space-y-5"
        style={{
          background: 'linear-gradient(180deg, #14532d 0%, #0d2b1a 60%, #121212 100%)',
        }}
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1DB954]/20 border border-[#1DB954]/40 text-[#1DB954] text-xs font-bold uppercase tracking-wider">
                <HardDrive className="w-3.5 h-3.5" />
                IndexedDB &amp; Cache API Storage
              </span>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                  backendHealth.ytdlpOk
                    ? 'bg-[#1DB954]/15 border-[#1DB954]/35 text-[#1DB954]'
                    : 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                }`}
              >
                <Server className="w-3.5 h-3.5" />
                {backendHealth.ytdlpOk
                  ? `yt-dlp v${backendHealth.ytdlpVersion} Online`
                  : backendHealth.reachable
                  ? 'Backend Running (yt-dlp missing)'
                  : 'Local Backend Offline'}
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
              Local &amp; Cloud Library
            </h1>
            <p className="text-sm text-white/80 max-w-2xl">
              Import your own MP3, WAV, M4A, or OGG audio files directly into browser IndexedDB, or download any royalty-free track for true offline playback without ads.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() =>
                downloadPlaylist(
                  catalogTracks.map((t) => t.id),
                  'Royalty-Free Catalog'
                )
              }
              disabled={isDownloadingAny || !isOnline}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black font-bold text-xs sm:text-sm transition cursor-pointer disabled:opacity-50"
            >
              {isDownloadingAny ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              Download All Catalog
            </button>

            <button
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white text-black font-bold text-xs sm:text-sm hover:scale-105 transition cursor-pointer"
            >
              <FolderUp className="w-4 h-4" />
              Import MP3 / WAV
            </button>
          </div>
        </div>

        {/* Storage Metrics Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          <div className="p-3.5 rounded-lg bg-black/35 border border-white/10">
            <p className="text-[11px] uppercase tracking-wider text-[#b3b3b3] font-semibold">
              Offline Ready Tracks
            </p>
            <p className="text-xl font-bold text-[#1DB954] mt-1 tabular-nums">
              {storageStats.downloadedCount}
            </p>
          </div>
          <div className="p-3.5 rounded-lg bg-black/35 border border-white/10">
            <p className="text-[11px] uppercase tracking-wider text-[#b3b3b3] font-semibold">
              Local Imported Files
            </p>
            <p className="text-xl font-bold text-white mt-1 tabular-nums">
              {storageStats.localTrackCount}
            </p>
          </div>
          <div className="p-3.5 rounded-lg bg-black/35 border border-white/10">
            <p className="text-[11px] uppercase tracking-wider text-[#b3b3b3] font-semibold">
              IndexedDB Audio Vault
            </p>
            <p className="text-xl font-bold text-white mt-1 tabular-nums">
              {formatBytes(storageStats.totalBytes)}
            </p>
          </div>
          <div className="p-3.5 rounded-lg bg-black/35 border border-white/10 flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-[#b3b3b3] font-semibold">
                Cache API Mirror
              </p>
              <p className="text-xl font-bold text-white mt-1 tabular-nums">
                {formatBytes(storageStats.cacheBytes)}
              </p>
            </div>
            {storageStats.downloadedCount > storageStats.localTrackCount && (
              <button
                onClick={clearAllCatalogOffline}
                className="p-2 rounded-full bg-white/10 hover:bg-[#f15e6c]/25 text-[#b3b3b3] hover:text-[#fda4af] transition cursor-pointer"
                title="Clear downloaded catalog caches (keeps local files)"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Import Public Spotify Playlist + Drag & Drop Audio Import Zone */}
      <div className="px-4 sm:px-6 pt-5 space-y-4">
        <form
          onSubmit={handleImportPublicPlaylist}
          className="rounded-xl bg-[#181818] border border-white/10 p-4 sm:p-5 flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-[#1DB954]/15 text-[#1DB954] flex items-center justify-center shrink-0">
              <Link2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white">Import Public Spotify Playlist</p>
              <p className="text-xs text-[#b3b3b3]">
                Paste any public Spotify playlist link (even playlists you don&apos;t own) to import its tracklist.
              </p>
            </div>
          </div>
          <div className="flex flex-1 gap-2 sm:max-w-md sm:ml-auto">
            <input
              type="text"
              value={publicPlaylistUrl}
              onChange={(e) => setPublicPlaylistUrl(e.target.value)}
              placeholder="https://open.spotify.com/playlist/..."
              required
              className="flex-1 px-3 py-2 rounded-full bg-[#242424] border border-white/10 text-xs text-white placeholder-[#8e8e8e] focus:outline-none focus:border-[#1DB954]"
            />
            <button
              type="submit"
              disabled={importingPublic}
              className="px-4 py-2 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black font-bold text-xs shrink-0 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {importingPublic ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Importing
                </>
              ) : (
                'Import'
              )}
            </button>
          </div>
        </form>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`rounded-xl border-2 border-dashed p-6 transition cursor-pointer flex flex-col sm:flex-row items-center justify-between gap-4 ${
            dragging
              ? 'border-[#1DB954] bg-[#1DB954]/10'
              : 'border-white/15 bg-[#181818] hover:border-white/30 hover:bg-[#1f1f1f]'
          }`}
        >
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-[#1DB954]/15 text-[#1DB954] flex items-center justify-center shrink-0">
              {importing ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : (
                <UploadCloud className="w-6 h-6" />
              )}
            </div>
            <div>
              <p className="text-sm font-bold text-white">
                {importing
                  ? 'Decoding audio & saving into IndexedDB...'
                  : 'Drop MP3, WAV, M4A, OGG, or FLAC files here'}
              </p>
              <p className="text-xs text-[#b3b3b3] mt-0.5">
                Tip: Name files like <code className="text-white/90">Artist - Song Title.mp3</code> for automatic tag detection. Decodes real waveform peaks locally.
              </p>
            </div>
          </div>
          <span className="px-4 py-2 rounded-full bg-[#282828] text-xs font-bold text-white shrink-0">
            Browse files
          </span>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac"
            onChange={(e) => {
              if (e.target.files?.length) {
                handleFiles(e.target.files);
                e.target.value = '';
              }
            }}
            className="hidden"
          />
        </div>
      </div>

      {/* Tabs */}
      <div className="px-4 sm:px-6 pt-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3">
          {(
            [
              ['catalog', `Royalty-Free Catalog (${catalogTracks.length})`, Cloud],
              ['local', `Local Imports (${localTracks.length})`, FileAudio],
              ['offline', `Downloaded Offline (${offlineTracks.length})`, CheckCircle2],
              ['custom-url', 'Add Stream URL', Link2],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition cursor-pointer ${
                tab === id
                  ? 'bg-white text-black'
                  : 'bg-[#232323] text-[#d4d4d8] hover:bg-[#2c2c2c] hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {tab === 'catalog' && (
          <TrackTable
            tracks={catalogTracks}
            contextName="Royalty-Free Catalog"
            emptyMessage="No catalog tracks available."
          />
        )}

        {tab === 'local' && (
          <TrackTable
            tracks={localTracks}
            contextName="Local Audio Imports"
            emptyMessage="No local MP3/WAV files imported yet. Drop audio files above to store them offline in IndexedDB."
          />
        )}

        {tab === 'offline' && (
          <TrackTable
            tracks={offlineTracks}
            contextName="Downloaded Offline Vault"
            emptyMessage="No tracks downloaded yet. Click Download next to any song to cache its audio in IndexedDB."
          />
        )}

        {tab === 'custom-url' && (
          <form
            onSubmit={handleAddStream}
            className="max-w-xl rounded-xl bg-[#181818] border border-white/10 p-6 space-y-4"
          >
            <div>
              <h2 className="text-lg font-bold text-white">Add External Royalty-Free Stream</h2>
              <p className="text-xs text-[#b3b3b3] mt-1">
                Paste any direct CORS-enabled MP3, WAV, OGG, or M4A URL to stream it in the player or download it into IndexedDB.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#b3b3b3] mb-1">
                  Track Title *
                </label>
                <input
                  type="text"
                  required
                  value={streamTitle}
                  onChange={(e) => setStreamTitle(e.target.value)}
                  placeholder="e.g. Sunset Synth Demo"
                  className="w-full px-3 py-2 rounded bg-[#282828] text-sm text-white placeholder-[#71717a] focus:outline-none focus:ring-1 focus:ring-[#1DB954]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#b3b3b3] mb-1">
                  Artist
                </label>
                <input
                  type="text"
                  value={streamArtist}
                  onChange={(e) => setStreamArtist(e.target.value)}
                  placeholder="e.g. Creative Commons Artist"
                  className="w-full px-3 py-2 rounded bg-[#282828] text-sm text-white placeholder-[#71717a] focus:outline-none focus:ring-1 focus:ring-[#1DB954]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#b3b3b3] mb-1">
                  Direct Audio URL *
                </label>
                <input
                  type="url"
                  required
                  value={streamUrl}
                  onChange={(e) => setStreamUrl(e.target.value)}
                  placeholder="https://example.com/track.mp3"
                  className="w-full px-3 py-2 rounded bg-[#282828] text-sm text-white placeholder-[#71717a] focus:outline-none focus:ring-1 focus:ring-[#1DB954]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#b3b3b3] mb-1">
                  Genre
                </label>
                <input
                  type="text"
                  value={streamGenre}
                  onChange={(e) => setStreamGenre(e.target.value)}
                  className="w-full px-3 py-2 rounded bg-[#282828] text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#1DB954]"
                />
              </div>
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black font-bold text-sm transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add to Cloud Library
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
