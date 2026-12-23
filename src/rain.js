import * as T from 'three';

const {sin,cos,min,max,abs,floor} = Math;
const sat = x => max(0,min(1,x));
const fract = x => x-floor(x);
const uniform = value => ({value});

// All particles in a layer share one instanced quad. Only the tyre emitters
// stream data each frame. The rain and the visor use immutable random seeds.
function layer(group,count,uniforms,vertexShader,fragmentShader,order) {
  const quad = new T.PlaneGeometry(2,2);
  const geometry = new T.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute('position',quad.attributes.position);
  geometry.instanceCount = count;
  const material = new T.ShaderMaterial({
    uniforms,vertexShader,fragmentShader,transparent:true,
    depthWrite:false,depthTest:order !== 3,toneMapped:false
  });
  const mesh = new T.Mesh(geometry,material);
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  group.add(mesh);
  return mesh;
}

function seeds(mesh,random) {
  const values = Float32Array.from({length:mesh.geometry.instanceCount*4},random);
  mesh.geometry.setAttribute('seed',new T.InstancedBufferAttribute(values,4));
}

// A repeating, world-anchored volume centred on the eye. Projecting the
// relative velocity produces vertical rain when stopped and streaks radiating
// from the vanishing point under acceleration, also in reverse-facing views.
function rainfall(group,random) {
  const time = uniform(0), motion = uniform(new T.Vector3()), intensity = uniform(1);
  const mesh = layer(group,8600,{time,motion,intensity},`
    attribute vec4 seed;
    uniform vec3 motion;
    uniform float time, intensity;
    varying vec2 uvRain;
    varying float alpha,blurred;
    void main(){
      vec3 box = vec3(42.,27.,42.);
      vec3 wind = vec3(1.26,-7.1,-.65) * (.75+seed.w*.62);
      vec3 pos = mod(seed.xyz*box + wind*time-cameraPosition,box)-box*.5;
      vec3 p = mat3(viewMatrix)*pos;
      vec3 v = mat3(viewMatrix)*(wind-motion);
      float z = max(.5,-p.z);
      vec2 projected = v.xy + p.xy*v.z/z;
      vec2 axis = normalize(projected + vec2(.0001,0.));
      // Out-of-focus droplets near the lens spread out and soften. Restrict
      // their footprint when accelerating to keep the track readable.
      blurred=(1.-smoothstep(.6,3.25,z))*smoothstep(.35,.92,seed.w);
      float width = min(.018,.003+z*.0008)+blurred*.009;
      vec2 halfTrail = .006*projected+axis*width*(1.7-.63*blurred);
      p.xy += position.y*halfTrail + position.x*vec2(axis.y,-axis.x)*width;
      uvRain = position.xy;
      alpha = (.07+.415*seed.w*seed.w)*intensity*(1.-.72*blurred);
      alpha *= smoothstep(.65,3.,-p.z)*(1.-smoothstep(7.,20.,length(pos)));
      gl_Position = projectionMatrix*vec4(p,1.);
    }`,`
    varying vec2 uvRain;
    varying float alpha,blurred;
    void main(){
      float fade = 1.-smoothstep(.03,1.,abs(uvRain.x));
      float disk=1.-smoothstep(.26,1.,dot(uvRain,uvRain));
      float coverage=mix(fade*(1.-uvRain.y*uvRain.y),disk,blurred);
      gl_FragColor = vec4(.62,.78,.97,alpha*coverage);
      #include <colorspace_fragment>
    }`,2);
  seeds(mesh,random);
  const prev = new T.Vector3(), delta = new T.Vector3();
  let lastTime;
  return ({dt,t,camera,quality,cockpit,menu,race})=>{
    const level=race.surface?.rain??1;
    mesh.geometry.instanceCount = Math.floor([2800,4700,7600,8600][quality]*Math.sqrt(level));
    time.value = t;
    intensity.value = (cockpit ? .84 : 1)*(menu ? .78 : 1)*Math.sqrt(level);
    if(lastTime !== undefined && dt>0 && t>lastTime && t-lastTime < .25){
      delta.subVectors(camera.position,prev).divideScalar(dt);
      if(delta.lengthSq() < 130*130) motion.value.lerp(delta,1-Math.exp(-dt*18));
      else motion.value.setScalar(0);
    } else if(t!==lastTime)motion.value.setScalar(0);
    prev.copy(camera.position);
    lastTime=t;
  };
}

// Bake turbulence and sparkling individual droplets into the same alpha
// texture once. Different rotation rates break up repeated silhouettes.
function mistTexture(random){
  const size = 128, values = new Uint8Array(size*size);
  const table = Float32Array.from({length:128*128},random);
  const at = (x,y)=>table[(x&127)+128*(y&127)];
  function noise(x,y){
    const i=floor(x),j=floor(y);
    let u=x-i,v=y-j;
    u*=u*(3-2*u); v*=v*(3-2*v);
    return (1-v)*((1-u)*at(i,j)+u*at(i+1,j)) + v*((1-u)*at(i,j+1)+u*at(i+1,j+1));
  }
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const x=i/size,y=j/size,r2=(x-.5)**2+(y-.5)**2;
    const plume = .52*noise(x*5,y*5)+.3*noise(x*13,y*13)+.18*noise(x*32,y*32);
    const texture = 1.9*plume-.49+random()*.14+(random()>.946 ? .48 : 0);
    values[j*size+i] = 255*sat(texture*sat(1.-4*r2)**2);
  }
  const map = new T.DataTexture(values,size,size,T.RedFormat);
  map.generateMipmaps = true;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}

// Use each wheel's contact position, including the yaw of a sliding car.
// The replay has its own surface snapshot and can be sampled identically.
function patchWater(surface,c,side,front,loads){
  const load=loads?.[c.id]?.[(front?0:2)+(side>0?1:0)]??1;
  if(!surface)return load;
  const x=side*(front?.839:.801),z=front?-1.63:1.855;
  const cs=cos(c.yaw||0),sn=sin(c.yaw||0);
  return load*surface.waterAt(c.s-z*cs-x*sn,c.x+x*cs-z*sn);
}

function spray(group,random) {
  const maxPuffs = 980;
  const mesh = layer(group,maxPuffs,{mist:uniform(mistTexture(random))},`
    attribute vec4 centre;
    attribute vec4 shape;
    varying vec2 coord;
    varying vec4 tint;
    varying float height;
    void main(){
      vec4 eye = viewMatrix*vec4(centre.xyz,1.);
      float nearFade = smoothstep(.18+centre.w*.36, .55+centre.w*.8, -eye.z);
      vec2 xy = position.xy*vec2(1.,.76);
      vec2 delta = centre.w*mat2(shape.y,shape.z,-shape.z,shape.y)*xy;
      // Soften the edge where a billboard sinks into the track. The
      // magnitude of shape.x stores local height, its sign marks the axle.
      height = (abs(shape.x)+dot(viewMatrix[1].xy,delta))/min(.29,.73*centre.w);
      eye.xy += delta;
      gl_Position = projectionMatrix*eye;
      if(nearFade==0.)gl_Position=vec4(0.,0.,2.,1.);
      coord = position.xy*.5+.5;
      float warm = step(0.,shape.x)*(1.-smoothstep(.23,1.04,centre.w));
      vec3 mistColor=mix(vec3(.26,.318,.39),vec3(.62,.248,.275),warm*.74);
      tint = vec4(mistColor,shape.w*nearFade);
    }`,`
    uniform sampler2D mist;
    varying vec2 coord;
    varying vec4 tint;
    varying float height;
    void main(){
      gl_FragColor = vec4(tint.rgb,tint.a*texture2D(mist,coord).r*smoothstep(-.03,1.,height));
      #include <colorspace_fragment>
    }`,1);
  function stream(name){
    const buffer = new T.InstancedBufferAttribute(new Float32Array(maxPuffs*4),4);
    mesh.geometry.setAttribute(name,buffer.setUsage(T.DynamicDrawUsage));
    return buffer;
  }
  const centre=stream('centre'), shape=stream('shape');
  const point = new T.Vector3();
  const jitter = Float32Array.from({length:3072},random);
  return ({models,race,quality,camera,t,cockpit,behind,tyreLoads})=>{
    let count=0;
    const jets=[6,8,15,19][quality], clouds=[10,16,27,35][quality];
    for(let i=0;i<models.length;i++){
      const model=models[i];
      if(!model.visible)continue;
      const c=race.cars[i];
      const v=c?.speed||0;
      if(v<1)continue;
      const distance=model.position.distanceTo(camera.position);
      if(distance>175)continue;
      const flow=sat((v-1)/32);
      const power=flow*(.7+.3*sat(v/66))*sat((175-distance)/70);
      // Airborne water lingers along the previous arc through the bend,
      // rather than continuing straight through barriers as the car turns.
      const curvature=(c.lateral||0)/max(64,v*v);
      const sideSlip=sin(c.beta||0),along=cos(c.beta||0);
      const wakeWind=sin(t*1.22+i*.63)*.1;
      const world=(x,y,z)=>point.set(x,y,z).applyQuaternion(model.quaternion).add(model.position);
      for(let side=-1;side<=1;side+=2){
        for(let lane=0;lane<3;lane++){
          // The long, diffuse wake is followed by two denser fans from
          // the rear and front contact patches, where spray first lifts.
          const diffuse=lane===0, front=lane===2;
          if(front && distance>36)continue;
          if(!i && (cockpit || behind) && !front)continue;
          const n=diffuse?clouds:front?Math.ceil(jets*.6):jets;
          // The two tyres can straddle standing water and the drying line.
          // Sample the same per-wheel patch used by the handling model.
          const water=patchWater(race.surface,c,side,front,tyreLoads);
          const density=water*(.62+.38*Math.sqrt(water));
          if(density<.02)continue;
          const phase=i*197+(side===1?93:0)+lane*37;
          for(let j=0;j<n && count<maxPuffs;j++){
            const h=(phase+j)*2;
            const a=jitter[h], b=jitter[h+1], d=jitter[h+4];
            const age=fract(t*(diffuse ? 2.32 : 7.6)+(j+d*.7)/n+a*.064);
            const travel=diffuse ? .15+v*.31*age : (.42+flow*1.55)*age;
            // Outward rotating trails behind each rear tyre spiral into
            // the diffuser wake. Lateral slides throw the spray obliquely.
            const swirl=age*5.35+b*3.2+i*.31;
            const radius=diffuse?age*flow*(.24+.34*d):0;
            const spread=travel*(.018+.073*a)+radius*cos(swirl);
            const drift=travel*(sideSlip+.5*curvature*travel)+wakeWind*age;
            const x=side*((front ? .84 : .8)+.09+spread+(b-.5)*.19)+drift;
            const y=diffuse ? .14+(.38+d*.87)*Math.sqrt(age)*flow+radius*sin(swirl) : .089+age*(.22+.65*b)*flow;
            const z=(front?-1.63:1.855)+(.22+travel)*along;
            const pos=world(x,y,z);
            const size=diffuse ? .46+age*(.88+flow*1.9)+a*.27 : .17+.06*a+age*.67;
            const roll=a*6.28+(b-.5)*age*2.7;
            let alpha=density*power*sat((1-age)*2.4)*sat(age*16);
            if(diffuse)alpha*=.204*22/n*(1-age*.47);
            else alpha*=(front ? .22 : .415)*11/jets;
            // Keep the next braking point and cars immediately ahead readable.
            if(cockpit)alpha*=i ? .73 : .38;
            centre.setXYZW(count,pos.x,pos.y,pos.z,size);
            shape.setXYZW(count,front ? -y : y,cos(roll),sin(roll),alpha);
            count++;
          }
        }
      }
    }
    mesh.geometry.instanceCount=count;
    mesh.visible=count>0;
    if(count){
      for(const attr of [centre,shape]){
        attr.clearUpdateRanges();
        attr.addUpdateRange(0,count*4);
        attr.needsUpdate=true;
      }
    }
  };
}

// Close up, individual water droplets catch the floodlights as they peel
// off the rear tread. Only one position and one rotation per car are sent
// to the GPU, which integrates the short ballistic arcs and exposure trails.
function flecks(group,random){
  const time=uniform(0);
  const perCar=308, maxCars=7;
  const mesh=layer(group,perCar*maxCars,{time},`
    attribute vec4 seed;
    attribute vec4 emitter;
    attribute vec4 rotation;
    attribute vec4 spray;
    attribute vec2 slip;
    uniform float time;
    varying vec2 coord;
    varying float alpha,defocus,reflection;
    vec3 rotateCar(vec3 v){
      return v+2.*cross(rotation.xyz,cross(rotation.xyz,v)+rotation.w*v);
    }
    void main(){
      float flow=emitter.w;
      float front=step(.68,seed.y);
      float wheel=fract(seed.y/.68);
      float age=fract(seed.x + time*(5.4+seed.w*3.2));
      float side=sign(wheel-mix(.5,.235,front));
      float water=front>.5?(side<0.?spray.x:spray.y):(side<0.?spray.z:spray.w);
      float rise=flow*(.54+1.52*seed.z);
      vec3 base=vec3(side*(.68+fract(wheel*2.)*.33),.052,mix(1.855,-1.63,front));
      vec3 path=vec3(side*(seed.w-.29)*flow,rise,.31+flow*(1.57+seed.z*1.58));
      path.xz=mat2(slip.y,-slip.x,slip.x,slip.y)*path.xz;
      vec3 local=base+path*age;
      local.xz+=.22*slip;
      local.y-=rise*.91*age*age;
      path.y-=1.82*rise*age;
      vec4 p=viewMatrix*vec4(emitter.xyz+rotateCar(local),1.);
      vec3 v=mat3(viewMatrix)*rotateCar(path);
      float depth=max(-p.z,.3);
      vec2 projected=v.xy+p.xy*v.z/depth;
      vec2 axis=normalize(projected+vec2(.0001,0.));
      defocus=(1.-smoothstep(.35,2.6,depth))*smoothstep(.32,.98,seed.y);
      float width=.0013+depth*.00066+.006*defocus;
      p.xy+=position.y*(projected*(.008+.01*seed.x)+axis*width)+position.x*vec2(axis.y,-axis.x)*width;
      gl_Position=projectionMatrix*p;
      coord=position.xy;
      alpha=water*flow*(.16+.39*seed.w)*smoothstep(.32,1.,depth)*(1.-smoothstep(5.,20.,depth))
        *smoothstep(.02,.18,age)*(1.-smoothstep(.33,.96,age));
      // The orange-red rain strips illuminate the water near each tyre.
      reflection=1.-smoothstep(.15,1.25,length(local-vec3(side*.58,.83,2.72)));
      alpha*=.55+.62*abs(sin(11.*age+6.*seed.z));
    }`,`
    varying vec2 coord;
    varying float alpha,defocus,reflection;
    void main(){
      float sharp=(1.-abs(coord.x))*(1.-coord.y*coord.y);
      float blurred=.42*(1.-smoothstep(.22,1.,dot(coord,coord)));
      vec3 c=mix(vec3(.71,.83,1.),vec3(1.25,.28,.17),reflection);
      gl_FragColor=vec4(c,alpha*mix(sharp,blurred,defocus));
      #include <colorspace_fragment>
    }`,2);
  seeds(mesh,random);
  function attribute(name){
    const a=new T.InstancedBufferAttribute(new Float32Array(4*maxCars),4,false,perCar);
    mesh.geometry.setAttribute(name,a.setUsage(T.DynamicDrawUsage));
    return a;
  }
  const emitter=attribute('emitter'),rotation=attribute('rotation'),spray=attribute('spray'),slip=attribute('slip');
  return ({models,race,quality,camera,t,cockpit,behind,tyreLoads})=>{
    time.value=t;
    let n=0;
    if(quality>0)for(let i=0;i<models.length && n<maxCars;i++){
      if(!models[i].visible || (!i && (cockpit||behind)))continue;
      const p=models[i].position,q=models[i].quaternion,v=race.cars[i]?.speed||0;
      if(v<3 || p.distanceToSquared(camera.position)>24*24)continue;
      emitter.setXYZW(n,p.x,p.y,p.z,sat((v-3)/41));
      rotation.setXYZW(n,q.x,q.y,q.z,q.w);
      const c=race.cars[i],surface=race.surface;
      slip.setXY(n,sin(c.beta||0),cos(c.beta||0));
      spray.setXYZW(n,
        patchWater(surface,c,-1,true,tyreLoads),patchWater(surface,c,1,true,tyreLoads),
        patchWater(surface,c,-1,false,tyreLoads),patchWater(surface,c,1,false,tyreLoads));
      n++;
    }
    mesh.visible=n!==0;
    mesh.geometry.instanceCount=n*perCar;
    if(n)emitter.needsUpdate=rotation.needsUpdate=spray.needsUpdate=slip.needsUpdate=true;
  };
}

// Small beads on the driver's visor. They settle under gravity at the grid,
// then slip up and out of the field of view as the car gathers speed.
function visor(group,random) {
  const time=uniform(0),speed=uniform(0),aspect=uniform(1);
  const mesh=layer(group,118,{time,speed,aspect},`
    attribute vec4 seed;
    varying vec2 bead;
    varying vec2 state;
    uniform float time,speed,aspect;
    void main(){
      float age=fract(time*(.24+.45*seed.z)+seed.w);
      vec2 centre=seed.xy*2.-1.;
      float drift=age*age*seed.z;
      centre += drift*vec2(speed*centre.x*.35,-.15+.36*speed);
      float edge=smoothstep(.28,.76,length(centre*vec2(1.,1.24)));
      float fade=smoothstep(.0,.09,age)*(1.-smoothstep(.76,1.,age));
      state=vec2(fade*(.12+.82*edge),seed.z);
      float r=(.0039+.009*seed.z*seed.z)*(.78+.22*age);
      vec2 offset=r*position.xy*vec2(1./aspect,1.+.38*seed.z);
      gl_Position=vec4(centre+offset,0.,1.);
      bead=position.xy;
    }`,`
    varying vec2 bead;
    varying vec2 state;
    void main(){
      vec2 p=bead;
      p.x *= 1.+.21*state.y*p.y;
      float r=length(p);
      float glint=1.-smoothstep(.05,.42,length(p-vec2(-.24,.44)));
      float rim=smoothstep(.46,.88,r)*(.26-p.y*.23);
      float shine=glint*.54+rim;
      gl_FragColor=vec4(vec3(.79,.88,1.)*smoothstep(.02,.27,shine),
        (.14+shine)*state.x*(1.-smoothstep(.77,1.,r)));
      #include <colorspace_fragment>
    }`,3);
  seeds(mesh,random);
  return ({t,camera,race,quality,cockpit,behind,menu,post})=>{
    mesh.visible=cockpit&&!behind&&!menu&&!post;
    if(!mesh.visible)return;
    mesh.geometry.instanceCount=floor([52,72,94,118][quality]*(race.surface?.rain??1));
    time.value=t;
    speed.value=sat(race.cars[0].speed/62);
    aspect.value=camera.aspect;
  };
}

export function createRain(scene,preview=false) {
  let seed=32167;
  const random=()=>((seed=seed*16807%2147483647)/2147483647);
  const group=new T.Group();
  group.name='Rain';
  group.visible=false;
  group.renderOrder=950;
  scene.add(group);
  const effects=preview?[rainfall(group,random)]:
    [spray(group,random),rainfall(group,random),visor(group,random),flecks(group,random)];
  return {
    get visible(){return group.visible},
    set visible(value){group.visible=value},
    update(frame){for(const effect of effects)effect(frame)}
  };
}
