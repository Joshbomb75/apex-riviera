// Deterministic, full-physics rendering checks without waiting for every frame
// of a three-lap GP to be rasterized by a software WebGL implementation.
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const packageData=await build({
  stdin:{contents:`
    import {createGraphics} from './src/graphics.js';
    import {Session} from './src/session.js';
    import {Benchmark} from './src/benchmark.js';
    import {Recorder,finishLength} from './src/film.js';
    const settings={wet:true,quality:2,view:0,halo:0,motion:1,fov:63,blur:.65};
    const g=createGraphics(document.querySelector('canvas'),settings);
    const s=new Session(g.track,false,true),rec=new Recorder(s.race),pilot=new Benchmark();
    s.countdown=0;
    window.take=({time,view,kind,offset=0,wet=true,quality=2})=>{
      if(wet!==settings.wet||quality!==settings.quality){
        Object.assign(settings,{wet,quality});
        g.updateSettings();
      }
      settings.view=view;
      const film=kind?{kind,time:offset,view}:null;
      while(s.race.time<time-.000001&&s.finishTime===null){
        s.tick(pilot.control(s),{beep(){}});
        rec.record(s.race,s.finishTime!==null);
      }
      const race=kind==='finish'?rec.at(rec.end-(finishLength-offset)*.54):s.race;
      g.draw(1/60,race.time,race,s.lap,false,false,film);
      return [race.cars[0].s,s.finishTime,g.renderer.getContext().getError(),document.querySelector('canvas').toDataURL('image/jpeg',.96)];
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
    const [s,finish,error,url]=await page.evaluate(params=>window.take(params),params);
    assert.equal(error,0);
    assert.ok(Number.isFinite(s));
    if(params.kind==='finish')assert.ok(finish>0);
    if(name){
      const jpeg=Buffer.from(url.split(',')[1],'base64');
      assert.ok(jpeg.length>12000);
      writeFileSync('/tmp/riviera-'+name+'.jpg',jpeg);
      console.log(name,s,finish);
    }
    assert.deepEqual(errors,[]);
  }
  await take('aerial',{time:0,view:-1,kind:'intro',offset:.88});
  await take('grid',{time:0,view:0});
  await take(null,{time:4.8-1/60,view:0});
  await take('cockpit',{time:4.8,view:0});
  await take(null,{time:5-1/60,view:1});
  await take('pursuit',{time:5,view:1});
  await take('rear',{time:5.35,view:-1,kind:'replay',offset:5.1});
  await take('corner',{time:8.75,view:1});
  await take('midtown',{time:12,view:0});
  await take('trackside',{time:14,view:4,kind:'replay',offset:14});
  await take('finish',{time:250,view:-1,kind:'finish',offset:5.38});
  await page.setViewportSize({width:848,height:540});
  await take('day',{time:250,view:3,wet:false,quality:1});
  await take('low',{time:250,view:0,quality:0});
  await take('ultra',{time:250,view:2,quality:3});
  console.log('WebGL render checks passed');
}finally{ await browser.close() }
