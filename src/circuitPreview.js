// Keep the full road grid on its home circuit. Elsewhere, reproject
// car-free panoramas and draw the animated Garage car in the same context.
import * as T from 'three';
import {menuCamera,reducedMotion} from './menuCamera.js';
import {menuBlend,blendSeconds,layerLimit} from './menuBlend.js';
import {createPreviewCar} from './previewCar.js';
import {createRain} from './rain.js';
import {releaseScene} from './sceneResources.js';

const sources=typeof RIVIERA_BACKDROPS==='undefined'?{}:RIVIERA_BACKDROPS;
const roads=new Set(['azur','summit','dune']);
const keyFor=(id,lighting)=>id+'-'+(lighting==='changing'?'dry':lighting);

// Keep one current texture per circuit. A retired sky stays alive only
// while its contribution to an in-flight blend is nonzero.
export function previewImages(load,onReady){
  const slots=new Map();
  function request(id,lighting,retry=false){
    const key=keyFor(id,lighting);
    const old=slots.get(id);
    if(old?.key===key&&!(retry&&old.failed))return old;
    if(old){
      old.retired=true;
      if(!old.visible)old.texture?.dispose();
    }
    const slot={key};
    slots.set(id,slot);
    slot.ready=load(key).then(texture=>{
      if(slots.get(id)!==slot){texture.dispose();return}
      slot.texture=texture;
      onReady?.(id,slot);
    }).catch(()=>{slot.failed=true});
    return slot;
  }
  function clear(){
    for(const slot of slots.values())slot.texture?.dispose();
    slots.clear();
  }
  return {request,clear};
}

async function decode(key){
  const image=new Image();
  image.src=sources[key];
  await image.decode();
  const texture=new T.Texture(image);
  texture.colorSpace=T.SRGBColorSpace;
  texture.generateMipmaps=false;
  texture.minFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

// Reproject the camera ray onto the road below the car and the skyline
// beyond it. The 45° source lens gives the dolly room to move at both ends.
const origin=new T.Vector3(5,1.22,-6.3);
function backdrop(){
  const reference=new T.PerspectiveCamera(45,16/9,.1,100);
  reference.position.copy(origin);
  reference.lookAt(.9,.575,.58);
  reference.updateMatrixWorld();
  const uniforms={
    image:{value:null},others:{value:Array(layerLimit-1).fill(null)},
    weights:{value:new Float32Array(layerLimit)},ground:{value:new Float32Array(layerLimit)},
    offset:{value:new T.Vector3()},
    basis:{value:new T.Matrix3().setFromMatrix4(reference.matrixWorldInverse)},
    lens:{value:new T.Vector2()}
  };
  const surface=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    depthTest:false,depthWrite:false,uniforms,
    vertexShader:`
      uniform mat3 basis;
      uniform vec2 lens;
      varying vec3 ray,sight;
      void main(){
        vec3 v=vec3(position.xy*lens,-1.);
        ray=basis*(v*mat3(viewMatrix));
        // Screen-space crop and optical centre can differ on a wide display.
        vec2 zoom=vec2(projectionMatrix[0].x,projectionMatrix[1].y);
        sight=vec3((position.xy+projectionMatrix[2].xy)/zoom,-1.)*mat3(viewMatrix);
        gl_Position=vec4(position.xy,1.,1.);
      }`,
    fragmentShader:`
      uniform mat3 basis;
      uniform vec3 offset;
      uniform sampler2D image;
      uniform sampler2D others[${layerLimit-1}];
      uniform float weights[${layerLimit}], ground[${layerLimit}];
      varying vec3 ray,sight;
      // Contact darkening on the ground, including the nose overhang and
      // the four wheel patches. All distances are in car-local metres.
      float contact(vec2 p,vec2 halfSize,float blur){
        vec2 q=max(abs(p)-halfSize,vec2(0.));
        return 1.-smoothstep(0.,blur,length(q));
      }
      float shadow(vec2 p){
        float floorShadow=contact(p-vec2(-.06,.2),vec2(.77,1.29),.43);
        float wing=contact(p+vec2(.01,2.37),vec2(.88,.16),.19);
        float wheel=contact(vec2(abs(p.x)-.82,abs(p.y-.11)-1.74),vec2(.14,.07),.2);
        return max(.8*wheel,max(.52*wing,.7*floorShadow));
      }
      vec2 plate(vec3 dir){
        vec2 d=dir.xy/(-dir.z*vec2(1.47276,.82843));
        // Roll off the outer margin on taller displays. Clamping would
        // drag a single row of pixels across the road at full sway.
        vec2 edge=max(abs(d)-.42,0.);
        return .5+d-sign(d)*edge*edge/(.08+edge);
      }
      vec3 sampleLayer(sampler2D map,vec2 sky,vec2 road,float floorMask,float shade){
        return texture2D(map,mix(sky,road,floorMask)).rgb*(1.-shade*floorMask);
      }
      void main(){
        float down=-dot(ray,basis[1]);
        float range=down*smoothstep(.01,.08,down)/(1.22+offset.y);
        float shade=0.;
        if(sight.y<-.06)shade=shadow(cameraPosition.xz-sight.xz*cameraPosition.y/sight.y);
        vec2 sky=plate(ray),road=plate(ray+basis*offset*range);
        vec3 colour=weights[0]*sampleLayer(image,sky,road,ground[0],shade);
        ${Array.from({length:layerLimit-1},(_,i)=>
          `if(weights[${i+1}]>0.)colour+=weights[${i+1}]*sampleLayer(others[${i}],sky,road,ground[${i+1}],shade);`).join('\n')}
        gl_FragColor=vec4(colour,1.);
        #include <colorspace_fragment>
      }`
  }));
  surface.frustumCulled=false;
  surface.renderOrder=-100;
  return {surface,uniforms};
}

// Key, sky, bounce, edge and reflection levels. The paint still uses the
// actual Garage material, including metallic trim, carbon and tyre decals.
const light={
  dry:    [0xffefdb,3.1,0xd9edff,0xc3a793,1.38,0xffe9c2,2.1,.55],
  golden: [0xffad62,2.9,0xffd3ba,0xe99a71,1.12,0xffb554,4.2,.45],
  wet:    [0xc6e4ff,1.9,0x82baff,0x65728f,1.04,0xc3eaff,3.1,.48],
  canyon: [0xffe2be,3.2,0xd1e6ff,0xffad83,1.42,0xffce9a,2.6,.8],
  fjord:  [0xf7fbff,3.3,0xb3ddff,0xc6eafa,1.5,0xe4faff,2.8,.82],
  station:[0xf6faff,3.6,0xb7d9ff,0x284e99,.8,0x90c8ff,4.3,.44],
  day:    [0x99faff,2.8,0x7cecff,0x14637d,1.7,0x8effee,4.4,.56],
  aurora: [0x83dcff,1.9,0x4883ee,0x185989,1.3,0x62ffcf,3.8,.36]
};

// The real Home grid stays on screen for its own circuit. Only at its
// boundary, composite this frame's moving grid over the matching preview.
// Copy on the GPU before clearing, never read pixels back to the CPU.
function homeLayer(renderer,scene){
  const uniforms={picture:{value:null},opacity:{value:0}};
  const surface=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms,transparent:true,depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:'varying vec2 v;uniform sampler2D picture;uniform float opacity;void main(){gl_FragColor=vec4(texture2D(picture,v).rgb,opacity);}'
  }));
  // Draw after rain and all transparent equipment.
  surface.frustumCulled=false;
  surface.renderOrder=10000;
  const last=new T.Group();
  last.renderOrder=10000;
  last.add(surface);
  scene.add(last);
  function release(){
    uniforms.picture.value?.dispose();
    uniforms.picture.value=null;
    surface.visible=false;
  }
  release();
  function capture(alpha){
    if(!alpha){if(surface.visible)release();return}
    const {width,height}=renderer.domElement;
    const texture=uniforms.picture.value;
    if(!texture||texture.image.width!==width||texture.image.height!==height){
      release();
      uniforms.picture.value=new T.FramebufferTexture(width,height);
    }
    renderer.copyFramebufferToTexture(uniforms.picture.value);
    uniforms.opacity.value=alpha;
    surface.visible=true;
  }
  return {capture,release};
}

const palette=Object.fromEntries(Object.entries(light).map(([id,[sun,k,above,below,h,edge,r,env]])=>
  [id,{sun:new T.Color(sun).multiplyScalar(k),above:new T.Color(above).multiplyScalar(h),
    below:new T.Color(below).multiplyScalar(h),edge:new T.Color(edge).multiplyScalar(r),env}]));

function stage(renderer,world,settings){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(37,1,.05,80),look=new T.Vector3();
  const sky=new T.HemisphereLight(),key=new T.DirectionalLight(),rim=new T.DirectionalLight();
  key.position.set(3,6,-4);
  rim.position.set(-3,2,4);
  const {surface,uniforms}=backdrop();
  const grid=homeLayer(renderer,scene),rain=createRain(scene,true);
  const blend=menuBlend(),tint=new T.Color();
  scene.add(surface,sky,key,rim);
  // Reuse the filtered sky that Home already owns. No synchronous room
  // render or second reflection probe on the first Race click.
  scene.environment=world.environment;
  const car=createPreviewCar(settings);
  scene.add(car.root);
  function prepare(id){
    if(!id){
      // Precompile the panorama, rainfall and final overlay too.
      renderer.compile(scene,camera);
    }else{
      renderer.compile(car.prepare(id),camera,scene);
    }
    // This idle pass may never draw. Submit links before a quick race start
    // can delete the programs in the same batch on parallel shader drivers.
    renderer.getContext().flush();
  }
  function draw(selection,time,dt,still,home,road,initial){
    scene.environment=world.environment;
    const layers=blend.advance(selection,still?blendSeconds:dt);
    camera.aspect=innerWidth/innerHeight;
    menuCamera(camera,look,time);
    const crop=Math.min(Math.tan(camera.fov*Math.PI/360),.60/camera.aspect);
    uniforms.lens.value.set(crop*camera.aspect,crop);
    uniforms.offset.value.copy(camera.position).sub(origin);
    uniforms.image.value=selection.slot.texture;
    uniforms.others.value.fill(null);
    uniforms.weights.value.fill(0);
    key.color.set(0);rim.color.set(0);sky.color.set(0);sky.groundColor.set(0);
    scene.environmentIntensity=0;
    let rainfall=0;
    for(let i=0;i<layers.length;i++){
      const {id,lighting,slot,weight}=layers[i];
      if(i)uniforms.others.value[i-1]=slot.texture;
      uniforms.weights.value[i]=weight;
      uniforms.ground.value[i]=Number(roads.has(id));
      const scheme=lighting==='day'&&id!=='dive'?id:lighting;
      const source=palette[scheme]??palette.dry;
      key.color.add(tint.copy(source.sun).multiplyScalar(weight));
      sky.color.add(tint.copy(source.above).multiplyScalar(weight));
      sky.groundColor.add(tint.copy(source.below).multiplyScalar(weight));
      rim.color.add(tint.copy(source.edge).multiplyScalar(weight));
      scene.environmentIntensity+=weight*source.env;
      if(lighting==='wet')rainfall+=weight;
    }
    car.update(road?.id??selection.id,road?.lighting??selection.lighting,time,initial?undefined:dt,still,home);
    rain.visible=rainfall>0;
    if(rain.visible)rain.update({dt,t:time,camera,quality:settings.quality,menu:true,race:{surface:{rain:rainfall}}});
    grid.capture(home);
    renderer.info.reset();
    renderer.render(scene,camera);
    return layers.length===1&&car.settled;
  }
  function reset(){
    grid.release();
    blend.clear();
    uniforms.image.value=null;
    uniforms.others.value.fill(null);
    car.park();
  }
  function dispose(){
    reset();
    car.stop();
    scene.environment=null;
    releaseScene(scene,world);
  }
  return {draw,prepare,dispose,reset,restore:car.restore,warmGarage:car.warmGarage};
}

export function circuitPreview(renderer,scene,settings,homeKey){
  const backlog=new Map(),uploads=new Map(),prepared=new Set();
  const images=previewImages(decode,(id,slot)=>{
    uploads.set(id,slot);
    schedule();
  });
  let view,selection,current,failed=false,idle,home=1,priority;
  function ensure(){
    return view??=stage(renderer,scene,settings);
  }
  // Service one item at a time between frames. A direction change can
  // reprioritise a pending view without waiting for a tour of all seven.
  function schedule(){
    if(idle!==undefined||failed)return;
    idle=requestIdleCallback(deadline=>{
      idle=undefined;
      if(!deadline.didTimeout&&deadline.timeRemaining()<3){schedule();return}
      try{
        const first=backlog.entries().next().value;
        if(first){
          const [id,lighting]=first;
          backlog.delete(id);
          if(keyFor(id,lighting)!==homeKey?.())images.request(id,lighting);
        }else if(!view){
          ensure().prepare();
        }else if(uploads.size){
          const [id,slot]=uploads.entries().next().value;
          uploads.delete(id);
          if(!slot.retired)renderer.initTexture(slot.texture);
        }else{
          const next=[priority,'azur','canyon','orbit','dive'].find(id=>id&&!prepared.has(id));
          if(!next)return;
          ensure().prepare(next);
          prepared.add(next);
          if(roads.has(next))for(const id of roads)prepared.add(id);
          if(next==='canyon'||next==='fjord'){prepared.add('canyon');prepared.add('fjord')}
        }
        schedule();
      }catch(error){console.warn('Menu preparation skipped',error)}
    },{timeout:250});
  }
  function warm(id,lighting){
    priority??=id;
    backlog.set(id,lighting);
    schedule();
  }
  // Rebuilding Home after a special race creates a new grid, but that
  // grid has never been shown. Start directly on the selected panorama.
  let initial=false;
  function prepareReturn(id,lighting){
    initial=true;
    return images.request(id,lighting).ready;
  }
  function select(id,lighting){
    if(failed)clear();
    priority=id;
    const key=keyFor(id,lighting);
    backlog.delete(id);
    if(selection?.key===key&&!selection.slot?.retired&&!selection.slot?.failed)return;
    selection={id,lighting,key};
    if(key!==homeKey?.())selection.slot=images.request(id,lighting,true);
    schedule();
  }
  function draw(t,dt,drawRoad,returning=false){
    const key=homeKey?.();
    const onRoad=key&&(returning||key===selection?.key);
    if(!onRoad&&(!selection||failed))return null;
    if(!onRoad&&!selection.slot)selection.slot=images.request(selection.id,selection.lighting);
    if(!onRoad&&selection.slot.failed)return null;
    const still=reducedMotion();
    const time=still?0:t;
    const ready=onRoad||selection.slot.texture;
    // The player may change selection before a replacement plate decodes.
    // Keep the selected poster until the first live frame can take over.
    if(initial&&!ready)return null;
    const first=initial;
    initial=false;
    if(first&&!onRoad)home=0;
    if(ready&&!onRoad)current=selection;
    // A late decode leaves the last view and its camera running.
    const target=ready?!!onRoad:!current;
    const delta=still?1:dt/blendSeconds;
    home=key?T.MathUtils.clamp(home+(target?delta:-delta),0,1):0;
    const mix=T.MathUtils.smoothstep(home,0,1);
    if(mix>0){
      if(current)view?.restore(key.endsWith('-wet'));
      drawRoad();
    }
    if(!current||mix===1){
      if(current)view?.reset();
      current=null;
      return onRoad?key:'pending';
    }
    try{
      const [id,lighting]=onRoad?key.split('-'):[];
      const settled=ensure().draw(current,time,dt,still,mix,onRoad?{id,lighting}:null,first);
      return ready&&settled&&!mix?current.key:'pending';
    }catch(error){
      console.warn('Circuit preview unavailable',error);
      clear();
      failed=true;
      return null;
    }
  }
  function clear(){
    if(idle!==undefined)cancelIdleCallback(idle);
    idle=undefined;
    backlog.clear();uploads.clear();prepared.clear();priority=null;
    selection=current=null;
    initial=false;failed=false;home=1;
    view?.dispose();
    view=null;
    images.clear();
  }
  return {select,draw,clear,warm,prepareReturn,preload:warm,warmGarage:()=>view?.warmGarage(),
    get offGrid(){return !!current&&home===0},
    get returning(){return !!current||initial}
  };
}
