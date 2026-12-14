import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';
import {setTimeout as wait} from 'node:timers/promises';
import {installWheelBridge} from '../wheel-bridge.cjs';

const state = (extra = {}) => ({
  connected:true, name:'Volant Côte', axes:[.3, -1, 1, 0, 0, 0, 0, 0],
  buttons:[true, false], ffb:true, active:false, ...extra
});
const preload = readFileSync(new URL('../preload.cjs', import.meta.url), 'utf8');

// Exercise the real sandbox adapter against an in-memory Electron window,
// replacing only the OS child process and Electron messaging primitives.
function fixture(t, {native = true, focus = true, spawnError = false} = {}) {
  const ipcMain = new EventEmitter(), ipcRenderer = new EventEmitter();
  const ipc = [], children = [], received = [];
  const frame = {url:new URL('../index.html', import.meta.url).href};
  let time = 1000, destroyed = false;
  const contents = Object.assign(new EventEmitter(), {
    mainFrame:frame, isDestroyed:() => destroyed, isCrashed:() => false,
    send(channel, data, token) {
      received.push({data, token});
      ipcRenderer.emit(channel, {sender:'must not escape'}, data, token);
    }
  });
  const window = Object.assign(new EventEmitter(), {
    webContents:contents, isDestroyed:() => destroyed, isVisible:() => true,
    isMinimized:() => false, isFocused:() => focus,
    getNativeWindowHandle() {
      const handle = Buffer.alloc(8);
      handle.writeBigUInt64LE(9007199254740993n);
      return handle;
    }
  });
  const event = {sender:contents, senderFrame:frame};
  ipcRenderer.send = (name, ...args) => {
    ipc.push([name, ...args]);
    ipcMain.emit(name, event, ...args);
  };
  function spawn(file, args, options) {
    if (spawnError) throw new Error('private/path/to/app');
    const proc = Object.assign(new EventEmitter(), {
      file, args, options, stdin:new PassThrough(), stdout:new PassThrough(),
      sent:'', kill() { this.killed = true; },
      frame(value) { this.stdout.write(JSON.stringify(value)+'\n'); }
    });
    proc.stdin.on('data', data => { proc.sent += data.toString(); });
    children.push(proc);
    return proc;
  }
  installWheelBridge({window, ipcMain, native, spawn, now:() => time});
  let api;
  const contextBridge = {exposeInMainWorld(key, value) {
    assert.equal(key, 'rivieraWheel');
    api = value;
  }};
  runInNewContext(preload, {
    process:{platform:'win32', isMainFrame:true, argv:native ? ['--riviera-native-wheel'] : []},
    require(id) { assert.equal(id, 'electron'); return {contextBridge, ipcRenderer}; }
  });
  function close() {
    if (destroyed) return;
    destroyed = true;
    window.emit('closed');
    for (const child of children) child.emit('close');
  }
  t.after(close);
  return {
    window, contents, event, ipcMain, ipc, api, children, received, close,
    advance(ms = 10) { time += ms; },
    focus(value) { focus = value; window.emit(value ? 'focus' : 'blur'); }
  };
}

test('sandbox API is minimal, opt-in and forwards only validated frame fields', t => {
  const f = fixture(t);
  const {api, children} = f;
  assert.deepEqual(Object.keys(api).sort(), ['enable','force','native','subscribe']);
  assert.equal(api.native, true);
  const frames = [];
  const off = api.subscribe((...args) => frames.push(args));
  api.enable(1);
  api.force(1);
  assert.equal(children.length, 0);
  api.enable(true);
  api.enable(true);
  assert.equal(children.length, 1);
  const c = children[0];
  assert.equal(c.file, fileURLToPath(new URL('../wheel.exe', import.meta.url)));
  assert.deepEqual(c.args, ['9007199254740993']);
  assert.equal(c.options.shell, false);
  assert.equal(c.options.windowsHide, true);
  assert.deepEqual(c.options.stdio, ['pipe','pipe','ignore']);
  const bytes = Buffer.from(JSON.stringify(state({extra:'ignored'}))+'\r\n');
  const split = bytes.indexOf('ô')+1;
  c.stdout.write(bytes.subarray(0,split));
  assert.equal(frames.length, 0);
  c.stdout.write(bytes.subarray(split));
  assert.deepEqual(frames, [[state()]]);
  off();
  c.frame(state({connected:false}));
  assert.equal(frames.length, 1);
  assert.equal(c.sent, '');
  api.enable(false);
  assert.equal(c.sent, 'STOP\nQUIT\n');
});

test('IPC is scoped to the exact local top-level game document', t => {
  const {event, ipcMain, children} = fixture(t);
  const enable = ev => ipcMain.emit('riviera-wheel:enable', ev, true);
  enable({...event, sender:{}});
  enable({...event, senderFrame:{...event.senderFrame}});
  const url = event.senderFrame.url;
  event.senderFrame.url = url+'.bak';
  enable(event);
  event.senderFrame.url = 'https://example.invalid/index.html';
  enable(event);
  assert.equal(children.length, 0);
  event.senderFrame.url = url;
  enable(event);
  const child = children[0];
  child.frame(state());
  ipcMain.emit('riviera-wheel:force', {...event, senderFrame:{}}, 1, {epoch:1, time:1000});
  assert.equal(child.sent, '');
});

test('force needs capability, fresh sample and zero handshake before clamped signed torque', t => {
  const f = fixture(t);
  f.api.enable(true);
  const child = f.children[0];
  f.api.force(1);
  child.frame(state({ffb:false}));
  f.api.force(.8);
  assert.equal(child.sent, '');
  child.frame(state());
  f.api.force(.9);
  f.advance();
  f.api.force(.8);
  assert.equal(child.sent, 'F 0\n');
  child.frame(state({active:true}));
  f.api.force(12);
  f.api.force(.2); // too close to the previous update
  f.advance();
  f.api.force(-10);
  f.advance();
  f.api.force(-.123);
  assert.equal(child.sent, 'F 0\nF 1000\nF -1000\nF -123\n');
  f.api.force(null);
  f.api.force(null);
  assert.ok(child.sent.endsWith('F -123\nSTOP\n'));
  f.api.force(.6);
  assert.ok(child.sent.endsWith('STOP\nF 0\n'));
  f.api.force(Infinity);
  assert.ok(child.sent.endsWith('F 0\nSTOP\n'));
  const after = child.sent;
  f.advance(150);
  f.api.force(1);
  assert.equal(child.sent, after);
});

test('blur, hot unplug, and navigation reject stale input and retire the old helper', t => {
  const f = fixture(t, {focus:false});
  f.api.enable(true);
  assert.equal(f.children.length, 0);
  f.focus(true);
  const first = f.children[0];
  first.frame(state());
  const stale = f.received.at(-1).token;
  f.api.force(.7);
  first.frame({connected:false});
  assert.equal(first.sent, 'F 0\nSTOP\n');
  first.frame(state());
  f.ipcMain.emit('riviera-wheel:force', f.event, 1, stale);
  assert.equal(first.sent, 'F 0\nSTOP\n');
  f.focus(false);
  assert.ok(first.sent.endsWith('STOP\nQUIT\n'));
  assert.equal(f.received.at(-1).data.connected, false);
  f.focus(true);
  const second = f.children[1];
  second.frame(state());
  first.emit('exit', 1);
  first.frame(state({active:true}));
  f.ipcMain.emit('riviera-wheel:force', f.event, 1, stale);
  assert.equal(second.sent, '');
  f.api.force(1);
  assert.equal(second.sent, 'F 0\n');
  f.contents.emit('did-start-navigation');
  assert.ok(second.sent.endsWith('STOP\nQUIT\n'));
  f.focus(false);
  f.focus(true);
  assert.equal(f.children.length, 2);
  f.close();
  assert.equal(f.ipcMain.listenerCount('riviera-wheel:force'), 0);
  assert.equal(f.ipcMain.listenerCount('riviera-wheel:enable'), 0);
});

test('no hardware, missing binary and process errors leave neutral controls', t => {
  for (const options of [{native:false}, {spawnError:true}, {}]) {
    const f = fixture(t, options);
    assert.equal(f.api.native, options.native !== false);
    f.api.enable(true);
    if (f.children.length) {
      const c = f.children[0];
      c.frame({connected:false});
      assert.equal(f.received.at(-1).data.error, undefined);
      c.emit('error', new Error('private/path/to/app'));
    }
    const {data} = f.received.at(-1);
    assert.equal(data.connected, false);
    assert.equal(data.active, false);
    assert.deepEqual(data.axes, []);
    assert.ok(data.error && !data.error.includes('private'));
  }
});

test('invalid JSON, excessive data and impossible samples fail closed', t => {
  for (const payload of ['{\n', 'x'.repeat(4100),
    ...[state({axes:[500,0]}),state({buttons:[1]}),state({name:'a\n'}),
        state({ffb:false,active:true})].map(v => JSON.stringify(v)+'\n')]) {
    const f = fixture(t);
    f.api.enable(true);
    const c = f.children[0];
    c.frame(state());
    f.api.force(.4);
    c.stdout.write(payload);
    assert.equal(c.sent, 'F 0\nSTOP\nQUIT\n');
    assert.equal(f.received.at(-1).data.connected, false);
  }
});

test('silent helper and paused renderer trip independent freshness checks', async t => {
  const f = fixture(t);
  f.api.enable(true);
  const c = f.children[0];
  c.frame(state());
  f.api.force(.4);
  f.advance(110);
  c.frame(state({active:true}));
  await wait(70);
  assert.equal(c.sent, 'F 0\nSTOP\n');
  f.advance(160);
  await wait(70);
  assert.equal(f.received.at(-1).data.connected, false);
});
