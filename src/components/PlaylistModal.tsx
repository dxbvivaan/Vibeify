import React, { useRef, useState } from 'react';
import { ImagePlus, Music2, X } from 'lucide-react';
import type { Playlist } from '../types/music';

interface PlaylistModalProps {
  open: boolean;
  playlist: Playlist | null;
  onClose: () => void;
  onSave: (data: {
    name: string;
    description: string;
    accentColor: string;
    coverUrl?: string;
  }) => void;
}

const ACCENT_SWATCHES = ['#1DB954', '#5038a0', '#be185d', '#0f766e', '#b45309', '#1d4ed8'];

const PlaylistModalForm: React.FC<Omit<PlaylistModalProps, 'open'>> = ({
  playlist,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState(playlist?.name || '');
  const [description, setDescription] = useState(playlist?.description || '');
  const [accentColor, setAccentColor] = useState(playlist?.accentColor || '#1DB954');
  const [coverUrl, setCoverUrl] = useState<string | undefined>(playlist?.coverUrl);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleCoverUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const size = 360;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
        setCoverUrl(canvas.toDataURL('image/jpeg', 0.82));
      }
      URL.revokeObjectURL(objectUrl);
    };
    img.src = objectUrl;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      name: name.trim() || 'My Playlist',
      description: description.trim(),
      accentColor,
      coverUrl,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-xl bg-[#282828] p-6 shadow-2xl border border-white/10 space-y-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-white">
            {playlist ? 'Edit details' : 'Create playlist'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-[#b3b3b3] hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-4">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="relative w-44 h-44 mx-auto sm:mx-0 rounded-md bg-[#181818] shadow-xl flex flex-col items-center justify-center overflow-hidden group shrink-0 border border-white/5 cursor-pointer"
          >
            {coverUrl ? (
              <img src={coverUrl} alt="Cover" className="w-full h-full object-cover" />
            ) : (
              <Music2 className="w-14 h-14 text-[#7f7f7f]" />
            )}
            <div className="absolute inset-0 bg-black/65 opacity-0 group-hover:opacity-100 transition flex flex-col items-center justify-center gap-1.5 text-white text-xs font-semibold">
              <ImagePlus className="w-6 h-6" />
              <span>Choose photo</span>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={handleCoverUpload}
              className="hidden"
            />
          </button>

          <div className="flex-1 flex flex-col gap-3">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#b3b3b3] mb-1">
                Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="My Awesome Playlist"
                maxLength={64}
                required
                className="w-full px-3 py-2 rounded bg-[#3e3e3e] text-sm text-white placeholder-[#a7a7a7] border border-transparent focus:border-white/30 focus:outline-none"
              />
            </div>

            <div className="flex-1">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#b3b3b3] mb-1">
                Description
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Add an optional description"
                rows={3}
                maxLength={200}
                className="w-full px-3 py-2 rounded bg-[#3e3e3e] text-sm text-white placeholder-[#a7a7a7] border border-transparent focus:border-white/30 focus:outline-none resize-none"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#b3b3b3]">
                Theme
              </span>
              <div className="flex items-center gap-1.5">
                {ACCENT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setAccentColor(hex)}
                    style={{ backgroundColor: hex }}
                    className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                      accentColor === hex ? 'ring-2 ring-white scale-110' : 'opacity-75 hover:opacity-100'
                    }`}
                    aria-label={`Select color ${hex}`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-full text-sm font-bold text-[#b3b3b3] hover:text-white cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-7 py-2.5 rounded-full bg-white hover:scale-105 text-black text-sm font-bold transition cursor-pointer"
          >
            Save
          </button>
        </div>
      </form>
    </div>
  );
};

export const PlaylistModal: React.FC<PlaylistModalProps> = ({
  open,
  playlist,
  onClose,
  onSave,
}) => {
  if (!open) return null;
  return (
    <PlaylistModalForm
      key={playlist?.id ?? 'new-playlist'}
      playlist={playlist}
      onClose={onClose}
      onSave={onSave}
    />
  );
};
