// An opaque roof is above the test camera. The projected shadow should
// lighten continuously at the outer boundary, without a bright seam where
// the near and far maps overlap. Control pixels have no shadow receiver.
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
const {outputFiles}=await build({bundle:true,write:false,stdin:{resolveDir:process.cwd(),contents:`
  import * as T from 'three';
  import {sunCascades} from './src/cascades.js';
  const renderer=new T.WebGLRenderer();
  renderer.shadowMap.enabled=true;
  renderer.setSize(340,8);
  const scene=new T.Scene(),sun=new T.DirectionalLight(0xffffff,2);
  sun.position.set(0,135,.01);
  sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-32,right:32,top:32,bottom:-32,far:270});
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun,sun.target,new T.AmbientLight(0xffffff,.1));
  const shadows=sunCascades(scene,sun);
  const ground=new T.Mesh(new T.PlaneGeometry(400,50),new T.MeshLambertMaterial());
  ground.rotation.x=-Math.PI/2;
  const lid=new T.Mesh(new T.BoxGeometry(400,1,50),new T.MeshBasicMaterial());
  lid.position.y=14;
  lid.castShadow=true;
  scene.add(ground,lid);
  const camera=new T.OrthographicCamera(-170,170,4,-4,.1,15);
  camera.position.y=10;
  camera.rotation.x=-Math.PI/2;
  const gl=renderer.getContext();
  window.strip=(dual,receive)=>{
    shadows.update({cascade:dual?1024:0});
    ground.receiveShadow=receive;
    renderer.render(scene,camera);
    const pixels=new Uint8Array(4*340);
    gl.readPixels(0,4,340,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    return Array.from({length:170},(_,i)=>pixels[(170+i)*4]);
  }
`}});
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try{
  const page=await browser.newPage();
  const errors=[];
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-500))});
  await page.addScriptTag({content:outputFiles[0].text});
  const previous=new Map();
  for(const dual of [false,true,false,true]){
    const [a,b]=await page.evaluate(d=>[window.strip(d,true),window.strip(d,false)],dual);
    assert.deepEqual(errors,[]);
    const radius=dual?158:32;
    assert.ok(b[0]-a[0]>95);
    assert.ok(Math.max(...b)-Math.min(...b)<=1);
    assert.ok(Math.abs(a[radius]-b[radius])<=1);
    assert.ok(Math.abs(a[Math.floor(radius*.66)]-a[0])<=1);
    assert.ok(a[Math.floor(radius*.84)]>a[0]+20&&a[Math.floor(radius*.84)]<b[0]-12);
    const jumps=a.slice(1).map((v,i)=>v-a[i]);
    assert.ok(Math.min(...jumps)>=-1&&Math.max(...jumps)<(dual?10:41));
    if(previous.has(dual))assert.deepEqual(a,previous.get(dual),'shadow changed after switching back');
    else console.log(radius+' m shadow, peak edge step',Math.max(...jumps),'out of 255');
    previous.set(dual,a);
  }
}finally{await browser.close()}
