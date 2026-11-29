import { apiUrl } from './apiConfig';
import type {
  OfflineAudioRecord,
  OfflineStorageStats,
  StoredUserLibraryState,
  Track,
  TrackSource,
} from '../types/music';

const DB_NAME = 'spotify-replica-db';
const DB_VERSION = 1;
const STORE_AUDIO = 'audioBlobs';
const STORE_USER_TRACKS = 'userTracks';
const STORE_USER_STATE = 'userState';
const AUDIO_CACHE_NAME = 'spotify-offline-audio-v1';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        db.createObjectStore(STORE_AUDIO, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_USER_TRACKS)) {
        db.createObjectStore(STORE_USER_TRACKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_USER_STATE)) {
        db.createObjectStore(STORE_USER_STATE, { keyPath: 'uid' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function txRequest<T>(
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = executor(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      })
  );
}

export function generateDeterministicPeaks(seedStr: string, bars = 72): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const peaks: number[] = [];
  for (let i = 0; i < bars; i++) {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    const n = ((hash >>> 0) % 1000) / 1000;
    const envelope = Math.sin((i / bars) * Math.PI) * 0.25 + 0.75;
    peaks.push(Math.max(0.16, Math.min(1, (0.28 + n * 0.68) * envelope)));
  }
  return peaks;
}

export async function extractWaveformFromBlob(
  blob: Blob,
  seedFallback: string,
  bars = 72
): Promise<{ peaks: number[]; duration?: number }> {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return { peaks: generateDeterministicPeaks(seedFallback, bars) };
    }
    const ctx = new AudioCtx();
    try {
      const arrayBuf = await blob.arrayBuffer();
      const audioBuffer = await ctx.decodeAudioData(arrayBuf.slice(0));
      const channel = audioBuffer.getChannelData(0);
      const blockSize = Math.max(1, Math.floor(channel.length / bars));
      const peaks: number[] = [];
      let maxPeak = 0.01;

      for (let i = 0; i < bars; i++) {
        const start = i * blockSize;
        const end = Math.min(channel.length, start + blockSize);
        let sumSq = 0;
        let peak = 0;
        for (let j = start; j < end; j += Math.max(1, Math.floor((end - start) / 64))) {
          const val = Math.abs(channel[j]);
          sumSq += val * val;
          if (val > peak) peak = val;
        }
        const rms = Math.sqrt(sumSq / Math.max(1, Math.min(64, end - start)));
        const blended = rms * 0.65 + peak * 0.35;
        if (blended > maxPeak) maxPeak = blended;
        peaks.push(blended);
      }

      const normalized = peaks.map((p) => Math.max(0.14, Math.min(1, p / maxPeak)));
      return { peaks: normalized, duration: audioBuffer.duration };
    } finally {
      await ctx.close().catch(() => {});
    }
  } catch {
    return { peaks: generateDeterministicPeaks(seedFallback, bars) };
  }
}

export async function getOfflineAudioRecord(id: string): Promise<OfflineAudioRecord | undefined> {
  return txRequest<OfflineAudioRecord | undefined>(STORE_AUDIO, 'readonly', (s) => s.get(id));
}

export async function getAllOfflineAudioRecords(): Promise<OfflineAudioRecord[]> {
  return txRequest<OfflineAudioRecord[]>(STORE_AUDIO, 'readonly', (s) => s.getAll());
}

export async function saveOfflineAudioBlob(
  id: string,
  blob: Blob,
  sourceType: TrackSource,
  waveformPeaks?: number[]
): Promise<OfflineAudioRecord> {
  const peaks =
    waveformPeaks && waveformPeaks.length > 0
      ? waveformPeaks
      : (await extractWaveformFromBlob(blob, id)).peaks;

  const record: OfflineAudioRecord = {
    id,
    blob,
    mimeType: blob.type || 'audio/mp4',
    size: blob.size,
    downloadedAt: Date.now(),
    sourceType,
    waveformPeaks: peaks,
  };
  await txRequest(STORE_AUDIO, 'readwrite', (s) => s.put(record));
  return record;
}

async function readResponseBlobWithProgress(
  response: Response,
  fallbackMime: string,
  fallbackLength: number,
  onProgress?: (percent: number) => void
): Promise<Blob> {
  const contentLength = Number(response.headers.get('content-length') || fallbackLength || 0);
  const contentType = response.headers.get('content-type') || fallbackMime;

  if (response.body) {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        received += value.byteLength;
        if (contentLength > 0) {
          onProgress?.(Math.min(95, Math.max(12, Math.round((received / contentLength) * 90))));
        } else {
          onProgress?.(60);
        }
      }
    }
    const blobParts = chunks.map((c) => new Uint8Array(c).buffer);
    return new Blob(blobParts, { type: contentType });
  }
  return response.blob();
}

export async function downloadTrackToOffline(
  track: Track,
  onProgress?: (percent: number) => void
): Promise<OfflineAudioRecord> {
  if (!track.audioUrl) {
    throw new Error('Track has no streamable audio URL.');
  }

  onProgress?.(5);
  const response = await fetch(track.audioUrl);
  if (!response.ok) {
    throw new Error(`Download failed (${response.status})`);
  }

  // Mirror into browser Cache API as well for offline fetch resilience
  if ('caches' in window) {
    try {
      const cache = await caches.open(AUDIO_CACHE_NAME);
      await cache.put(track.audioUrl, response.clone());
    } catch {
      // Cache API might be unavailable in restricted contexts; IndexedDB remains primary
    }
  }

  const blob = await readResponseBlobWithProgress(
    response,
    track.mimeType || 'audio/mp4',
    track.fileSize || 0,
    onProgress
  );

  onProgress?.(98);
  const record = await saveOfflineAudioBlob(track.id, blob, track.source, track.waveformPeaks);
  onProgress?.(100);
  return record;
}

export async function downloadTrackViaBackend(
  track: Track,
  onProgress?: (percent: number) => void
): Promise<OfflineAudioRecord> {
  onProgress?.(6);
  const response = await fetch(apiUrl('/api/download'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      trackId: track.id,
      title: track.title,
      artist: track.artist,
      audioUrl: track.audioUrl,
    }),
  });

  if (!response.ok) {
    let errMsg = `Backend download failed (${response.status})`;
    try {
      const data = await response.json();
      if (data?.error) errMsg = data.error;
    } catch {
      // ignore
    }
    throw new Error(errMsg);
  }

  const blob = await readResponseBlobWithProgress(response, 'audio/mp4', 0, onProgress);
  onProgress?.(96);
  const { peaks } = await extractWaveformFromBlob(blob, track.id);
  const record = await saveOfflineAudioBlob(track.id, blob, track.source, peaks);
  onProgress?.(100);
  return record;
}

export async function removeOfflineAudio(trackId: string, audioUrl?: string): Promise<void> {
  await txRequest(STORE_AUDIO, 'readwrite', (s) => s.delete(trackId));
  if (audioUrl && 'caches' in window) {
    try {
      const cache = await caches.open(AUDIO_CACHE_NAME);
      await cache.delete(audioUrl);
    } catch {
      // ignore
    }
  }
}

export async function getAllUserTracks(): Promise<Track[]> {
  return txRequest<Track[]>(STORE_USER_TRACKS, 'readonly', (s) => s.getAll());
}

export async function saveUserTrack(track: Track): Promise<void> {
  await txRequest(STORE_USER_TRACKS, 'readwrite', (s) => s.put(track));
}

export async function deleteUserTrack(trackId: string): Promise<void> {
  await txRequest(STORE_USER_TRACKS, 'readwrite', (s) => s.delete(trackId));
  await removeOfflineAudio(trackId);
}

function readAudioDurationFallback(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio();
    const cleanup = () => {
      URL.revokeObjectURL(url);
      audio.src = '';
    };
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      const d = Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0;
      cleanup();
      resolve(d);
    };
    audio.onerror = () => {
      cleanup();
      resolve(0);
    };
    audio.src = url;
  });
}

function createLocalCoverSvgDataUrl(title: string, artist: string, color: string): string {
  const safeTitle = title.slice(0, 22).replace(/[<>&"]/g, '');
  const safeArtist = artist.slice(0, 26).replace(/[<>&"]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${color}"/><stop offset="100%" stop-color="#121212"/></linearGradient></defs><rect width="400" height="400" fill="url(#g)"/><circle cx="310" cy="95" r="95" fill="#1DB954" fill-opacity="0.22"/><rect x="28" y="28" width="98" height="26" rx="13" fill="#000" fill-opacity="0.5"/><text x="77" y="45" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" font-weight="700" fill="#1DB954">LOCAL AUDIO</text><text x="28" y="325" font-family="system-ui,sans-serif" font-size="24" font-weight="800" fill="#fff">${safeTitle}</text><text x="28" y="356" font-family="system-ui,sans-serif" font-size="16" font-weight="500" fill="#d4d4d8">${safeArtist}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const LOCAL_PALETTE = ['#065f46', '#1e3a8a', '#581c87', '#9a3412', '#831843', '#155e75'];

export async function importLocalAudioFile(file: File): Promise<Track> {
  const baseName = file.name.replace(/\.[^/.]+$/, '').replace(/_/g, ' ').trim();
  let artist = 'Local Artist';
  let title = baseName || 'Untitled Track';

  if (baseName.includes(' - ')) {
    const parts = baseName.split(' - ');
    artist = parts[0].trim() || 'Local Artist';
    title = parts.slice(1).join(' - ').trim() || title;
  }

  const id = `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const color = LOCAL_PALETTE[Math.abs(title.length + artist.length) % LOCAL_PALETTE.length];

  const { peaks, duration: decodedDuration } = await extractWaveformFromBlob(file, id);
  const fallbackDuration = decodedDuration ? Math.round(decodedDuration) : await readAudioDurationFallback(file);

  const track: Track = {
    id,
    title,
    artist,
    album: 'Local Files',
    genre: 'Local Import',
    duration: Math.max(1, fallbackDuration || 30),
    coverUrl: createLocalCoverSvgDataUrl(title, artist, color),
    accentColor: color,
    fileSize: file.size,
    source: 'local',
    addedAt: Date.now(),
    mimeType: file.type || 'audio/mpeg',
    waveformPeaks: peaks,
  };

  await saveOfflineAudioBlob(id, file, 'local', peaks);
  await saveUserTrack(track);
  return track;
}

export async function getUserLibraryState(uid: string): Promise<StoredUserLibraryState | undefined> {
  return txRequest<StoredUserLibraryState | undefined>(STORE_USER_STATE, 'readonly', (s) => s.get(uid));
}

export async function saveUserLibraryState(state: StoredUserLibraryState): Promise<void> {
  await txRequest(STORE_USER_STATE, 'readwrite', (s) => s.put(state));
}

export async function getOfflineStorageStats(): Promise<OfflineStorageStats> {
  const [records, userTracks] = await Promise.all([getAllOfflineAudioRecords(), getAllUserTracks()]);
  let totalBytes = 0;
  for (const r of records) {
    totalBytes += r.size || 0;
  }

  let cacheBytes = 0;
  if ('caches' in window) {
    try {
      const cache = await caches.open(AUDIO_CACHE_NAME);
      const keys = await cache.keys();
      for (const req of keys) {
        const res = await cache.match(req);
        if (res) {
          const buf = await res.clone().arrayBuffer();
          cacheBytes += buf.byteLength;
        }
      }
    } catch {
      // ignore
    }
  }

  return {
    downloadedCount: records.length,
    localTrackCount: userTracks.filter((t) => t.source === 'local').length,
    totalBytes,
    cacheBytes,
  };
}

export async function clearCatalogDownloads(): Promise<void> {
  const records = await getAllOfflineAudioRecords();
  for (const rec of records) {
    if (rec.sourceType !== 'local') {
      await txRequest(STORE_AUDIO, 'readwrite', (s) => s.delete(rec.id));
    }
  }
  if ('caches' in window) {
    try {
      await caches.delete(AUDIO_CACHE_NAME);
    } catch {
      // ignore
    }
  }
}
