const {contextBridge, ipcRenderer} = require('electron');

// Keep the IPC event, channels, device handle and per-connection token private.
if (process.isMainFrame) {
  const subscribers = new Set();
  let token = null, latest = null, sending = false;
  ipcRenderer.on('riviera-wheel:frame', (_event, frame, stamp) => {
    token = frame.connected && frame.ffb ? stamp : null;
    latest = frame;
    if (!token) sending = false;
    for (const notify of subscribers) notify(frame);
  });
  contextBridge.exposeInMainWorld('rivieraWheel', {
    native: process.platform === 'win32' && process.argv.includes('--riviera-native-wheel'),
    enable(value) {
      if (typeof value !== 'boolean') return;
      if (!value) { token = latest = null; sending = false; }
      ipcRenderer.send('riviera-wheel:enable', value);
    },
    async confirm(level) {
      if (!token || ![.25, .5, 1].includes(level)) return false;
      sending = false;
      return ipcRenderer.invoke('riviera-wheel:confirm', level, token);
    },
    revoke() {
      sending = false;
      ipcRenderer.send('riviera-wheel:revoke');
    },
    force(value) {
      if (!Number.isFinite(value)) {
        if (sending) ipcRenderer.send('riviera-wheel:force', null);
        sending = false;
      } else if (token) {
        ipcRenderer.send('riviera-wheel:force', Math.max(-1, Math.min(1, value)), token);
        sending = true;
      }
    },
    subscribe(notify) {
      if (typeof notify !== 'function') throw new TypeError('Wheel subscriber must be a function');
      subscribers.add(notify);
      if (latest) notify(latest);
      return () => { subscribers.delete(notify); };
    }
  });
}
