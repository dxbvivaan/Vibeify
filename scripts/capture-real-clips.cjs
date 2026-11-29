const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const CLIPS_DIR = '/tmp/vibeify-clips';

async function captureFrames(win, outDir, count, intervalMs) {
  fs.mkdirSync(outDir, { recursive: true });
  for (let i = 0; i < count; i++) {
    const img = await win.webContents.capturePage();
    const buf = img.toPNG();
    fs.writeFileSync(path.join(outDir, `clip_${String(i).padStart(4, '0')}.png`), buf);
    if (intervalMs > 0) await new Promise((r) => setTimeout(r, intervalMs));
  }
}

app.whenReady().then(async () => {
  try {
    fs.rmSync(CLIPS_DIR, { recursive: true, force: true });
    fs.mkdirSync(CLIPS_DIR, { recursive: true });

    const win = new BrowserWindow({
      width: 1280,
      height: 720,
      show: true,
      backgroundColor: '#07080d',
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false
      }
    });
    global.mainWindow = win;

    // 1. Capture live Vibeify App (Home -> Search -> Play -> EQ)
    console.log('Loading http://127.0.0.1:5173 ...');
    await win.loadURL('http://127.0.0.1:5173');
    await new Promise((r) => setTimeout(r, 2000));

    // Capture Home/Explore (30 frames @ ~10fps = 3s)
    console.log('Capturing app_home...');
    await captureFrames(win, path.join(CLIPS_DIR, 'app_home'), 24, 90);

    // Click Search & type query
    await win.webContents.executeJavaScript(`
      (() => {
        const input = document.querySelector('input[type="text"], input[placeholder*="Search" i], input');
        if (input) {
          input.focus();
          const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          nativeSetter.call(input, 'Blinding Lights');
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        }
      })()
    `);
    await new Promise((r) => setTimeout(r, 2500));

    console.log('Capturing app_search...');
    await captureFrames(win, path.join(CLIPS_DIR, 'app_search'), 30, 90);

    // Try clicking Equalizer / EQ button if present
    await win.webContents.executeJavaScript(`
      (() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const eqBtn = btns.find(b => /eq|equalizer/i.test(b.innerText || b.title || b.getAttribute('aria-label') || ''));
        if (eqBtn) eqBtn.click();
      })()
    `);
    await new Promise((r) => setTimeout(r, 800));
    console.log('Capturing app_eq...');
    await captureFrames(win, path.join(CLIPS_DIR, 'app_eq'), 24, 90);

    // 2. Capture live GitHub Releases page
    console.log('Loading GitHub Releases v1.0.4...');
    await win.loadURL('https://github.com/dxbvivaan/Vibeify/releases/tag/v1.0.4');
    await new Promise((r) => setTimeout(r, 2200));
    console.log('Capturing github_top...');
    await captureFrames(win, path.join(CLIPS_DIR, 'github_top'), 20, 80);

    // Scroll down to Assets
    await win.webContents.executeJavaScript(`
      (() => {
        const el = Array.from(document.querySelectorAll('summary, h2, h3, span')).find(e => /Assets/i.test(e.textContent || ''));
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        else window.scrollTo({ top: 520, behavior: 'smooth' });
      })()
    `);
    await new Promise((r) => setTimeout(r, 1200));
    console.log('Capturing github_assets...');
    await captureFrames(win, path.join(CLIPS_DIR, 'github_assets'), 30, 80);

    console.log('Real UI clips captured successfully!');
    app.quit();
  } catch (err) {
    console.error('Clip capture failed:', err);
    app.exit(1);
  }
});
