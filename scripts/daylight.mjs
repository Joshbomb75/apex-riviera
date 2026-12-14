// Generate a self-contained, offline comparison of the Ultra daylight
// cockpit and chase renders from two checkouts of tests/landscapes.mjs.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';

const [, ,before,after]=process.argv;
if(!before||!after)throw Error('Supply the 0.8 and 1.1 capture directories');
const base64=file=>readFileSync(file).toString('base64');
const font=base64('node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-700-italic.woff2');
const licence=readFileSync('node_modules/@fontsource/barlow-condensed/LICENSE','utf8');
const venues={azur:'Port Azur',summit:'Col du Vent',dune:'Sirocco Park'};
const stations={azur:[202,339],summit:[175,194],dune:[202,339]};
const pictures={};
for(const venue of Object.keys(venues))for(const view of ['cockpit','chase']){
  const key=venue+'-'+view;
  pictures[key]=[before,after].map(dir=>'data:image/jpeg;base64,'+base64(join(dir,key+'.jpg')));
}
const outfile='Riviera-11-Daylight.html';
mkdirSync('dist',{recursive:true});
const html=`<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:">
<title>APEX Riviera • Daylight comparison</title>
<style>
@font-face{font-family:Barlow;src:url(data:font/woff2;base64,${font});font-style:italic;font-weight:700}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;align-items:center;background:radial-gradient(ellipse at top left,#14273b,#070f18 67%);color:#f8feff;font:15px/1.4 system-ui,sans-serif;--mint:#32f7ce}
main{width:min(95vw,1440px,max(720px,calc((100vh - 187px)*1.77778)));margin:1rem auto}
header,footer,nav{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:.8rem}
header{padding:0 0 .95rem}h1,.label,button{font:italic 700 1.26rem/1 Barlow,sans-serif;letter-spacing:.04em;text-transform:uppercase}
h1{font-size:clamp(1.7rem,3.3vw,2.9rem);margin:0}h1 em{color:var(--mint)}
small,#data,.buttons,footer{font-size:.82rem;letter-spacing:.045em;color:#bccddb}
nav{margin-bottom:.8rem}.buttons{display:flex;gap:.25rem}
button{color:#c9d6df;background:#142638;cursor:pointer;padding:.62rem 1rem;border:0;border-bottom:2px solid #7892aa;font-size:1.07rem}
button:hover{background:#2e435a}button[aria-pressed=true]{background:var(--mint);color:#07212c;border-bottom-color:white}
button:focus-visible,#scene:focus-within{outline:2px solid #fed784;outline-offset:3px}
#scene{--cut:50%;position:relative;background:black;aspect-ratio:16/9;overflow:hidden;user-select:none;isolation:isolate}
img,#slide{position:absolute;width:100%;height:100%;inset:0;margin:0}
#left{clip-path:inset(0 calc(100% - var(--cut)) 0 0)}
#slide{opacity:0;cursor:ew-resize;touch-action:pan-y}
#edge{position:absolute;left:var(--cut);transform:translateX(-50%);width:2px;height:100%;background:white;box-shadow:0 0 3px #0008;pointer-events:none}
#edge::after{content:'‹   ›';position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);background:var(--mint);color:#061629;font:bold 22px/42px Arial;text-align:center;width:42px;border:2px solid white;border-radius:50%;box-shadow:0 1px 8px #0004;white-space:pre}
.label{position:absolute;left:2%;top:4%;background:#07131ce6;border-left:4px solid #ffae66;padding:.52rem .78rem;font-size:1.22rem}
.label.new{right:2%;left:auto;border-color:var(--mint)}
footer{padding-top:.9rem}#data{color:#f9fafb;font-variant-numeric:tabular-nums}
@media(max-width:700px){main{width:96vw}button{font-size:.94rem;padding:.48rem .58rem}small,footer,#data{font-size:.72rem}.label{font-size:.95rem;padding:.32rem .6rem}body{align-items:start}}
</style>
<main>
<header><h1>APEX <em>Riviera</em></h1><small>DAYLIGHT COMPARISON　 /　 ULTRA　 /　 1280 × 720</small></header>
<nav aria-label="Select comparison">
<div class="buttons" id="course">${Object.entries(venues).map(([id,name])=>'<button data-course="'+id+'">'+name+'</button>').join('')}</div>
<div class="buttons"><button data-view="cockpit">Cockpit</button><button data-view="chase">Chase</button></div>
</nav>
<div id="scene">
<img id="right" alt="1.1 daylight"><img id="left" alt="0.8 daylight">
<div id="oldTag" class="label">0.8</div><div id="newTag" class="label new">1.1</div><div id="edge"></div>
<input type="range" id="slide" min="0" max="100" value="50" aria-label="Percentage showing the 0.8 render">
</div>
<footer><span id="data"></span><span>Drag or use ← → to compare. Double-click to centre.</span></footer>
</main>
<template>${licence.replaceAll('&','&amp;').replaceAll('<','&lt;')}</template>
<script>
const shots=${JSON.stringify(pictures)},stations=${JSON.stringify(stations)},venues=${JSON.stringify(venues)};
const $=id=>document.getElementById(id),range=$('slide');
let course='summit',view='cockpit';
function split(){
  $('scene').style.setProperty('--cut',range.value+'%');
  $('oldTag').hidden=Number(range.value)<14;
  $('newTag').hidden=Number(range.value)>86;
}
function refresh(){
  const pair=shots[course+'-'+view];
  $('left').src=pair[0];
  $('right').src=pair[1];
  $('data').textContent=venues[course]+'   /   '+stations[course][view==='chase'?1:0]+' m from grid';
  for(const b of document.querySelectorAll('button')){
    b.setAttribute('aria-pressed',String(b.dataset.course===course||b.dataset.view===view));
  }
}
for(const b of document.querySelectorAll('button')){
  b.onclick=()=>{course=b.dataset.course||course;view=b.dataset.view||view;refresh()};
}
range.oninput=split;
range.ondblclick=()=>{range.value=50;split()};
addEventListener('keydown',e=>{
  if(e.target===range||!['ArrowLeft','ArrowRight'].includes(e.key))return;
  e.preventDefault();
  range.value=Number(range.value)+(e.key==='ArrowLeft'?-3:3);
  split();
});
refresh();split();
</script>
</html>`;
writeFileSync(join('dist',outfile),html);
execFileSync('zip',['-q','-j','media/Riviera-11-Daylight.zip',join('dist',outfile)]);
