// Isolate the lower lift gear from the much larger painted wing in a low
// tracking shot. Each trial replays the same two poses, changing only the
// shutter and temporal AA. Set COURSE=fjord STAGE=.5,1 for selected shots.
import {chromium} from 'playwright-core';
import {build} from 'esbuild';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const out=process.env.SHOTS||'dist/wing-underside';
mkdirSync(out,{recursive:true});
const {outputFiles}=await build({bundle:true,write:false,stdin:{resolveDir:process.cwd(),contents:`
  import * as T from 'three';
  import {createFlightGraphics} from './src/flight/render.js';
  import {CanyonRace} from './src/flight/race.js';
  import {applyProfile,profiles} from './src/profile.js';
  const course=window.course;
  const settings={course,wet:false,scale:1,halo:0,motion:1,fov:63,dirt:true,chassis:0,livery:0};
  applyProfile(settings,profiles.find(p=>p.name==='Ultra+'));
  settings.shadows=0; // Keep shadow map changes out of the shutter comparison.
  const canvas=document.querySelector('canvas');
  const {renderer,camera,scene,draw}=createFlightGraphics(canvas,settings);
  const car=scene.getObjectByName('AX-27 flight kit').parent;
  const race=new CanyonRace({course,assist:true,solo:true}),dt=1/60;
  const gl=renderer.getContext(),w=canvas.width,h=canvas.height;
  function pixels(){
    const data=new Uint8Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
    return data;
  }
  const colors=[0xffffff,0xff0000,0x00ff00,0x0000ff].map(color=>
    new T.MeshBasicMaterial({color,toneMapped:false,side:T.DoubleSide}));
  function mask(){
    const restore=[];
    car.traverse(o=>{
      if(!o.isMesh)return;
      const {material,instanceColor}=o;
      restore.push(()=>{o.material=material;if(o.isInstancedMesh)o.instanceColor=instanceColor});
      if(o.isInstancedMesh)o.instanceColor=null;
      o.material=colors[/transfer ram|crosshead|Lift hydraulics/.test(o.name)?1:
        /sleeve/.test(o.name)?2:/flaperon/.test(o.name)?3:0];
    });
    renderer.render(car,camera);
    const result=pixels();
    for(const f of restore)f();
    return result;
  }
  // Use the actual course, car, optics and race clock. Only the lens is
  // moved below the wing to see parts normally hidden in the chase view.
  let shot;
  const project=camera.updateProjectionMatrix.bind(camera);
  const world=xyz=>new T.Vector3(...xyz).applyQuaternion(car.quaternion).add(car.position);
  camera.updateProjectionMatrix=()=>{
    camera.position.copy(world(shot[0]));
    camera.up.set(0,1,0).applyQuaternion(car.quaternion);
    camera.lookAt(world(shot[1]));
    camera.fov=shot[2];
    project();
  };
  window.measure=stage=>{
    const p=race.player;
    // Wait until the low camera has cleared each course's launch ramp.
    while((p.deploy<stage||stage===1&&(!p.air||p.s<race.route.launch+10))&&race.time<20)
      race.tick(dt/2,{throttle:1});
    shot=stage===.25?[[2.46,.09,1.54],[1.3,.39,.48],27]:
      stage===.5?[[3.12,.11,2.17],[1.66,.55,.46],33]:
      [[3.48,-.49,3.56],[2.52,.68,.52],31];
    const before={...p},start=race.time;
    for(let i=0;i<2;i++)race.tick(dt/2,{throttle:1});
    const after={...p},end=race.time,images={},frames={};
    for(const [mode,taa,blur] of [['still',false,0],['shutter',false,.65],['taa',true,0],['both',true,.65]]){
      Object.assign(settings,{taa,blur});
      if(mode!=='still'){
        Object.assign(p,before);
        race.time=start;
        draw(dt,race,1);
      }
      Object.assign(p,after);
      race.time=end;
      draw(mode==='still'?0:dt,race,1);
      frames[mode]=pixels();
      images[mode]=canvas.toDataURL('image/png').split(',')[1];
    }
    const labels=mask(),stats={};
    for(const group of ['background','gear','skin','flap'])stats[group]={count:0,shutter:0,taa:0,both:0};
    for(let i=0;i<labels.length;i+=4){
      const [r,g,b]=[labels[i],labels[i+1],labels[i+2]];
      const group=r>250&&g+b<5?'gear':g>250&&r+b<5?'skin':b>250&&g+r<5?'flap':r+g+b<5?'background':null;
      if(!group)continue;
      const m=stats[group];
      m.count++;
      for(const mode of ['shutter','taa','both'])for(let j=i;j<i+3;j++)m[mode]+=Math.abs(frames[mode][j]-frames.still[j]);
    }
    for(const m of Object.values(stats))for(const mode of ['shutter','taa','both'])
      m[mode]=+(m[mode]/(3*(m.count||1))).toFixed(2);
    return {deploy:p.deploy,images,stats,gl:gl.getError()};
  };
`}});
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try{
  for(const course of process.env.COURSE?[process.env.COURSE]:['canyon','fjord']){
    const page=await browser.newPage({viewport:{width:576,height:324}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-1800))});
    await page.setContent('<canvas></canvas>');
    await page.evaluate(course=>window.course=course,course);
    await page.addScriptTag({content:outputFiles[0].text});
    assert.deepEqual(errors,[]);
    for(const stage of (process.env.STAGE||'.25,.5,1').split(',').map(Number)){
      const {images,stats,gl,deploy}=await page.evaluate(stage=>window.measure(stage),stage);
      console.log(course,deploy,stats);
      for(const [name,frame] of Object.entries(images))
        writeFileSync(out+'/'+course+'-'+100*stage+'-'+name+'.png',Buffer.from(frame,'base64'));
      assert.deepEqual(errors,[]);
      assert.equal(gl,0);
      assert.ok(Math.abs(deploy-stage)<.015);
      // Before tracking, the lower gear shifted by 7.85 levels at half
      // extension and 14.72 in flight on Canyon with just the shutter on.
      const {gear,skin,flap,background}=stats;
      assert.ok(gear.count>2000&&skin.count>12000);
      assert.ok(gear.shutter<6.5&&gear.both<11,'lift gear acquired the motion of the scenery');
      assert.ok(skin.shutter<3&&skin.both<8,'wing skin lost detail');
      // The Frostfjord bank presents the flap nearly edge-on (852 pixels).
      if(stage===1)assert.ok(flap.count>500&&flap.both<9);
      assert.ok(background.count>10000&&background.shutter>.1,'expected moving scenery');
    }
    await page.close();
  }
}finally{await browser.close()}
