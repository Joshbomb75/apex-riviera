import * as T from 'three'
import {photo,blurScale,focusDistance,focalAngle} from './photo.js'

const {cos,sin,PI,max,min}=Math
const {smoothstep,lerp}=T.MathUtils
const V=(...args)=>new T.Vector3(...args)
const radians=PI/180
const deckEdge=kind=>kind==='flight'?10:kind==='orbit'?12:9.5

// Key the mechanism camera to the recorded actuators, including partial
// deployment, so the same pose always frames identically on reverse seeks.
// Coordinates are metres in the car frame. A flight shot pulls back and up
// before the tip clears its carriage. The other two shots travel from the
// front seal to the side mechanism and then behind the operating nozzle.
function closeUp(kind,p){
  if(kind==='flight'){
    const open=smoothstep(p.deploy,.03,.99)
    const rise=smoothstep(p.deploy,.08,.58)
    return {eye:[-3.36-1.45*open,1.63+2.85*rise,1.49+5.5*open],
      aim:[-.68*(1-open),.51+.19*rise,.42-.29*open],angle:31+12*open}
  }
  const roof=smoothstep(p.canopy,0,1)
  const pump=smoothstep(p.jets,.05,1)
  const dive=kind==='dive'
  const shutter=dive?smoothstep(p.covers,0,1):0
  // Follow the front skirt down the upright before crossing to the pumps.
  const detail=shutter*(1-pump)
  return {eye:[-3.42-.44*roof+.38*detail-.21*pump,2.3+.4*roof-.93*detail-.64*pump,
      -2.74+1.89*roof+3.94*pump-.66*detail],
    aim:[-.11-.18*roof-.39*pump-.49*detail,.89+.13*roof-.58*detail-.51*pump,.09-1.41*detail+.61*pump],
    angle:31-.8*roof+2*pump}
}

// The close-ups are on the left. Before the arm can reach a wall, ease
// onto an elevated centreline shot. Keep that angle through a wall ride
// and release it in open water or clear of the deck. Author the fallback
// here so Photo can edit exactly the same shot.
export function mechanismShot(kind,p,fieldSize=1){
  const shot=closeUp(kind,p)
  const room=deckEdge(kind)+(p.x??0)
  const height=kind==='dive'?p.depth:p.y
  const free=smoothstep(height??0,6,12)
  const blocked=(1-smoothstep(room,1.7,6.5))*(1-free)
  if(blocked){
    // Shorten the arm along its bearing. Crossing the pivot to reach
    // a fixed front or rear position would reverse a deployed close-up.
    const {eye,aim}=shot
    const reach=1-.76*blocked
    const centre=lerp(aim[0],.55,blocked)
    eye[0]=centre+(eye[0]-aim[0])*reach
    eye[1]=lerp(eye[1],4,blocked)
    eye[2]=aim[2]+(eye[2]-aim[2])*reach
    aim[0]=centre
  }
  // Reserve an elevated angle throughout a pack replay. Visibility is
  // transient when a rival ghosts or finishes alongside. Do this before
  // opening Photo so the player can still tilt and lower the camera.
  if(fieldSize>1)shot.eye[1]=max(3.8,shot.eye[1])
  return shot
}

// Convert the recorded close-up to an editable orbit about the same part.
export function mechanismFraming(kind,p,aspect,fieldSize){
  const {eye,aim,angle}=mechanismShot(kind,p,fieldSize)
  const [x,y,z]=eye.map((v,i)=>v-aim[i])
  return {pivot:aim,distance:Math.hypot(x,y,z),azimuth:Math.atan2(x,z)/radians,
    elevation:Math.atan2(y,Math.hypot(x,z))/radians,lens:min(32,18/(aspect*Math.tan(angle*radians/2)))}
}

function pose(c){
  const yaw=c.azimuth*radians,tilt=c.elevation*radians
  const y=sin(tilt),z=cos(tilt)
  const sx=sin(yaw),cz=cos(yaw)
  const [x,y0,z0]=c.pivot??[0,.69,0]
  // Pan in image space. Leave the lens on its orbit to keep the dolly
  // independent of framing, especially on the inside of a tight corner.
  return {eye:[x+sx*z*c.distance,max(.28,y0+y*c.distance),z0+cz*z*c.distance],
    aim:[x+cz*c.x-sx*y*c.y,y0+z*c.y,z0-sx*c.x-cz*y*c.y],lens:c.lens,roll:c.roll}
}

export function frameCamera(camera,models,p,kind,fieldSize){
  const car=models[0]
  const count=fieldSize??models.filter(m=>m.visible).length
  const shot=photo.active?pose(photo.state):mechanismShot(kind,p,count)
  const pivot=photo.active?photo.state.pivot:shot.aim
  const attached=xyz=>V(...xyz).applyQuaternion(car.quaternion).add(car.position)
  // Stay level about the mechanism during a wing bank or a sudden
  // touchdown. Keep the pivot attached to the actual moving part. The
  // editable Photo orbit inherits that pivot and the same world axes.
  camera.up.set(0,1,0)
  const level=kind==='flight'&&pivot
  const anchor=level&&attached(pivot)
  const world=level?xyz=>V(...xyz).sub(V(...pivot)).applyAxisAngle(camera.up,car.rotation.y).add(anchor):attached
  if(!level)camera.up.applyQuaternion(car.quaternion)
  const eye=world(shot.eye),target=world(shot.aim)
  let lift=0
  if(photo.active){
    // An edited Photo orbit can put the lens back in the path of a
    // rival or behind the wall. Clear only those immediate obstructions.
    if(!p.air){
      const edge=pivot?deckEdge(kind):8.6
      const wall=smoothstep(Math.abs(p.x+shot.eye[0]),edge-1.45,edge)
      eye.addScaledVector(camera.up,max(0,2.35-shot.eye[1])*wall)
    }
    const ray=eye.clone().sub(target)
    const n=max(.01,ray.lengthSq())
    const local=V(),toward=V()
    for(let i=1;i<models.length;i++){
      const rival=models[i]
      if(!rival.visible)continue
      local.copy(rival.position).addScaledVector(camera.up,.7).sub(target)
      const u=local.dot(ray)/n
      if(u<.11||u>1.45)continue
      const gap=local.distanceTo(toward.copy(ray).multiplyScalar(min(1,u)))
      lift=max(lift,min(4.6,1.35/u)*(1-smoothstep(gap,1.2,2.7)))
    }
    if(pivot)lift=min(lift,max(0,3.8-shot.eye[1]))
  }
  camera.position.copy(eye).addScaledVector(camera.up,lift)
  camera.lookAt(target)
  if(photo.active)photo.setPlane(camera.position.distanceTo(target))
  if(shot.roll)camera.rotateZ(shot.roll*radians)
  camera.fov=shot.lens?focalAngle(shot.lens,camera.aspect):max(shot.angle,focalAngle(32,camera.aspect))
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}

// Circle-of-confusion radius from actual linear eye depth. Bound taps by
// the resolved source blur to keep sharp foreground edges over distant lights.
// This program is compiled only on opening Photo mode, never in a timed lap.
const lensShader=`
  uniform sampler2D filmSource,depthSource;
  uniform vec4 lens;
  uniform vec2 clipZ;
  varying vec2 imageUV;
  float eyeZ(vec2 uv){
    float z=texture2D(depthSource,uv).r;
    return clipZ.x/max(clipZ.y,1.-z+z*clipZ.y);
  }
  float radius(float distanceZ){
    return min(.022,lens.y*abs(1.-lens.x/distanceZ));
  }
  void main(){
    float z=eyeZ(imageUV);
    float blur=radius(z);
    vec3 sum=texture2D(filmSource,imageUV).rgb;
    float weights=1.;
    if(blur>lens.w*.55){
      float turn=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      vec2 spin=vec2(cos(turn*6.2831853),sin(turn*6.2831853));
      for(int i=0;i<40;i++){
        spin=mat2(-.7373689,.6754903,-.6754903,-.7373689)*spin;
        float dist=blur*sqrt((float(i)+.5)/40.);
        vec2 uv=imageUV+spin*dist*vec2(lens.z,1.);
        float d=eyeZ(uv);
        float r=radius(d);
        float weight=smoothstep(dist-lens.w,dist+lens.w,r);
        if(d>z)weight=max(weight,.92);
        sum+=texture2D(filmSource,uv).rgb*weight;
        weights+=weight;
      }
    }
    gl_FragColor=vec4(sum/weights,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

let workspace
function lensPass(){
  if(workspace)return workspace
  const output=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false})
  // Low presets and WebGL implementations without float colour attachments
  // get a temporary LDR image and hardware depth buffer only while composing.
  const input=new T.WebGLRenderTarget(1,1,{samples:2,depthTexture:new T.DepthTexture(1,1)})
  const uniforms={filmSource:{value:null},depthSource:{value:null},
    clipZ:{value:new T.Vector2()},lens:{value:new T.Vector4()}}
  const view=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms,depthWrite:false,depthTest:false,
    vertexShader:'varying vec2 imageUV;void main(){imageUV=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:lensShader
  }))
  quad.frustumCulled=false
  function filter(renderer,camera,picture,depth,toScreen=false){
    const c=photo.state
    uniforms.filmSource.value=picture.texture
    uniforms.depthSource.value=depth
    uniforms.clipZ.value.set(camera.near,camera.near/camera.far)
    uniforms.lens.value.set(focusDistance(c),blurScale(c,camera.aspect),1/camera.aspect,1/picture.height)
    if(!toScreen)output.setSize(picture.width,picture.height)
    renderer.setRenderTarget(toScreen?null:output)
    renderer.render(quad,view)
    return output
  }
  photo.onClose(()=>{
    input.dispose()
    output.dispose()
    quad.material.dispose()
    quad.geometry.dispose()
    workspace=null
  })
  workspace={input,filter}
  return workspace
}

export function defocus(renderer,camera,picture,depth){
  if(!photo.active||!blurScale(photo.state,camera.aspect))return picture
  return lensPass().filter(renderer,camera,picture,depth)
}

export function renderFrame(renderer,scene,camera,optics,dt,settings,tag,nearby,frame){
  if(!photo.active){
    if(optics)optics.render(scene,camera,dt,settings,tag,nearby,frame)
    else renderer.render(scene,camera)
    return
  }
  const base=renderer.toneMappingExposure
  try{
    renderer.toneMappingExposure=base*2**photo.state.exposure
    if(optics)optics.render(scene,camera,0,settings,'still',0,frame)
    else{
      const {input,filter}=lensPass()
      input.setSize(renderer.domElement.width,renderer.domElement.height)
      renderer.setRenderTarget(input)
      renderer.render(scene,camera)
      filter(renderer,camera,input,input.depthTexture,true)
    }
    photo.after(renderer.domElement)
  }finally{
    renderer.setRenderTarget(null)
    renderer.toneMappingExposure=base
  }
}
