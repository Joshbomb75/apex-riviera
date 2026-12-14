// Run from the APEX Riviera project checkout:
// node scripts/gallery22.mjs path/to/manifest.json path/to/comparison.html
// The manifest is an array of {name, location, caption, before, after}.
// An optional afterVersion per shot replaces the default "2.6".
// Relative JPEG paths are resolved from the manifest's directory.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const [input,output]=process.argv.slice(2);
if(!input||!output)throw new Error('Usage: node gallery22.mjs manifest.json comparison.html');
const manifest=JSON.parse(readFileSync(input,'utf8'));
if(!Array.isArray(manifest)||!manifest.length)throw new Error('Expected at least one comparison');
const dir=dirname(resolve(input));
const assets=manifest.map((entry,i)=>{
  const record={afterVersion:String(entry?.afterVersion??'2.6').trim()};
  if(!/^\d+(?:\.\d+){1,2}$/.test(record.afterVersion))throw new Error('Invalid afterVersion in view '+(i+1));
  for(const key of ['name','location','caption','before','after']){
    const value=entry?.[key];
    if(typeof value!=='string'||!value.trim())throw new Error('Missing '+key+' in view '+(i+1));
    if(key==='before'||key==='after'){
      const image=readFileSync(resolve(dir,value));
      if(image[0]!==255||image[1]!==216)throw new Error('Expected a JPEG at '+value);
      record[key]='data:image/jpeg;base64,'+image.toString('base64');
    }else record[key]=value.trim();
  }
  return record;
});

// Retain the game's typography offline and ship the type licenses with it.
const root=[process.cwd(),resolve(process.cwd(),'apex-riviera'),dirname(fileURLToPath(import.meta.url)),fileURLToPath(new URL('..',import.meta.url))]
  .find(p=>existsSync(resolve(p,'node_modules/@fontsource/barlow')));
if(!root)throw new Error('Run from the game checkout after npm ci so the Barlow fonts are available.');
const require=createRequire(resolve(root,'package.json'));
const fontDir=family=>dirname(require.resolve('@fontsource/'+family+'/package.json'));
function face(family,weight,style='normal'){
  const file=family+'-latin-'+weight+'-'+style+'.woff2';
  const data=readFileSync(resolve(fontDir(family),'files',file)).toString('base64');
  return '@font-face{font-family:'+family+';font-style:'+style+';font-weight:'+weight+';font-display:swap;src:url(data:font/woff2;base64,'+data+') format("woff2")}';
}
const faces=[face('barlow',500),face('barlow',700),face('barlow',900,'italic'),face('barlow-condensed',700,'italic')].join('\n');
const licenses=['barlow','barlow-condensed'].map(f=>readFileSync(resolve(fontDir(f),'LICENSE'),'utf8')).join('\n');
const json=data=>JSON.stringify(data).replace(/</g,'\\u003c');

function gallery(){
  const byId=id=>document.getElementById(id);
  const shots=JSON.parse(byId('data').textContent);
  byId('data').remove();
  const strip=byId('strip'),stage=byId('stage'),range=byId('split'),zoom=byId('enlarge');
  const number=n=>String(n).padStart(2,'0');
  let current=-1,ticket=0;
  const pictures=shots.map((shot,i)=>{
    const button=document.createElement('button');
    button.className='scene';
    button.type='button';
    button.setAttribute('aria-label',shot.name+', '+shot.location);
    const thumbnail=new Image();
    thumbnail.alt='';
    thumbnail.decoding='async';
    thumbnail.src=shot.after;
    const label=document.createElement('span');
    const index=document.createElement('b');
    index.textContent=number(i+1);
    const name=document.createElement('strong');
    name.textContent=shot.name;
    label.append(index,name);
    button.append(thumbnail,label);
    button.addEventListener('click',()=>select(i));
    strip.append(button);
    return button;
  });
  function reveal(i){
    // Scroll only the filmstrip. Keep the page and keyboard focus stable.
    const tile=pictures[i],outer=strip.getBoundingClientRect(),box=tile.getBoundingClientRect();
    if(box.left<outer.left)strip.scrollLeft+=box.left-outer.left;
    if(box.right>outer.right)strip.scrollLeft+=box.right-outer.right;
    if(box.top<outer.top)strip.scrollTop+=box.top-outer.top;
    if(box.bottom>outer.bottom)strip.scrollTop+=box.bottom-outer.bottom;
  }
  function select(position){
    const i=(position+shots.length)%shots.length;
    if(current===i)return;
    current=i;
    const shot=shots[i],token=++ticket;
    for(let n=0;n<pictures.length;n++)pictures[n].setAttribute('aria-pressed',String(i===n));
    reveal(i);
    const pair=['before','after'].map(key=>{
      const image=new Image();
      image.className=key;
      image.alt=shot.name+' • '+shot.location+' • '+(key==='before'?'2.1 Ultra':shot.afterVersion+' Ultra+');
      image.src=shot[key];
      image.draggable=false;
      return image;
    });
    stage.setAttribute('aria-busy','true');
    // Swap the pair in a single paint, even on a slow mobile decoder.
    Promise.all(pair.map(image=>image.decode())).then(()=>{
      if(token!==ticket)return;
      byId('photos').replaceChildren(...pair);
      byId('afterVersion').textContent=shot.afterVersion;
      byId('right').title='Show '+shot.afterVersion+' Ultra+ or return to the split';
      byId('right').setAttribute('aria-label','Toggle full '+shot.afterVersion+' Ultra Plus');
      byId('name').textContent=shot.name;
      byId('location').textContent=shot.location;
      byId('caption').textContent=shot.caption;
      byId('index').textContent=number(i+1);
      stage.setAttribute('aria-busy','false');
      byId('status').textContent=shot.name+', '+shot.location+'. View '+(i+1)+' of '+shots.length+'. Comparing 2.1 Ultra with '+shot.afterVersion+' Ultra Plus.';
    }).catch(()=>{
      if(token===ticket){
        stage.setAttribute('aria-busy','false');
        byId('caption').textContent='This pair could not be decoded. Choose another view.';
      }
    });
  }
  function split(percent){
    range.value=String(Math.max(0,Math.min(100,percent)));
    stage.style.setProperty('--split',range.value+'%');
    stage.classList.toggle('edge',range.value==='0'||range.value==='100');
    byId('left').setAttribute('aria-pressed',String(range.value==='100'));
    byId('right').setAttribute('aria-pressed',String(range.value==='0'));
    range.setAttribute('aria-valuetext',range.value+'% Ultra, '+(100-range.value)+'% Ultra Plus');
  }
  range.addEventListener('input',()=>split(range.valueAsNumber));
  byId('left').addEventListener('click',()=>split(range.value==='100'?50:100));
  byId('right').addEventListener('click',()=>split(range.value==='0'?50:0));
  byId('prev').addEventListener('click',()=>select(current-1));
  byId('next').addEventListener('click',()=>select(current+1));
  function expand(on){
    document.body.classList.toggle('expanded',on);
    zoom.setAttribute('aria-pressed',String(on));
    zoom.setAttribute('aria-label',on?'Close enlarged view':'Enlarge view');
    zoom.title=on?'Close enlarged view (Esc)':'Enlarge view (F)';
    if(!on)reveal(current);
  }
  zoom.addEventListener('click',()=>expand(!document.body.classList.contains('expanded')));
  document.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey)return;
    const step=e.shiftKey?10:2;
    switch(e.key){
      case 'ArrowLeft':split(range.valueAsNumber-step);break;
      case 'ArrowRight':split(range.valueAsNumber+step);break;
      case 'ArrowUp':case 'PageUp':select(current-1);break;
      case 'ArrowDown':case 'PageDown':select(current+1);break;
      case 'Home':split(0);break;
      case 'End':split(100);break;
      case '0':split(50);break;
      case 'f':case 'F':
        if(!e.repeat){
          expand(!document.body.classList.contains('expanded'));
          range.focus({preventScroll:true});
        }
        break;
      case 'Escape':expand(false);break;
      default:return;
    }
    e.preventDefault();
  });
  split(50);
  select(0);
}

const html=`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#07131c">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:; img-src data:">
<title>APEX Riviera • Graphics comparison</title>
<style>
${faces}
:root{--teal:#32f7ce;--muted:#abbfca;--rule:#263642;--ink:#07131c;--gutter:clamp(14px,2.8vw,56px);--gap:clamp(18px,2.1vw,36px);color:#f6fafc;background:#050d14;font:500 16px/1.45 barlow,Arial,sans-serif}
*{box-sizing:border-box}
body{min-height:100vh;margin:0;background:radial-gradient(ellipse at 20% 15%,#112634 0,transparent 67%),linear-gradient(160deg,#0a151e,#050c13 85%);padding-inline:var(--gutter)}
button,input{margin:0;font:inherit;color:inherit;cursor:pointer;touch-action:manipulation}
button{display:inline-flex;align-items:center;justify-content:center;border:0;background:none;padding:0}
button:focus-visible{outline:2px solid white;outline-offset:-3px}
button:hover{color:var(--teal)}
svg{display:block}
.icon{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.wrap{margin:auto;max-width:min(1800px,max(1010px,calc(220svh - 444px)));padding-bottom:14px}
header,.brand,.tools,.pager,.legend,.version,.details,.hints{display:flex;align-items:center}
header{justify-content:space-between;min-height:clamp(58px,8vh,98px);border-bottom:1px solid var(--rule);margin-bottom:min(var(--gap),2.7vh)}
.brand{gap:14px}
.brand svg{width:clamp(100px,9.7vw,158px)}
.brand span{color:var(--teal);font:italic 900 clamp(14px,1.4vw,22px)/1 barlow,sans-serif;letter-spacing:.19em}
h1,.legend,.hints,#location,.version,.scene b{font:700 12px/1.2 barlow,sans-serif;text-transform:uppercase;letter-spacing:.13em}
h1{margin:0;color:var(--muted)}
.tools{gap:22px}
#enlarge{width:44px;height:44px;color:#e4f0f4}
#enlarge:hover{color:var(--teal);background:#fff1}
#enlarge .shrink,.expanded #enlarge .grow{display:none}
.expanded #enlarge .shrink{display:block}
main{display:grid;grid-template-columns:minmax(0,1fr) clamp(228px,21.5vw,336px);gap:var(--gap)}
article{min-width:0}
#stage{--split:50%;position:relative;isolation:isolate;width:100%;aspect-ratio:16/9;overflow:hidden;background:black;box-shadow:0 15px 44px #0004;user-select:none;-webkit-user-select:none}
#photos img,#split{position:absolute;inset:0;width:100%;height:100%;display:block}
#photos img{pointer-events:none}
.after{clip-path:inset(0 0 0 var(--split))}
#split{-webkit-appearance:none;appearance:none;background:transparent;opacity:0;cursor:ew-resize;touch-action:pan-y}
#split::-webkit-slider-thumb{appearance:none;-webkit-appearance:none;width:1px;height:100%;background:transparent}
#split::-moz-range-thumb{width:1px;border:0}
#stage:has(#split:focus-visible){outline:2px solid var(--teal);outline-offset:3px}
.line{pointer-events:none;position:absolute;inset:0 auto 0 var(--split);transform:translateX(-50%);width:2px;background:white;box-shadow:0 0 6px #0008}
.edge .line{visibility:hidden}
.handle{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:44px;aspect-ratio:1;display:grid;place-items:center;background:var(--teal);color:#04221f;border-radius:50%;box-shadow:0 2px 16px #0006}
.handle .icon{width:27px;height:27px;stroke-width:2}
#split:active+.line .handle,#split:focus-visible+.line .handle{background:white}
.version{position:absolute;top:clamp(10px,1.4vw,23px);height:34px;letter-spacing:.08em;padding:0 17px;gap:9px;color:white;background:#07131cec}
.version span{opacity:.65;font-weight:500}
#left{left:0;clip-path:polygon(0 0,100% 0,calc(100% - 8px) 100%,0 100%);padding-right:24px}
#right{right:0;clip-path:polygon(8px 0,100% 0,100% 100%,0 100%);padding-left:24px;background:var(--teal);color:var(--ink)}
.version:hover,#right:hover{background:white;color:var(--ink)}
.edge .version[aria-pressed=false]:not(:hover,:focus-visible){color:#d4e0e7!important;background:#07131cb0!important}
.details{justify-content:space-between;gap:16px;margin-top:clamp(15px,2.4vh,32px)}
#location{color:var(--teal);margin-bottom:5px}
h2{font:italic 900 clamp(30px,3.3vw,54px)/1 barlow,Arial,sans-serif;letter-spacing:-.03em;margin:0;text-transform:uppercase;overflow-wrap:anywhere}
#caption{color:#c6d5df;font-size:clamp(15px,1.24vw,19px);margin:10px 0 0;max-width:78ch;text-wrap:pretty}
.pager{gap:11px;flex-shrink:0}
.pager button{width:44px;height:44px;background:#142532;transform:skewX(-10deg)}
.pager button:hover{color:var(--ink);background:var(--teal)}
.pager svg{transform:skewX(10deg)}
.pager button:last-child{margin-right:4px}
nav{position:relative;min-width:0}
.navInner{position:absolute;inset:0;display:flex;flex-direction:column}
.legend{justify-content:space-between;color:var(--muted);padding-bottom:14px;letter-spacing:.15em}
.legend span{font-variant-numeric:tabular-nums}
.legend b{color:var(--teal)}
#strip{min-height:0;display:flex;flex-direction:column;gap:9px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#38515c transparent}
.scene{position:relative;isolation:isolate;display:block;text-align:left;flex:1 0 74px;max-height:132px;background:#122533;overflow:hidden}
.scene img{position:absolute;z-index:-2;inset:0 0 0 auto;width:86%;height:100%;object-fit:cover;opacity:.83}
.scene:before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,#0f202c 14%,#0f202cc7 48%,#0c1b2624)}
.scene span{display:block;padding:10px 13px 11px 17px}
.scene b{color:#b9cad4;font-size:11px;display:block;letter-spacing:.17em;margin-bottom:4px}
.scene strong{display:block;text-transform:uppercase;font:italic 700 clamp(20px,1.58vw,28px)/1 barlow-condensed,Arial,sans-serif;text-shadow:0 1px 9px #06121b}
.scene[aria-pressed=true]:after{content:"";position:absolute;inset:0 auto 0 0;width:4px;background:var(--teal)}
.scene[aria-pressed=true]:before{background:linear-gradient(90deg,#093737 12%,#0e343acc 48%,#0d272926)}
.scene[aria-pressed=true] b,.scene[aria-pressed=true] strong{color:var(--teal)}
.hints{margin-top:auto;padding-top:18px;font-size:10px;color:var(--muted);letter-spacing:.09em;gap:12px;justify-content:space-between}
.hints span{display:flex;gap:4px;align-items:center}
kbd{font:700 14px/1 barlow,sans-serif;text-align:center;letter-spacing:0;display:inline-block;color:white;padding:1px 3px 4px;border:1px solid #415463;border-radius:3px}
.mobile,.sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}
@media(max-width:940px){
  .wrap{max-width:820px}
  main{display:block}
  nav{margin-top:24px}
  .navInner{position:static}
  .legend{padding-bottom:10px}
  #strip{flex-direction:row;scrollbar-width:none;scroll-snap-type:x proximity}
  .scene{flex:0 0 clamp(158px,32vw,225px);min-height:85px;scroll-snap-align:start}
  .hints{justify-content:flex-start;gap:24px}
  .scene span{padding-left:12px}
}
@media(max-width:590px){
  header{min-height:58px;margin-bottom:14px}
  .brand{gap:8px}
  .brand svg{width:85px}
  .brand span{font-size:12px}
  h1{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .version{font-size:10px;padding:0 10px;height:30px;gap:5px}
  #left{padding-right:17px}
  #right{padding-left:17px}
  .handle{width:34px}
  .handle .icon{width:22px}
  #location{font-size:10px}
  h2{font-size:clamp(24px,6.7vw,34px)}
  .pager{gap:6px}
  .pager button{width:38px;height:42px}
  .details{gap:10px}
  .scene strong{font-size:19px}
  .legend{font-size:11px}
}
@media(pointer:coarse),(max-width:590px){
  .hints{display:none}
  .mobile{display:block;position:static;margin:0;padding-top:14px;clip-path:none;white-space:normal;width:auto;height:auto;color:var(--muted);font-size:13px}
}
body.expanded{padding:0;background:#02070b}
.expanded .wrap{max-width:none;padding:0}
.expanded header{position:absolute;top:0;right:0;margin:0;min-height:0;border:none;z-index:4}
.expanded #enlarge{background:#07131ce8}
.expanded h1,.expanded .brand,.expanded nav,.expanded #caption,.expanded .details>div:first-child{display:none}
.expanded #stage{width:min(100vw,177.77778dvh)}
.expanded #right{right:44px}
.expanded main{display:grid;min-height:100dvh;align-items:center;justify-content:center;grid-template-columns:auto}
.expanded .details{position:fixed;z-index:2;bottom:12px;left:50%;transform:translateX(-50%);margin:0}
.expanded .pager button{background:#07131cdb}
.expanded .pager button:hover{background:var(--teal)}
.expanded #stage:has(#split:focus-visible){outline-offset:-2px}
</style>
</head>
<body>
<div class="wrap">
<header>
  <div class="brand">
    <svg viewBox="0 0 406 78" aria-label="Apex" role="img">
      <path fill="currentColor" d="M0 77L65 1H97L106 77H79L74 24L31 77Z M44 77L69 47L72 77Z"/>
      <g transform="translate(132 1) skewX(-17)" fill="currentColor">
        <path fill-rule="evenodd" d="M0 0H72Q94 0 94 19V33Q94 54 72 54H27V76H0ZM27 18V36H62Q67 36 67 31V23Q67 18 62 18Z"/>
        <path d="M101 0H184V18H128V29H177V45H128V58H184V76H101Z M188 0H222L278 76H244Z"/>
        <path fill="#32f7ce" d="M189 76L246 0H277L220 76Z"/>
      </g>
    </svg><span>RIVIERA</span>
  </div>
  <div class="tools"><h1>Graphics comparison</h1>
    <button id="enlarge" aria-label="Enlarge view" aria-pressed="false" title="Enlarge view (F)">
      <svg class="icon grow" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9V3H9 M15 3H21V9 M21 15V21H15 M9 21H3V15"/></svg>
      <svg class="icon shrink" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9H9V3 M15 3V9H21 M21 15H15V21 M9 21V15H3"/></svg>
    </button>
  </div>
</header>
<main>
  <article>
    <div id="stage">
      <div id="photos"></div>
      <input id="split" type="range" min="0" max="100" step="1" value="50" aria-label="Share of image showing 2.1 Ultra" aria-describedby="instructions">
      <div class="line" aria-hidden="true"><span class="handle"><svg class="icon" viewBox="0 0 24 24"><path d="M8 8L4 12 8 16 M16 8L20 12 16 16"/></svg></span></div>
      <button class="version" id="left" title="Show 2.1 Ultra or return to the split" aria-label="Toggle full 2.1 Ultra">2.1<span>/</span> Ultra</button>
      <button class="version" id="right" aria-label="Toggle full Ultra Plus"><b id="afterVersion"></b><span>/</span> Ultra+</button>
    </div>
    <div class="details">
      <div><div id="location"></div><h2 id="name"></h2></div>
      <div class="pager">
        <button id="prev" aria-label="Previous view" title="Previous view (↑)"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5L8 12 15 19"/></svg></button>
        <button id="next" aria-label="Next view" title="Next view (↓)"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5L16 12 9 19"/></svg></button>
      </div>
    </div>
    <p id="caption"></p>
  </article>
  <nav aria-label="Choose a view"><div class="navInner">
    <div class="legend">In-game views<span><b id="index">01</b> / ${String(assets.length).padStart(2,'0')}</span></div>
    <div id="strip"></div>
    <div class="hints" id="instructions"><span><kbd>←</kbd><kbd>→</kbd> Compare</span><span><kbd>↑</kbd><kbd>↓</kbd> Views</span></div>
    <div class="mobile">Slide across the image to compare. Tap a version to see it in full.</div>
  </div></nav>
</main>
<p id="status" class="sr" role="status"></p>
<noscript>Enable JavaScript to compare the two game versions.</noscript>
</div>
<script type="application/json" id="data">${json(assets)}</script>
<script type="application/json" id="font-licenses">${json(licenses)}</script>
<script>(${gallery.toString()})();</script>
</body></html>`;
writeFileSync(output,html);
