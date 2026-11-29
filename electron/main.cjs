const { app, BrowserWindow, Menu, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const PORT = 34157;
const APP_URL = `http://127.0.0.1:${PORT}`;

let mainWindow = null;
let serverProc = null;
let serverOwned = false;

function resolveAppRoot() {
  return path.resolve(__dirname, '..');
}

async function isServerReady() {
  try {
    const res = await fetch(`${APP_URL}/api/health`);
    if (!res.ok) return false;
    const health = await res.json();
    if (!health?.ok || health?.app !== 'vibeify' || !health?.distReady) {
      return false;
    }
    const htmlRes = await fetch(`${APP_URL}/`);
    if (!htmlRes.ok) return false;
    const text = await htmlRes.text();
    return text.includes('<title>Vibeify</title>');
  } catch {
    return false;
  }
}

function clearStalePortProcess() {
  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      resolve();
      return;
    }
    const killer = spawn('sh', ['-c', `lsof -ti:${PORT} | xargs -r kill -9 2>/dev/null || true`], {
      stdio: 'ignore',
    });
    killer.on('exit', () => resolve());
    killer.on('error', () => resolve());
  });
}

async function ensureBackendRunning() {
  if (await isServerReady()) {
    return;
  }

  await clearStalePortProcess();

  const appRoot = resolveAppRoot();
  const serverEntry = path.join(appRoot, 'server', 'index.mjs');
  const logDir = path.join(app.getPath('logs'));
  fs.mkdirSync(logDir, { recursive: true });
  const logStream = fs.createWriteStream(path.join(logDir, 'server.log'), { flags: 'a' });

  serverProc = spawn(process.execPath, [serverEntry], {
    cwd: appRoot,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      SERVE_DIST: '1',
      API_PORT: String(PORT),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serverOwned = true;

  serverProc.stdout?.pipe(logStream);
  serverProc.stderr?.pipe(logStream);

  for (let i = 0; i < 45; i++) {
    if (await isServerReady()) return;
    await new Promise((r) => setTimeout(r, 200));
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 900,
    minHeight: 620,
    title: 'Vibeify',
    backgroundColor: '#000000',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadURL(APP_URL);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function setupAppMenu() {
  const template = [
    {
      label: 'Vibeify',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'close' }],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.setName('Vibeify');

  app.whenReady().then(async () => {
    setupAppMenu();
    await ensureBackendRunning();
    createWindow();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('will-quit', () => {
    if (serverOwned && serverProc && !serverProc.killed) {
      serverProc.kill('SIGTERM');
    }
  });
}
