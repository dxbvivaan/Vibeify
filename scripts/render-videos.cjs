const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const VIDEOS_DIR = path.join(ROOT, 'videos');
const FRAMES_ROOT = '/tmp/vibeify-frames';
const CLIPS_ROOT = '/tmp/vibeify-clips';
const AUDIO_ROOT = '/tmp/vibeify-audio';
const ENCODER_BIN = '/tmp/frames-to-mp4';
const FPS = 30;

const targetIds = process.argv.slice(2);
const VIDEO_IDS = targetIds.length
  ? targetIds
  : [
      'vibeify-promo',
      'vibeify-install-dmg',
      'vibeify-install-exe',
      'vibeify-install-apk',
      'vibeify-install-ipa'
    ];

function listClipUrls(clipName) {
  const dir = path.join(CLIPS_ROOT, clipName);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.png'))
    .sort()
    .map((f) => 'file://' + path.join(dir, f));
}

app.whenReady().then(async () => {
  try {
    fs.mkdirSync(VIDEOS_DIR, { recursive: true });
    fs.rmSync(FRAMES_ROOT, { recursive: true, force: true });
    fs.mkdirSync(FRAMES_ROOT, { recursive: true });

    const win = new BrowserWindow({
      width: 1280,
      height: 720,
      show: false,
      webPreferences: {
        nodeIntegration: true,
        contextIsolation: false
      }
    });
    global.mainWindow = win;

    await win.loadFile(path.join(__dirname, 'video-renderer.html'));

    const payload = {
      logoUrl: 'file://' + path.join(ROOT, 'public', 'vibeify-logo.jpg'),
      macDialogUrl: 'file:///Users/v1vxxn/.gemini/antigravity/brain/950a2ecb-86e8-4563-85a7-85918439ebe6/.user_uploaded/media_1795935791158_4b0a32eb.png',
      macSettingsUrl: 'file:///Users/v1vxxn/.gemini/antigravity/brain/950a2ecb-86e8-4563-85a7-85918439ebe6/.user_uploaded/media_1795937622810_5fcc0123.jpg',
      vibeifyWorkingUrl: 'file:///Users/v1vxxn/.gemini/antigravity/brain/950a2ecb-86e8-4563-85a7-85918439ebe6/.user_uploaded/media_1795944678263_7565f1d4.jpg',
      clipMap: {
        app_home: listClipUrls('app_home'),
        app_search: listClipUrls('app_search'),
        app_eq: listClipUrls('app_eq'),
        github_top: listClipUrls('github_top'),
        github_assets: listClipUrls('github_assets')
      }
    };

    console.log('Loading real clips and Mac screenshots...');
    await win.webContents.executeJavaScript(`window.loadAllAssets(${JSON.stringify(payload)})`);

    for (const id of VIDEO_IDS) {
      const cfg = await win.webContents.executeJavaScript(
        `({ duration: window.VIDEO_CONFIGS["${id}"].duration, audio: window.VIDEO_CONFIGS["${id}"].audio })`
      );
      const totalFrames = Math.round(cfg.duration * FPS);
      const frameDir = path.join(FRAMES_ROOT, id);
      fs.mkdirSync(frameDir, { recursive: true });

      console.log(`Rendering ${id} (${totalFrames} frames @ ${FPS}fps = ${cfg.duration}s)...`);
      await win.webContents.executeJavaScript(`
        (async () => {
          const fs = require('fs');
          const path = require('path');
          const frameDir = ${JSON.stringify(frameDir)};
          for (let i = 0; i < ${totalFrames}; i++) {
            const dataUrl = window.renderVideoFrame(${JSON.stringify(id)}, i, ${FPS});
            const base64 = dataUrl.split(',')[1];
            const fileName = 'frame_' + String(i).padStart(5, '0') + '.png';
            fs.writeFileSync(path.join(frameDir, fileName), Buffer.from(base64, 'base64'));
          }
          return true;
        })()
      `);

      const outMp4 = path.join(VIDEOS_DIR, `${id}.mp4`);
      const audioFile = path.join(AUDIO_ROOT, cfg.audio);
      console.log(`Encoding + muxing ${outMp4} with ${cfg.audio}...`);
      execFileSync(ENCODER_BIN, [frameDir, outMp4, String(FPS), audioFile], { stdio: 'inherit' });
      fs.rmSync(frameDir, { recursive: true, force: true });
    }

    fs.rmSync(FRAMES_ROOT, { recursive: true, force: true });
    console.log('All 5 real-clip + Google TTS videos generated successfully!');
    app.quit();
  } catch (err) {
    console.error('Render failed:', err);
    app.exit(1);
  }
});
