// Capture the same stations in either weather, even though the wet lap
// takes longer. Use WIDTH, SHOTS, CHROME and PROFILE to compare GPUs.
import {chromium} from 'playwright-core';
import {build} from 'esbuild';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {flightCourse} from '../src/flight/course.js';

const width=Number(process.env.WIDTH)||960;
const profile=Number(process.env.PROFILE||2);
const course=process.env.COURSE==='fjord'?'fjord':'canyon';
const out=process.env.SHOTS||'dist/'+course+'-views';
mkdirSync(out,{recursive:true});
const {outputFiles}=await build({bundle:true,write:false,stdin:{resolveDir:process.cwd(),contents:`
  import {Raycaster,Vector3} from 'three';
  import {createFlightGraphics} from './src/flight/render.js';
  import {CanyonRace} from './src/flight/race.js';
  import {setDrivingMode} from './src/flight/ground.js';
  import {instruments} from './src/flight/instruments.js';
  import {FlightReplay} from './src/flight/replay.js';
  import {flightCourse} from './src/flight/course.js';
  import {applyProfile,profiles} from './src/profile.js';

  const {sample,length,landing,launch}=flightCourse(window.course);
  const settings={course:window.course,wet:window.wet,scale:1,halo:0,motion:1,fov:63,blur:.65,tear:0,dirt:true,chassis:0,livery:0};
  applyProfile(settings,profiles[window.profile]);
  const canvas=document.querySelector('canvas');
  const g=createFlightGraphics(canvas,settings);
  window.ready=g.prepare();
  const gl=g.renderer.getContext(),race=new CanyonRace({course:window.course,wet:settings.wet,assist:true});
  const hud=instruments();
  const tape=new FlightReplay(),input={steer:0,pitch:0,digital:true,throttle:1,brake:0};
  const kits=[];
  const cue=document.querySelector('#flightCue');
  const sector=document.querySelector('#flightLevel b');
  // The driver can still arrive too fast after the entry board clears.
  // Probe the live instruments separately from the recorded guided lap.
  window.advice=(pilot,road)=>{
    const solo=new CanyonRace({wet:settings.wet,course:window.course,assist:false,solo:true});
    solo.countdown=0;
    setDrivingMode(solo,{assist:pilot},{assist:road,abs:true,tc:true});
    const {route,player:p}=solo;
    const probes=window.course==='fjord'?[[route.north-50,90],[route.north+15,30]]:
      [[route.south-50,90],[route.south+45,80],[route.south+45,30],
      [route.turns[2].start+15,83],[route.turns[2].start+15,30]];
    probes.push([route.north-145,86,true],[route.north-145,35,true]);
    return probes.map(([s,speed,landed])=>{
      if(landed)solo.notify(p,'Touchdown');
      Object.assign(p,{s,speed,y:route.sample(s).y,gates:route.gates.length});
      hud.drive(solo,1,false,false,k=>k.slice(3),g.camera);
      return [cue.hidden, cue.classList.contains('warn'),cue.children[0].textContent,cue.children[1].textContent];
    });
  };
  g.scene.updateMatrixWorld(true);
  // Check the outer as well as inner lanes. A tall supporting pier or a
  // coarse terrain cell extending through a corner can hide a car.
  window.clearance=()=>{
    const ray=new Raycaster(undefined,new Vector3(0,-1,0),0,2.9);
    const rocks=window.course==='fjord'?g.scene.children.filter(o=>['Frostfjord coast','Polar station','Frostfjord spruce'].includes(o.name)):[g.scene.getObjectByName('Wind-carved sandstone')];
    const structure=g.scene.children.filter(o=>o.name==='Circuit steelwork');
    const obstacles=[...rocks,...structure];
    const road=g.scene.getObjectByName('Canyon circuit');
    if(window.course==='canyon'&&!road)throw Error('Canyon road is missing');
    for(let s=landing+5;s<length+launch;s+=34){
      const {x,y,z,yaw}=sample(s);
      for(const offset of [-9,0,9]){
        ray.ray.origin.set(x+offset*Math.cos(yaw),y+3,z-offset*Math.sin(yaw));
        if(road){
          // Sample the actual ribbon on both shoulders and at the crown.
          // A flat strip through the descent leaves the tyres underground.
          ray.far=3.03;
          const contact=ray.intersectObject(road,false)[0];
          ray.far=2.9;
          if(!contact||Math.abs(contact.distance-3)>.03)return {s,offset,name:'Missing road contact'};
        }
        const hit=ray.intersectObjects(obstacles,false)[0];
        if(hit)return {s,offset,name:hit.object.name};
      }
    }
    return null;
  };
  window.take=({s,view,replay})=>{
    let steps=0;
    while((race.countdown>0||race.player.s<s)&&steps++<14000){
      race.tick(1/120,input);
      tape.record(race);
    }
    if(steps>=14000)throw Error('Unable to reach station '+s);
    const state=replay?tape.at(race.time-.025):race;
    if(view===0)g.draw(1/60,state,view);
    g.draw(1/60,state,view);
    if(!kits.length)g.scene.traverse(o=>{if(o.name==='AX-27 flight kit')kits.push(o)});
    hud.drive(race,view,false,false,k=>k.slice(3),g.camera);
    const p=state.cars[0];
    const aligned=kits.every((kit,i)=>kit.visible===(state.cars[i].deploy>0));
    const {calls,triangles}=g.renderer.info.render;
    return {finished:race.finishTime!==null,air:p.air,deploy:p.deploy,calls,triangles,kitCount:kits.length,aligned,
      sector:sector.textContent,notice:cue.hidden?'':cue.children[0].textContent+' '+cue.children[1].textContent,
      finite:g.camera.matrixWorld.elements.every(Number.isFinite),
      error:gl.getError(),image:canvas.toDataURL('image/jpeg',.96).split(',')[1]};
  };
  window.closeView=()=>g.dispose();
`}});
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try{
  for(const wet of [false,true]){
    const page=await browser.newPage({viewport:{width,height:Math.round(width*9/16)}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-1500))});
    await page.setContent('<canvas></canvas>');
    await page.evaluate(options=>Object.assign(window,options),{wet,profile,course});
    await page.addScriptTag({content:outputFiles[0].text});
    await page.evaluate(()=>window.ready);
    assert.deepEqual(errors,[]);
    if(!wet)assert.equal(await page.evaluate(()=>window.clearance()),null);
    // Flight guidance and road braking can be switched independently.
    for(const pilot of [false,true])for(const road of [false,true]){
      const readings=await page.evaluate(args=>window.advice(...args),[pilot,road]);
      const confirmation=[false,false,flightCourse(course).name,'Touchdown'];
      const turn=course==='fjord'?'Left':'Right';
      const urgent=[false,true,turn+' hairpin   /   145 m','Brake'];
      const expected=course==='fjord'?[
        [false,!road,'Left hairpin   /   50 m',road?'Approach':'Brake'],
        [false,false,'Left hairpin',road?'Cornering':'Hold left']
      ]:[
        [false,!road,'Right uphill   /   50 m',road?'Approach':'Brake'],
        [false,!road,'Right uphill',road?'Tightens':'Slow gently'],
        [false,false,'Right uphill','Tightens'],
        [false,!road,'Right sweep',road?'Cornering':'Slow gently'],
        [false,false,'Right sweep',road?'Cornering':'Hold right']
      ];
      expected.push(wet&&!road?urgent:confirmation,confirmation);
      assert.deepEqual(readings,expected,JSON.stringify({wet,pilot,road,readings}));
    }
    for(const [name,s,view,replay=false] of course==='fjord'?[
      ['grid',0,0],['extend',371,1],['launch',506,1],['gate',608,1],
      ['flyby',740,3,true],['ice',842,1],['cockpit',880,0],['approach',1258,1],['cloud',1292,1],['break',1342,1],['landing',1392,1],['strike',1526,1,true],['retract',1580,1,true],
      ['hairpin',2066,1],['bridge',2960,1],['return',3230,0],['finish',4540,1]
    ]:[
      ['grid',0,0],['extend',251,1],['launch',379,1],['gate',474,1],['air',595,2],
      ['flyby',681,3,true],['cockpit',758,0],['approach',814,1],['cloud',850,1],['break',904,1],['landing',960,1],['strike',1048,1,true],['retract',1110,1,true],
      ['hairpin',1566,1],['ridge',1815,0],['change',1895,0],['link',1930,1,true],['exit',2040,0],
      ['entry',2110,0],['bridge',2190,1],['return',2550,0],['end',2834,0],
      ['braking',3070,0],['climb',3310,3,true],['late',3495,0],['finish',3540,1],['line',flightCourse(course).length,1,true]
    ]){
      const shot=(wet?'rain':'sun')+'-'+name;
      if(process.env.MATCH&&!new RegExp(process.env.MATCH).test(shot))continue;
      const {image,...stats}=await page.evaluate(o=>window.take(o),{s,view,replay});
      assert.deepEqual(errors,[]);
      assert.equal(stats.error,0);
      assert.ok(stats.finite&&stats.calls&&stats.triangles&&image.length>5000);
      assert.equal(stats.kitCount,5);
      assert.ok(stats.aligned);
      if(course==='canyon'){
        if(name==='ridge')assert.match(stats.notice,/^Left sweep/);
        if(name==='change')assert.equal(stats.notice,'Left sweep Then right');
        if(name==='link')assert.match(stats.notice,/^Right sweep/);
        if(name==='exit')assert.equal(stats.sector,'Ridge');
        if(name==='bridge')assert.equal(stats.sector,'Bridge');
        if(name==='braking')assert.equal(stats.sector,'Climb');
        if(name==='climb')assert.equal(stats.notice,'Right uphill Tightens');
        if(name==='late')assert.equal(stats.notice,'Right uphill Late apex');
        if(name==='line')assert.ok(stats.finished);
      }
      if(name==='extend'||name==='retract'||name==='strike')assert.ok(stats.deploy>0&&stats.deploy<1&&!stats.air);
      else if(course==='fjord'?s>=480&&s<1440:s>=360&&s<980)assert.ok(stats.air&&stats.deploy===1);
      else assert.ok(!stats.air&&stats.deploy===0);
      writeFileSync(out+'/'+shot+'.jpg',Buffer.from(image,'base64'));
      console.log(shot,stats.calls,'calls',stats.triangles,'triangles');
    }
    await page.evaluate(()=>window.closeView());
    await page.close();
  }
}finally{await browser.close()}
