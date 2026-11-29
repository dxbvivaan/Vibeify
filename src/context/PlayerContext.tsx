import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { apiUrl } from '../lib/apiConfig';
import {
  EQ_BANDS,
  EQ_PRESETS,
  loadSavedEqState,
  saveEqState,
  type EqPresetId,
} from '../lib/equalizer';
import { getOfflineAudioRecord } from '../lib/offlineStorage';
import { buildTrackStreamQuery } from '../lib/publicPlaylistApi';
import type { RepeatMode, Track } from '../types/music';
import { useLibrary } from './LibraryContext';

interface PlayerContextValue {
  currentTrack: Track | null;
  activeContextName: string;
  activeContextId: string | null;
  isPlaying: boolean;
  isLoadingAudio: boolean;
  playingFromOffline: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  manualQueue: Track[];
  upNextTracks: Track[];
  queueOpen: boolean;
  analyserRef: React.MutableRefObject<AnalyserNode | null>;
  eqEnabled: boolean;
  eqPreset: EqPresetId;
  eqGains: number[];
  toggleEq: () => void;
  selectEqPreset: (presetId: EqPresetId) => void;
  setEqBandGain: (index: number, db: number) => void;
  resetEq: () => void;
  setQueueOpen: React.Dispatch<React.SetStateAction<boolean>>;
  playTrack: (track: Track, contextTracks?: Track[], contextName?: string, contextId?: string | null) => void;
  togglePlayPause: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seekTo: (seconds: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  addToQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  clearManualQueue: () => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

function isSameOriginOrBlob(url: string): boolean {
  if (url.startsWith('blob:') || url.startsWith('/')) return true;
  try {
    return new URL(url, window.location.origin).origin === window.location.origin;
  } catch {
    return false;
  }
}

const rasterizedArtworkCache = new Map<string, string>();

async function resolveTouchBarArtwork(coverUrl?: string): Promise<MediaImage[]> {
  if (!coverUrl) return [];
  const absUrl = new URL(coverUrl, window.location.origin).href;
  const isSvg = /\.svg(\?|$)/i.test(coverUrl) || coverUrl.startsWith('data:image/svg+xml');
  if (!isSvg) {
    return [{ src: absUrl, sizes: '512x512', type: 'image/jpeg' }];
  }

  const cached = rasterizedArtworkCache.get(absUrl);
  if (cached) {
    return [{ src: cached, sizes: '256x256', type: 'image/png' }];
  }

  try {
    const pngUrl = await new Promise<string>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, 256, 256);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('SVG load failed'));
      img.src = absUrl;
    });
    rasterizedArtworkCache.set(absUrl, pngUrl);
    return [{ src: pngUrl, sizes: '256x256', type: 'image/png' }];
  } catch {
    return [{ src: absUrl, sizes: '512x512' }];
  }
}

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { allTracks, tracksById, recordPlay, prefetchTracks, pushToast } = useLibrary();

  const [currentTrackId, setCurrentTrackId] = useState<string | null>(
    () => allTracks[0]?.id ?? null
  );
  const [contextTrackIds, setContextTrackIds] = useState<string[]>(() =>
    allTracks.map((t) => t.id)
  );
  const [activeContextName, setActiveContextName] = useState<string>('Top 50 Hit Songs');
  const [activeContextId, setActiveContextId] = useState<string | null>('pl-top-50-hits');
  const [manualQueueIds, setManualQueueIds] = useState<string[]>([]);
  const [historyIds, setHistoryIds] = useState<string[]>([]);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [playingFromOffline, setPlayingFromOffline] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState<number>(() => {
    const saved = Number(localStorage.getItem('spotify_volume') || '0.8');
    return Number.isFinite(saved) ? Math.max(0, Math.min(1, saved)) : 0.8;
  });
  const [isMuted, setIsMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [queueOpen, setQueueOpen] = useState(false);

  const initialEq = useMemo(() => loadSavedEqState(), []);
  const [eqEnabled, setEqEnabled] = useState<boolean>(initialEq.enabled);
  const [eqPreset, setEqPreset] = useState<EqPresetId>(initialEq.preset);
  const [eqGains, setEqGains] = useState<number[]>(initialEq.gains);

  // Primary element wired to Web Audio Equalizer graph when EQ is enabled
  const webAudioElRef = useRef<HTMLAudioElement | null>(null);
  // Secondary element without MediaElementSource (for arbitrary third-party stream URLs lacking CORS)
  const externalElRef = useRef<HTMLAudioElement | null>(null);
  const activeElRef = useRef<HTMLAudioElement | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const eqFiltersRef = useRef<BiquadFilterNode[]>([]);
  const eqSourceConnectedRef = useRef(false);
  const currentObjectUrlRef = useRef<string | null>(null);
  const loadedTrackKeyRef = useRef<string | null>(null);
  const autoPlayNextLoadRef = useRef<boolean>(false);

  const currentTrack = useMemo(
    () => (currentTrackId ? tracksById.get(currentTrackId) ?? null : null),
    [currentTrackId, tracksById]
  );

  const manualQueue = useMemo(
    () => manualQueueIds.map((id) => tracksById.get(id)).filter((t): t is Track => Boolean(t)),
    [manualQueueIds, tracksById]
  );

  const upNextTracks = useMemo(() => {
    const list = contextTrackIds
      .map((id) => tracksById.get(id))
      .filter((t): t is Track => Boolean(t));
    if (!currentTrackId) return list;
    const idx = list.findIndex((t) => t.id === currentTrackId);
    if (idx === -1) return list;
    return list.slice(idx + 1);
  }, [contextTrackIds, currentTrackId, tracksById]);

  // Lazy Web Audio 6-band EQ + soft-limiter graph (only attached when EQ is enabled)
  const ensureEqGraph = useCallback(() => {
    const el = webAudioElRef.current;
    if (!el) return;
    if (!audioCtxRef.current) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      audioCtxRef.current = new Ctx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!eqSourceConnectedRef.current) {
      try {
        const src = ctx.createMediaElementSource(el);
        const filters = EQ_BANDS.map((band) => {
          const filter = ctx.createBiquadFilter();
          filter.type = band.type;
          filter.frequency.value = band.freq;
          filter.Q.value = 1.1;
          filter.gain.value = 0;
          return filter;
        });
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -3;
        compressor.knee.value = 12;
        compressor.ratio.value = 4;
        compressor.attack.value = 0.003;
        compressor.release.value = 0.15;

        let prev: AudioNode = src;
        for (const filter of filters) {
          prev.connect(filter);
          prev = filter;
        }
        prev.connect(compressor);
        compressor.connect(ctx.destination);

        eqFiltersRef.current = filters;
        eqSourceConnectedRef.current = true;
      } catch {
        // Already connected or unsupported
      }
    }
  }, []);

  const ensureAudioAnalyser = useCallback(() => {
    if (eqEnabled) ensureEqGraph();
  }, [ensureEqGraph, eqEnabled]);

  // Sync EQ gains smoothly & persist EQ settings
  useEffect(() => {
    saveEqState({ enabled: eqEnabled, preset: eqPreset, gains: eqGains });
    if (eqEnabled) {
      ensureEqGraph();
    }
    const ctx = audioCtxRef.current;
    const filters = eqFiltersRef.current;
    if (!ctx || filters.length === 0) return;

    filters.forEach((filter, idx) => {
      const targetGain = eqEnabled ? eqGains[idx] ?? 0 : 0;
      filter.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.015);
    });
  }, [ensureEqGraph, eqEnabled, eqGains, eqPreset]);

  const toggleEq = useCallback(() => {
    setEqEnabled((prev) => {
      const next = !prev;
      if (next) ensureEqGraph();
      return next;
    });
  }, [ensureEqGraph]);

  const selectEqPreset = useCallback(
    (presetId: EqPresetId) => {
      const preset = EQ_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      setEqPreset(presetId);
      setEqGains([...preset.gains]);
      if (presetId === 'flat') {
        setEqEnabled(false);
      } else {
        setEqEnabled(true);
        ensureEqGraph();
      }
    },
    [ensureEqGraph]
  );

  const setEqBandGain = useCallback(
    (index: number, db: number) => {
      const clamped = Math.max(-12, Math.min(12, db));
      setEqGains((prev) => {
        const next = [...prev];
        next[index] = clamped;
        return next;
      });
      setEqPreset('custom');
      setEqEnabled(true);
      ensureEqGraph();
    },
    [ensureEqGraph]
  );

  const resetEq = useCallback(() => {
    setEqPreset('flat');
    setEqGains([0, 0, 0, 0, 0, 0]);
    setEqEnabled(false);
  }, []);

  const nextTrackRef = useRef<() => void>(() => {});

  // Create persistent HTML5 <audio> elements once
  useEffect(() => {
    const primary = new Audio();
    primary.preload = 'none';
    primary.crossOrigin = 'anonymous';

    const external = new Audio();
    external.preload = 'none';

    webAudioElRef.current = primary;
    externalElRef.current = external;
    activeElRef.current = primary;

    const attachListeners = (el: HTMLAudioElement) => {
      const onTime = () => {
        if (activeElRef.current === el) {
          const t = el.currentTime || 0;
          setCurrentTime(t);
          if (t > 0) setIsLoadingAudio(false);
        }
      };
      const onMeta = () => {
        if (activeElRef.current === el) {
          setDuration(Number.isFinite(el.duration) ? el.duration : 0);
        }
      };
      const onPlay = () => {
        if (activeElRef.current === el) {
          setIsLoadingAudio(false);
          setIsPlaying(true);
        }
      };
      const onWaiting = () => {
        if (activeElRef.current === el) setIsLoadingAudio(true);
      };
      const onCanPlay = () => {
        if (activeElRef.current === el) setIsLoadingAudio(false);
      };
      const onPlaying = () => {
        if (activeElRef.current === el) {
          setIsLoadingAudio(false);
          setIsPlaying(true);
        }
      };
      const onPause = () => {
        if (activeElRef.current === el) setIsPlaying(false);
      };
      const onEnded = () => {
        if (activeElRef.current === el) {
          nextTrackRef.current();
        }
      };
      const onError = () => {
        if (activeElRef.current === el && el.src) {
          setIsLoadingAudio(false);
          setIsPlaying(false);
          pushToast(
            'Stream failed — ensure the local yt-dlp backend is running or download this track offline.',
            'error'
          );
        }
      };

      el.addEventListener('timeupdate', onTime);
      el.addEventListener('loadedmetadata', onMeta);
      el.addEventListener('durationchange', onMeta);
      el.addEventListener('play', onPlay);
      el.addEventListener('playing', onPlaying);
      el.addEventListener('waiting', onWaiting);
      el.addEventListener('canplay', onCanPlay);
      el.addEventListener('loadeddata', onCanPlay);
      el.addEventListener('pause', onPause);
      el.addEventListener('ended', onEnded);
      el.addEventListener('error', onError);

      return () => {
        el.removeEventListener('timeupdate', onTime);
        el.removeEventListener('loadedmetadata', onMeta);
        el.removeEventListener('durationchange', onMeta);
        el.removeEventListener('play', onPlay);
        el.removeEventListener('playing', onPlaying);
        el.removeEventListener('waiting', onWaiting);
        el.removeEventListener('canplay', onCanPlay);
        el.removeEventListener('loadeddata', onCanPlay);
        el.removeEventListener('pause', onPause);
        el.removeEventListener('ended', onEnded);
        el.removeEventListener('error', onError);
      };
    };

    const detachPrimary = attachListeners(primary);
    const detachExternal = attachListeners(external);

    return () => {
      detachPrimary();
      detachExternal();
      primary.pause();
      external.pause();
      if (currentObjectUrlRef.current) {
        URL.revokeObjectURL(currentObjectUrlRef.current);
      }
      audioCtxRef.current?.close().catch(() => {});
    };
  }, [pushToast]);

  // Sync volume & mute to both elements
  useEffect(() => {
    const effective = isMuted ? 0 : volume;
    if (webAudioElRef.current) webAudioElRef.current.volume = effective;
    if (externalElRef.current) externalElRef.current.volume = effective;
  }, [volume, isMuted]);

  // Load track audio source (IndexedDB blob first, then network stream fallback)
  useEffect(() => {
    let cancelled = false;

    async function loadCurrentTrack() {
      if (!currentTrack) return;
      const shouldAutoPlay = autoPlayNextLoadRef.current;

      // Avoid reloading if same track already loaded
      if (loadedTrackKeyRef.current === currentTrack.id && activeElRef.current?.src) {
        if (shouldAutoPlay) {
          autoPlayNextLoadRef.current = false;
          if (activeElRef.current === webAudioElRef.current) ensureAudioAnalyser();
          activeElRef.current.play().catch(() => {});
        }
        return;
      }

      setIsLoadingAudio(true);
      setCurrentTime(0);
      setDuration(currentTrack.duration || 0);

      webAudioElRef.current?.pause();
      externalElRef.current?.pause();

      if (currentObjectUrlRef.current) {
        URL.revokeObjectURL(currentObjectUrlRef.current);
        currentObjectUrlRef.current = null;
      }

      let srcUrl = '';
      let isOffline = false;

      try {
        const offlineRec = await getOfflineAudioRecord(currentTrack.id);
        if (cancelled) return;
        if (offlineRec?.blob && offlineRec.blob.size > 0) {
          const playableBlob =
            offlineRec.blob.type && offlineRec.blob.type !== 'application/octet-stream'
              ? offlineRec.blob
              : new Blob([offlineRec.blob], { type: offlineRec.mimeType || 'audio/mp4' });
          srcUrl = URL.createObjectURL(playableBlob);
          currentObjectUrlRef.current = srcUrl;
          isOffline = true;
        }
      } catch {
        // Fallback to stream
      }

      if (!srcUrl && (currentTrack.source === 'online' || currentTrack.source === 'spotify')) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setIsLoadingAudio(false);
          setIsPlaying(false);
          setPlayingFromOffline(false);
          pushToast('You are offline — download this track first to play it offline.', 'info');
          return;
        }
        const directTarget = buildTrackStreamQuery(currentTrack);
        if (directTarget) {
          srcUrl = apiUrl(`/api/stream?q=${encodeURIComponent(directTarget)}`);
        }
      } else if (!srcUrl && currentTrack.audioUrl) {
        srcUrl = currentTrack.audioUrl;
      }

      if (!srcUrl) {
        setIsLoadingAudio(false);
        setPlayingFromOffline(false);
        pushToast('Audio file missing from local storage.', 'error');
        return;
      }

      const usePrimary = isOffline || isSameOriginOrBlob(srcUrl);
      const targetEl = usePrimary ? webAudioElRef.current : externalElRef.current;
      const otherEl = usePrimary ? externalElRef.current : webAudioElRef.current;

      if (otherEl && otherEl.hasAttribute('src')) {
        otherEl.removeAttribute('src');
        otherEl.load();
      }
      if (!targetEl) return;

      activeElRef.current = targetEl;
      loadedTrackKeyRef.current = currentTrack.id;
      setPlayingFromOffline(isOffline);

      targetEl.preload = 'auto';
      if (targetEl.getAttribute('src') !== srcUrl) {
        targetEl.src = srcUrl;
        targetEl.load();
      }

      if (shouldAutoPlay) {
        autoPlayNextLoadRef.current = false;
        if (usePrimary) ensureAudioAnalyser();
        targetEl
          .play()
          .then(() => {
            if (!cancelled && activeElRef.current === targetEl) {
              setIsLoadingAudio(false);
              setIsPlaying(true);
            }
          })
          .catch(() => {
            if (!cancelled) {
              setIsLoadingAudio(false);
              setIsPlaying(false);
            }
          });
      } else {
        setIsLoadingAudio(false);
      }
    }

    loadCurrentTrack();
    return () => {
      cancelled = true;
    };
  }, [currentTrack, ensureAudioAnalyser, pushToast]);

  // Pre-warm the next 2 tracks in queue whenever the current track changes
  useEffect(() => {
    if (!currentTrack) return;
    const nextCandidates = [...manualQueue, ...upNextTracks].slice(0, 2);
    if (nextCandidates.length > 0) {
      prefetchTracks(nextCandidates);
    }
  }, [currentTrack, manualQueue, prefetchTracks, upNextTracks]);

  const playTrack = useCallback(
    (
      track: Track,
      contextTracks?: Track[],
      contextName = 'Library',
      contextId: string | null = null
    ) => {
      if (contextTracks && contextTracks.length > 0) {
        setContextTrackIds(contextTracks.map((t) => t.id));
      }
      setActiveContextName(contextName);
      setActiveContextId(contextId);

      if (currentTrackId === track.id) {
        const el = activeElRef.current;
        if (el) {
          if (el.paused) {
            if (el === webAudioElRef.current) ensureAudioAnalyser();
            el.play().catch(() => {});
          } else {
            el.pause();
          }
          return;
        }
      }

      if (currentTrackId) {
        setHistoryIds((prev) => [currentTrackId, ...prev].slice(0, 30));
      }
      ensureAudioAnalyser();
      loadedTrackKeyRef.current = null;
      autoPlayNextLoadRef.current = true;
      setCurrentTrackId(track.id);
      recordPlay(track.id);
    },
    [currentTrackId, ensureAudioAnalyser, recordPlay]
  );

  const togglePlayPause = useCallback(() => {
    const el = activeElRef.current;
    if (!currentTrack) {
      if (allTracks[0]) {
        playTrack(allTracks[0], allTracks, 'Royalty-Free Catalog');
      }
      return;
    }
    if (!el || !el.src) {
      autoPlayNextLoadRef.current = true;
      loadedTrackKeyRef.current = null;
      setCurrentTrackId(currentTrack.id);
      return;
    }
    if (el.paused) {
      if (el === webAudioElRef.current) ensureAudioAnalyser();
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [allTracks, currentTrack, ensureAudioAnalyser, playTrack]);

  const nextTrack = useCallback(() => {
    if (repeatMode === 'one' && activeElRef.current && currentTrack) {
      activeElRef.current.currentTime = 0;
      activeElRef.current.play().catch(() => {});
      return;
    }

    if (manualQueueIds.length > 0) {
      const [nextId, ...rest] = manualQueueIds;
      setManualQueueIds(rest);
      if (currentTrackId) setHistoryIds((prev) => [currentTrackId, ...prev].slice(0, 30));
      loadedTrackKeyRef.current = null;
      autoPlayNextLoadRef.current = true;
      setCurrentTrackId(nextId);
      recordPlay(nextId);
      return;
    }

    const pool = contextTrackIds.filter((id) => tracksById.has(id));
    if (pool.length === 0) return;

    if (shuffle && pool.length > 1) {
      const candidates = pool.filter((id) => id !== currentTrackId);
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      if (currentTrackId) setHistoryIds((prev) => [currentTrackId, ...prev].slice(0, 30));
      loadedTrackKeyRef.current = null;
      autoPlayNextLoadRef.current = true;
      setCurrentTrackId(pick);
      recordPlay(pick);
      return;
    }

    const idx = currentTrackId ? pool.indexOf(currentTrackId) : -1;
    const nextIdx = idx + 1;
    if (nextIdx < pool.length) {
      const nextId = pool[nextIdx];
      if (currentTrackId) setHistoryIds((prev) => [currentTrackId, ...prev].slice(0, 30));
      loadedTrackKeyRef.current = null;
      autoPlayNextLoadRef.current = true;
      setCurrentTrackId(nextId);
      recordPlay(nextId);
    } else if (repeatMode === 'all') {
      const nextId = pool[0];
      if (currentTrackId) setHistoryIds((prev) => [currentTrackId, ...prev].slice(0, 30));
      loadedTrackKeyRef.current = null;
      autoPlayNextLoadRef.current = true;
      setCurrentTrackId(nextId);
      recordPlay(nextId);
    } else {
      setIsPlaying(false);
    }
  }, [
    contextTrackIds,
    currentTrack,
    currentTrackId,
    manualQueueIds,
    recordPlay,
    repeatMode,
    shuffle,
    tracksById,
  ]);

  useEffect(() => {
    nextTrackRef.current = nextTrack;
  }, [nextTrack]);

  const prevTrack = useCallback(() => {
    const el = activeElRef.current;
    if (el && el.currentTime > 3) {
      el.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    if (historyIds.length > 0) {
      const [prevId, ...rest] = historyIds;
      setHistoryIds(rest);
      loadedTrackKeyRef.current = null;
      autoPlayNextLoadRef.current = true;
      setCurrentTrackId(prevId);
      return;
    }
    const pool = contextTrackIds.filter((id) => tracksById.has(id));
    if (pool.length === 0) return;
    const idx = currentTrackId ? pool.indexOf(currentTrackId) : 0;
    const prevIdx = (idx - 1 + pool.length) % pool.length;
    loadedTrackKeyRef.current = null;
    autoPlayNextLoadRef.current = true;
    setCurrentTrackId(pool[prevIdx]);
  }, [contextTrackIds, currentTrackId, historyIds, tracksById]);

  const seekTo = useCallback((seconds: number) => {
    const el = activeElRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(seconds, el.duration || seconds));
    el.currentTime = clamped;
    setCurrentTime(clamped);
  }, []);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    setIsMuted(clamped === 0);
    localStorage.setItem('spotify_volume', String(clamped));
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  const toggleShuffle = useCallback(() => {
    setShuffle((prev) => !prev);
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeatMode((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  }, []);

  const addToQueue = useCallback(
    (track: Track) => {
      setManualQueueIds((prev) => [...prev, track.id]);
      pushToast(`Added "${track.title}" to queue`, 'success');
    },
    [pushToast]
  );

  const removeFromQueue = useCallback((index: number) => {
    setManualQueueIds((prev) => prev.filter((_, idx) => idx !== index));
  }, []);

  const clearManualQueue = useCallback(() => {
    setManualQueueIds([]);
    pushToast('Cleared queue', 'info');
  }, [pushToast]);

  // MediaSession integration for macOS Touch Bar (Now Playing, Scrubber, Artwork & Media Keys)
  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    let cancelled = false;

    const updateMetadata = async () => {
      const artwork = await resolveTouchBarArtwork(currentTrack.coverUrl);
      if (cancelled) return;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album,
        artwork,
      });
    };
    updateMetadata().catch(() => {});

    const safeSetHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported actions in older browsers
      }
    };

    safeSetHandler('play', () => {
      const el = activeElRef.current;
      if (el?.paused) togglePlayPause();
    });
    safeSetHandler('pause', () => {
      const el = activeElRef.current;
      if (el && !el.paused) togglePlayPause();
    });
    safeSetHandler('stop', () => {
      const el = activeElRef.current;
      if (el) {
        el.pause();
        seekTo(0);
      }
    });
    safeSetHandler('nexttrack', () => nextTrack());
    safeSetHandler('previoustrack', () => prevTrack());
    safeSetHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        seekTo(details.seekTime);
      }
    });
    safeSetHandler('seekbackward', (details) => {
      const el = activeElRef.current;
      const offset = details.seekOffset || 10;
      seekTo((el?.currentTime || 0) - offset);
    });
    safeSetHandler('seekforward', (details) => {
      const el = activeElRef.current;
      const offset = details.seekOffset || 10;
      seekTo((el?.currentTime || 0) + offset);
    });

    return () => {
      cancelled = true;
    };
  }, [currentTrack, nextTrack, prevTrack, seekTo, togglePlayPause]);

  // Sync macOS Touch Bar playback state (playing/paused) & scrubber position
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = currentTrack
      ? isPlaying
        ? 'playing'
        : 'paused'
      : 'none';
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !('setPositionState' in navigator.mediaSession)) return;
    const effectiveDuration = duration || currentTrack?.duration || 0;
    if (!currentTrack || !Number.isFinite(effectiveDuration) || effectiveDuration <= 0) return;

    const clampedPos = Math.max(0, Math.min(effectiveDuration, currentTime));
    try {
      navigator.mediaSession.setPositionState({
        duration: effectiveDuration,
        playbackRate: activeElRef.current?.playbackRate || 1,
        position: clampedPos,
      });
    } catch {
      // Ignore transient state errors
    }
  }, [currentTime, currentTrack, duration]);

  // Global keyboard shortcuts (Space = play/pause, M = mute, Left/Right = seek 5s)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (isInput) return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === 'm' || e.key === 'M') {
        toggleMute();
      } else if (e.key === 'ArrowRight' && e.shiftKey) {
        nextTrack();
      } else if (e.key === 'ArrowLeft' && e.shiftKey) {
        prevTrack();
      } else if (e.key === 'ArrowRight') {
        seekTo(currentTime + 5);
      } else if (e.key === 'ArrowLeft') {
        seekTo(currentTime - 5);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentTime, nextTrack, prevTrack, seekTo, toggleMute, togglePlayPause]);

  return (
    <PlayerContext.Provider
      value={{
        currentTrack,
        activeContextName,
        activeContextId,
        isPlaying,
        isLoadingAudio,
        playingFromOffline,
        currentTime,
        duration,
        volume,
        isMuted,
        shuffle,
        repeatMode,
        manualQueue,
        upNextTracks,
        queueOpen,
        analyserRef,
        eqEnabled,
        eqPreset,
        eqGains,
        toggleEq,
        selectEqPreset,
        setEqBandGain,
        resetEq,
        setQueueOpen,
        playTrack,
        togglePlayPause,
        nextTrack,
        prevTrack,
        seekTo,
        setVolume,
        toggleMute,
        toggleShuffle,
        cycleRepeat,
        addToQueue,
        removeFromQueue,
        clearManualQueue,
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
};

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used inside PlayerProvider');
  return ctx;
}
