// Quantify Ultra+ indirect lighting in a controlled WebGL 2 scene. A red
// box above matte grey ground is the only possible source of red light.
import {build} from 'esbuild';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const {outputFiles}=await build({stdin:{resolveDir:process.cwd(),contents:`
  import * as T from 'three';
  import {createTransport} from './src/transport.js';
  import {createOptics} from './src/optics.js';
  const renderer=new T.WebGLRenderer();
  const scene=new T.Scene();
  const width=385,height=221;
  const hdr=new T.WebGLRenderTarget(width,height,{type:T.HalfFloatType,
    depthTexture:new T.DepthTexture(width,height,T.UnsignedIntType)});
  const camera=new T.PerspectiveCamera(58,width/height,.05,500);
  camera.position.set(0,1.8,4.6);
  camera.lookAt(0,.65,0);
  const floor=new T.Mesh(new T.PlaneGeometry(40,40),new T.MeshBasicMaterial({color:0x888888}));
  floor.rotation.x=-Math.PI/2;
  const box=new T.Mesh(new T.BoxGeometry(1.8,1.6,1.6),new T.MeshBasicMaterial({color:0xff0000}));
  box.position.y=.8;
  scene.add(floor,box);
  const pass=(uniforms,fragmentShader)=>new T.ShaderMaterial({fragmentShader,uniforms,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}'});
  const quad=new T.Mesh(new T.PlaneGeometry(2,2));
  const view=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const projection=camera.projectionMatrix.elements;
  const render=createTransport(hdr,pass,{
    ray:{value:new T.Vector4(1/projection[0],1/projection[5],0,0)},
    nearFar:{value:new T.Vector2(camera.near,camera.near/camera.far)}});
  function sample(damp,show,reflect=true){
    box.visible=show;
    renderer.setRenderTarget(hdr);
    renderer.render(scene,camera);
    render(renderer,quad,view,hdr,damp,true,scene,camera,reflect);
    const target=renderer.getRenderTarget();
    const pixels=new Uint16Array(target.width*target.height*4);
    renderer.readRenderTargetPixels(target,0,0,target.width,target.height,pixels);
    let reflected=0,shadow=0,invalid=0;
    for(let i=0;i<pixels.length;i+=4){
      const r=T.DataUtils.fromHalfFloat(pixels[i]);
      const g=T.DataUtils.fromHalfFloat(pixels[i+1]);
      if(!Number.isFinite(r+g))invalid++;
      if(r-g>.015&&r>0)reflected+=r-g;
      if(g<-.01)shadow++;
    }
    return {reflected,shadow,invalid};
  }
  window.stats={empty:sample(1,false),dry:sample(0,true),wet:sample(1,true),noSSR:sample(1,true,false),dryAO:sample(0,true,false),
    off:render(renderer,quad,view,hdr,1,false,scene,camera)};
  // A patch of sky and an equally bright foreground billboard have
  // identical radiance. Only the sky can create a solar lens ghost.
  renderer.setRenderTarget(null);
  renderer.setSize(width,height);
  renderer.toneMapping=T.ACESFilmicToneMapping;
  const textures=()=>renderer.info.memory.textures;
  const baseline=textures();
  const optics=createOptics(renderer);
  optics.resize(3,width,height);
  const sky=new T.Scene();
  const sun=new T.Vector3(.4/projection[0],.4/projection[5],-1);
  sky.userData.solar={sun:{value:sun}};
  const patch=new T.Mesh(new T.PlaneGeometry(.4,.4),
    new T.MeshBasicMaterial({color:new T.Color(6,6,6)}));
  patch.position.copy(sun).multiplyScalar(5);
  sky.add(patch);
  camera.position.set(0,0,0);
  camera.quaternion.identity();
  camera.updateMatrixWorld();
  const frame={camera,models:[],race:{cars:[{s:0,speed:0}]},dt:0,t:0};
  const gl=renderer.getContext();
  function ghost(depthWrite){
    patch.material.depthWrite=depthWrite;
    optics.render(sky,camera,0,{quality:3,preset:8,wet:false},'test',0,frame);
    const rgba=new Uint8Array(4);
    gl.readPixels(Math.floor(.372*width),Math.floor(.372*height),1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
    return rgba[1];
  }
  const sunGlow=ghost(false),billboard=ghost(true),high=textures();
  optics.resize(0,width,height);
  const low=textures();
  optics.resize(3,width,height);
  const restored=ghost(false);
  optics.dispose();
  Object.assign(window.stats,{sun:sunGlow,billboard,restored,high,low,baseline,final:textures(),error:gl.getError()});
`},bundle:true,write:false});
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try{
  const page=await browser.newPage();
  const errors=[];
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-1400))});
  page.on('pageerror',e=>errors.push(e.message));
  await page.addScriptTag({content:outputFiles[0].text});
  assert.deepEqual(errors,[]);
  const {empty,dry,wet,noSSR,dryAO,off,error,sun,billboard,restored,high,low,baseline,final}=await page.evaluate(()=>window.stats);
  console.log({empty,dry,wet,noSSR,sun,billboard,restored,high,low,baseline,final});
  assert.ok(low<high);
  // Only the fixed-size light meter and its two exposure buffers may remain.
  assert.ok(low<=baseline+3);
  assert.equal(restored,sun);
  assert.equal(final,baseline);
  assert.equal(error,0);
  assert.equal(off,null);
  assert.equal(dry.invalid+wet.invalid+empty.invalid,0);
  assert.equal(empty.reflected,0);
  assert.ok(wet.reflected>dry.reflected&&dry.reflected>1);
  assert.ok(dry.shadow>empty.shadow+10);
  assert.equal(empty.shadow,0);
  assert.equal(noSSR.reflected,0);
  assert.deepEqual(noSSR,dryAO);
  assert.ok(noSSR.shadow>empty.shadow+10);
  assert.equal(noSSR.invalid,0);
  assert.ok(sun>billboard+5);
}finally{await browser.close()}
