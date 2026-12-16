// Deterministic, full-physics rendering checks without waiting for every frame
// of a three-lap GP to be rasterized by a software WebGL implementation.
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { writeFileSync, mkdtempSync } from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const shots=process.env.SHOTS||mkdtempSync(join(tmpdir(),'riviera-'));
console.log('Render captures',shots);
const packageData=await build({
  stdin:{contents:`
    import {createGraphics} from './src/graphics.js';
    import {Session} from './src/session.js';
    import {Benchmark} from './src/benchmark.js';
    import {Recorder} from './src/film.js';
    import {finishFrame} from './src/finishCamera.js';
    const settings={wet:true,quality:2,scale:1,profile5060:true,view:0,halo:0,motion:1,fov:63,blur:.65,taa:true,tear:0,dirt:true};
    const g=createGraphics(document.querySelector('canvas'),settings);
    let s=new Session(g.track,false,true),rec=new Recorder(s.race),pilot=new Benchmark();
    s.countdown=0;
    window.take=({time,view,kind,offset=0,wet=true,quality=2,profile=quality===2,seat=0,reach=0,helmet=false,tear=0})=>{
      if(wet!==settings.wet){
        s=new Session(g.track,false,wet);
        s.countdown=0;
        rec=new Recorder(s.race);
        pilot=new Benchmark();
      }
      if(wet!==settings.wet||quality!==settings.quality||profile!==settings.profile5060){
        Object.assign(settings,{wet,quality,profile5060:profile});
        g.updateSettings();
      }
      Object.assign(settings,{view,seat,reach,helmet,tear});
      const film=kind?{kind,time:offset,view}:null;
      while(s.race.time<time-.000001&&s.finishTime===null){
        s.tick(pilot.control(s),{beep(){}});
        rec.record(s.race,s.finishTime!==null);
      }
      const race=kind==='finish'?finishFrame(g.track,rec,film):s.race;
      g.draw(1/60,race.time,race,s.lap,false,false,film);
      return [race.cars[0].s,s.finishTime,g.renderer.getContext().getError(),document.querySelector('canvas').toDataURL('image/jpeg',.96),s.finish];
    };
  `,resolveDir:process.cwd()},write:false,bundle:true,format:'iife'
});
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--no-sandbox']});
try {
  const width=Number(process.env.WIDTH)||960;
  const page=await browser.newPage({viewport:{width,height:Math.round(width*9/16)}});
  const errors=[];
  page.on('console',m=>{if(m.type()==='error'){console.log(m.text());errors.push(m.text())}});
  page.on('pageerror',e=>{console.log(e);errors.push(e.message)});
  await page.setContent('<canvas></canvas>');
  await page.addScriptTag({content:packageData.outputFiles[0].text});
  async function take(name,params){
    const [s,finish,error,url,line]=await page.evaluate(params=>window.take(params),params);
    assert.equal(error,0);
    assert.ok(Number.isFinite(s));
    if(params.kind==='finish'){
      assert.ok(finish>0);
      if(name==='stripe')assert.ok(Math.abs(s-line)<1);
      if(name==='finish')assert.ok(s>line+4);
    }
    if(name){
      const jpeg=Buffer.from(url.split(',')[1],'base64');
      assert.ok(jpeg.length>12000);
      writeFileSync(join(shots,'apex04-'+name+'.jpg'),jpeg);
      console.log(name,s,finish);
    }
    assert.deepEqual(errors,[]);
  }
  if(!process.env.DRY_ONLY){
    await take('aerial',{time:0,view:-1,kind:'intro',offset:.88});
    await take(null,{time:0,view:0});
    await take('grid',{time:0,view:0});
    await take(null,{time:4.8-1/60,view:0});
    await take('cockpit',{time:4.8,view:0});
    for(let i=1;i<=4;i++)await take(i===4?'temporal':null,{time:4.8+i/60,view:0});
    await take(null,{time:5-1/60,view:1});
    await take('pursuit',{time:5,view:1});
    await take('rear',{time:5.35,view:-1,kind:'replay',offset:5.1});
    await take('corner',{time:8.75,view:1});
    await take('midtown',{time:12,view:0});
    await take('rivals',{time:12.8,view:-1,kind:'replay',offset:7.4});
    await take('trackside',{time:14,view:4,kind:'replay',offset:14});
    await take('braking',{time:21.5,view:0,profile:false});
    await take('tall',{time:22,view:0,seat:3,reach:6});
    await take('lowseat',{time:22,view:0,seat:-3,reach:-4});
    await take(null,{time:95,view:0,helmet:true});
    await take('drying',{time:95.016,view:0,helmet:true});
    await take('visor',{time:95.033,view:0,helmet:true,tear:1});
    await take('stripe',{time:250,view:-1,kind:'finish',offset:4.2});
    await take('finish',{time:250,view:-1,kind:'finish',offset:5.38});
  }
  for(let i=0;i<3;i++)
    await take(i===2?'sunny':null,{time:4.6+i/60,view:0,wet:false,quality:3});
  await take('sunbend',{time:8.8,view:0,wet:false,quality:3});
  await take('coast',{time:11,view:3,wet:false,quality:3});
  await page.setViewportSize({width:848,height:540});
  await take('day',{time:13,view:3,wet:false,quality:1});
  await take('low',{time:5,view:0,quality:0});
  await take('ultra',{time:5.1,view:2,quality:3});
  console.log('WebGL render checks passed');
}finally{ await browser.close() }
