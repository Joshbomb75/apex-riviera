// Choose circuit uses the existing WebGL context. Only the foreground is
// live. The distant scenery comes from the game's own car-free cameras.
import * as T from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {createPreviewCar} from './previewCar.js';
import {createRain} from './rain.js';
import {releaseScene} from './sceneResources.js';

const sources=typeof RIVIERA_BACKDROPS==='undefined'?{}:RIVIERA_BACKDROPS;
const roads=new Set(['azur','summit','dune']);
const keyFor=(id,lighting)=>id+'-'+(lighting==='changing'?'dry':lighting);

// Only one texture per circuit can be resident. Replacing a slot also
// invalidates pending work, including across Garage and race transitions.
export function previewImages(load){
  const slots=new Map();
  function request(id,lighting){
    const key=keyFor(id,lighting);
    const old=slots.get(id);
    if(old?.key===key)return old;
    old?.texture?.dispose();
    const slot={key};
    slots.set(id,slot);
    load(key).then(texture=>{
      if(slots.get(id)===slot)slot.texture=texture;
      else texture.dispose();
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
    image:{value:null},ground:{value:false},offset:{value:new T.Vector3()},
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
      uniform bool ground;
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
      void main(){
        vec3 dir=ray;
        float shade=0.;
        if(ground){
          float down=-dot(ray,basis[1]);
          float range=down*smoothstep(.01,.08,down)/(1.22+offset.y);
          dir+=basis*offset*range;
          if(sight.y<-.06)shade=shadow(cameraPosition.xz-sight.xz*cameraPosition.y/sight.y);
        }
        vec2 uv=vec2(.5)+dir.xy/(-dir.z*vec2(1.47276,.82843));
        gl_FragColor=vec4(texture2D(image,uv).rgb*(1.-shade),1.);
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

function stage(renderer,settings){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(37,1,.05,80);
  const car=createPreviewCar(settings),rain=createRain(scene,true);
  const sky=new T.HemisphereLight(),key=new T.DirectionalLight(),rim=new T.DirectionalLight();
  key.position.set(3,6,-4);
  rim.position.set(-3,2,4);
  const {surface,uniforms}=backdrop();
  scene.add(surface,car.root,sky,key,rim);
  // A single small filtered reflection map gives the bodywork a continuous
  // highlight even when the selected track has no lighting probe yet.
  const room=new RoomEnvironment(),filter=new T.PMREMGenerator(renderer);
  const glints=filter.fromScene(room,0,.1,100,{size:64});
  room.dispose();
  filter.dispose();
  scene.environment=glints.texture;
  // Build the other bodies one per idle turn. Moving straight to any
  // discipline still works before its idle callback has run.
  const cold=['canyon','orbit','dive','azur'];
  let idle;
  function prepare(){
    const id=cold.shift();
    if(id)car.prepare(id);
    if(cold.length)idle=requestIdleCallback(prepare);
  }
  idle=requestIdleCallback(prepare);
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  function draw(id,lighting,slot,t){
    const time=still?0:t;
    const a=time*.22;
    const aspect=innerWidth/innerHeight;
    const lens=Math.max(.346,.614/aspect);
    camera.aspect=aspect;
    camera.fov=T.MathUtils.radToDeg(2*Math.atan(lens));
    camera.position.copy(origin);
    camera.position.x+=.28*Math.sin(a);
    camera.position.y+=.145*Math.sin(.8*a);
    camera.position.z+=.21*Math.cos(a);
    camera.lookAt(.9,.575,.58);
    // Keep the car to the right of the circuit list at ultrawide ratios.
    camera.filmOffset=-Math.max(0,aspect*lens-.614)*.30*camera.getFilmWidth();
    camera.updateProjectionMatrix();
    const crop=Math.min(.346,.635/aspect);
    uniforms.lens.value.set(crop*aspect,crop);
    uniforms.offset.value.copy(camera.position).sub(origin);
    uniforms.ground.value=roads.has(id);
    uniforms.image.value=slot.texture;
    surface.visible=!!slot.texture;
    const scheme=lighting==='day'&&id!=='dive'?id:lighting;
    const [direct,k,above,below,h,edge,r,env]=light[scheme]??light.dry;
    key.color.set(direct);key.intensity=k;
    sky.color.set(above);sky.groundColor.set(below);sky.intensity=h;
    rim.color.set(edge);rim.intensity=r;
    scene.environmentIntensity=env;
    scene.background=slot.texture?null:sky.color.clone().multiplyScalar(.08);
    car.update(id,lighting,time);
    rain.visible=lighting==='wet';
    if(rain.visible)rain.update({dt:0,t:time,camera,quality:settings.quality,menu:true,race:{}});
    renderer.info.reset();
    renderer.render(scene,camera);
  }
  function dispose(keep){
    cancelIdleCallback(idle);
    car.restore();
    glints.dispose();
    uniforms.image.value=null;
    releaseScene(scene,keep);
  }
  return {draw,dispose};
}

export function circuitPreview(renderer,scene,settings){
  const images=previewImages(decode);
  let view,selection,failed=false;
  function select(id,lighting){
    selection={id,lighting,slot:images.request(id,lighting)};
  }
  function draw(t){
    if(!selection||failed)return null;
    const {id,lighting,slot}=selection;
    if(slot.failed)return null;
    try{
      view??=stage(renderer,settings);
      view.draw(id,lighting,slot,t);
      return slot.texture?slot.key:'loading';
    }catch(error){
      console.warn('Circuit preview unavailable',error);
      failed=true;
      return null;
    }
  }
  function clear(){
    selection=null;
    failed=false;
    images.clear();
    view?.dispose(scene);
    view=null;
  }
  return {select,draw,clear,warm:images.request};
}
