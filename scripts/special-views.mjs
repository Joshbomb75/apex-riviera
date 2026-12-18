// Run node scripts/special-views.mjs from the repository root. Optional
// COURSE=canyon,fjord,orbit,dive and WET=0|1 limit which views are rebuilt.
// Render without the player model. The menu draws the actual garage car
// with the selected kit and its own continuous animation on top of these.
import {chromium} from 'playwright-core';
import {build} from 'esbuild';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

// [world x, y, z, heading clockwise from -Z, pitch, roll, race time].
// Leave 10% overscan and room above the car for the selected circuit card.
const views={
  canyon:[-35,13.5,-95,.527,-.047],
  fjord:[42,26,-89,-.37,-.117],
  orbit:[31.7071,36.5362,-611.9167,.211,.0259,-.11,14.7],
  dive:[-128.2802,-15,-1083.4802,.4511,-.09,0,24]
};
const {WIDTH='1920',SHOTS='media/preview',CHROME='/usr/bin/chromium',PROFILE='8',COURSE,WET}=process.env;
const width=Number(WIDTH),height=Math.round(width*9/16);
// Reuse the normal replay camera hook and leave the race render pipeline
// (lighting, particles, atmospheric scattering, bloom, etc.) intact.
const {outputFiles}=await build({bundle:true,write:false,plugins:[{name:'camera',setup(b){
  b.onResolve({filter:/^\.\.\/photoLens\.js$/},()=>({path:'preset',namespace:'camera'}));
  b.onLoad({filter:/.*/,namespace:'camera'},()=>({resolveDir:process.cwd(),contents:`
    export {renderFrame} from './src/photoLens.js';
    export function frameCamera(camera,models){window.preset(camera,models[0])}
  `}));
}}],stdin:{resolveDir:process.cwd(),contents:`
import {CanyonRace} from './src/flight/race.js';
import {OrbitRace} from './src/orbit/race.js';
import {DiveRace} from './src/dive/race.js';
import {createFlightGraphics} from './src/flight/render.js';
import {createOrbitGraphics} from './src/orbit/render.js';
import {createDiveGraphics} from './src/dive/render.js';
import {applyProfile,profiles} from './src/profile.js';
import {locate} from './src/orbit/course.js';
import {locate as narrows} from './src/dive/course.js';
const {course,wet,profile}=window.shot;
const settings={course,wet,scale:1,halo:0,motion:0,fov:63,blur:0,tear:0,dirt:false,chassis:0,livery:0};
applyProfile(settings,profiles[profile]);
settings.taa=false;
// The local shadow maps normally follow the car. Here the light receiver
// and caster are both absent, and the terrain uses its own baked shadows.
settings.shadows=0;
const orbit=course==='orbit',dive=course==='dive';
const Race=orbit?OrbitRace:dive?DiveRace:CanyonRace;
const draw=orbit?createOrbitGraphics:dive?createDiveGraphics:createFlightGraphics;
const canvas=document.querySelector('canvas'),g=draw(canvas,settings);
// Rain moves in front of the live car. Do not bake stationary streaks.
if(wet&&!dive)g.scene.getObjectByName('Rain').traverse(o=>o.layers.disableAll());
window.prepare=()=>g.prepare();
// Balance the gate lights and ice against the menu overlay.
g.renderer.toneMappingExposure*=dive?(wet ? .96 : 1.25):(wet ? 2.52 : 1);
window.take=([x,y,z,yaw,pitch,roll=0,t=10])=>{
  const race=new Race({course,solo:true,wet});
  const p=race.player;
  // The orbital and underwater previews are on bends. Locate the viewer
  // so lights and upcoming turn signals share the racing camera’s position.
  const pos=orbit?locate(x,z):dive?narrows(x,z):{x,s:race.route.launch-z};
  Object.assign(p,{air:true,y,...pos});
  race.time=t;
  race.countdown=0;
  let framed=false;
  window.preset=(camera,car)=>{
    car.visible=false;
    camera.position.set(x,y,z);
    camera.rotation.set(pitch,-yaw,roll,'YXZ');
    camera.fov=45;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    framed=true;
  };
  g.draw(1/60,race,4);
  if(!framed)throw Error('Camera override failed');
  return {error:g.renderer.getContext().getError(),image:canvas.toDataURL('image/jpeg',.91).split(',')[1]};
};
`}});
const browser=await chromium.launch({executablePath:CHROME,args:[
  '--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage'
]});
mkdirSync(SHOTS,{recursive:true});
try{
  for(const course of COURSE?COURSE.split(','):Object.keys(views)){
    for(const wet of course==='orbit'?[false]:WET==null?[false,true]:[WET==='1']){
      const lighting=course==='orbit'?'station':wet?(course==='dive'?'aurora':'wet'):'day';
      const name=course+'-'+lighting;
      const page=await browser.newPage({offline:true,viewport:{width,height}});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,400))});
      page.setDefaultTimeout(240000);
      console.log(name);
      await page.setContent('<!doctype html><canvas></canvas>');
      await page.evaluate(run=>window.shot=run,{course,wet,profile:Number(PROFILE)});
      await page.addScriptTag({content:outputFiles[0].text});
      assert.deepEqual(errors,[]);
      if(course==='orbit')await page.evaluate(()=>window.prepare());
      const {error,image}=await page.evaluate(view=>window.take(view),views[course]);
      assert.deepEqual(errors,[]);
      assert.equal(error,0);
      assert.ok(image?.length>5000);
      writeFileSync(SHOTS+'/'+name+'.jpg',Buffer.from(image,'base64'));
      await page.close();
    }
  }
}finally{await browser.close()}
