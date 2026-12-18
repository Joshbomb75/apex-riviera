// Render one assisted lap in a real WebGL2 context. DEEP=1 requests the
// current, NIGHT=1 the aurora and SOLO=1 a solo run. WIDTH/PROFILE/MATCH
// and SHOTS match the flight and orbit tools.
import {launch,split,merge,gates,landing,hairpin} from '../src/dive/course.js';
import {chromium} from 'playwright-core';
import {build} from 'esbuild';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const width=Number(process.env.WIDTH)||960;
const profile=Number(process.env.PROFILE||2);
const night=!!Number(process.env.NIGHT),deep=!!Number(process.env.DEEP),solo=!!Number(process.env.SOLO);
const out=process.env.SHOTS||'dist/dive-views';
mkdirSync(out,{recursive:true});
const {outputFiles}=await build({bundle:true,write:false,stdin:{resolveDir:process.cwd(),contents:`
  import {createDiveGraphics} from './src/dive/render.js';
  import {DiveRace} from './src/dive/race.js';
  import {applyProfile,profiles} from './src/profile.js';

  const settings={wet:!!window.night,scale:1,halo:0,motion:1,fov:63,blur:.65,tear:0,dirt:false,chassis:0,livery:0};
  applyProfile(settings,profiles[window.profile]);
  const canvas=document.querySelector('canvas');
  const g=createDiveGraphics(canvas,settings);
  window.ready=g.prepare();
  const gl=g.renderer.getContext(),race=new DiveRace({assist:true,wet:settings.wet,solo:window.solo});
  const kits=[];
  window.take=({s,view})=>{
    let steps=0;
    while((race.countdown>0||race.player.s<s)&&steps++<13000){
      race.tick(1/120,{throttle:1,pitch:race.player.air&&!race.player.gates?(window.deep?-1:1):0});
    }
    if(steps>=13000)throw Error('Unable to reach '+s);
    if(view===0)g.draw(1/60,race,view);
    g.draw(1/60,race,view);
    if(!kits.length)g.scene.traverse(o=>{if(o.name==='Borealis dive kit')kits.push(o)});
    const p=race.player;
    const aligned=kits.every((kit,i)=>kit.visible===!!(race.cars[i].jets||race.cars[i].canopy||race.cars[i].covers));
    const {calls,triangles}=g.renderer.info.render;
    return {air:p.air,canopy:p.canopy,jets:p.jets,covers:p.covers,fins:p.fins,calls,triangles,kitCount:kits.length,aligned,
      route:p.route,depth:p.depth,finite:g.camera.matrixWorld.elements.every(Number.isFinite),
      error:gl.getError(),image:canvas.toDataURL('image/jpeg',.96).split(',')[1]};
  };
  window.closeView=()=>g.dispose();
`}});
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try{
  const page=await browser.newPage({viewport:{width,height:Math.round(width*9/16)}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-2200))});
  await page.setContent('<canvas></canvas>');
  await page.evaluate(options=>Object.assign(window,options),{profile,night,deep,solo});
  await page.addScriptTag({content:outputFiles[0].text});
  await page.evaluate(()=>window.ready);
  assert.deepEqual(errors,[]);
  // Keep distances relative to the same gate, slipway or paved bend.
  const fork=gates[1].s;
  for(const [name,s,view] of [
    ['grid',0,0],['base',106,1],['seal',184,3],['cover',268,1],['extend',331,1],['ramp',373,0],
    ['splash',413,1],['entry',462,1],['choice',554,0],['gate',split-49,1],['fork',split+51,1],['descent',split+122,0],
    ['slot',fork-91,1],['cockpit',fork-55,0],['side',fork+31,3],['climb',merge-107,2],['merge',merge-48,1],
    ['approach',landing-92,0],['return',landing-12,1],['surface',landing+33,0],['spray',landing+66,1],
    ['braking',hairpin-59,0],['hairpin',hairpin+125,1],['coast',hairpin+775,1],['straight',hairpin+1725,0],['corner',hairpin+2206,1]
  ]){
    if(process.env.MATCH&&!new RegExp(process.env.MATCH).test(name))continue;
    const {image,...stats}=await page.evaluate(o=>window.take(o),{s,view});
    assert.deepEqual(errors,[]);
    assert.equal(stats.error,0);
    assert.ok(stats.finite&&stats.calls&&stats.triangles&&image.length>3000);
    assert.equal(stats.kitCount,solo?1:5);
    assert.ok(stats.aligned);
    if(name==='seal')assert.ok(stats.canopy>0&&stats.canopy<1&&!stats.air);
    if(name==='cover')assert.ok(stats.covers>0&&stats.covers<1&&!stats.air);
    if(name==='extend')assert.ok(stats.jets>0&&stats.jets<1&&!stats.air);
    if(s>launch&&s<landing)assert.ok(stats.air&&stats.fins===1&&stats.jets===1&&stats.canopy===1);
    if(s>landing)assert.ok(!stats.air, name+' must be on the exit road');
    if(name==='cockpit'){
      assert.equal(stats.route,deep?2:1);
      assert.ok(Math.abs(stats.depth-(deep?50:18))<2);
    }
    writeFileSync(out+'/'+name+'.jpg',Buffer.from(image,'base64'));
    console.log(name,stats.calls,'calls',stats.triangles,'triangles');
  }
  await page.evaluate(()=>window.closeView());
  await page.close();
}finally{await browser.close()}
