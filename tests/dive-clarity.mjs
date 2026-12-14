// Compare visible, opaque mechanical surfaces against a still rendered at
// exactly the same pose. Moving water and transparent glazing are excluded.
// The background must retain motion, or turning off the shutter could pass.
import {chromium} from 'playwright-core';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';

const width=Number(process.env.WIDTH)||1024;
const profile=Number(process.env.PROFILE||4);
const out=process.env.SHOTS||'dist/dive-clarity';
mkdirSync(out,{recursive:true});
const {outputFiles}=await build({bundle:true,write:false,stdin:{resolveDir:process.cwd(),contents:`
  import * as T from 'three';
  import {createDiveGraphics} from './src/dive/render.js';
  import {DiveRace} from './src/dive/race.js';
  import {applyProfile,profiles} from './src/profile.js';
  const settings={wet:false,scale:1,halo:0,motion:1,fov:63,blur:.65,tear:0,dirt:false,chassis:0,livery:0};
  applyProfile(settings,profiles[${profile}]);
  const canvas=document.querySelector('canvas');
  const {renderer,scene,camera,draw}=createDiveGraphics(canvas,settings);
  const gl=renderer.getContext(),race=new DiveRace({assist:true,solo:true});
  const dt=1/60,w=canvas.width,h=canvas.height;
  const white=new T.MeshBasicMaterial({color:0xffffff,toneMapped:false,side:T.DoubleSide,fog:false});
  const black=new T.MeshBasicMaterial({color:0,toneMapped:false,side:T.DoubleSide,fog:false});
  function pixels(){
    const data=new Uint8Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
    return data;
  }
  function mask(){
    const kit=scene.getObjectByName('Borealis dive kit'),car=kit.parent;
    const hidden=[],materials=new Map(),parts=new Set();
    function hide(o){if(o.visible){hidden.push(o);o.visible=false}}
    for(const child of scene.children)if(child!==car)hide(child);
    kit.traverse(o=>parts.add(o));
    car.traverseVisible(o=>{
      if(!o.material)return;
      if(o.isPoints||o.material.transparent){hide(o);return}
      materials.set(o,o.material);
      o.material=parts.has(o)?white:black;
    });
    const bg=scene.background;
    scene.background=new T.Color(0x000000);
    renderer.render(scene,camera);
    const data=pixels();
    scene.background=bg;
    hidden.forEach(o=>o.visible=true);
    for(const [o,mat] of materials)o.material=mat;
    return data;
  }
  window.measure=s=>{
    const tick=()=>race.tick(dt/2,{throttle:1});
    while(race.player.s<s&&race.time<40)tick();
    for(let i=0;i<3;i++){tick();tick();draw(dt,race,1)}
    const moving=pixels(),image=canvas.toDataURL().split(',')[1];
    draw(0,race,1);
    const still=pixels(),covered=mask();
    let samples=0,delta=0,background=0,detail=0,ref=0;
    for(let i=4*w;i<covered.length-4*w;i+=4){
      if(covered[i]<128){
        for(let j=i;j<i+3;j++)background+=Math.abs(moving[j]-still[j]);
        continue;
      }
      if(Math.min(covered[i+4],covered[i-4],covered[i+w*4],covered[i-w*4])<128)continue;
      samples++;
      for(let j=i;j<i+3;j++){
        delta+=Math.abs(moving[j]-still[j]);
        detail+=Math.abs(moving[j+4]-moving[j])+Math.abs(moving[j+w*4]-moving[j]);
        ref+=Math.abs(still[j+4]-still[j])+Math.abs(still[j+w*4]-still[j]);
      }
    }
    return {w,h,image,gl:gl.getError(),jets:race.player.jets,air:race.player.air,
      samples,error:delta/(samples*3),detail:detail/ref,background:background/(w*h*3)};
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
  await page.addScriptTag({content:outputFiles[0].text});
  assert.deepEqual(errors,[]);
  for(const [name,s] of [['extend',334],['dive',915]]){
    const {image,...r}=await page.evaluate(distance=>window.measure(distance),s);
    console.log(name,r);
    writeFileSync(out+'/'+name+'.png',Buffer.from(image,'base64'));
    assert.deepEqual(errors,[]);
    assert.equal(r.gl,0);
    assert.equal(r.air,name==='dive');
    assert.ok(r.air?r.jets===1:r.jets>.25&&r.jets<.85);
    assert.ok(r.samples>300&&r.background>.1);
    if(width===1024||(width===2560&&profile===8)){
      assert.equal(r.w,width);
      assert.equal(r.h,Math.round(width*9/16));
      assert.ok(r.error<20&&r.detail>.66);
    }
  }
}finally{await browser.close()}
