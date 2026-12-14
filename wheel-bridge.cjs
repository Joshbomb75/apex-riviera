const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {spawn: launch} = require('node:child_process');

const page = pathToFileURL(path.join(__dirname, 'index.html')).href;
const executable = path.join(__dirname, 'wheel.exe');
const disconnected = () => ({connected:false, name:'', axes:[], buttons:[], ffb:false, active:false});

// The helper emits newline-delimited UTF-8. Only forward the input state,
// never arbitrary keys or stringified errors from the child process.
function decode(line) {
  if (line.length > 4096) throw new Error('Frame too long');
  const {connected, name, axes, buttons, ffb, active} = JSON.parse(line);
  if (connected === false) return disconnected();
  if (connected !== true || typeof name !== 'string' || !name.trim() || name.length > 260 ||
      /[\x00-\x1f\x7f]/.test(name) || !Array.isArray(axes) || axes.length < 2 || axes.length > 8 ||
      !axes.every(x => Number.isFinite(x) && Math.abs(x) <= 1) ||
      !Array.isArray(buttons) || buttons.length > 128 || !buttons.every(x => typeof x === 'boolean') ||
      typeof ffb !== 'boolean' || typeof active !== 'boolean' || (active && !ffb))
    throw new Error('Invalid wheel frame');
  return {connected, name, axes, buttons, ffb, active};
}

function installWheelBridge({window, ipcMain, native, spawn = launch, now = () => performance.now()}) {
  const contents = window.webContents;
  let enabled = false, child = null, watchdog = null;
  let current = disconnected(), epoch = 0, lastFrame = 0;
  let armed = false, lastForce = -Infinity;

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
  function close(error) {
    const previous = child;
    child = null;
    clearInterval(watchdog);
    watchdog = null;
    armed = false;
    ++epoch;
    current = disconnected();
    if (previous && previous.exitCode == null && previous.signalCode == null) {
      const timer = setTimeout(() => { if (previous.exitCode == null) previous.kill(); }, 350);
      timer.unref();
      previous.once('close', () => clearTimeout(timer));
      if (previous.stdin.writable) previous.stdin.end('STOP\nQUIT\n');
    }
    if (error) enabled = false;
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

  function onFrame(frame) {
    if (!focused()) { close(); return; }
    if (frame.connected !== current.connected || frame.name !== current.name ||
        frame.ffb !== current.ffb || frame.axes.length !== current.axes.length ||
        frame.buttons.length !== current.buttons.length) {
      stop();
      if (!child) return;
      ++epoch;
    }
    if (current.active && !frame.active) armed = false;
    if (!armed) frame.active = false;
    lastFrame = now();
    current = frame;
    publish(frame);
  }
  function open() {
    if (!enabled || child || !focused()) return;
    if (!native) { close('Native wheel support is unavailable.'); return; }
    try {
      const handle = window.getNativeWindowHandle().readBigUInt64LE();
      if (!handle) throw new Error('No window handle');
      const proc = spawn(executable, [handle.toString()], {
        windowsHide:true, shell:false, cwd:__dirname, stdio:['pipe','pipe','ignore']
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
      proc.stdout.on('data', chunk => {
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
  function force(event, value, token) {
    if (!trusted(event) || !child) return;
    if (!Number.isFinite(value) || !focused()) { stop(); return; }
    const time = now();
    // Each renderer command must refer to recent input from this exact
    // connection. Never forward a queued force across blur or hot-plug.
    if (!current.connected || !current.ffb || token?.epoch !== epoch ||
        !Number.isFinite(token.time) || token.time > lastFrame || time-token.time > 100) return;
    if (!armed) {
      // Start at zero and wait for the driver's confirmation before applying torque.
      if (write('F 0\n')) { armed = true; lastForce = time; }
    } else if (current.active && time-lastForce >= 5) {
      const n = Math.round(1000 * Math.max(-1, Math.min(1, value)));
      if (write('F ' + n + '\n')) lastForce = time;
    }
  }
  ipcMain.on('riviera-wheel:enable', enable);
  ipcMain.on('riviera-wheel:force', force);
  window.on('focus', open);
  window.on('blur', () => close());
  window.on('hide', () => close());
  window.on('minimize', () => close());
  const reset = () => { enabled = false; close(); };
  contents.on('did-start-navigation', reset);
  contents.on('render-process-gone', reset);
  contents.on('unresponsive', reset);
  window.once('closed', () => {
    reset();
    ipcMain.removeListener('riviera-wheel:enable', enable);
    ipcMain.removeListener('riviera-wheel:force', force);
  });
}

module.exports = {installWheelBridge};
