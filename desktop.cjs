const { app, BrowserWindow, Menu, session } = require('electron');
const path = require('node:path');
app.setName('Apex Riviera');
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_, permission, reply) => reply(permission === 'fullscreen'));
  const window = new BrowserWindow({
    width: 1600, height: 900, minWidth: 800, minHeight: 540,
    title: 'APEX  •  Riviera Grand Prix', backgroundColor: '#09131a',
    fullscreen: true, show: false, icon: path.join(__dirname,'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false }
  });
  window.webContents.setWindowOpenHandler(() => ({action: 'deny'}));
  window.webContents.on('will-navigate', e => e.preventDefault());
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
