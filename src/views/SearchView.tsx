import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Globe, Loader2, Pause, Play, Search } from 'lucide-react';
import { BROWSE_GENRES } from '../data/catalog';
import { useLibrary } from '../context/LibraryContext';
import { usePlayer } from '../context/PlayerContext';
import { searchOnlineWithArtist, type ArtistProfile } from '../lib/publicPlaylistApi';
import type { ActiveView, Track } from '../types/music';
import { FALLBACK_TRACK_COVER, handleCoverImageError } from '../utils/format';
import { PlaylistArtwork } from '../components/PlaylistArtwork';
import { TrackTable } from '../components/TrackTable';
import { DownloadedBadge } from '../components/SpotifyIcons';

interface SearchViewProps {
  query: string;
  onQueryChange: (q: string) => void;
  onNavigate: (view: ActiveView) => void;
}

export const SearchView: React.FC<SearchViewProps> = ({
  query,
  onQueryChange,
  onNavigate,
}) => {
  const { allTracks, playlists, isTrackDownloaded, searchOnline, prefetchTracks, pushToast } = useLibrary();
  const { currentTrack, isPlaying, playTrack } = usePlayer();

  const [onlineResults, setOnlineResults] = useState<Track[]>([]);
  const [artistProfile, setArtistProfile] = useState<ArtistProfile | null>(null);
  const [searchingOnline, setSearchingOnline] = useState(false);
  const searchSeqRef = useRef(0);

  const trimmed = query.trim().toLowerCase();

  useEffect(() => {
    const raw = query.trim();
    if (!raw || raw.startsWith(':') || raw.length < 2) {
      setOnlineResults([]);
      setArtistProfile(null);
      setSearchingOnline(false);
      return;
    }

    const seq = ++searchSeqRef.current;
    const timer = setTimeout(async () => {
      setSearchingOnline(true);
      try {
        const { tracks, artistProfile: profile } = await searchOnlineWithArtist(raw);
        if (searchSeqRef.current !== seq) return;
        setOnlineResults(tracks);
        setArtistProfile(profile);
        if (tracks.length > 0) {
          prefetchTracks(tracks.slice(0, 3));
        }
      } catch (err) {
        if (searchSeqRef.current !== seq) return;
        const msg = err instanceof Error ? err.message : 'Online search failed';
        pushToast(
          msg.includes('Failed to fetch')
            ? 'Local yt-dlp backend offline — start with "npm run dev".'
            : msg,
          'error'
        );
      } finally {
        if (searchSeqRef.current === seq) {
          setSearchingOnline(false);
        }
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [query, searchOnline, prefetchTracks, pushToast]);

  const matchingTracks = useMemo(() => {
    if (!trimmed) return [];
    if (trimmed === ':downloaded') {
      return allTracks.filter((t) => isTrackDownloaded(t.id));
    }
    if (trimmed === ':local') {
      return allTracks.filter((t) => t.source === 'local');
    }
    return allTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(trimmed) ||
        t.artist.toLowerCase().includes(trimmed) ||
        t.album.toLowerCase().includes(trimmed) ||
        t.genre.toLowerCase().includes(trimmed)
    );
  }, [allTracks, isTrackDownloaded, trimmed]);

  const matchingPlaylists = useMemo(() => {
    if (!trimmed || trimmed.startsWith(':')) return [];
    return playlists.filter(
      (p) =>
        p.name.toLowerCase().includes(trimmed) ||
        p.description.toLowerCase().includes(trimmed)
    );
  }, [playlists, trimmed]);

  const handleOnlineSearch = async () => {
    if (!query.trim() || query.trim().startsWith(':') || searchingOnline) return;
    setSearchingOnline(true);
    try {
      const tracks = await searchOnline(query.trim());
      setOnlineResults(tracks);
      if (tracks.length > 0) {
        prefetchTracks(tracks.slice(0, 3));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Online search failed';
      pushToast(
        msg.includes('Failed to fetch')
          ? 'Local yt-dlp backend offline — start with "npm run dev".'
          : msg,
        'error'
      );
    } finally {
      setSearchingOnline(false);
    }
  };

  const combinedTracks = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of matchingTracks) map.set(t.id, t);
    for (const t of onlineResults) {
      if (!map.has(t.id)) map.set(t.id, t);
    }
    return Array.from(map.values());
  }, [matchingTracks, onlineResults]);

  const topTrack = combinedTracks[0] ?? null;

  if (!trimmed) {
    return (
      <div className="px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-white">Browse all</h1>
          <div className="flex items-center gap-2">
            <button
              onClick={() => onQueryChange(':downloaded')}
              className="px-3.5 py-1.5 rounded-full bg-[#1DB954]/15 border border-[#1DB954]/40 text-[#1DB954] text-xs font-bold hover:bg-[#1DB954]/25 transition cursor-pointer"
            >
              Downloaded Offline
            </button>
            <button
              onClick={() => onQueryChange(':local')}
              className="px-3.5 py-1.5 rounded-full bg-white/10 text-white text-xs font-bold hover:bg-white/20 transition cursor-pointer"
            >
              Local Imports
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {BROWSE_GENRES.map((card) => (
            <button
              key={card.id}
              onClick={() => onQueryChange(card.query)}
              style={{ backgroundColor: card.color }}
              className="relative h-40 sm:h-44 rounded-lg p-4 text-left overflow-hidden hover:brightness-110 transition cursor-pointer group"
            >
              <span className="text-lg sm:text-xl font-extrabold text-white relative z-10">
                {card.title}
              </span>
              <img
                src={card.coverUrl}
                alt={card.title}
                className="absolute -bottom-2 -right-3 w-24 h-24 sm:w-28 sm:h-28 rounded-md shadow-2xl rotate-[24deg] group-hover:scale-105 transition-transform object-cover"
              />
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="px-4 sm:px-6 py-6 space-y-8">
      {/* Online Song Search Banner */}
      {!trimmed.startsWith(':') && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-[#181818] border border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#1DB954]/15 text-[#1DB954] flex items-center justify-center shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-white">
                Search any song online via local yt-dlp
              </p>
              <p className="text-xs text-[#b3b3b3]">
                Find tracks for &ldquo;{query}&rdquo; to stream ad-free, add to playlists, or download offline.
              </p>
            </div>
          </div>
          <button
            onClick={handleOnlineSearch}
            disabled={searchingOnline}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black font-bold text-xs sm:text-sm transition cursor-pointer disabled:opacity-60"
          >
            {searchingOnline ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Searching...
              </>
            ) : (
              <>
                <Search className="w-4 h-4" />
                Search Online
              </>
            )}
          </button>
        </div>
      )}

      {combinedTracks.length === 0 && matchingPlaylists.length === 0 ? (
        <div className="py-12 text-center space-y-3">
          <p className="text-lg font-bold text-white">
            No local matches yet for &ldquo;{query}&rdquo;
          </p>
          <p className="text-sm text-[#b3b3b3]">
            Click <strong className="text-white">Search Online</strong> above to fetch tracks from yt-dlp and add them to any playlist or download offline.
          </p>
        </div>
      ) : (
        <>
          {artistProfile && (
            <div className="flex items-center gap-4 p-5 rounded-2xl liquid-glass-panel border border-white/15">
              <img
                src={artistProfile.artworkUrl || FALLBACK_TRACK_COVER}
                onError={handleCoverImageError}
                alt={artistProfile.name}
                className="w-20 h-20 rounded-full object-cover shadow-xl border border-white/15 shrink-0"
              />
              <div className="min-w-0 space-y-1">
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#1DB954]/20 border border-[#1DB954]/40 text-[#1DB954] text-[11px] font-bold uppercase tracking-wider">
                  Artist Discography
                </span>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-white truncate">
                  {artistProfile.name}
                </h2>
                <p className="text-xs sm:text-sm text-[#b3b3b3]">
                  {artistProfile.genre} • {combinedTracks.length} songs available to stream &amp; download
                </p>
              </div>
            </div>
          )}

          {topTrack && (
            <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-6">
              <div className="space-y-3">
                <h2 className="text-xl font-bold text-white">Top result</h2>
                <div
                  onMouseEnter={() => prefetchTracks([topTrack])}
                  onClick={() => playTrack(topTrack, combinedTracks, 'Search Results')}
                  className="group relative p-5 rounded-lg bg-[#181818] hover:bg-[#282828] transition cursor-pointer space-y-4"
                >
                  <img
                    src={topTrack.coverUrl || FALLBACK_TRACK_COVER}
                    alt={topTrack.title}
                    onError={handleCoverImageError}
                    className="w-24 h-24 rounded-md shadow-xl object-cover"
                  />
                  <div className="space-y-1">
                    <p className="text-2xl font-extrabold text-white truncate">{topTrack.title}</p>
                    <div className="flex items-center gap-2 text-sm text-[#b3b3b3]">
                      <span>Song</span>
                      <span>•</span>
                      <span className="text-white font-medium truncate">{topTrack.artist}</span>
                      {isTrackDownloaded(topTrack.id) && <DownloadedBadge />}
                    </div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      playTrack(topTrack, combinedTracks, 'Search Results');
                    }}
                    className={`absolute bottom-5 right-5 w-12 h-12 rounded-full bg-[#1DB954] text-black flex items-center justify-center shadow-2xl transition-all cursor-pointer ${
                      currentTrack?.id === topTrack.id && isPlaying
                        ? 'opacity-100'
                        : 'opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0'
                    }`}
                  >
                    {currentTrack?.id === topTrack.id && isPlaying ? (
                      <Pause className="w-5 h-5 fill-current" />
                    ) : (
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <h2 className="text-xl font-bold text-white">Songs</h2>
                <TrackTable
                  tracks={combinedTracks.slice(0, 6)}
                  contextName="Search Results"
                  showAlbumColumn={false}
                />
              </div>
            </div>
          )}

          {combinedTracks.length > 6 && (
            <div className="space-y-3">
              <h2 className="text-xl font-bold text-white">All Matching Tracks</h2>
              <TrackTable tracks={combinedTracks} contextName="Search Results" />
            </div>
          )}

          {matchingPlaylists.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-xl font-bold text-white">Playlists</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
                {matchingPlaylists.map((pl) => (
                  <button
                    key={pl.id}
                    onClick={() => onNavigate({ type: 'playlist', playlistId: pl.id })}
                    className="p-3.5 rounded-lg bg-[#181818] hover:bg-[#242424] transition text-left space-y-3 cursor-pointer"
                  >
                    <PlaylistArtwork playlist={pl} className="w-full aspect-square rounded-md" />
                    <div>
                      <p className="text-sm font-bold text-white truncate">{pl.name}</p>
                      <p className="text-xs text-[#b3b3b3] truncate">By {pl.ownerName}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
