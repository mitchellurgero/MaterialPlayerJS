const { app, BrowserWindow, ipcMain, dialog, protocol, net } = require('electron');
const path = require('path');
const fs = require('fs');

let store;
let parseFile;

const SUPPORTED_EXTENSIONS = new Set([
  '.mp3', '.flac', '.wav', '.ogg', '.m4a', '.aac', '.opus',
  '.wma', '.ape', '.wv', '.mpc', '.aiff', '.aif',
]);

async function initModules() {
  const ElectronStore = await import('electron-store');
  const Store = ElectronStore.default ?? ElectronStore;
  store = new Store();
  const mm = await import('music-metadata');
  parseFile = mm.parseFile;
}

let mainWindow;

function getWindowBounds() {
  const saved = store.get('windowBounds');
  const defaults = { width: 1100, height: 720 };
  if (!saved) return defaults;
  const { screen } = require('electron');
  const displays = screen.getAllDisplays();
  const visible = displays.some((d) => {
    const b = d.bounds;
    return (
      saved.x < b.x + b.width &&
      saved.x + saved.width > b.x &&
      saved.y < b.y + b.height &&
      saved.y + saved.height > b.y
    );
  });
  return visible ? saved : defaults;
}

function createWindow() {
  const bounds = getWindowBounds();
  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: 800,
    minHeight: 600,
    frame: false,
    backgroundColor: '#1c1b1f',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (store.get('windowMaximized', false)) {
    mainWindow.maximize();
  }

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  const saveBounds = () => {
    if (!mainWindow.isMaximized() && !mainWindow.isMinimized()) {
      store.set('windowBounds', mainWindow.getBounds());
    }
    store.set('windowMaximized', mainWindow.isMaximized());
  };

  mainWindow.on('resize', saveBounds);
  mainWindow.on('move', saveBounds);
  mainWindow.on('maximize', saveBounds);
  mainWindow.on('unmaximize', saveBounds);
}

process.on('unhandledRejection', (err) => {
  console.error('Unhandled rejection:', err);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.whenReady().then(async () => {
  try {
    await initModules();
  } catch (err) {
    console.error('Failed to init modules:', err);
    app.quit();
    return;
  }

  protocol.handle('mediaplayer', (request) => {
    const filePath = decodeURIComponent(request.url.replace('mediaplayer:///', '').replace('mediaplayer://', ''));
    return net.fetch('file:///' + filePath);
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

ipcMain.handle('window-minimize', () => mainWindow.minimize());
ipcMain.handle('window-maximize', () => {
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.handle('window-close', () => mainWindow.close());

ipcMain.handle('get-settings', () => {
  return {
    musicFolder: store.get('musicFolder', ''),
    theme: store.get('theme', 'dark'),
  };
});

ipcMain.handle('save-settings', (event, settings) => {
  store.set('musicFolder', settings.musicFolder);
  store.set('theme', settings.theme);
  return true;
});

ipcMain.handle('choose-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
  });
  if (!result.canceled && result.filePaths.length > 0) {
    return result.filePaths[0];
  }
  return null;
});

function scanFolder(folderPath) {
  const files = [];
  function walk(dir) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (SUPPORTED_EXTENSIONS.has(ext)) {
          files.push(full);
        }
      }
    }
  }
  walk(folderPath);
  return files;
}

ipcMain.handle('scan-library', async (event, folderPath) => {
  if (!folderPath) return [];
  const files = scanFolder(folderPath);
  const tracks = [];

  for (const filePath of files) {
    try {
      const meta = await parseFile(filePath, { skipCovers: false, duration: true });
      const common = meta.common;
      let artworkDataUrl = null;

      if (common.picture && common.picture.length > 0) {
        const pic = common.picture[0];
        artworkDataUrl = `data:${pic.format};base64,${Buffer.from(pic.data).toString('base64')}`;
      } else {
        const dir = path.dirname(filePath);
        const artworkFile = findArtworkInFolder(dir);
        if (artworkFile) {
          const ext = path.extname(artworkFile).toLowerCase().slice(1);
          const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
          const data = fs.readFileSync(artworkFile);
          artworkDataUrl = `data:${mime};base64,${data.toString('base64')}`;
        }
      }

      tracks.push({
        id: Buffer.from(filePath).toString('base64'),
        filePath,
        title: common.title || path.basename(filePath, path.extname(filePath)),
        artist: common.artist || common.albumartist || 'Unknown Artist',
        album: common.album || 'Unknown Album',
        duration: meta.format.duration || 0,
        artwork: artworkDataUrl,
        year: common.year || null,
        trackNumber: common.track?.no || null,
      });
    } catch {
      tracks.push({
        id: Buffer.from(filePath).toString('base64'),
        filePath,
        title: path.basename(filePath, path.extname(filePath)),
        artist: 'Unknown Artist',
        album: 'Unknown Album',
        duration: 0,
        artwork: null,
        year: null,
        trackNumber: null,
      });
    }
  }

  tracks.sort((a, b) => {
    const artistCmp = a.artist.localeCompare(b.artist);
    if (artistCmp !== 0) return artistCmp;
    const albumCmp = a.album.localeCompare(b.album);
    if (albumCmp !== 0) return albumCmp;
    return (a.trackNumber || 0) - (b.trackNumber || 0);
  });

  return tracks;
});

function findArtworkInFolder(dir) {
  const artworkNames = ['cover', 'folder', 'artwork', 'front', 'album'];
  const artworkExts = ['.jpg', '.jpeg', '.png', '.webp'];
  try {
    const entries = fs.readdirSync(dir);
    for (const name of artworkNames) {
      for (const ext of artworkExts) {
        const match = entries.find(
          (e) => e.toLowerCase() === name + ext
        );
        if (match) return path.join(dir, match);
      }
    }
    for (const entry of entries) {
      const ext = path.extname(entry).toLowerCase();
      if (artworkExts.includes(ext)) return path.join(dir, entry);
    }
  } catch {
    return null;
  }
  return null;
}

ipcMain.handle('get-file-url', (event, filePath) => {
  return 'file://' + (process.platform === 'win32' ? '/' : '') + filePath.replace(/\\/g, '/');
});

function getCachePath() {
  return path.join(app.getPath('userData'), 'library-cache.json');
}

ipcMain.handle('get-cached-library', () => {
  const cachePath = getCachePath();
  try {
    if (fs.existsSync(cachePath)) {
      const raw = fs.readFileSync(cachePath, 'utf-8');
      return JSON.parse(raw);
    }
  } catch {
    return null;
  }
  return null;
});

ipcMain.handle('save-library-cache', (event, data) => {
  const cachePath = getCachePath();
  try {
    fs.writeFileSync(cachePath, JSON.stringify(data), 'utf-8');
  } catch (err) {
    console.error('Failed to save library cache:', err);
  }
  return true;
});

ipcMain.handle('get-volume', () => {
  return store.get('volume', 0.8);
});

ipcMain.handle('save-volume', (event, volume) => {
  store.set('volume', volume);
  return true;
});

