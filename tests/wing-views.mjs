// Exercise three successive frames after a camera cut. Compare moving
// wing skin against the same pose with the shutter closed. Retain an
// ordinary scenery sample to catch a global blur disable.
import {chromium} from 'playwright-core';
import {build} from 'esbuild';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const width=Number(process.env.WIDTH)||1024;
const profile=Number(process.env.PROFILE||4);
const out=process.env.SHOTS||'dist/wing-views';
mkdirSync(out,{recursive:true});
const {outputFiles}=await build({bundle:true,write:false,stdin:{resolveDir:process.cwd(),contents:`
  import * as T from 'three';
  import {createFlightGraphics} from './src/flight/render.js';
  import {CanyonRace} from './src/flight/race.js';
  import {applyProfile,profiles} from './src/profile.js';
  const settings={wet:false,scale:1,halo:0,motion:1,fov:63,blur:.65,tear:0,dirt:true,chassis:0,livery:0};
  applyProfile(settings,profiles[${profile}]);
  const canvas=document.querySelector('canvas');
  const {renderer,scene,camera,draw}=createFlightGraphics(canvas,settings);
  const gl=renderer.getContext(), race=new CanyonRace({assist:true,solo:true});
  const dt=1/60,w=canvas.width,h=canvas.height;
  const white=new T.MeshBasicMaterial({color:0xffffff,toneMapped:false,side:T.DoubleSide});
  function pixels(){
    const data=new Uint8Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
    return data;
  }
  function mask(){
    const kit=scene.getObjectByName('AX-27 flight kit'),visible=[];
    scene.traverse(o=>{if(o.visible){visible.push(o);o.visible=false}});
    kit.traverse(o=>o.visible=true);
    for(let o=kit.parent;o;o=o.parent)o.visible=true;
    const bg=scene.background;
    scene.background=new T.Color(0x000000); scene.overrideMaterial=white;
    renderer.render(scene,camera);
    const result=pixels();
    scene.overrideMaterial=null;
    scene.background=bg;
    kit.traverse(o=>o.visible=false);
    visible.forEach(o=>o.visible=true);
    return result;
  }
  window.measure=s=>{
    const tick=()=>race.tick(dt/2,{throttle:1});
    while(race.player.s<s&&race.time<20)tick();
    settings.taa=window.taa;
    for(let i=0;i<3;i++){
      tick();tick();draw(dt,race,1);
    }
    const moving=pixels(),img=canvas.toDataURL('image/png').split(',')[1];
    settings.taa=false;
    draw(0,race,1);
    const still=pixels(),covered=mask();
    const pixelsIn=[0,0],diff=[0,0],contrast=[0,0],base=[0,0];
    for(let i=4*w;i<covered.length-4*w;i+=4){
      const wing=covered[i]>173?1:0;
      if(wing&&Math.min(covered[i+4],covered[i-4],covered[i+w*4],covered[i-w*4])<173)continue;
      pixelsIn[wing]++;
      for(let c=i;c<i+3;c++){
        diff[wing]+=Math.abs(still[c]-moving[c]);
        contrast[wing]+=Math.abs(moving[c+4]-moving[c])+Math.abs(moving[c+4*w]-moving[c]);
        base[wing]+=Math.abs(still[c+4]-still[c])+Math.abs(still[c+4*w]-still[c]);
      }
    }
    return {w,h,image:img,gl:gl.getError(),deploy:race.player.deploy,air:race.player.air,
      wings:pixelsIn[1],error:diff[1]/(3*pixelsIn[1]),background:diff[0]/(3*pixelsIn[0]),detail:contrast[1]/base[1]};
  };
`}});
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try{
  const page=await browser.newPage({viewport:{width,height:Math.round(width*9/16)}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-1800))});
  await page.setContent('<canvas></canvas>');
  await page.evaluate(taa=>window.taa=taa,process.env.TAA!=='0');
  await page.addScriptTag({content:outputFiles[0].text});
  assert.deepEqual(errors,[]);
  for(const [name,s] of [['extend',270],['flight',451]]){
    const {image,...result}=await page.evaluate(distance=>window.measure(distance),s);
    console.log(name,result);
    assert.deepEqual(errors,[]);
    assert.equal(result.gl,0);
    assert.equal(result.air,name==='flight');
    assert.ok(name==='flight'?result.deploy===1:result.deploy>.4&&result.deploy<.85);
    assert.ok(result.wings>500&&result.background>.15);
    // At 1024 px the old scenery velocities lost half the spatial contrast
    // and displaced markings by 26–36 RGB levels. Allow driver variation.
    if(width===1024||(width===2560&&profile===8)){
      assert.equal(result.w,width);
      assert.equal(result.h,Math.round(width*9/16));
      assert.ok(result.error<21,'wing markings shifted too far from the sharp reference');
      assert.ok(result.detail>.62,'wing markings lost too much local contrast');
    }
    writeFileSync(out+'/'+name+'.png',Buffer.from(image,'base64'));
  }
}finally{await browser.close()}
