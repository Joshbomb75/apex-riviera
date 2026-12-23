// Verify the deliverable independently of the staging tree.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {getCurrentFuseWire,FuseState} from '@electron/fuses';
import {extractFile,getRawHeader,listPackage,statFile} from '@electron/asar';
import {NtExecutable,NtExecutableResource} from 'resedit';
import {appFiles,manifest,policy,sha256} from '../windows-package.mjs';
import {verifiedWheel} from '../desktop-policy.cjs';

const {version}=JSON.parse(readFileSync('package.json','utf8'));
const zip=resolve(process.argv[2]||'Apex-Riviera-'+version+'-Windows-x64.zip');
assert.deepEqual(execFileSync('unzip',['-Z1',zip],{encoding:'utf8'}).trim().split('\n').sort(),manifest);
const root=mkdtempSync(join(tmpdir(),'apex-check-'));
try {
  execFileSync('unzip',['-q',zip,'-d',root]);
  const launcher=join(root,'Apex Riviera.exe');
  const actual=await getCurrentFuseWire(launcher);
  assert.equal(actual.version,policy.version);
  for(const [key,value] of Object.entries(policy)){
    if(/^\d+$/.test(key)) assert.equal(actual[key],value?FuseState.ENABLE:FuseState.DISABLE,'Fuse '+key);
  }
  const archive=join(root,'resources/app.asar');
  const exe=NtExecutable.from(readFileSync(launcher));
  const records=NtExecutableResource.from(exe).entries.filter(e=>e.type==='INTEGRITY'&&e.id==='ELECTRONASAR');
  assert.equal(records.length,1);
  assert.deepEqual(JSON.parse(Buffer.from(records[0].bin)),[
    {file:'resources\\app.asar',alg:'SHA256',value:sha256(getRawHeader(archive).headerString)}
  ]);
  const files=[...appFiles,'package.json','index.html'].sort();
  assert.deepEqual(listPackage(archive).map(name=>name.slice(1)).sort(),files);
  for(const file of files){
    const data=extractFile(archive,file);
    const {integrity,unpacked}=statFile(archive,file);
    assert.ok(!unpacked);
    assert.equal(integrity.hash,sha256(data));
    const blocks=[];
    for(let offset=0;offset<data.length;offset+=integrity.blockSize)
      blocks.push(sha256(data.subarray(offset,offset+integrity.blockSize)));
    assert.deepEqual(integrity.blocks,blocks);
    if(file!=='package.json')
      assert.equal(sha256(data),sha256(readFileSync(file==='index.html'?'dist/index.html':file)),file);
  }
  const pkg=JSON.parse(extractFile(archive,'package.json'));
  assert.equal(pkg.version,version);
  assert.equal(pkg.main,'desktop.cjs');
  const helper=join(root,'resources/wheel.exe');
  assert.equal(verifiedWheel(join(root,'resources'),pkg.wheel),helper);
  const pe=execFileSync('objdump',['-p',helper],{encoding:'utf8'});
  for(const protection of ['HIGH_ENTROPY_VA','DYNAMIC_BASE','NX_COMPAT'])assert.ok(pe.includes(protection),protection);
  assert.doesNotMatch(pe,/DLL Name:\s*(dinput8|libssp[^.]*)\.dll/i);
  const guide=readFileSync(join(root,'PLAY.txt'),'utf8');
  assert.equal(guide,readFileSync('PLAY.txt','utf8'));
  const lines=guide.split(/\r?\n/);
  assert.equal(lines[1],'Windows x64 | '+version+' | Offline');
  assert.deepEqual(lines.filter(l=>/^\s*Windows x64\s*\|/i.test(l)),[lines[1]]);
  console.log(version,'ZIP manifest, Electron flags, embedded integrity, ASAR files, wheel identity and PE protections passed.');
}finally{
  rmSync(root,{recursive:true,force:true});
}
