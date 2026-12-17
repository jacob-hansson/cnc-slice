const { app, BrowserWindow, Menu, shell } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

const PREFERRED_PORT = 41735;
let mainWindow = null;
let staticServer = null;

/**
 * Serves the Vite production build (`dist/`) over a local loopback HTTP server
 * inside the Electron process so:
 * - localStorage persists permanently on a fixed local origin
 * - OpenCASCADE .wasm & ES modules load with proper MIME types and zero file:// CORS issues
 * - Local workshop Raspberry Pi HTTP APIs & MJPEG cameras work without mixed-content blocks
 * - Server shuts down automatically the instant CNC Slice quits!
 */
function startEmbeddedServer(distDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const rawUrl = (req.url || '/').split('?')[0];
        let relPath = decodeURIComponent(rawUrl);
        if (relPath === '/' || relPath === '') relPath = '/index.html';

        const resolved = path.resolve(distDir, '.' + relPath);
        if (!resolved.startsWith(distDir)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }

        let targetFile = resolved;
        if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
          if (relPath.startsWith('/assets/')) {
            res.writeHead(404);
            res.end('Not Found');
            return;
          }
          targetFile = path.join(distDir, 'index.html');
        }

        const ext = path.extname(targetFile).toLowerCase();
        const mime = MIME_TYPES[ext] || 'application/octet-stream';
        res.writeHead(200, {
          'Content-Type': mime,
          'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
        });
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        fs.createReadStream(targetFile).pipe(res);
      } catch (err) {
        res.writeHead(500);
        res.end('Internal server error');
      }
    });

    server.on('error', (err) => {
      if (err && err.code === 'EADDRINUSE') {
        // Fallback to any free ephemeral port if preferred port is occupied
        server.listen(0, '127.0.0.1', () => {
          const addr = server.address();
          resolve({ server, url: `http://127.0.0.1:${addr.port}` });
        });
      } else {
        reject(err);
      }
    });

    server.listen(PREFERRED_PORT, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function buildAppMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: 'File',
      submenu: [isMac ? { role: 'close' } : { role: 'quit' }],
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
        { type: 'separator' },
        { role: 'toggleDevTools' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        ...(isMac
          ? [{ type: 'separator' }, { role: 'front' }]
          : [{ role: 'close' }]),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createMainWindow() {
  const appRoot = app.getAppPath();
  const iconPng = path.join(appRoot, 'public', 'icon-1024.png');

  if (process.platform === 'darwin' && app.dock && fs.existsSync(iconPng)) {
    try {
      app.dock.setIcon(iconPng);
    } catch {
      // Packaged .app already uses AppIcon.icns natively
    }
  }

  let targetUrl = process.env.CNC_SLICE_DEV_URL;
  if (!targetUrl) {
    const distDir = path.join(appRoot, 'dist');
    const started = await startEmbeddedServer(distDir);
    staticServer = started.server;
    targetUrl = started.url;
  }

  mainWindow = new BrowserWindow({
    width: 1460,
    height: 920,
    minWidth: 1040,
    minHeight: 680,
    title: 'CNC Slice',
    backgroundColor: '#09090b',
    show: false,
    icon: fs.existsSync(iconPng) ? iconPng : undefined,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  // Lock Electron page pinch-zoom to 1:1 so macOS trackpad pinch zooms ONLY the 3D CAD viewport!
  mainWindow.webContents.on('did-finish-load', () => {
    try {
      mainWindow.webContents.setVisualZoomLevelLimits(1, 1);
    } catch {
      // ignore
    }
  });

  // Open external links in default system browser instead of navigating away from CNC Slice
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) && !url.startsWith(targetUrl)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  try {
    await mainWindow.loadURL(targetUrl);
  } catch {
    // Ignore ERR_FAILED if user closed the app while loading
  }
}

// Single-instance lock: double-clicking CNC Slice while open simply focuses the window
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.setName('CNC Slice');

  app.whenReady().then(async () => {
    buildAppMenu();
    await createMainWindow();

    app.on('activate', async () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        await createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', () => {
    if (staticServer) {
      try {
        staticServer.close();
      } catch {
        // ignore
      }
      staticServer = null;
    }
  });
}
