// Render an assisted lap and check the bank, gate clearances, staged
// transformation of every car and the cockpit/chase/replay cameras.
// WIDTH, PROFILE, CHROME and SHOTS work as in canyon-views.mjs.
import {chromium} from 'playwright-core';
import {build} from 'esbuild';
import {launch,gates,turnIn,turnOut,dock,flightBends,stationBends,length} from '../src/orbit/course.js';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {Group,Raycaster,Vector3} from 'three';
import {createOrbitalKit} from '../src/orbit/kit.js';

// A narrow elliptical canopy can intersect the upper shoulders of the
// existing halo even though the seal clears the top of the driver's helmet.
const car=new Group(),pose=createOrbitalKit(car,0xff851a),panes=[];
pose({jets:1,canopy:1,thrust:0,reverse:0,jetX:0,jetY:0},0);
car.updateMatrixWorld(true);
car.traverse(o=>{if(o.material?.isMeshStandardMaterial&&o.material.transparent)panes.push(o)});
assert.equal(panes.length,2);
assert.ok(panes.every(o=>o.material.name==='Pressure glazing'));
assert.equal(panes.filter(o=>o.name==='Roll-up laminate').length,2);
const probe=new Raycaster(undefined,new Vector3(0,-1,0));
for(const side of [-1,1]){
  for(const [x,y,z] of [[.305,1.314,-.275],[.367,1.276,-.044],[.36,1.206,.237]]){
    probe.ray.origin.set(side*(x+.012),2,z);
    const glass=probe.intersectObjects(panes,false)[0];
    assert.ok(glass&&glass.point.y>y+.034,'Halo shoulder must fit below pressure glass');
  }
}

const width=Number(process.env.WIDTH)||960;
const profile=Number(process.env.PROFILE||2);
const out=process.env.SHOTS||'dist/orbit-views';
mkdirSync(out,{recursive:true});
const {outputFiles}=await build({bundle:true,write:false,stdin:{resolveDir:process.cwd(),contents:`
  import {Raycaster,Vector3} from 'three';
  import {createOrbitGraphics} from './src/orbit/render.js';
  import {OrbitRace} from './src/orbit/race.js';
  import {FlightReplay} from './src/flight/replay.js';
  import {sample,bank,length,dock,launch,gates} from './src/orbit/course.js';
  import {applyProfile,profiles} from './src/profile.js';

  const settings={wet:false,scale:1,halo:0,motion:1,fov:63,blur:.65,tear:0,dirt:false,chassis:0,livery:0};
  applyProfile(settings,profiles[window.profile]);
  const canvas=document.querySelector('canvas');
  const g=createOrbitGraphics(canvas,settings);
  window.ready=g.prepare();
  const relief=g.scene.getObjectByName('Orbital sky and Earth').material.uniforms.surface.value;
  window.atlasReady=()=>relief.image?.width===6144;
  const gl=g.renderer.getContext(),race=new OrbitRace({assist:true});
  const tape=new FlightReplay();
  const input={steer:0,pitch:0,digital:true,throttle:1,brake:0};
  const kits=[];
  g.scene.updateMatrixWorld(true);
  window.clearance=()=>{
    const ray=new Raycaster(undefined,new Vector3(0,-1,0),0,2.94);
    const obstacles=g.scene.children.filter(o=>o.name==='Station steelwork');
    if(!obstacles.length)throw Error('No station steelwork to check');
    for(let s=dock+1;s<length+launch;s+=12){
      const {x,z,yaw}=sample(s),a=bank(s);
      for(const offset of [-10,0,10]){
        ray.ray.origin.set(x+offset*Math.cos(yaw)*Math.cos(a),3-offset*Math.sin(a),z-offset*Math.sin(yaw)*Math.cos(a));
        const hit=ray.intersectObjects(obstacles,false)[0];
        if(hit)return {s,offset,name:hit.object.name};
      }
    }
    ray.far=11;
    for(const {s,x,y,radius} of gates){
      const f=sample(s),r=radius-.6;
      ray.ray.direction.set(-Math.sin(f.yaw),0,-Math.cos(f.yaw));
      for(let i=0;i<36;i++){
        const angle=i*Math.PI/18,d=x+r*Math.cos(angle);
        ray.ray.origin.set(f.x+d*Math.cos(f.yaw),y+r*Math.sin(angle),f.z-d*Math.sin(f.yaw));
        ray.ray.origin.addScaledVector(ray.ray.direction,-5);
        const hit=ray.intersectObjects(obstacles,false)[0];
        if(hit)return {s,angle,name:hit.object.name};
      }
    }
    return null;
  };
  window.take=({s,view})=>{
    let steps=0;
    const limit=120*95 // One full 6.79 km lap including the start
    while((race.countdown>0||race.player.s<s)&&steps++<limit){
      race.tick(1/120,input);
      tape.record(race);
    }
    if(steps>=limit)throw Error('Unable to reach station '+s);
    const state=view===3?tape.at(race.time-.025):race;
    if(view===0)g.draw(1/60,state,view);
    g.draw(1/60,state,view);
    if(!kits.length)g.scene.traverse(o=>{if(o.name==='Orbital flight kit')kits.push(o)});
    const p=state.cars[0];
    const aligned=kits.every((kit,i)=>kit.visible===(state.cars[i].jets>0||state.cars[i].canopy>0));
    const {calls,triangles}=g.renderer.info.render;
    return {s:p.s,cleared:p.gates,resets:p.resets,capture:p.capture,air:p.air,canopy:p.canopy,jets:p.jets,calls,triangles,kitCount:kits.length,aligned,
      finite:g.camera.matrixWorld.elements.every(Number.isFinite),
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
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-1500))});
  await page.setContent('<canvas></canvas>');
  await page.evaluate(options=>Object.assign(window,options),{profile});
  await page.addScriptTag({content:outputFiles[0].text});
  await page.evaluate(()=>window.ready);
  assert.deepEqual(errors,[]);
  await page.waitForFunction(()=>window.atlasReady());
  assert.equal(await page.evaluate(()=>window.clearance()),null);
  for(const [name,s,view] of [
    ['grid',0,0],['seal',183,3],['extend',287,1],['launch',399,1],['burn',461,1],['air',551,2],
    ['flyby',642,3],['first',flightBends[0].start+52,0],['gate',gates[0].s-130,1],['cockpit',gates[0].s-70,0],['bend',turnIn+95,1],
    ['limb',gates[1].s-160,3],['earth',gates[1].s+80,0],
    ['left',flightBends[3].start+60,0],['right',flightBends[4].start+90,1],['return',turnOut+60,1],
    ['retros',gates[2].s+185,3],['dock',dock-110,1],['capture',dock+32,0],
    ['retract',dock+116,1],['straight',dock+245,1],['bank',stationBends[0].start+42,0],
    ['switch',stationBends[1].start+14,1],['exit',stationBends[2].start+46,0],['finish',length-118,1]
  ]){
    if(process.env.MATCH&&!new RegExp(process.env.MATCH).test(name))continue;
    const {image,...stats}=await page.evaluate(o=>window.take(o),{s,view});
    assert.deepEqual(errors,[]);
    assert.equal(stats.error,0);
    assert.ok(stats.finite&&stats.calls&&stats.triangles&&image.length>5000);
    assert.equal(stats.kitCount,5);
    assert.ok(stats.aligned);
    if(name==='seal')assert.ok(stats.canopy>0&&stats.canopy<1&&!stats.air);
    if(name==='extend'||name==='retract')assert.ok(stats.jets>0&&stats.jets<1&&!stats.air);
    assert.equal(stats.resets,0);
    assert.ok(Math.abs(stats.s-s)<4);
    if(s>launch&&s<dock)assert.ok(stats.air&&stats.jets===1&&stats.canopy===1);
    if(s>dock)assert.equal(stats.cleared,gates.length);
    if(name==='capture')assert.ok(stats.air&&stats.capture);
    if(s>dock+115)assert.ok(!stats.air&&!stats.capture);
    writeFileSync(out+'/'+name+'.jpg',Buffer.from(image,'base64'));
    console.log(name,stats.calls,'calls',stats.triangles,'triangles');
  }
  await page.evaluate(()=>window.closeView());
  await page.close();
}finally{await browser.close()}
