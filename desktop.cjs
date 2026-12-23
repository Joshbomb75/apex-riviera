const { app, BrowserWindow, Menu, session, ipcMain } = require('electron');
const path = require('node:path');
const { verifiedWheel, lockWindow } = require('./desktop-policy.cjs');
const { installWheelBridge } = require('./wheel-bridge.cjs');
app.setName('Apex Riviera');
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  const expected = require('./package.json').wheel;
  const resolveWheel = () => process.platform === 'win32' && app.isPackaged &&
    verifiedWheel(process.resourcesPath, expected);
  const native = !!resolveWheel();
  const window = new BrowserWindow({
    width: 1600, height: 900, minWidth: 800, minHeight: 540,
    title: 'APEX  •  Riviera Grand Prix', backgroundColor: '#09131a',
    fullscreen: true, show: false, icon: path.join(__dirname,'icon.png'),
    webPreferences: {
      contextIsolation: true, sandbox: true, nodeIntegration: false,
      // The offline studio pass plays before the first input.
      autoplayPolicy: 'no-user-gesture-required',
      preload: path.join(__dirname, 'preload.cjs'),
      additionalArguments: native ? ['--riviera-native-wheel'] : []
    }
  });
  lockWindow(session.defaultSession, window.webContents);
  installWheelBridge({window, ipcMain, native, app, Menu, resolveWheel});
  window.webContents.on('before-input-event', (e,key) => {
    if (key.key === 'F11' && key.type === 'keyDown' && !key.isAutoRepeat) {
      e.preventDefault();
      window.setFullScreen(!window.isFullScreen());
    }
  });
  window.once('ready-to-show', () => window.show());
  window.loadFile('index.html');
});
app.on('window-all-closed', () => app.quit());
