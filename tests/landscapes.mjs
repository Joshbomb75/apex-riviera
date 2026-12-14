// Real WebGL views along the three circuits. Render the same grid at
// specified route distances so that screenshots can be compared by version.
import {build} from 'esbuild';
import {chromium} from 'playwright-core';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const out=process.env.SHOTS||'dist/views';
mkdirSync(out,{recursive:true});
const {outputFiles}=await build({stdin:{resolveDir:process.cwd(),contents:`
  import {createGraphics} from './src/graphics.js';
  import {WeekendSession} from './src/weekend.js';
  import {Session} from './src/session.js';
  import {applyProfile,profiles} from './src/profile.js';
  const canvas=document.querySelector('canvas');
  const settings={venue:window.venue,wet:false,scale:1,view:0,halo:0,motion:1,fov:63,blur:.65,tear:0,dirt:true,chassis:0,livery:0};
  applyProfile(settings,profiles[4]);
  const g=createGraphics(canvas,settings);
  const session=new Session(g.track,false,false);
  const gl=g.renderer.getContext();
  window.take=({s,view,wet=false,golden=false,hour=0,level=4,clock=4.5,showGrid=true,front=-1})=>{
    if(settings.golden!==golden || settings.wet!==wet || settings.preset!==level){
      settings.wet=wet;settings.golden=golden;
      applyProfile(settings,profiles[level]);
      g.updateSettings();
    }
    const live=front>=0?new WeekendSession(g.track,false,'race',undefined,9,{dynamic:true}):null;
    const race=live?.race??(wet?new Session(g.track,false,true).race:session.race);
    if(golden)race.time=hour;
    if(live){
      race.time=live.weather.duration*front;
      race.surface.step([],race.time);
    }
    const flyover=view===-1;
    settings.view=flyover?0:view;
    for(const c of race.cars){
      c.s=s+c.id*11;
      c.speed=flyover?0:61.5;
      c.gear=flyover?1:4;
      c.rpm=.85;
      if(!showGrid&&c.id)c.s+=g.track.length*.45;
    }
    // The mirrors and temporal buffers update at the end of a frame.
    if(view===0)g.draw(1/60,clock-1/60,race,1,false,false);
    g.draw(1/60,clock,race,1,false,false,flyover?{kind:'intro',time:.84,view:-1}:null);
    const {calls,triangles}=g.renderer.info.render;
    const train=g.scene.getObjectByName('Col du Vent express');
    return {calls,triangles,trainX:train?.matrixWorld.elements[12],error:gl.getError(),
      image:canvas.toDataURL('image/jpeg',.96).split(',')[1]};
  };
`},bundle:true,write:false});
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try{
  for(const venue of (process.env.VENUES||'azur,summit,dune').split(',')){
    const width=Number(process.env.WIDTH)||1152;
    const page=await browser.newPage({viewport:{width,height:Math.round(width*9/16)}});
    const errors=[];
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-1500))});
    page.on('pageerror',e=>errors.push(e.message));
    await page.setContent('<canvas></canvas>');
    await page.evaluate(id=>window.venue=id,venue);
    await page.addScriptTag({content:outputFiles[0].text});
    assert.deepEqual(errors,[]);
    const alpine=venue==='summit';
    let previous,previousClock;
    for(const [title,options] of [
      ['cockpit',{view:0,s:alpine?175:202}],
      ['late',{view:0,s:alpine?175:202,golden:true,hour:1,clock:5}],
      ['golden',{view:0,s:alpine?175:202,golden:true,hour:alpine?115:94,clock:6.4}],
      ['sunset',{view:0,s:alpine?175:202,golden:true,hour:300,clock:8.08}],
      ['dusk',{view:1,s:alpine?175:202,golden:true,hour:153,clock:9.12}],
      ['day-reset',{view:0,s:alpine?175:202,clock:9.8}],
      ['chase',{view:1,s:alpine?194:339,clock:5.3}],
      ['flyover',{view:-1,s:0,clock:6.2}],
      ['shower',{view:0,s:alpine?175:202,front:.42,clock:9.6}],
      ['drying',{view:0,s:alpine?175:202,front:.675,clock:12.3}],
      ['clearing',{view:0,s:alpine?175:202,front:.89,clock:14.4}],
      ['rain',{view:0,s:alpine?175:202,wet:true}],
      ['night',{view:1,s:alpine?194:339,wet:true,clock:5.3}],
      ['low',{view:3,s:alpine?1500:1650,level:0,clock:7.1}]
    ]){
      if(process.env.SHOT_TYPES&&!process.env.SHOT_TYPES.split(',').includes(title))continue;
      const {image,error,trainX,calls,triangles}=await page.evaluate(o=>window.take(o),{level:Number(process.env.PROFILE||4),...options});
      console.log(venue,title,calls,'calls',triangles,'triangles',trainX??'');
      assert.deepEqual(errors,[]);
      assert.equal(error,0);
      if(alpine){
        assert.ok(Number.isFinite(trainX));
        // A subset of scenes may reuse the same clock across weather.
        const time=options.clock??4.5;
        if(time===previousClock)assert.equal(previous,trainX);
        else assert.notEqual(previous,trainX);
        previousClock=time;
        previous=trainX;
      }
      const data=Buffer.from(image,'base64');
      assert.ok(data.length>12000);
      writeFileSync(out+'/'+venue+'-'+title+'.jpg',data);
    }
    await page.close();
  }
}finally{await browser.close()}
