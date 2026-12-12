const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  checkUpdates: () => ipcRenderer.send('check-updates'),
  installUpdate: () => ipcRenderer.send('restart-update'),
  restart: () => ipcRenderer.send('restart-update'),
  quit: () => ipcRenderer.send('quit'),
  toggleFullscreen: () => ipcRenderer.send('toggle-fullscreen'),
  openExternal: (url) => ipcRenderer.send('open-external', url),
  onUpdate: (cb) => ipcRenderer.on('update-available', (_e, u) => cb(u)),
  onReady: (cb) => ipcRenderer.on('update-ready', () => cb()),
  onProgress: (cb) => ipcRenderer.on('update-progress', (_e, p) => cb(p)),
  onError: (cb) => ipcRenderer.on('update-error', () => cb()),
});
