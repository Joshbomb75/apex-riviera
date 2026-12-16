const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {spawn: launch} = require('node:child_process');

const page = pathToFileURL(path.join(__dirname, 'index.html')).href;
const disconnected = () => ({connected:false, name:'', axes:[], buttons:[], ffb:false, active:false});

// The helper emits newline-delimited UTF-8. Only forward the input state,
// never arbitrary keys or stringified errors from the child process.
function decode(line) {
  if (line.length > 4096) throw new Error('Frame too long');
  const {connected, connection, name, axes, buttons, ffb, active} = JSON.parse(line);
  if (connected === false) return disconnected();
  if (connected !== true || !Number.isSafeInteger(connection) || connection < 1 ||
      typeof name !== 'string' || !name.trim() || name.length > 260 ||
      /[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/.test(name) ||
      !Array.isArray(axes) || axes.length < 2 || axes.length > 8 ||
      !axes.every(x => Number.isFinite(x) && Math.abs(x) <= 1) ||
      !Array.isArray(buttons) || buttons.length > 128 || !buttons.every(x => typeof x === 'boolean') ||
      typeof ffb !== 'boolean' || typeof active !== 'boolean' || (active && !ffb))
    throw new Error('Invalid wheel frame');
  return {connected, connection, name, axes, buttons, ffb, active};
}

function installWheelBridge({window, ipcMain, native, app, Menu, resolveWheel,
    spawn = launch, now = () => performance.now()}) {
  const contents = window.webContents;
  let enabled = false, child = null, watchdog = null;
  let current = disconnected(), connection = 0, epoch = 0, lastFrame = 0;
  let armed = false, lastForce = -Infinity;
  let ceiling = 0, pendingApproval = null;
  let retiring = false, quitting = false, timedOut = false;

  function local() {
    return !window.isDestroyed() && !contents.isDestroyed() && !contents.isCrashed() &&
      contents.mainFrame?.url === page;
  }
  function trusted(event) {
    return local() && event.sender === contents && event.senderFrame === contents.mainFrame;
  }
  function focused() {
    return local() && window.isVisible() && !window.isMinimized() && window.isFocused();
  }
  function publish(frame) {
    if (local()) contents.send('riviera-wheel:frame', frame, {epoch, time:lastFrame});
  }
  function retire(proc) {
    // Keep the event loop alive through quit. A second helper must never
    // acquire the device while the first one is still releasing it.
    retiring = true;
    timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (proc.exitCode == null && proc.signalCode == null) proc.kill();
      } catch { /* The helper may have exited just before the kill. */ }
      if (quitting && retiring) finish();
    }, 350);
    function finish() {
      clearTimeout(timer);
      proc.removeListener('close', finish);
      retiring = false;
      if (window.isDestroyed() || quitting) app.removeListener('before-quit', beforeQuit);
      if (quitting) app.quit();
      else open();
    }
    proc.once('close', finish);
    try {
      if (proc.stdin.writable) proc.stdin.end('STOP\nQUIT\n');
    } catch { /* The bounded kill still applies to a broken pipe. */ }
  }
  function close(error) {
    const previous = child;
    child = null;
    clearInterval(watchdog);
    watchdog = null;
    armed = false;
    revoke();
    ++epoch;
    connection = 0;
    current = disconnected();
    if (error) enabled = false;
    if (previous && previous.exitCode == null && previous.signalCode == null) retire(previous);
    publish(error ? {...current, error} : current);
  }
  function write(command) {
    try {
      if (child?.stdin.writable && child.stdin.write(command)) return true;
    } catch { /* Drop the device rather than queue stale force commands. */ }
    close('Wheel connection interrupted.');
    return false;
  }
  function stop() {
    if (!armed) return;
    armed = false;
    current = {...current, active:false};
    write('STOP\n');
  }

  function revoke() {
    ceiling = 0;
    pendingApproval?.cancel();
    stop();
  }
  function onFrame({connection: serial = 0, ...frame}) {
    if (!focused()) { close(); return; }
    if (serial !== connection || frame.name !== current.name ||
        frame.ffb !== current.ffb || frame.axes.length !== current.axes.length ||
        frame.buttons.length !== current.buttons.length) {
      revoke();
      if (!child) return;
      ++epoch;
      connection = serial;
      if (current.connected && frame.connected) publish(disconnected());
    }
    if (current.active && !frame.active) armed = false;
    if (!armed) frame.active = false;
    lastFrame = now();
    current = frame;
    publish(frame);
  }
  function open() {
    if (!enabled || child || retiring || quitting || !focused()) return;
    if (!native) { close('Native wheel support is unavailable.'); return; }
    try {
      const handle = window.getNativeWindowHandle().readBigUInt64LE();
      if (!handle) throw new Error('No window handle');
      const executable = resolveWheel();
      if (!executable || !path.isAbsolute(executable)) throw new Error('Unverified helper');
      const proc = spawn(executable, [handle.toString()], {
        windowsHide:true, shell:false, cwd:path.dirname(executable), stdio:['pipe','pipe','ignore']
      });
      child = proc;
      // Ignore late output and termination notifications from retired helpers.
      const fail = () => { if (child === proc) close('Wheel helper unavailable.'); };
      proc.on('error', fail);
      proc.once('exit', fail);
      proc.stdin.on('error', fail);
      proc.stdout.on('error', fail);
      proc.stdout.once('end', fail);
      let pending = '';
      proc.stdout.setEncoding('utf8');
      function read(chunk) {
        if (child !== proc) return;
        try {
          if (chunk.length > 65536) throw new Error('Oversized stream');
          const parts = (pending + chunk).split('\n');
          pending = parts.pop();
          if (pending.length > 4096) throw new Error('Partial frame too long');
          for (const line of parts) {
            if (child !== proc) break;
            onFrame(decode(line));
          }
        } catch { fail(); }
      }
      proc.stdout.on('data', read);
      proc.once('close', () => {
        proc.removeListener('error', fail);
        proc.removeListener('exit', fail);
        proc.stdin.removeListener('error', fail);
        proc.stdout.removeListener('error', fail);
        proc.stdout.removeListener('end', fail);
        proc.stdout.removeListener('data', read);
      });
      lastFrame = now();
      watchdog = setInterval(() => {
        if (child !== proc) return;
        if (!focused()) { close(); return; }
        const time = now();
        if (time-lastFrame > 2500) { fail(); return; }
        if (current.connected && time-lastFrame > 150) onFrame(disconnected());
        if (armed && time-lastForce > 100) stop();
      }, 40);
      watchdog.unref();
    } catch { close('Could not start the wheel helper.'); }
  }
  function enable(event, value) {
    if (!trusted(event) || typeof value !== 'boolean') return;
    enabled = value;
    if (enabled) open();
    else close();
  }
  function fresh(token, time) {
    return child && current.connected && current.ffb && token?.epoch === epoch &&
      Number.isFinite(token.time) && token.time <= lastFrame && time-token.time <= 100;
  }
  function confirm(event, level, token) {
    if (!trusted(event) || !focused() || !fresh(token, now()) || pendingApproval ||
        ![.25, .5, 1].includes(level)) return false;
    revoke();
    if (!child) return false;
    // Only an action in this main-process menu can grant permission. A
    // separate dialog window would take foreground focus from DirectInput.
    const requested = epoch;
    return new Promise(resolve => {
      let menu;
      function finish(allow) {
        if (pendingApproval !== request) return;
        pendingApproval = null;
        const granted = allow && requested === epoch && focused() && current.ffb &&
          now()-lastFrame <= 100;
        if (granted) {
          ceiling = level;
          ++epoch; // Drop any force queued before the user opted in.
          publish(current);
        }
        resolve(granted);
      }
      const request = {cancel() {
        finish(false);
        try {
          if (menu && !window.isDestroyed()) menu.closePopup(window);
        } catch { /* The native window may already be closing. */ }
      }};
      pendingApproval = request;
      try {
        menu = Menu.buildFromTemplate([
          {label:'Wheel: ' + current.name.replaceAll('&', '&&'), enabled:false},
          {label:'Cancel', click:() => finish(false)},
          {type:'separator'},
          {label:'Allow up to ' + (level * 10) + '% force feedback', click:() => finish(true)}
        ]);
        // Dismissal can run in the same turn as an item click.
        menu.popup({window, callback:() => setImmediate(() => finish(false))});
      } catch { finish(false); }
    });
  }
  function force(event, value, token) {
    if (!trusted(event) || !child) return;
    if (!focused()) { close(); return; }
    if (!Number.isFinite(value)) { stop(); return; }
    const time = now();
    // Each renderer command must refer to recent input from this exact
    // connection. Never forward a queued force across blur or hot-plug.
    if (!ceiling || !fresh(token, time)) return;
    if (!armed) {
      // Start at zero and wait for the driver's confirmation before applying torque.
      if (write('F 0\n')) { armed = true; lastForce = time; }
    } else if (current.active && time-lastForce >= 5) {
      const n = Math.round(1000 * Math.max(-ceiling, Math.min(ceiling, value)));
      if (write('F ' + n + '\n')) lastForce = time;
    }
  }
  const disarm = event => { if (trusted(event)) revoke(); };
  const blur = () => close();
  const reset = () => { enabled = false; close(); };
  function beforeQuit(event) {
    quitting = true;
    reset();
    if (retiring && !timedOut) event.preventDefault();
    else app.removeListener('before-quit', beforeQuit);
  }
  app.on('before-quit', beforeQuit);
  ipcMain.handle('riviera-wheel:confirm', confirm);
  ipcMain.on('riviera-wheel:revoke', disarm);
  ipcMain.on('riviera-wheel:enable', enable);
  ipcMain.on('riviera-wheel:force', force);
  window.on('focus', open);
  const deactivation = ['blur', 'hide', 'minimize'];
  const failures = ['did-start-navigation', 'render-process-gone', 'unresponsive'];
  for (const name of deactivation) window.on(name, blur);
  for (const name of failures) contents.on(name, reset);
  window.once('closed', () => {
    reset();
    if (!retiring || timedOut) app.removeListener('before-quit', beforeQuit);
    window.removeListener('focus', open);
    for (const name of deactivation) window.removeListener(name, blur);
    for (const name of failures) contents.removeListener(name, reset);
    ipcMain.removeHandler('riviera-wheel:confirm');
    ipcMain.removeListener('riviera-wheel:revoke', disarm);
    ipcMain.removeListener('riviera-wheel:enable', enable);
    ipcMain.removeListener('riviera-wheel:force', force);
  });
}

module.exports = {installWheelBridge};
