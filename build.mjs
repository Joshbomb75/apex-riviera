import {build} from 'esbuild';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';

const out='dist';
fs.mkdirSync(out,{recursive:true});
// Live selector plates have no cars. Keep the 4.6 photographs independent
// so even a failed scene can show the selected course and conditions.
const cards={
  azur:['dry','golden','wet'],summit:['dry','golden','wet'],dune:['dry','golden','wet'],
  canyon:['day','wet'],fjord:['day','wet'],orbit:['station'],dive:['day','aurora']
};
let style=['src/style.css','src/flight/event.css','src/lab/lab.css','src/orbit/hud.css','src/dive/hud.css','src/raceMenu.css','src/raceHud.css']
  .map(path=>fs.readFileSync(path,'utf8')).join('\n');
const backdrops={};
for(const [id,variants] of Object.entries(cards))for(const condition of variants){
  const key=id+'-'+condition;
  backdrops[key]='data:image/jpeg;base64,'+fs.readFileSync('media/preview/'+key+'.jpg','base64');
  const name=id==='orbit'?'earthrise':id==='dive'&&condition==='day'?'borealis':id+'-'+condition;
  const jpg=fs.readFileSync('media/venues/'+name+'.jpg','base64');
  const match=condition==='dry'?':is([data-condition="dry"],[data-condition="changing"])':'[data-condition="'+condition+'"]';
  style+='\n#panel[data-course="'+id+'"]'+match+':not([data-live]){--scene:url(data:image/jpeg;base64,'+jpg+')}';
}
const bundle=await build({entryPoints:['src/main.js'],bundle:true,format:'iife',target:'chrome120',minify:true,
  define:{RIVIERA_BACKDROPS:JSON.stringify(backdrops)},write:false,legalComments:'inline'});
const js=bundle.outputFiles[0].text;
const licenses=['three/LICENSE','@fontsource/barlow/LICENSE','@fontsource/barlow-condensed/LICENSE'].map(path=>path+'\n'+fs.readFileSync('node_modules/'+path,'utf8')).join('\n\n');
const font=(name,weight,type='normal')=>{
  const data=fs.readFileSync('node_modules/@fontsource/'+name+'/files/'+name+'-latin-'+weight+'-'+type+'.woff2','base64');
  style+='\n@font-face{font-family:'+name+';font-weight:'+weight+';font-style:'+type+';src:url(data:font/woff2;base64,'+data+') format("woff2")}';
};
font('barlow',500);font('barlow',700);font('barlow',900,'italic');
font('barlow-condensed',600);font('barlow-condensed',700,'italic');
const hash=createHash('sha256').update(js).digest('base64');
const html=fs.readFileSync('src/index.html','utf8').replace('SCRIPT_HASH',hash)
  .replace('<!--style-->',()=>'<style>'+style+'</style>')
  .replace('<!--bundle-->',()=>'<script>'+js+'</script>')
  .replace('<!--credits-->',()=>'<template>'+licenses.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</template>');
fs.writeFileSync(out+'/index.html',html);
console.log('Built offline app',html.length);
if(process.argv.includes('--win')){
  const base='Apex-Riviera',root='out/'+base,app=root+'/resources/app';
  const version='45.7.0',zip='electron-v'+version+'-win32-x64.zip';
  const expected=fs.readFileSync('runtime/SHASUMS256.txt','utf8').split('\n').find(l=>l.endsWith(zip)).split(' ')[0];
  if(createHash('sha256').update(fs.readFileSync('runtime/'+zip)).digest('hex')!==expected)throw Error('Electron checksum');
  fs.mkdirSync(root,{recursive:true});
  execFileSync('unzip',['-qo','runtime/'+zip,'-d',root,'-x','resources/default_app.asar','locales/*']);
  execFileSync('unzip',['-qo','runtime/'+zip,'locales/en-US.pak','-d',root]);
  fs.renameSync(root+'/electron.exe',root+'/Apex Riviera.exe');
  fs.mkdirSync(app,{recursive:true});
  fs.writeFileSync(app+'/package.json',JSON.stringify({name:'apex-riviera',version:JSON.parse(fs.readFileSync('package.json','utf8')).version,main:'desktop.cjs'}));
  execFileSync(process.env.MINGW_CXX||'x86_64-w64-mingw32-g++-posix',[
    '-std=c++17','-O2','-Wall','-Wextra','-static','-s','-Wl,--no-insert-timestamp',
    'native/wheel.cpp','-o',app+'/wheel.exe','-ldinput8','-ldxguid','-luser32','-lole32'
  ],{stdio:'inherit'});
  for(const file of ['desktop.cjs','wheel-bridge.cjs','preload.cjs','icon.png'])fs.copyFileSync(file,app+'/'+file);
  fs.copyFileSync(out+'/index.html',app+'/index.html');
  fs.writeFileSync(root+'/GAME-LICENSES.txt',licenses);
  fs.copyFileSync('PLAY.txt',root+'/PLAY.txt');
  // Keep the executable at the root after Extract All. Build a new archive
  // on each run so a renamed file from an earlier ZIP cannot be retained.
  const release='Apex-Riviera-'+JSON.parse(fs.readFileSync('package.json','utf8')).version+'-Windows-x64.zip';
  const stage=fs.mkdtempSync('out/package-');
  execFileSync('zip',['-q','-r','-3','../../'+stage+'/'+release,'.'],{cwd:root});
  fs.renameSync(stage+'/'+release,release);
  fs.rmdirSync(stage);
  console.log('Packaged',release);
}
