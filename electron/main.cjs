// Desktop wrapper (Windows / Linux). Fullscreen by default, F11 toggles.
// Updates: electron-updater reads the latest GitHub Release, downloads silently, then the game asks (in Hebrew) to restart.
const { app, BrowserWindow, ipcMain, shell, Menu } = require('electron');
const path = require('path');

const REPO = 'israelb014/kerav-tolaim';
let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 720, minWidth: 800, minHeight: 450,
    title: 'קרב תולעים', backgroundColor: '#0d2236', autoHideMenuBar: true, fullscreen: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  win.on('closed', () => { win = null; });
}

let updater = null;
let checked = false;
function getUpdater() {
  if (updater) return updater;
  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = true; // silent download
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('error', () => { if (win) win.webContents.send('update-error'); });
  autoUpdater.on('update-available', (info) => { if (win) win.webContents.send('update-available', { version: info.version }); });
  autoUpdater.on('download-progress', (p) => { if (win) win.webContents.send('update-progress', p.percent || 0); });
  autoUpdater.on('update-downloaded', () => { if (win) win.webContents.send('update-ready'); });
  updater = autoUpdater;
  return updater;
}
ipcMain.on('check-updates', () => {
  if (checked || !app.isPackaged) return;
  if (process.platform === 'linux' && !process.env.APPIMAGE) return;
  checked = true;
  getUpdater().checkForUpdates().catch(() => {});
});
ipcMain.on('restart-update', () => { if (updater) setImmediate(() => updater.quitAndInstall(true, true)); });
ipcMain.on('toggle-fullscreen', () => { if (win) win.setFullScreen(!win.isFullScreen()); });
ipcMain.on('open-external', (_e, url) => {
  if (typeof url === 'string' && (url.startsWith(`https://github.com/${REPO}`) || url.startsWith('https://israelb014.github.io/kerav-tolaim'))) shell.openExternal(url);
});
ipcMain.on('quit', () => app.quit());

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
}
