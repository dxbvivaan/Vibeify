import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import { registerLibraryRoutes } from './library.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

const PORT = Number(process.env.API_PORT || 3001);
const HOST = process.env.API_HOST || '127.0.0.1';
const LOCAL_YTDLP_EXE = path.join(__dirname, 'bin', 'yt-dlp.exe');
const LOCAL_YTDLP_BUNDLE = path.join(__dirname, 'bin', 'yt-dlp-bundle', 'yt-dlp_macos');
const LOCAL_YTDLP = path.join(__dirname, 'bin', 'yt-dlp');
const FALLBACK_COVER = '/covers/midnight-rain-lofi.svg';
const AUDIO_FORMAT_SELECTOR = 'bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio';
const YTM_SONGS_PARAMS = 'EgWKAQIIAWoKEAMQBBAJEAoQBQ%3D%3D';
const YTM_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function resolveYtDlpBinary() {
  if (process.platform === 'win32' && fs.existsSync(LOCAL_YTDLP_EXE)) return LOCAL_YTDLP_EXE;
  if (fs.existsSync(LOCAL_YTDLP_BUNDLE)) return LOCAL_YTDLP_BUNDLE;
  if (fs.existsSync(LOCAL_YTDLP)) return LOCAL_YTDLP;
  return process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
}

const YTDLP_BIN = resolveYtDlpBinary();
let cachedYtdlpVersion = null;

const STREAM_TTL_MS = 20 * 60 * 1000;
const SEARCH_TTL_MS = 5 * 60 * 1000;
const COVER_TTL_MS = 60 * 60 * 1000;
const HEAD_BUFFER_BYTES = 512 * 1024;
const MAX_STREAM_CACHE = 200;
const MAX_HEAD_CACHE = 48;
const MAX_PREFETCH_CONCURRENCY = 2;
const MAX_PREFETCH_QUEUE = 12;

const streamCache = new Map();
const searchCache = new Map();
const coverCache = new Map();
const queryVideoCache = new Map();
const audioHeadCache = new Map();

const inflightStreamResolves = new Map();
const inflightHeadWarms = new Map();
const inflightCovers = new Map();

const prefetchQueue = [];
const prefetchPendingKeys = new Set();
let activePrefetchWorkers = 0;

function setLru(map, key, value, maxSize) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > maxSize) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

async function mapConcurrent(items, concurrency, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  const worker = async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await fn(items[idx], idx);
    }
  };
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

function mimeFromExt(ext) {
  const lower = (ext || '').toLowerCase();
  if (lower === 'm4a' || lower === 'mp4' || lower === 'aac') return 'audio/mp4';
  if (lower === 'webm') return 'audio/webm';
  if (lower === 'opus' || lower === 'ogg') return 'audio/ogg';
  if (lower === 'mp3') return 'audio/mpeg';
  return 'audio/mp4';
}

export function cleanSearchTerms(title, artist = '') {
  const cleanTitle = String(title || '')
    .replace(/\s*[\[(](?:feat\.?|ft\.?|with|from|remix|remaster|deluxe)[^\])]*[\])]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  const primaryArtist = String(artist || '')
    .split(/[,;&]/)[0]
    .trim();
  return `${cleanTitle || title} ${primaryArtist}`.trim();
}

function extractYouTubeVideoId(input) {
  const s = String(input || '').trim();
  if (!s.startsWith('http://') && !s.startsWith('https://')) return null;
  try {
    const u = new URL(s);
    if (u.hostname.includes('youtube.com') || u.hostname.includes('music.youtube.com')) {
      return u.searchParams.get('v');
    }
    if (u.hostname === 'youtu.be') {
      return u.pathname.replace(/^\//, '').split('/')[0] || null;
    }
  } catch {
    return null;
  }
  return null;
}

function canonicalStreamKey(query) {
  const clean = String(query || '').trim();
  const vid = extractYouTubeVideoId(clean);
  if (vid) return `yt:${vid}`;
  const stripped = clean
    .replace(/\bofficial audio\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return `q:${stripped || clean.toLowerCase()}`;
}

function upgradeYtmThumbUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (raw.includes('googleusercontent.com')) {
    return raw.replace(/=w\d+-h\d+[^=]*$/, '=w544-h544-l90-rj');
  }
  return raw;
}

function upgradeSpotifyArtworkUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  return raw.replace('ab67616d00001e02', 'ab67616d0000b273');
}

function parseDurationSec(str) {
  const parts = String(str || '').trim().split(':').map(Number);
  if (parts.length < 2 || parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

async function searchYouTubeMusic(query, limit = 10) {
  const res = await fetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': YTM_USER_AGENT,
    },
    body: JSON.stringify({
      query,
      params: YTM_SONGS_PARAMS,
      context: {
        client: {
          clientName: 'WEB_REMIX',
          clientVersion: '1.20250101.01.00',
        },
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`YouTube Music search returned ${res.status}`);
  }

  const data = await res.json();
  const tabs = data?.contents?.tabbedSearchResultsRenderer?.tabs || [];
  const sections = tabs[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
  const tracks = [];
  const seen = new Set();

  for (const section of sections) {
    const shelfContents = section?.musicShelfRenderer?.contents || [];
    for (const item of shelfContents) {
      const m = item?.musicResponsiveListItemRenderer;
      const vid = m?.playlistItemData?.videoId;
      if (!vid || seen.has(vid)) continue;
      seen.add(vid);

      const thumbs = m?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
      const flex = (m?.flexColumns || []).map((fc) =>
        (fc.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [])
          .map((r) => r.text)
          .join('')
          .trim()
      );

      const title = flex[0];
      if (!title) continue;

      const metaParts = (flex[1] || '')
        .split(' • ')
        .map((s) => s.trim())
        .filter(Boolean);

      let duration = 180;
      if (metaParts.length && /^\d+:\d{2}(?::\d{2})?$/.test(metaParts[metaParts.length - 1])) {
        duration = parseDurationSec(metaParts.pop()) || 180;
      }
      if (metaParts.length >= 2 && /^(Song|Video|Single|EP)$/i.test(metaParts[0])) {
        metaParts.shift();
      }

      const artist = metaParts[0] || 'Unknown Artist';
      const album = metaParts[1] || 'Single';
      const coverUrl =
        upgradeYtmThumbUrl(thumbs[thumbs.length - 1]?.url || thumbs[0]?.url) || FALLBACK_COVER;

      tracks.push({
        id: `yt-${vid}`,
        title,
        artist,
        album,
        genre: 'Online Audio',
        duration,
        audioUrl: `https://www.youtube.com/watch?v=${vid}`,
        coverUrl,
        accentColor: '#1DB954',
        source: 'online',
      });

      if (tracks.length >= limit) return tracks;
    }
  }

  return tracks;
}

async function resolveWatchUrlFromQuery(rawQuery) {
  const clean = String(rawQuery || '').trim();
  if (!clean) return '';
  if (clean.startsWith('http://') || clean.startsWith('https://')) {
    return clean;
  }

  const normalized = clean
    .replace(/\bofficial audio\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  const simplified = cleanSearchTerms(normalized) || normalized;
  const cacheKey = simplified.toLowerCase();

  const cached = queryVideoCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.url;
  }

  try {
    const matches = await searchYouTubeMusic(simplified, 1);
    if (matches[0]?.audioUrl) {
      setLru(queryVideoCache, cacheKey, { url: matches[0].audioUrl, expiresAt: Date.now() + STREAM_TTL_MS }, MAX_STREAM_CACHE);
      return matches[0].audioUrl;
    }
  } catch {
    // Fallback to yt-dlp search below
  }

  return `ytsearch1:${simplified} official audio`;
}

async function resolveStreamMeta(query) {
  const key = canonicalStreamKey(query);
  const cached = streamCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }

  const inflight = inflightStreamResolves.get(key);
  if (inflight) {
    return inflight;
  }

  const work = (async () => {
    const target = await resolveWatchUrlFromQuery(query);
    const isDirectUrl = target.startsWith('http://') || target.startsWith('https://');
    const args = [
      '--no-playlist',
      '--no-warnings',
      '--no-check-certificates',
      '--use-extractors',
      isDirectUrl ? 'youtube' : 'youtube,youtube:search',
      '-f',
      AUDIO_FORMAT_SELECTOR,
      '--print',
      '%(.{url,ext,duration,filesize,filesize_approx,title,http_headers})j',
      target,
    ];

    const runTarget = async (cmdArgs) => {
      const { stdout } = await execFileAsync(YTDLP_BIN, cmdArgs, {
        maxBuffer: 8 * 1024 * 1024,
        timeout: 45000,
      });
      const firstLine = stdout.trim().split('\n')[0];
      const entry = JSON.parse(firstLine);
      if (!entry || !entry.url) {
        throw new Error('No playable audio stream matched that query.');
      }
      return entry;
    };

    let entry;
    try {
      entry = await runTarget(args);
    } catch {
      const simplified = cleanSearchTerms(String(query).replace(/\bofficial audio\b/gi, ''));
      if (!simplified) throw new Error('Could not resolve playable audio stream.');
      const fallbackArgs = [
        '--no-playlist',
        '--no-warnings',
        '--no-check-certificates',
        '--use-extractors',
        'youtube,youtube:search',
        '-f',
        AUDIO_FORMAT_SELECTOR,
        '--print',
        '%(.{url,ext,duration,filesize,filesize_approx,title,http_headers})j',
        `ytsearch1:${simplified}`,
      ];
      entry = await runTarget(fallbackArgs);
    }

    const totalSize = Number(entry.filesize || entry.filesize_approx || 0) || 0;
    const record = {
      key,
      url: entry.url,
      ext: entry.ext || 'm4a',
      mimeType: mimeFromExt(entry.ext),
      headers: entry.http_headers || {},
      title: entry.title || query,
      duration: entry.duration || 0,
      totalSize,
      expiresAt: Date.now() + STREAM_TTL_MS,
    };
    setLru(streamCache, key, record, MAX_STREAM_CACHE);
    return record;
  })();

  inflightStreamResolves.set(key, work);
  try {
    return await work;
  } finally {
    inflightStreamResolves.delete(key);
  }
}

function parseTotalSizeFromContentRange(contentRange) {
  if (!contentRange) return 0;
  const match = String(contentRange).match(/bytes \d+-\d+\/(\d+)/i);
  return match ? Number(match[1]) || 0 : 0;
}

async function warmAudioHead(meta) {
  const existing = audioHeadCache.get(meta.key);
  if (existing && existing.expiresAt > Date.now()) {
    return existing;
  }

  const inflight = inflightHeadWarms.get(meta.key);
  if (inflight) {
    return inflight;
  }

  const task = (async () => {
    try {
      const upstream = await fetch(meta.url, {
        headers: {
          ...meta.headers,
          Range: `bytes=0-${HEAD_BUFFER_BYTES - 1}`,
        },
      });
      if (!upstream.ok && upstream.status !== 206) {
        return null;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length === 0) return null;

      const parsedTotal = parseTotalSizeFromContentRange(upstream.headers.get('content-range'));
      const totalSize =
        parsedTotal ||
        (upstream.status === 200 ? Number(upstream.headers.get('content-length')) || buf.length : meta.totalSize) ||
        0;

      if (totalSize > 0 && !meta.totalSize) {
        meta.totalSize = totalSize;
      }

      const record = {
        buffer: buf,
        totalSize,
        contentType: upstream.headers.get('content-type') || meta.mimeType,
        expiresAt: meta.expiresAt,
      };
      setLru(audioHeadCache, meta.key, record, MAX_HEAD_CACHE);
      return record;
    } catch {
      return null;
    }
  })();

  inflightHeadWarms.set(meta.key, task);
  try {
    return await task;
  } finally {
    inflightHeadWarms.delete(meta.key);
  }
}

function parseRangeHeader(rangeHeader, totalSize) {
  if (!rangeHeader) return { hasRange: false, start: 0, end: undefined };
  const match = String(rangeHeader).match(/bytes=(\d*)-(\d*)/i);
  if (!match) return { hasRange: false, start: 0, end: undefined };
  const start = match[1] ? Number(match[1]) : 0;
  let end = match[2] ? Number(match[2]) : undefined;
  if (totalSize > 0 && end !== undefined && end >= totalSize) {
    end = totalSize - 1;
  }
  return { hasRange: true, start: Number.isFinite(start) ? start : 0, end };
}

function drainPrefetchQueue() {
  while (activePrefetchWorkers < MAX_PREFETCH_CONCURRENCY && prefetchQueue.length > 0) {
    const nextItem = prefetchQueue.shift();
    if (!nextItem) continue;
    activePrefetchWorkers++;
    (async () => {
      try {
        const meta = await resolveStreamMeta(nextItem.q);
        await warmAudioHead(meta);
      } catch {
        // Ignore background prefetch errors
      } finally {
        prefetchPendingKeys.delete(nextItem.key);
        activePrefetchWorkers--;
        drainPrefetchQueue();
      }
    })();
  }
}

function enqueuePrefetchQueries(queries) {
  for (const raw of queries) {
    const q = String(raw || '').trim();
    if (!q) continue;
    const key = canonicalStreamKey(q);
    const cachedStream = streamCache.get(key);
    const cachedHead = audioHeadCache.get(key);
    if (
      cachedStream &&
      cachedStream.expiresAt > Date.now() &&
      cachedHead &&
      cachedHead.expiresAt > Date.now()
    ) {
      continue;
    }
    if (prefetchPendingKeys.has(key) || inflightStreamResolves.has(key)) {
      continue;
    }

    if (prefetchQueue.length >= MAX_PREFETCH_QUEUE) {
      const dropped = prefetchQueue.shift();
      if (dropped) prefetchPendingKeys.delete(dropped.key);
    }
    prefetchPendingKeys.add(key);
    prefetchQueue.push({ key, q });
  }
  drainPrefetchQueue();
}

async function fetchSpotifyTrackCover(spotifyTrackId) {
  const key = `sp:${spotifyTrackId}`;
  const cached = coverCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.url;
  }

  const inflight = inflightCovers.get(key);
  if (inflight) return inflight;

  const task = (async () => {
    try {
      const r = await fetch(
        `https://open.spotify.com/oembed?url=${encodeURIComponent(
          `https://open.spotify.com/track/${spotifyTrackId}`
        )}`
      );
      if (!r.ok) return '';
      const data = await r.json();
      const hd = upgradeSpotifyArtworkUrl(data?.thumbnail_url);
      if (hd) {
        coverCache.set(key, { url: hd, expiresAt: Date.now() + COVER_TTL_MS });
      }
      return hd;
    } catch {
      return '';
    }
  })();

  inflightCovers.set(key, task);
  try {
    return await task;
  } finally {
    inflightCovers.delete(key);
  }
}

async function fetchSongBannerByQuery(title, artist = '') {
  const cleanQ = cleanSearchTerms(title, artist);
  if (!cleanQ) return '';
  const key = `q:${cleanQ.toLowerCase()}`;
  const cached = coverCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.url;
  }

  const inflight = inflightCovers.get(key);
  if (inflight) return inflight;

  const task = (async () => {
    try {
      const ytm = await searchYouTubeMusic(cleanQ, 1);
      const thumb = ytm[0]?.coverUrl;
      if (thumb && thumb !== FALLBACK_COVER) {
        coverCache.set(key, { url: thumb, expiresAt: Date.now() + COVER_TTL_MS });
        return thumb;
      }
    } catch {
      // Try Deezer fallback below
    }

    try {
      const d = await fetch(
        `https://api.deezer.com/search?limit=1&q=${encodeURIComponent(cleanQ)}`
      ).then((r) => (r.ok ? r.json() : null));
      const cover = d?.data?.[0]?.album?.cover_big || d?.data?.[0]?.album?.cover_medium || '';
      if (cover) {
        coverCache.set(key, { url: cover, expiresAt: Date.now() + COVER_TTL_MS });
        return cover;
      }
    } catch {
      // ignore
    }

    return '';
  })();

  inflightCovers.set(key, task);
  try {
    return await task;
  } finally {
    inflightCovers.delete(key);
  }
}

async function resolveTrackCoverArt({ id, title, artist }) {
  const cleanId = String(id || '').trim();
  if (/^[a-zA-Z0-9]{22}$/.test(cleanId)) {
    const spCover = await fetchSpotifyTrackCover(cleanId);
    if (spCover) return spCover;
  }
  return fetchSongBannerByQuery(title, artist);
}

function extractSpotifyPlaylistId(input) {
  const trimmed = String(input || '').trim();
  if (!trimmed) return null;

  const uriMatch = trimmed.match(/spotify:playlist:([a-zA-Z0-9]+)/);
  if (uriMatch) return uriMatch[1];

  const urlMatch = trimmed.match(/open\.spotify\.com\/(?:embed\/)?playlist\/([a-zA-Z0-9]+)/);
  if (urlMatch) return urlMatch[1];

  if (/^[a-zA-Z0-9]{16,32}$/.test(trimmed)) return trimmed;
  return null;
}

const app = express();
app.use(
  cors({
    origin: [
      'http://127.0.0.1:5173',
      'http://localhost:5173',
      `http://127.0.0.1:${PORT}`,
      `http://localhost:${PORT}`,
      'capacitor://localhost',
      'ionic://localhost',
      'http://localhost',
      'https://localhost',
    ],
    credentials: true,
  })
);
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', async (_req, res) => {
  let ytdlpVersion = cachedYtdlpVersion;
  let ytdlpOk = Boolean(cachedYtdlpVersion);
  if (!ytdlpOk) {
    try {
      const { stdout } = await execFileAsync(YTDLP_BIN, ['--version'], { timeout: 35000 });
      ytdlpVersion = stdout.trim();
      cachedYtdlpVersion = ytdlpVersion;
      ytdlpOk = true;
    } catch {
      ytdlpOk = false;
    }
  }

  const distIndex = path.join(ROOT_DIR, 'dist', 'index.html');
  res.json({
    ok: true,
    app: 'vibeify',
    distReady: process.env.SERVE_DIST === '1' && fs.existsSync(distIndex),
    ytdlpOk,
    ytdlpBin: YTDLP_BIN,
    ytdlpVersion,
  });
});

// Fast online song search via YouTube Music (with yt-dlp fallback) + full artist discography lookup
const lyricsCache = new Map();

function parseLrcLyrics(lrcText) {
  const lines = [];
  for (const rawLine of String(lrcText || '').split('\n')) {
    const match = rawLine.match(/^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/);
    if (!match) continue;
    const mins = Number(match[1]);
    const secs = Number(match[2]);
    const msStr = (match[3] || '0').padEnd(3, '0').slice(0, 3);
    const timeSec = mins * 60 + secs + Number(msStr) / 1000;
    const text = match[4].trim();
    if (text) {
      lines.push({ timeSec, text });
    }
  }
  return lines;
}

async function fetchArtistDiscography(query) {
  const clean = query.trim();
  if (clean.length < 2) return null;
  try {
    const artistRes = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(clean)}&entity=musicArtist&limit=1`
    );
    if (!artistRes.ok) return null;
    const artistData = await artistRes.json();
    const artist = artistData?.results?.[0];
    if (!artist?.artistId || !artist?.artistName) return null;

    const qLower = clean.toLowerCase();
    const aLower = artist.artistName.toLowerCase();
    if (aLower !== qLower && !aLower.includes(qLower) && !qLower.includes(aLower)) {
      return null;
    }

    const songsRes = await fetch(
      `https://itunes.apple.com/lookup?id=${artist.artistId}&entity=song&limit=100`
    );
    if (!songsRes.ok) return null;
    const songsData = await songsRes.json();
    const rawSongs = (songsData?.results || []).filter(
      (r) => r.wrapperType === 'track' && r.kind === 'song' && r.trackName
    );
    if (rawSongs.length === 0) return null;

    const seenTitles = new Set();
    const tracks = [];
    for (const item of rawSongs) {
      const titleKey = item.trackName.trim().toLowerCase();
      if (seenTitles.has(titleKey)) continue;
      seenTitles.add(titleKey);
      const art = item.artworkUrl100
        ? item.artworkUrl100.replace(/\/\d+x\d+bb\./, '/544x544bb.')
        : FALLBACK_COVER;
      tracks.push({
        id: `itunes-${item.trackId}`,
        title: item.trackName,
        artist: item.artistName || artist.artistName,
        album: item.collectionName || 'Single',
        genre: item.primaryGenreName || artist.primaryGenreName || 'Music',
        duration: Math.max(1, Math.round((item.trackTimeMillis || 180000) / 1000)),
        audioUrl: `${item.trackName} ${item.artistName || artist.artistName}`,
        coverUrl: art,
        accentColor: '#1DB954',
        source: 'online',
      });
    }

    return {
      artistProfile: {
        name: artist.artistName,
        genre: artist.primaryGenreName || 'Artist',
        songCount: tracks.length,
        artworkUrl: tracks[0]?.coverUrl || FALLBACK_COVER,
      },
      tracks,
    };
  } catch {
    return null;
  }
}

app.get('/api/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) {
    res.json({ tracks: [], artistProfile: null });
    return;
  }

  const key = q.toLowerCase();
  const cached = searchCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    enqueuePrefetchQueries(cached.tracks.slice(0, 2).map((t) => t.audioUrl));
    res.json({ tracks: cached.tracks, artistProfile: cached.artistProfile || null });
    return;
  }

  try {
    const [ytmResult, artistResult] = await Promise.all([
      searchYouTubeMusic(q, 20).catch(() => []),
      fetchArtistDiscography(q).catch(() => null),
    ]);

    let tracks = ytmResult;
    const artistProfile = artistResult?.artistProfile || null;

    if (artistResult?.tracks?.length) {
      const seen = new Set(tracks.map((t) => `${t.title.toLowerCase()}::${t.artist.toLowerCase()}`));
      const merged = [...tracks];
      for (const t of artistResult.tracks) {
        const sig = `${t.title.toLowerCase()}::${t.artist.toLowerCase()}`;
        if (!seen.has(sig)) {
          seen.add(sig);
          merged.push(t);
        }
      }
      tracks = merged;
    }

    if (tracks.length === 0) {
      const { stdout } = await execFileAsync(
        YTDLP_BIN,
        ['--flat-playlist', '--no-warnings', '--no-check-certificates', '-J', `ytsearch8:${q}`],
        { maxBuffer: 8 * 1024 * 1024, timeout: 35000 }
      );
      const parsed = JSON.parse(stdout);
      const entries = Array.isArray(parsed.entries) ? parsed.entries : [];

      tracks = entries
        .filter((e) => e && e.id && e.title)
        .map((e) => {
          const thumbs = Array.isArray(e.thumbnails) ? e.thumbnails : [];
          const coverUrl =
            thumbs[thumbs.length - 1]?.url || thumbs[0]?.url || FALLBACK_COVER;
          return {
            id: `yt-${e.id}`,
            title: String(e.title),
            artist: String(e.uploader || e.channel || 'YouTube Audio'),
            album: 'Online Search',
            genre: 'Online Audio',
            duration: Math.max(1, Math.round(Number(e.duration) || 180)),
            audioUrl: `https://www.youtube.com/watch?v=${e.id}`,
            coverUrl,
            accentColor: '#1DB954',
            source: 'online',
          };
        });
    }

    searchCache.set(key, { tracks, artistProfile, expiresAt: Date.now() + SEARCH_TTL_MS });
    enqueuePrefetchQueries(tracks.slice(0, 2).map((t) => t.audioUrl));
    res.json({ tracks, artistProfile });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Online search failed';
    res.status(500).json({ error: message });
  }
});

// Line-by-line synced lyrics lookup via LRCLIB
app.get('/api/lyrics', async (req, res) => {
  const title = String(req.query.title || '').trim();
  const artist = String(req.query.artist || '').trim();
  if (!title) {
    res.status(400).json({ error: 'Missing title parameter' });
    return;
  }

  const cacheKey = `${title.toLowerCase()}::${artist.toLowerCase()}`;
  const cached = lyricsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json(cached.payload);
    return;
  }

  try {
    let record = null;
    const cleanTitle = title.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    const getUrl = `https://lrclib.net/api/get?track_name=${encodeURIComponent(cleanTitle)}&artist_name=${encodeURIComponent(artist)}`;
    const r1 = await fetch(getUrl, { headers: { 'User-Agent': 'Vibeify/1.0.4' } });
    if (r1.ok) {
      record = await r1.json();
    } else {
      const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(`${cleanTitle} ${artist}`.trim())}`;
      const r2 = await fetch(searchUrl, { headers: { 'User-Agent': 'Vibeify/1.0.4' } });
      if (r2.ok) {
        const list = await r2.json();
        if (Array.isArray(list) && list.length > 0) {
          record = list.find((x) => x.syncedLyrics) || list[0];
        }
      }
    }

    let payload = { synced: false, lines: [] };
    if (record?.syncedLyrics) {
      const lines = parseLrcLyrics(record.syncedLyrics);
      if (lines.length > 0) {
        payload = { synced: true, lines };
      }
    }
    if (payload.lines.length === 0 && record?.plainLyrics) {
      const lines = String(record.plainLyrics)
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((text) => ({ timeSec: null, text }));
      payload = { synced: false, lines };
    }

    lyricsCache.set(cacheKey, { payload, expiresAt: Date.now() + 24 * 60 * 60 * 1000 });
    res.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Lyrics lookup failed';
    res.status(500).json({ error: message });
  }
});

// Pre-warm stream URL + first 512KB audio buffer for upcoming/visible/hovered tracks
app.post('/api/prefetch', (req, res) => {
  const { queries } = req.body || {};
  if (Array.isArray(queries) && queries.length > 0) {
    enqueuePrefetchQueries(queries.slice(0, 8));
  }
  res.status(202).json({ queued: Array.isArray(queries) ? Math.min(queries.length, 8) : 0 });
});

// Batch resolve authentic per-song album covers for existing or custom tracks
app.post('/api/resolve-covers', async (req, res) => {
  const { tracks } = req.body || {};
  if (!Array.isArray(tracks) || tracks.length === 0) {
    res.json({ covers: {} });
    return;
  }

  const subset = tracks.slice(0, 60);
  const resolved = await mapConcurrent(subset, 12, async (item) => {
    if (!item?.id) return null;
    const url = await resolveTrackCoverArt({
      id: item.id,
      title: item.title || '',
      artist: item.artist || '',
    });
    return url ? [String(item.id), url] : null;
  });

  const covers = {};
  for (const pair of resolved) {
    if (pair) covers[pair[0]] = pair[1];
  }
  res.json({ covers });
});

// Stream audio on-demand without ads (uses RAM head-buffer cache + Range proxying)
app.get('/api/stream', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) {
    res.status(400).json({ error: 'Missing query parameter q' });
    return;
  }

  const streamOnce = async (allowRetry) => {
    const meta = await resolveStreamMeta(q);
    const cachedHead = audioHeadCache.get(meta.key);
    const rangeHeader = req.headers.range;
    const totalKnown = cachedHead?.totalSize || meta.totalSize || 0;
    const parsedRange = parseRangeHeader(rangeHeader, totalKnown);

    // Fast path: serve small metadata/probe ranges directly from RAM head buffer without splicing
    if (
      cachedHead &&
      cachedHead.expiresAt > Date.now() &&
      parsedRange.start < cachedHead.buffer.length &&
      totalKnown > 0
    ) {
      const headLen = cachedHead.buffer.length;
      const requestedEnd =
        parsedRange.end !== undefined ? Math.min(parsedRange.end, totalKnown - 1) : totalKnown - 1;
      const completelyInHead = requestedEnd < headLen;

      if (completelyInHead) {
        const slice = cachedHead.buffer.subarray(parsedRange.start, requestedEnd + 1);
        res.status(parsedRange.hasRange ? 206 : 200);
        res.setHeader('Content-Type', cachedHead.contentType || meta.mimeType);
        res.setHeader('Content-Length', String(slice.length));
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Cache-Control', 'no-store');
        if (parsedRange.hasRange) {
          res.setHeader('Content-Range', `bytes ${parsedRange.start}-${requestedEnd}/${totalKnown}`);
        }
        res.end(slice);
        return;
      }
    }

    // Standard proxy path (also captures bytes 0..HEAD_BUFFER_BYTES into RAM cache on cold request)
    const upstreamHeaders = { ...meta.headers };
    if (rangeHeader) {
      upstreamHeaders.Range = rangeHeader;
    }

    const upstream = await fetch(meta.url, { headers: upstreamHeaders });
    if ((upstream.status === 403 || upstream.status === 410) && allowRetry) {
      streamCache.delete(meta.key);
      audioHeadCache.delete(meta.key);
      return streamOnce(false);
    }

    if ((upstream.ok || upstream.status === 206) && upstream.body) {
      const contentType = upstream.headers.get('content-type') || meta.mimeType;
      const contentLen = upstream.headers.get('content-length');
      const contentRange = upstream.headers.get('content-range');
      const parsedTotal = parseTotalSizeFromContentRange(contentRange);
      if (parsedTotal > 0 && !meta.totalSize) {
        meta.totalSize = parsedTotal;
      }

      res.status(upstream.status);
      res.setHeader('Content-Type', contentType);
      if (contentLen) res.setHeader('Content-Length', contentLen);
      if (contentRange) res.setHeader('Content-Range', contentRange);
      res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
      res.setHeader('Cache-Control', 'no-store');

      const shouldCaptureHead =
        parsedRange.start === 0 &&
        (!audioHeadCache.has(meta.key) || (audioHeadCache.get(meta.key)?.expiresAt ?? 0) <= Date.now());

      const capturedChunks = [];
      let capturedBytes = 0;

      const nodeStream = Readable.fromWeb(upstream.body);
      if (shouldCaptureHead) {
        nodeStream.on('data', (chunk) => {
          if (capturedBytes < HEAD_BUFFER_BYTES) {
            const needed = Math.min(chunk.length, HEAD_BUFFER_BYTES - capturedBytes);
            capturedChunks.push(chunk.subarray(0, needed));
            capturedBytes += needed;
            if (capturedBytes >= HEAD_BUFFER_BYTES) {
              setLru(
                audioHeadCache,
                meta.key,
                {
                  buffer: Buffer.concat(capturedChunks),
                  totalSize: parsedTotal || Number(contentLen) || meta.totalSize || 0,
                  contentType,
                  expiresAt: meta.expiresAt,
                },
                MAX_HEAD_CACHE
              );
            }
          }
        });
      }

      nodeStream.on('error', () => res.end());
      res.on('close', () => nodeStream.destroy());
      nodeStream.pipe(res);
      return;
    }

    // Fallback: pipe yt-dlp directly if upstream CDN rejected range proxy
    streamCache.delete(meta.key);
    audioHeadCache.delete(meta.key);
    const target = await resolveWatchUrlFromQuery(q);
    const child = spawn(YTDLP_BIN, [
      '--no-playlist',
      '--no-warnings',
      '--no-check-certificates',
      '--use-extractors',
      'youtube,youtube:search',
      '-f',
      AUDIO_FORMAT_SELECTOR,
      '-o',
      '-',
      target,
    ]);

    res.status(200);
    res.setHeader('Content-Type', meta.mimeType);
    child.stdout.pipe(res);
    res.on('close', () => child.kill('SIGTERM'));
  };

  try {
    await streamOnce(true);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Streaming failed';
    if (!res.headersSent) {
      res.status(502).json({ error: message });
    }
  }
});

// Download track audio via yt-dlp (m4a/webm bestaudio fallback without requiring ffmpeg)
app.post('/api/download', async (req, res) => {
  const { trackId, title, artist, audioUrl } = req.body || {};
  if (!title && !audioUrl) {
    res.status(400).json({ error: 'Track title or URL is required' });
    return;
  }

  const safeId = String(trackId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '_');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-dl-'));
  const outputTemplate = path.join(tmpDir, `${safeId}.%(ext)s`);

  const cleanupDir = () => {
    fs.rm(tmpDir, { recursive: true, force: true }, () => {});
  };

  const runDownloadTarget = async (target) => {
    const isDirect = target.startsWith('http://') || target.startsWith('https://');
    const args = [
      '--no-playlist',
      '--no-warnings',
      '--no-check-certificates',
      '--use-extractors',
      isDirect ? 'youtube' : 'youtube,youtube:search',
      '-f',
      AUDIO_FORMAT_SELECTOR,
      '-o',
      outputTemplate,
      target,
    ];
    await execFileAsync(YTDLP_BIN, args, {
      timeout: 90000,
      maxBuffer: 8 * 1024 * 1024,
    });
  };

  try {
    const directUrl =
      typeof audioUrl === 'string' && audioUrl.includes('youtube.com/watch') ? audioUrl : null;
    const primaryQuery = cleanSearchTerms(title, artist);
    const resolvedTarget = directUrl || (await resolveWatchUrlFromQuery(primaryQuery));

    try {
      await runDownloadTarget(resolvedTarget);
    } catch {
      if (directUrl) throw new Error('Could not download video audio');
      await runDownloadTarget(`ytsearch1:${primaryQuery}`);
    }

    const files = fs.readdirSync(tmpDir).filter((f) => !f.endsWith('.part'));
    if (files.length === 0) {
      cleanupDir();
      res.status(404).json({ error: `No audio stream found for "${primaryQuery}"` });
      return;
    }

    const filePath = path.join(tmpDir, files[0]);
    const ext = path.extname(files[0]).replace('.', '') || 'm4a';
    const stat = fs.statSync(filePath);

    res.setHeader('Content-Type', mimeFromExt(ext));
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('X-Audio-Ext', ext);
    if (trackId) res.setHeader('X-Track-Id', String(trackId));

    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      cleanupDir();
      if (!res.headersSent) res.status(500).end();
    });
    res.on('finish', cleanupDir);
    res.on('close', () => {
      stream.destroy();
      cleanupDir();
    });
    stream.pipe(res);
  } catch (err) {
    cleanupDir();
    const message = err instanceof Error ? err.message : 'yt-dlp download failed';
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    }
  }
});

// Scrape/import any public Spotify playlist URL with authentic per-track Spotify album banners
app.post('/api/import-public-playlist', async (req, res) => {
  const { url } = req.body || {};
  const playlistId = extractSpotifyPlaylistId(url);
  if (!playlistId) {
    res.status(400).json({
      error: 'Please enter a valid Spotify playlist link (e.g. https://open.spotify.com/playlist/...)',
    });
    return;
  }

  try {
    const embedUrl = `https://open.spotify.com/embed/playlist/${playlistId}`;
    const response = await fetch(embedUrl, {
      headers: {
        'User-Agent': YTM_USER_AGENT,
        Accept: 'text/html,application/xhtml+xml',
      },
    });

    if (!response.ok) {
      res.status(response.status).json({
        error: `Spotify returned HTTP ${response.status} for this playlist. Verify it is public.`,
      });
      return;
    }

    const html = await response.text();
    const match = html.match(
      /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
    );
    if (!match) {
      res.status(422).json({
        error: 'Could not extract playlist metadata. Ensure the playlist is public.',
      });
      return;
    }

    const nextData = JSON.parse(match[1]);
    const entity = nextData?.props?.pageProps?.state?.data?.entity;
    if (!entity || !Array.isArray(entity.trackList)) {
      res.status(422).json({
        error: 'Playlist data was empty or private.',
      });
      return;
    }

    const playlistCoverUrl =
      upgradeSpotifyArtworkUrl(entity.coverArt?.sources?.[0]?.url) || '/covers/pl-daily-mix.svg';
    const playlistName = entity.name || entity.title || 'Imported Spotify Playlist';
    const ownerName = (entity.subtitle || 'Spotify').replace(/\u00a0/g, ' ');

    const rawTracks = entity.trackList.map((item, idx) => {
      const uriParts = String(item.uri || '').split(':');
      const trackId = uriParts[uriParts.length - 1] || `pub-${playlistId}-${idx}`;
      return {
        id: trackId,
        title: String(item.title || 'Unknown Track'),
        artist: String(item.subtitle || 'Unknown Artist').replace(/\u00a0/g, ' '),
        album: playlistName,
        genre: 'Imported Playlist',
        duration: Math.max(1, Math.round((Number(item.duration) || 180000) / 1000)),
        coverUrl: playlistCoverUrl,
        accentColor: '#1DB954',
        source: 'online',
      };
    });

    // Resolve each song's individual official artwork concurrently (~1s for 50 tracks)
    const perTrackCovers = await mapConcurrent(rawTracks, 15, async (t) =>
      resolveTrackCoverArt({ id: t.id, title: t.title, artist: t.artist })
    );

    const tracks = rawTracks.map((t, idx) => ({
      ...t,
      coverUrl: perTrackCovers[idx] || t.coverUrl,
    }));

    // Pre-warm the top 2 imported tracks cleanly in the background
    enqueuePrefetchQueries(
      tracks.slice(0, 2).map((t) => cleanSearchTerms(t.title, t.artist))
    );

    res.json({
      playlist: {
        id: `spotify-${playlistId}`,
        spotifyId: playlistId,
        name: playlistName,
        description: `Imported public playlist by ${ownerName} • ${tracks.length} tracks`,
        coverUrl: playlistCoverUrl,
        accentColor: '#1DB954',
        ownerName,
      },
      tracks,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to import public playlist';
    res.status(500).json({ error: message });
  }
});

registerLibraryRoutes(app, {
  rootDir: ROOT_DIR,
  ytdlpBin: YTDLP_BIN,
  resolveDownloadTarget: resolveWatchUrlFromQuery,
  audioFormatSelector: AUDIO_FORMAT_SELECTOR,
});

const distDir = path.join(ROOT_DIR, 'dist');
if (process.env.SERVE_DIST === '1' && fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, HOST, () => {
  console.log(`[API] Local Spotify yt-dlp backend listening at http://${HOST}:${PORT}`);
  console.log(`[API] Using yt-dlp binary: ${YTDLP_BIN}`);
});
