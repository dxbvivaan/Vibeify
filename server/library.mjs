import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const SONG_ID_PATTERN = /^song_[0-9a-f-]{36}$/;
const DOWNLOAD_TIMEOUT_MS = 180000;

function sendError(res, status, code, message) {
  res.status(status).json({ error: { code, message } });
}

function toPublicSong(song) {
  return {
    id: song.id,
    title: song.title,
    artist: song.artist,
    album: song.album,
    durationSec: song.durationSec,
    format: song.format,
    sizeBytes: song.sizeBytes,
    sourceVideoId: song.sourceVideoId,
    coverUrl: song.coverUrl,
    downloadedAt: new Date(song.downloadedAt).toISOString(),
  };
}

/**
 * Registers the local song library API:
 *   GET    /api/v1/library/songs
 *   POST   /api/v1/library/songs        { "query": "song name" }
 *   DELETE /api/v1/library/songs/:songId
 */
export function registerLibraryRoutes(app, { rootDir, ytdlpBin, resolveDownloadTarget, audioFormatSelector }) {
  const libDir = process.env.LIBRARY_DIR || path.join(rootDir, 'data', 'library');
  const indexPath = path.join(libDir, 'index.json');
  fs.mkdirSync(libDir, { recursive: true });

  const readIndex = () => {
    try {
      return JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    } catch {
      return { songs: [] };
    }
  };

  const writeIndex = (data) => {
    const tmp = `${indexPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, indexPath);
  };

  // Serialise index mutations so concurrent requests cannot overwrite each other.
  let indexQueue = Promise.resolve();
  const withIndexLock = (fn) => {
    const run = indexQueue.then(fn);
    indexQueue = run.catch(() => {});
    return run;
  };

  const audioFilesFor = (songId) =>
    fs
      .readdirSync(libDir)
      .filter((f) => f.startsWith(`${songId}.`) && !f.endsWith('.part'));

  const removeSongFiles = (songId) => {
    for (const f of fs.readdirSync(libDir).filter((name) => name.startsWith(`${songId}.`))) {
      fs.rmSync(path.join(libDir, f), { force: true });
    }
  };

  // GET: list every song stored in the local library
  app.get('/api/v1/library/songs', (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const offset = Math.max(Number(req.query.offset) || 0, 0);

    let songs = readIndex().songs.filter((s) => fs.existsSync(path.join(libDir, s.fileName)));
    if (q) {
      songs = songs.filter(
        (s) => s.title.toLowerCase().includes(q) || s.artist.toLowerCase().includes(q)
      );
    }
    songs.sort((a, b) => b.downloadedAt - a.downloadedAt);

    res.json({
      songs: songs.slice(offset, offset + limit).map(toPublicSong),
      total: songs.length,
      limit,
      offset,
    });
  });

  // POST: download a song by name (or YouTube URL) into the local library
  app.post('/api/v1/library/songs', async (req, res) => {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!query || query.length > 200) {
      sendError(res, 400, 'invalid_request', 'Provide "query" as a song name of 1 to 200 characters.');
      return;
    }

    const songId = `song_${crypto.randomUUID()}`;
    try {
      const target = await resolveDownloadTarget(query);
      const { stdout } = await execFileAsync(
        ytdlpBin,
        [
          '--no-playlist',
          '--no-warnings',
          '--no-check-certificates',
          '--use-extractors',
          target.startsWith('http') ? 'youtube' : 'youtube,youtube:search',
          '-f',
          audioFormatSelector,
          '--print-json',
          '-o',
          path.join(libDir, `${songId}.%(ext)s`),
          target,
        ],
        { timeout: DOWNLOAD_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }
      );

      const meta = JSON.parse(stdout.trim().split('\n').pop());
      const files = audioFilesFor(songId);
      if (files.length === 0) {
        sendError(res, 502, 'download_failed', `No audio was saved for "${query}".`);
        return;
      }
      const fileName = files[0];
      const sizeBytes = fs.statSync(path.join(libDir, fileName)).size;

      const result = await withIndexLock(() => {
        const index = readIndex();
        const existing = index.songs.find(
          (s) => meta.id && s.sourceVideoId === meta.id && fs.existsSync(path.join(libDir, s.fileName))
        );
        if (existing) {
          // Song already in the library: discard the new copy and return the existing entry.
          removeSongFiles(songId);
          return { song: existing, created: false };
        }

        const song = {
          id: songId,
          title: meta.title || query,
          artist: meta.artist || meta.uploader || meta.channel || 'Unknown Artist',
          album: meta.album || 'Single',
          durationSec: Math.round(Number(meta.duration)) || 0,
          format: path.extname(fileName).replace('.', '') || 'm4a',
          sizeBytes,
          sourceVideoId: meta.id || null,
          coverUrl: meta.thumbnail || null,
          downloadedAt: Date.now(),
          fileName,
          requestedQuery: query,
        };
        index.songs.push(song);
        writeIndex(index);
        return { song, created: true };
      });

      if (!result.created) {
        res.status(200).json(toPublicSong(result.song));
        return;
      }
      res.status(201).location(`/api/v1/library/songs/${songId}`).json(toPublicSong(result.song));
    } catch (err) {
      removeSongFiles(songId);
      const message = err instanceof Error ? err.message : 'Download failed';
      sendError(res, 502, 'download_failed', message);
    }
  });

  // DELETE: remove a downloaded song and its audio file
  app.delete('/api/v1/library/songs/:songId', async (req, res) => {
    const { songId } = req.params;
    if (!SONG_ID_PATTERN.test(songId)) {
      sendError(res, 404, 'not_found', `No song with id "${songId}".`);
      return;
    }

    const removed = await withIndexLock(() => {
      const index = readIndex();
      const song = index.songs.find((s) => s.id === songId);
      if (!song) return false;
      index.songs = index.songs.filter((s) => s.id !== songId);
      writeIndex(index);
      removeSongFiles(songId);
      return true;
    });

    if (!removed) {
      sendError(res, 404, 'not_found', `No song with id "${songId}".`);
      return;
    }
    res.status(204).end();
  });
}
