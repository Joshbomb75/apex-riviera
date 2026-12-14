// The actual Direct input, HUD and WebGL slipway, with a simulated driver.
// Run after npm run build. Set DEEP=1 for the lower channel.
import {chromium} from 'playwright-core';
import {build} from 'esbuild';
import {mkdirSync,readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const width=Number(process.env.WIDTH)||1280;
const out=process.env.SHOTS||'dist/approach';
mkdirSync(out,{recursive:true});
const style=readFileSync('dist/index.html','utf8').match(/<style>[\s\S]*?<\/style>/)[0];
const {outputFiles}=await build({bundle:true,write:false,stdin:{resolveDir:process.cwd(),contents:`
  import {createDiveGraphics} from './src/dive/render.js';
  import {DiveRace,diveCue} from './src/dive/race.js';
  import {diveHud} from './src/dive/hud.js';
  import {split,gates} from './src/dive/course.js';
  import {applyProfile,profiles} from './src/profile.js';
  const settings={wet:true,scale:1,halo:0,motion:1,fov:63,blur:.65,tear:0,dirt:false,chassis:0,livery:0};
  applyProfile(settings,profiles[8]);
  const g=createDiveGraphics(document.querySelector('canvas'),settings);
  const hud=diveHud();
  window.capture=async deep=>{
    await g.prepare();
    const race=new DiveRace({assist:false,approach:'assist',solo:true,wet:true});
    const p=race.player,queue=[],full={throttle:1};
    let input=full;
    for(let i=0;i<7000&&p.s<1408&&!p.resets;i++){
      if(p.gates===gates.length)input=full;
      else if(i%18===0){
        const {steer,pitch,brake,coast}=p.air?diveCue(p):{};
        const fork=deep&&p.s>split-26&&p.s<split;
        input={steer,pitch:fork?-1:pitch,throttle:+(!coast&&!brake),brake:+!!brake};
      }
      queue.push(input);
      race.tick(1/120,queue.length>18?queue.shift():full);
    }
    g.draw(1/60,race,0);g.draw(1/60,race,0);
    hud.drive(race,0,false,true,k=>k,g.camera);
    return [p.resets,p.route,p.gates,document.querySelector('#diveCue').textContent,g.renderer.getContext().getError()];
  };
  window.closeView=()=>g.dispose();
`}});
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try{
  const deep=!!Number(process.env.DEEP);
  const page=await browser.newPage({viewport:{width,height:Math.round(width*9/16)}});
  page.setDefaultTimeout(210000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-700))});
  await page.setContent(style+'<canvas id="world"></canvas><div id="film" hidden></div>');
  await page.addScriptTag({content:outputFiles[0].text});
  const [resets,route,count,caption,error]=await page.evaluate(d=>window.capture(d),deep);
  console.log({resets,route,count,caption,error});
  assert.deepEqual(errors,[]);
  assert.equal(resets,0);
  assert.equal(route,deep?2:1);
  assert.equal(count,3);
  assert.match(caption,/Slipway assist.*Rising to ramp/);
  assert.equal(error,0);
  await page.screenshot({type:'jpeg',quality:95,path:out+'/slipway-'+route+'.jpg'});
  await page.evaluate(()=>window.closeView());
}finally{await browser.close()}
