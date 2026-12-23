import {build} from 'esbuild';
import fs from 'node:fs';
import {createHash} from 'node:crypto';

const {version}=JSON.parse(fs.readFileSync('package.json','utf8'));
if(typeof version!=='string'||!/^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/.test(version))
  throw Error('Expected a numeric major.minor.patch package version');
// A byte-perfect copy of a stale player guide still names the wrong build.
const guide=fs.readFileSync('PLAY.txt','utf8');
const lines=guide.split(/\r?\n/);
if(lines[0]!=='APEX | RIVIERA GRAND PRIX'||lines[1]!=='Windows x64 | '+version+' | Offline'||
   lines.filter(l=>/^\s*Windows x64\s*\|/i.test(l)).length!==1||/\0|\r(?!\n)/.test(guide))
  throw Error('Expected one PLAY.txt edition matching the package version');
const template=fs.readFileSync('src/index.html','utf8');
if(template.split('APP_VERSION').length!==2||!template.includes('<span id="version">APP_VERSION　/　RIVIERA</span>'))
  throw Error('Expected exactly one APP_VERSION in the version label');
// Private comparison builds never replace the release distribution.
const dawn=process.argv.find(arg=>arg.startsWith('--dawn'));
if(dawn&&!/^--dawn=[a-z][a-z0-9-]{0,31}$/.test(dawn))throw Error('Expected an isolated opening study name');
const openRoad=!!dawn||process.argv.includes('--open-road');
const opening=openRoad||process.argv.includes('--first-five');
const alternate=process.argv.includes('--series-first');
if(alternate&&!opening||opening&&process.argv.includes('--win'))throw Error('Private opening is HTML only');
const out=dawn?'out/dawn-23/'+dawn.slice(7):openRoad?'out/open-road-22/'+(alternate?'series-first':'garage-first'):
  opening?'out/first-five-22/'+(alternate?'series-first':'one-more-race'):'dist';
if(dawn&&fs.existsSync(out))throw Error('Keep the previous opening study intact');
// The normal web build and the Windows package use the same player entry.
// Only explicitly requested comparisons get the experimental URL options.
const playerBuild=!opening;
const withIntro=playerBuild||openRoad;
fs.mkdirSync(out,{recursive:true});
// Live selector plates have no cars. Keep the 4.6 photographs independent
// so even a failed scene can show the selected course and conditions.
const cards={
  azur:['dry','golden','wet'],summit:['dry','golden','wet'],dune:['dry','golden','wet'],
  canyon:['day','wet'],fjord:['day','wet'],orbit:['station'],dive:['day','aurora']
};
let style=['src/style.css','src/flight/event.css','src/lab/lab.css','src/orbit/hud.css','src/dive/hud.css','src/raceMenu.css','src/raceHud.css','src/leaveRace.css']
  .map(path=>fs.readFileSync(path,'utf8')).join('\n');
const backdrops={};
style+='\n'+fs.readFileSync('src/campaignChart.css','utf8');
if(withIntro)style+='\n'+fs.readFileSync('src/arrival.css','utf8');
for(const [id,variants] of Object.entries(cards))for(const condition of variants){
  const key=id+'-'+condition;
  backdrops[key]='data:image/jpeg;base64,'+fs.readFileSync('media/preview/'+key+'.jpg','base64');
  const name=id==='orbit'?'earthrise':id==='dive'&&condition==='day'?'borealis':id+'-'+condition;
  const jpg=fs.readFileSync('media/venues/'+name+'.jpg','base64');
  const match=condition==='dry'?':is([data-condition="dry"],[data-condition="changing"])':'[data-condition="'+condition+'"]';
  style+='\n#panel[data-course="'+id+'"]'+match+':not([data-live]){--scene:url(data:image/jpeg;base64,'+jpg+')}';
}
const bundle=await build({entryPoints:['src/main.js'],bundle:true,format:'iife',target:'chrome120',minify:true,
  define:{RIVIERA_BACKDROPS:JSON.stringify(backdrops),RIVIERA_OPENING:'true',
    RIVIERA_PLAYER_BUILD:JSON.stringify(playerBuild),RIVIERA_OPEN_ROAD:JSON.stringify(withIntro),
    RIVIERA_SERIES_FIRST:JSON.stringify(alternate)},write:false,legalComments:'inline'});
const js=bundle.outputFiles[0].text;
const licenses=['three/LICENSE','@fontsource/barlow/LICENSE','@fontsource/barlow-condensed/LICENSE'].map(path=>path+'\n'+fs.readFileSync('node_modules/'+path,'utf8')).join('\n\n');
const font=(name,weight,type='normal')=>{
  const data=fs.readFileSync('node_modules/@fontsource/'+name+'/files/'+name+'-latin-'+weight+'-'+type+'.woff2','base64');
  style+='\n@font-face{font-family:'+name+';font-weight:'+weight+';font-style:'+type+';src:url(data:font/woff2;base64,'+data+') format("woff2")}';
};
font('barlow',500);font('barlow',700);font('barlow',900,'italic');
font('barlow-condensed',600);font('barlow-condensed',700,'italic');
const hash=createHash('sha256').update(js).digest('base64');
const html=template.replace('APP_VERSION',openRoad?'PRIVATE · OPEN ROAD':opening?'PRIVATE · FIRST FIVE':version).replace('SCRIPT_HASH',hash)
  .replace('<html lang="en">',withIntro?'<html lang="en" data-arrival>':'<html lang="en">')
  .replace('<!--style-->',()=>'<style>'+style+'</style>')
  .replace('<!--bundle-->',()=>'<script>'+js+'</script>')
  .replace('<!--credits-->',()=>'<template>'+licenses.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</template>');
fs.writeFileSync(out+'/index.html',html);
console.log('Built offline app',html.length);
if(process.argv.includes('--win')){
  const version='45.7.0',zip='electron-v'+version+'-win32-x64.zip';
  const expected=fs.readFileSync('runtime/SHASUMS256.txt','utf8').split('\n').find(l=>l.endsWith('*'+zip)).split(' ')[0];
  if(createHash('sha256').update(fs.readFileSync('runtime/'+zip)).digest('hex')!==expected)throw Error('Electron checksum');
  const {packageWindows}=await import('./windows-package.mjs');
  await packageWindows('runtime/'+zip,licenses);
}
