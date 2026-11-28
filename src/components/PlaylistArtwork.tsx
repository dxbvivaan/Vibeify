import React from 'react';
import { Music2 } from 'lucide-react';
import { useLibrary } from '../context/LibraryContext';
import type { Playlist } from '../types/music';
import { handleCoverImageError } from '../utils/format';

interface PlaylistArtworkProps {
  playlist: Playlist;
  className?: string;
  iconClassName?: string;
}

export const PlaylistArtwork: React.FC<PlaylistArtworkProps> = ({
  playlist,
  className = 'w-12 h-12 rounded',
  iconClassName = 'w-6 h-6',
}) => {
  const { tracksById } = useLibrary();

  if (playlist.coverUrl) {
    return (
      <img
        src={playlist.coverUrl}
        alt={playlist.name}
        onError={handleCoverImageError}
        className={`object-cover shrink-0 bg-[#282828] ${className}`}
      />
    );
  }

  const covers = playlist.trackIds
    .map((id) => tracksById.get(id)?.coverUrl)
    .filter((u): u is string => Boolean(u))
    .slice(0, 4);

  if (covers.length >= 4) {
    return (
      <div className={`grid grid-cols-2 grid-rows-2 overflow-hidden shrink-0 bg-[#282828] ${className}`}>
        {covers.map((src, i) => (
          <img key={i} src={src} alt="" onError={handleCoverImageError} className="w-full h-full object-cover" />
        ))}
      </div>
    );
  }

  if (covers.length > 0) {
    return (
      <img
        src={covers[0]}
        alt={playlist.name}
        onError={handleCoverImageError}
        className={`object-cover shrink-0 bg-[#282828] ${className}`}
      />
    );
  }

  return (
    <div
      className={`flex items-center justify-center shrink-0 bg-[#282828] text-[#7f7f7f] ${className}`}
    >
      <Music2 className={iconClassName} />
    </div>
  );
};
