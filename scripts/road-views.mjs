// Rebuild car-free road environments for Choose circuit from the game's
// renderer. The live car and falling rain are drawn separately by the menu.
// Run node scripts/road-views.mjs from the root to refresh all nine.
// Example scout pass: SHOTS=/tmp/azur WIDTH=640 VENUES=azur LIGHT=dry STATION=0 node scripts/road-views.mjs
import {build} from 'esbuild';
import {chromium} from 'playwright-core';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

// Distance in metres. Look back toward the marina, chalet and copper arches.
const positions={azur:135,summit:175,dune:459};
const out=process.env.SHOTS||'media/preview';
mkdirSync(out,{recursive:true});
const {outputFiles}=await build({stdin:{resolveDir:process.cwd(),contents:`
  import {createGraphics} from './src/graphics.js';
  import {Session} from './src/session.js';
  import {applyProfile,profiles} from './src/profile.js';
  import {PMREMGenerator} from 'three';
  // The polished bodywork is rendered live. Only rough asphalt needs
  // the sky probe here, so don't sample it at paint resolution.
  const probe=PMREMGenerator.prototype.fromScene;
  PMREMGenerator.prototype.fromScene=function(...args){
    return probe.call(this,...args,{size:32});
  };
  const canvas=document.querySelector('canvas');
  const settings={venue:window.venue,wet:false,golden:false,scale:1,view:1,halo:0,motion:1,fov:63,blur:0,tear:0,dirt:false,chassis:0,livery:0};
  applyProfile(settings,profiles[window.profile]);
  settings.shadows=1;
  const g=createGraphics(canvas,settings);
  const {camera,scene,renderer}=g;
  const models=scene.children.filter(c=>c.userData.setWet);
  if(models.length!==7)throw Error('Expected seven road cars');
  scene.getObjectByName('Rain').traverse(o=>o.layers.disableAll());
  // The game's menu path sets the camera just before its projection.
  // Install the selector reference lens here so reflections, shadows and
  // the final image all see the same local frame as src/circuitPreview.js.
  const update=camera.updateProjectionMatrix.bind(camera);
  let capturing=false;
  let position;
  camera.updateProjectionMatrix=()=>{
    if(capturing){
      const {pos,right,up,forward}=g.track.sample(position);
      camera.up.copy(up);
      camera.position.copy(pos).addScaledVector(right,5).addScaledVector(up,1.22).addScaledVector(forward,6.3);
      camera.lookAt(pos.addScaledVector(right,.9).addScaledVector(up,.575).addScaledVector(forward,-.58));
      camera.fov=45;
      for(const car of models)car.visible=false;
    }
    update();
  };
  // Do not render the rear view of the hidden car.
  const render=renderer.render.bind(renderer);
  renderer.render=(root,cam)=>{if(root!==scene||cam.aspect!==5)render(root,cam)};
  const gl=renderer.getContext();
  window.take=({s,lighting})=>{
    position=s;
    settings.wet=lighting==='wet';
    settings.golden=lighting==='golden';
    g.updateSettings();
    const race=new Session(g.track,false,settings.wet).race;
    race.cars[0].s=s;
    capturing=true;
    g.draw(1/60,4.5,race,1,true,false);
    capturing=false;
    return {error:gl.getError(),image:canvas.toDataURL('image/jpeg',.92).split(',')[1]};
  };
`},bundle:true,write:false});
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try{
  for(const venue of (process.env.VENUES||'azur,summit,dune').split(',')){
    const width=Number(process.env.WIDTH)||1920;
    console.log(venue,new Date().toISOString());
    const page=await browser.newPage({viewport:{width,height:Math.round(width*9/16)}});
    const errors=[];
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-1500))});
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(180000);
    await page.setContent('<canvas></canvas>');
    await page.evaluate(o=>Object.assign(window,o),{venue,profile:Number(process.env.PROFILE||2)});
    await page.addScriptTag({content:outputFiles[0].text});
    assert.deepEqual(errors,[]);
    const s=Number(process.env.STATION??positions[venue]);
    assert.ok(Number.isFinite(s),'Invalid venue or station');
    for(const lighting of (process.env.LIGHT||'dry,golden,wet').split(',')){
      const {image,error}=await page.evaluate(o=>window.take(o),{s,lighting});
      console.log(venue,s,lighting,new Date().toISOString());
      assert.deepEqual(errors,[]);
      assert.equal(error,0);
      const data=Buffer.from(image,'base64');
      assert.ok(data.length>3000);
      writeFileSync(out+'/'+venue+'-'+lighting+'.jpg',data);
    }
    await page.close();
  }
}finally{await browser.close()}
