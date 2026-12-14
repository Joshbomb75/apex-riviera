// Render a completely standalone offline HTML shot or sample it at frame times for ffmpeg.
import {build} from 'esbuild';
import {mkdirSync,writeFileSync,existsSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright-core';
const dir=process.env.FRAMES||'/tmp/canyonframes';
const width=Number(process.env.WIDTH)||1280;
const fps=Number(process.env.FPS)||24;
const bundle=await build({stdin:{contents:`
import {createShot} from './src/flight/preview.js';
const draw=createShot(document.querySelector('canvas'),${width},${width}*9/16);
window.render=draw;
if(!window.offline){
 const el=id=>document.getElementById(id);
 const bar=el('scrub'),audio=el('mix'),sound=el('sound'),play=el('play'),cam=el('cam');
 let paused=false,time=0,angle='director',last,muted=true,dirty=true;
 function sync(){
   play.textContent=paused?'Play':'Pause';
   sound.textContent=muted?'Sound off':'Sound on';
   if(paused||muted)audio.pause();
   else{
     audio.currentTime=time%15;
     audio.play().catch(()=>{muted=true;sound.textContent='Sound off'});
   }
 }
 play.onclick=()=>{paused=!paused;sync()};
 sound.onclick=()=>{muted=!muted;sync()};
 cam.onclick=()=>{
   angle=angle==='director'?'chase':angle==='chase'?'side':'director';
   cam.textContent=angle;dirty=true;
 };
 bar.oninput=()=>{time=Number(bar.value);paused=dirty=true;sync()};
 document.onkeydown=e=>{
   if(e.code==='Space'){e.preventDefault();play.click()}
   if(e.code==='KeyC')cam.click();
   if(e.code==='KeyM')sound.click();
 };
 function run(t){
   if(!paused)time=!muted&&!audio.paused ? audio.currentTime : (time+Math.min((t-(last??t))*.001,.1))%15;
   last=t;
   if(!paused||dirty){
     draw(time,angle);
     bar.value=time;dirty=false;
     el('clock').textContent=time.toFixed(2).padStart(5,'0')+' s';
     el('stage').textContent=time<1.25?'Approach':time<3.95?'Wing deployment':time<5?'Launch ramp':time<13.3?'Canyon crossing':'Touchdown';
   }
   requestAnimationFrame(run);
 }
 requestAnimationFrame(run);
}`,resolveDir:process.cwd()},bundle:true,write:false,minify:true});
mkdirSync('dist',{recursive:true});
execFileSync(process.execPath,['scripts/canyon-audio.mjs','dist/canyon.wav']);
const mix=readFileSync('dist/canyon.wav').toString('base64');
const js=bundle.outputFiles[0].text;
writeFileSync('dist/Canyon-Flight.html',`<!doctype html><meta charset="utf-8"><title>APEX Riviera · Canyon Flight</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{box-sizing:border-box}body{margin:0;background:#05101a;color:white;display:grid;place-items:center;min-height:100vh;font:600 clamp(11px,1.2vw,15px) system-ui}
main{width:min(96vw,150vh);display:grid;gap:1em}canvas{width:100%;aspect-ratio:16/9}
nav{display:flex;gap:1em;align-items:center}b{color:#ff702e;letter-spacing:.1em;font:italic 1000 1.65em Arial}
span{margin-left:auto;font-size:.8em;color:#adb8bc;letter-spacing:.18em}button{font:inherit;background:#112938;border:0;color:white;padding:.8em 1em;min-width:7em;cursor:pointer;text-transform:capitalize}
button:hover,button:focus-visible{background:#26495e}#play{color:#04141b;background:#48efcd}#stage{text-transform:uppercase;color:#48efcd}
input{flex:1;accent-color:#32f7ce;min-width:0}output{font-variant-numeric:tabular-nums}
@media(max-width:650px){nav{flex-wrap:wrap;gap:.6em}nav span:last-child{display:none}input{flex-basis:70%}#play{order:2}}
</style>
<main><nav><b>APEX</b> CANYON FLIGHT<span id="stage">APPROACH</span><span>CONCEPT FILM</span></nav>
<canvas></canvas><nav><button id="play">Pause</button><input id="scrub" type="range" min="0" max="15" step=".001" aria-label="Time">
<output id="clock">00.00 s</output><button id="cam" title="Change camera (C)">Director</button><button id="sound" title="Toggle audio (M)">Sound off</button></nav>
<audio id="mix" loop src="data:audio/wav;base64,${mix}"></audio></main><script>${js.replaceAll('</script','<\\/script')}</script>`);
if(!process.argv.includes('--render'))process.exit(0);
mkdirSync(dir,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage({viewport:{width,height:width*9/16}});
 page.on('console',m=>{if(m.type()==='error')console.log(m.text())});
 page.on('pageerror',e=>console.log(e.message));
 await page.setContent('<canvas></canvas>');
 await page.addScriptTag({content:'window.offline=true;'+js});
 const sequence=process.env.SAMPLES?process.env.SAMPLES.split(',').map(t=>Math.round(t*fps)):Array.from({length:15*fps},(_,i)=>i);
 for(const i of sequence){
   const path=dir+'/'+String(i).padStart(4,'0')+'.jpg';
   if(existsSync(path))continue;
   const start=Date.now();
   const data=await page.evaluate(t=>{
     const err=window.render(t);
     if(err)throw Error('WebGL error '+err);
     return document.querySelector('canvas').toDataURL('image/jpeg',.965);
   },i/fps);
   writeFileSync(path,Buffer.from(data.split(',')[1],'base64'));
   if(i%12===0||process.env.SAMPLES)console.log(i,Date.now()-start);
 }
}finally{await browser.close()}
