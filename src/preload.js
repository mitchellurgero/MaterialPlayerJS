const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  windowMinimize: () => ipcRenderer.invoke('window-minimize'),
  windowMaximize: () => ipcRenderer.invoke('window-maximize'),
  windowClose: () => ipcRenderer.invoke('window-close'),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),
  chooseFolder: () => ipcRenderer.invoke('choose-folder'),
  scanLibrary: (folder) => ipcRenderer.invoke('scan-library', folder),
  getFileUrl: (filePath) => ipcRenderer.invoke('get-file-url', filePath),
  getCachedLibrary: () => ipcRenderer.invoke('get-cached-library'),
  saveLibraryCache: (data) => ipcRenderer.invoke('save-library-cache', data),
  getVolume: () => ipcRenderer.invoke('get-volume'),
  saveVolume: (volume) => ipcRenderer.invoke('save-volume', volume),
});
