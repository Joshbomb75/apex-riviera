import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {EventEmitter} from 'node:events';
import {verifiedWheel,lockWindow} from '../desktop-policy.cjs';

test('wheel identity must match the packaged bytes every time it starts',t=>{
  const dir=mkdtempSync(join(tmpdir(),'apex-device-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const path=join(dir,'wheel.exe');
  const expected={size:4,sha256:createHash('sha256').update('good').digest('hex')};
  assert.equal(verifiedWheel(dir,expected),null);
  writeFileSync(path,'good');
  assert.equal(verifiedWheel(dir,expected),path);
  writeFileSync(path,'test');
  assert.equal(verifiedWheel(dir,expected),null);
  writeFileSync(path,'longer');
  assert.equal(verifiedWheel(dir,expected),null);
  assert.equal(verifiedWheel(dir,undefined),null);
});

test('only the local game can request fullscreen and no embedded windows are created',()=>{
  let check,request;
  const mainFrame={url:new URL('../index.html',import.meta.url).href};
  const contents=Object.assign(new EventEmitter(),{mainFrame,isDestroyed:()=>false,setWindowOpenHandler(f){this.open=f}});
  lockWindow({setPermissionRequestHandler(f){request=f},setPermissionCheckHandler(f){check=f}},contents);
  const local={isMainFrame:true,requestingUrl:mainFrame.url};
  function verify(allowed,source=contents,name='fullscreen',details=local){
    assert.equal(check(source,name,'file://',details),allowed);
    let answer;
    request(source,name,value=>answer=value,details);
    assert.equal(answer,allowed);
  }
  verify(true);
  verify(false,null);
  verify(false,contents,'media');
  verify(false,contents,'fullscreen',{...local,isMainFrame:false});
  verify(false,contents,'fullscreen',{...local,requestingUrl:'about:blank'});
  const navigation = url => {
    let denied=false;
    contents.emit('will-navigate',{url,preventDefault(){denied=true}});
    return denied;
  };
  assert.equal(navigation(mainFrame.url),false);
  assert.equal(navigation(mainFrame.url+'?other'),true);
  assert.equal(navigation('about:blank'),true);
  const old = mainFrame.url;
  mainFrame.url='about:blank';
  assert.equal(navigation(old),true);
  verify(false);
  assert.equal(contents.open().action,'deny');
  for(const event of ['will-attach-webview','will-navigate']){
    let denied=false;
    contents.emit(event,{preventDefault(){denied=true}});
    assert.ok(denied);
  }
});
