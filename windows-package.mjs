import {createPackage, getRawHeader} from '@electron/asar';
import {flipFuses, FuseVersion, FuseV1Options as Fuse} from '@electron/fuses';
import {NtExecutable, NtExecutableResource, Resource} from 'resedit';
import fs from 'node:fs';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

export const appFiles=['desktop.cjs','desktop-policy.cjs','wheel-bridge.cjs','preload.cjs','icon.png'];
export const manifest=[
  'Apex Riviera.exe','LICENSE','LICENSES.chromium.html','GAME-LICENSES.txt','PLAY.txt',
  'chrome_100_percent.pak','chrome_200_percent.pak','d3dcompiler_47.dll','dxcompiler.dll',
  'electron_wer.dll','ffmpeg.dll','icudtl.dat','locales/en-US.pak','resources.pak',
  'resources/app.asar','resources/wheel.exe','snapshot_blob.bin','v8_context_snapshot.bin',
  'version','vk_swiftshader.dll','vk_swiftshader_icd.json','vulkan-1.dll'
].sort();
export const sha256=data=>createHash('sha256').update(data).digest('hex');
export const policy={
  version:FuseVersion.V1, strictlyRequireAllFuses:true,
  [Fuse.RunAsNode]:false,
  [Fuse.EnableCookieEncryption]:false,
  [Fuse.EnableNodeOptionsEnvironmentVariable]:false,
  [Fuse.EnableNodeCliInspectArguments]:false,
  [Fuse.EnableEmbeddedAsarIntegrityValidation]:true,
  [Fuse.OnlyLoadAppFromAsar]:true,
  [Fuse.LoadBrowserProcessSpecificV8Snapshot]:false,
  // Electron needs its file protocol handler to load index.html from ASAR.
  // Without this, the verified local page fails with ERR_FILE_NOT_FOUND.
  [Fuse.GrantFileProtocolExtraPrivileges]:true,
  [Fuse.WasmTrapHandlers]:true
};

async function protect(executable,archive) {
  // Windows Electron reads the header hash from the launcher's PE resources.
  // The header in turn contains the file and block digests produced by ASAR.
  const exe=NtExecutable.from(fs.readFileSync(executable));
  const resources=NtExecutableResource.from(exe);
  const [version]=Resource.VersionInfo.fromEntries(resources.entries);
  const [{lang,codepage}]=version.getAllLanguagesForStringValues();
  const value=sha256(getRawHeader(archive).headerString);
  const record=[{file:'resources\\app.asar',alg:'SHA256',value}];
  resources.entries.push({type:'INTEGRITY',id:'ELECTRONASAR',lang,codepage,
    bin:new TextEncoder().encode(JSON.stringify(record)).buffer});
  resources.outputResource(exe);
  fs.writeFileSync(executable,Buffer.from(exe.generate()));
  assert.equal(await flipFuses(executable,policy),1);
}

export async function packageWindows(runtime,licenses) {
  const {version}=JSON.parse(fs.readFileSync('package.json','utf8'));
  const release='Apex-Riviera-'+version+'-Windows-x64.zip';
  fs.mkdirSync('out',{recursive:true});
  const stage=fs.mkdtempSync(resolve('out','package-'));
  const root=stage+'/game',app=stage+'/app',archive=root+'/resources/app.asar';
  try {
    fs.mkdirSync(app);
    execFileSync('unzip',['-q',runtime,'-d',root,'-x','resources/default_app.asar','locales/*']);
    execFileSync('unzip',['-q',runtime,'locales/en-US.pak','-d',root]);
    const exe=root+'/Apex Riviera.exe';
    fs.renameSync(root+'/electron.exe',exe);
    fs.mkdirSync(root+'/resources',{recursive:true});
    const helper=root+'/resources/wheel.exe';
    execFileSync(process.env.MINGW_CXX||'x86_64-w64-mingw32-g++-posix',[
      '-std=c++17','-O2','-Wall','-Wextra','-static','-s','-fstack-protector-strong','-D_FORTIFY_SOURCE=2',
      '-Wl,--no-insert-timestamp,--dynamicbase,--high-entropy-va,--nxcompat',
      'native/wheel.cpp','-o',helper,'-ldinput8','-ldxguid','-luser32','-lole32'
    ],{stdio:'inherit'});
    const bytes=fs.readFileSync(helper);
    const wheel={size:bytes.length,sha256:sha256(bytes)};
    fs.writeFileSync(app+'/package.json',JSON.stringify({name:'apex-riviera',version,main:'desktop.cjs',wheel}));
    for(const file of appFiles)fs.copyFileSync(file,app+'/'+file);
    fs.copyFileSync('dist/index.html',app+'/index.html');
    await createPackage(app,archive);
    await protect(exe,archive);
    fs.writeFileSync(root+'/GAME-LICENSES.txt',licenses);
    fs.copyFileSync('PLAY.txt',root+'/PLAY.txt');
    const files=fs.readdirSync(root,{recursive:true}).filter(f=>!fs.statSync(root+'/'+f).isDirectory());
    assert.deepEqual(files.sort(),manifest);
    execFileSync('zip',['-q','-3',stage+'/'+release,...manifest],{cwd:root});
    const entries=execFileSync('unzip',['-Z1',stage+'/'+release],{encoding:'utf8'}).trim().split('\n');
    assert.deepEqual(entries.sort(),manifest);
    fs.copyFileSync(archive,'dist/app.asar');
    fs.renameSync(stage+'/'+release,release);
    console.log('Packaged',release);
  }finally{
    fs.rmSync(stage,{recursive:true,force:true});
  }
}
