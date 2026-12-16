import * as T from 'three';

// A low-discrepancy, zero-mean pattern in pixel units. We perturb the
// projection only for the main scene. Mirrors and reflections stay stable.
const sequence=[
  [0,-3/18],[-2/8,3/18],[2/8,-7/18],[-3/8,-1/18],
  [1/8,5/18],[-1/8,-5/18],[3/8,1/18],[0,7/18]
];
const maxCars=7;
const matrices=()=>Array.from({length:maxCars},()=>new T.Matrix4());
const centres=()=>Array.from({length:maxCars},()=>new T.Vector4());
const wingStride=6*4;

// Recover the visible surface using linear eye depth. For a static point,
// the previous pose of the camera defines its velocity. Inside each car's
// body volume, transform the actual point with the car's last rigid pose.
// Do this in view space to avoid subtracting large track coordinates in
// single precision. A quick sphere test skips the matrix on most pixels.
export const motionShader=`
  uniform vec4 ray;
  uniform vec2 jitter, nearFar;
  uniform mat4 reproject, eyeToBody[7], oldProjection[7];
  uniform vec4 carEye[7];
  uniform bool pods[7];
  uniform vec4 shoulder[7];
  uniform vec4 flapTurn[7]; // previous minus current angle, two per side
  uniform vec4 kit[84]; // current and previous 6 vec4 poses, up to 7 cars
  // Project a point into a hinge's rotating frame. The opposite wing is a
  // mirror image, so both sides share the same six uniforms per pose.
  vec3 panelPoint(vec3 point,vec4 axis,float z){
    vec2 d=point.xy-axis.xy;
    return vec3(dot(d,axis.zw),dot(d,vec2(-axis.w,axis.z)),point.z-z);
  }
  bool wingMotion(int i,inout vec4 local){
    if(abs(local.x)<.415||abs(local.x)>4.82||local.y<.13||local.y>3.5||
       local.z<-.59||local.z>2.3)return false;
    int k=i*12;
    float side=sign(local.x);
    vec3 p=vec3(abs(local.x),local.yz);
    // The radiator crown rolls over its own spindle, independently of
    // the drawer and outer panels. Reconstruct the old pose of its skin.
    vec4 joint=shoulder[i];
    vec2 arm=p.xy-vec2(1.03,.697);
    vec2 aligned=vec2(dot(arm,joint.xy),dot(arm,vec2(-joint.y,joint.x)));
    if(aligned.x<-.02&&aligned.x>-.598&&abs(aligned.y)<.053&&p.z>-.081&&p.z<.94){
      local.xy=vec2(1.03,.697)+mat2(joint.zw,-joint.w,joint.z)*aligned;
      local.x*=side;
      return true;
    }
    // The four sliding rails and their vertical lift towers are exposed
    // below the raised wing. Leave open air between the two tracks alone.
    if(p.x<1.76&&p.y<.76){
      float lane=p.z<.4?-.172-p.z:p.z-.997;
      vec2 carrier=kit[k].xy,travel=kit[k+6].xy-carrier;
      if(abs(lane)<.027&&abs(p.x-carrier.x)<.027&&p.y>.24&&p.y<carrier.y+.054){
        // Each wider barrel hides the next until it clears the .13 m lip.
        float stage=clamp(ceil((p.y-.373)*3./max(.001,carrier.y-.323)),0.,3.);
        local.xy+=vec2(side,stage/3.)*travel;
        return true;
      }
      if(abs(p.y-.415)<.038&&lane>-.018&&lane<.091){
        // MSAA can resolve depth just across a lane boundary. Reject a
        // neighbouring lane if that rail cannot reach the sample.
        float stage=lane<.0135?3.:lane<.0385?2.:lane<.0615?1.:0.;
        float stepX=(carrier.x-.425)/3.;
        float x=p.x-.425-stage*stepX;
        if(x<-.006&&stage>0.){stage-=1.;x+=stepX;}
        else if(x>.494&&stage<3.){stage+=1.;x-=stepX;}
        float centre=stage==3.?0.:.073-.023*stage;
        if(abs(lane-centre)<.018&&x>-.006&&x<(stage==3.?.11:.494)){
          local.x+=side*travel.x*stage/3.;
          return true;
        }
      }
    }
    vec4 z=kit[k+3],reach=kit[k+5];
    vec3 inner=panelPoint(p,kit[k],z.x);
    vec3 outer=panelPoint(p,kit[k+1],z.y);
    vec3 tip=panelPoint(p,kit[k+2],z.z);
    // Reject gaps between panels, the air below them and distant scenery.
    // In a partial fold, use the nearer panel plane where volumes overlap.
    vec3 q;
    int part;
    if(tip.x>-.025&&tip.x<.46&&abs(tip.y+z.w)<.063&&tip.z>-.315&&tip.z<.46){
      part=2;q=tip;
    }else{
      bool socket=inner.x>-.21&&inner.x<reach.x+.04&&abs(inner.y)<.159&&abs(inner.z-reach.z*inner.x)<.761;
      bool spar=outer.x>-.06&&outer.x<reach.y+.05&&abs(outer.y)<.176&&abs(outer.z-reach.w*outer.x)<.672;
      if(!socket&&!spar)return false;
      if(spar&&(!socket||abs(outer.y)<abs(inner.y))){part=1;q=outer;}
      else{part=0;q=inner;}
      // Sleeves telescope along the swept spar. Use the overlap stops to
      // assign the point to the exposed skin, then undo its slide.
      vec4 offsets=kit[k+4],change=kit[k+10]-offsets;
      // Undo the port or starboard flap rotation about the swept hinge
      // at 76.5% chord before translating its sleeve back along the spar.
      if(part==1&&q.x>.458){
        bool outboard=q.x>offsets.z+.450;
        float chord=outboard?.608:.696;
        float hinge=.265*chord;
        float aft=q.z-reach.w*q.x-hinge;
        if(aft>.004&&aft<.245*chord){
          float turn=flapTurn[i][(side<0.?0:2)+(outboard?1:0)];
          float c=cos(turn),s=sin(turn),inv=inversesqrt(1.+reach.w*reach.w);
          vec2 r=vec2(q.y+.021*hinge,aft*inv);
          vec2 delta=mat2(c,s,-s,c)*r-r;
          q+=vec3(-reach.w*inv*delta.y,delta.x,inv*delta.y);
        }
      }
      float slide=part==0?(q.x>.445?(q.x>offsets.x+.460?change.y:change.x):0.):
        (q.x>.458?(q.x>offsets.z+.450?change.w:change.z):0.);
      q.x+=slide;
      q.z+=slide*(part==0?reach.z:reach.w);
    }
    vec4 prev=kit[k+6+part];
    local.xy=prev.xy+mat2(prev.z,prev.w,-prev.w,prev.z)*q.xy;
    local.x*=side;
    local.z=q.z+kit[k+9][part];
    return true;
  }
  uniform int bodies;
  float eyeDepth(float z){
    return nearFar.x/max(nearFar.y,(1.-z)+z*nearFar.y);
  }
  // xy = backward motion in UV units, z = previous eye distance.
  vec3 motionAt(vec2 uv,float distanceNow,out bool onCar){
    vec4 eye=vec4((2.*uv-1.+ray.zw)*ray.xy*distanceNow,-distanceNow,1.);
    vec4 prior=reproject*eye;
    onCar=false;
    for(int i=0;i<7;i++){
      if(i>=bodies)break;
      vec3 d=eye.xyz-carEye[i].xyz;
      if(dot(d,d)>carEye[i].w)continue;
      vec4 local=eyeToBody[i]*eye;
      // Exclude the road under the wheels. The allowance for suspension
      // travel follows the floor and inclines across both axles.
      bool body=local.y>.027&&local.y<1.43&&abs(local.x)<1.08&&abs(local.z)<2.78;
      // The canopy rises above the halo and the pods extend past the tyres.
      if(pods[i]){
        if(abs(local.x)<1.61&&local.y>.16&&local.y<1.01&&local.z>-.2&&local.z<1.85)body=true;
        if(abs(local.x)<.65&&local.y>1.42&&local.y<1.65&&abs(local.z)<1.2)body=true;
      }
      if(carEye[i].w>11.&&wingMotion(i,local))body=true;
      if(body){
        prior=oldProjection[i]*local;
        onCar=true;
        break;
      }
    }
    vec2 vel=.5*prior.xy/max(prior.w,.01)+.5-uv-jitter;
    return vec3(vel,prior.w);
  }
`;

// Neighbourhood clipping in a luminance/chroma basis limits streaks behind
// the moving wheel and lights. Store linear eye depth in history alpha for
// fast disocclusion rejection, leaving offscreen history in linear HDR.
const resolveShader=motionShader+`
  varying vec2 v;
  uniform sampler2D src,depth,history;
  uniform vec2 pixel;
  uniform float trust;
  uniform bool refine;
  vec3 encode(vec3 c){
    return vec3(dot(c,vec3(.25,.5,.25)),(c.r-c.b)*.5,(c.g-(c.r+c.b)*.5)*.5);
  }
  vec3 decode(vec3 y){
    return vec3(y.x+y.y-y.z,y.x+y.z,y.x-y.y-y.z);
  }
  void main(){
    vec3 c=texture2D(src,v).rgb;
    if(any(isnan(c))||any(isinf(c)))c=vec3(0.);
    float d=eyeDepth(texture2D(depth,v).r);
    gl_FragColor=vec4(c,d);
    if(trust<=0.)return;
    bool body;
    vec3 flow=motionAt(v,d,body);
    vec2 prev=v+flow.xy;
    if(flow.z<=0.||max(abs(prev.x-.5),abs(prev.y-.5))>=.5)return;
    vec4 previous=texture2D(history,prev);
    if(any(isnan(previous))||any(isinf(previous)))return;
    float gap=abs(previous.a-flow.z)/(.018+.038*flow.z);
    if(gap>1.)return;
    vec3 centre=encode(c);
    vec3 north=encode(texture2D(src,v+vec2(0.,pixel.y)).rgb);
    vec3 south=encode(texture2D(src,v-vec2(0.,pixel.y)).rgb);
    vec3 west=encode(texture2D(src,v-vec2(pixel.x,0.)).rgb);
    vec3 east=encode(texture2D(src,v+vec2(pixel.x,0.)).rgb);
    vec3 lo=min(centre,min(min(north,south),min(east,west)));
    vec3 hi=max(centre,max(max(north,south),max(east,west)));
    vec3 mean=(north+south+west+east+centre*2.)/6.;
    if(refine){
      // A single glint must not expand the history box across an entire
      // high contrast edge. Clip against local YCoCg variance on Ultra+.
      vec3 a=encode(texture2D(src,v+pixel).rgb);
      vec3 b=encode(texture2D(src,v-pixel).rgb);
      vec3 e=encode(texture2D(src,v+vec2(pixel.x,-pixel.y)).rgb);
      vec3 f=encode(texture2D(src,v+vec2(-pixel.x,pixel.y)).rgb);
      vec3 avg=(mean*6.-centre+a+b+e+f)/9.;
      vec3 second=(centre*centre+north*north+south*south+east*east+west*west+
                   a*a+b*b+e*e+f*f)/9.;
      vec3 sigma=sqrt(max(vec3(0.),second-avg*avg));
      lo=max(lo,avg-1.42*sigma);
      hi=min(hi,avg+1.42*sigma);
    }
    vec3 midpoint=(hi+lo)*.5;
    vec3 range=(hi-lo)*.5+.001;
    vec3 old=encode(previous.rgb);
    vec3 delta=old-midpoint;
    vec3 bound=max(abs(delta)/range,vec3(1.));
    vec3 clipped=midpoint+delta/max(bound.x,max(bound.y,bound.z));
    if(any(isnan(clipped))||any(isinf(clipped)))return;
    // Fast motion, glints, particles, LEDs and mirror reflections require a
    // much shorter memory than distant scenery and stationary track edges.
    float reactive=abs(old.x-centre.x)/(.08+old.x+centre.x);
    float travel=length(flow.xy/pixel);
    float blend=trust*(1.-smoothstep(.28,1.,gap));
    blend*=1.-.79*smoothstep(.25,.94,reactive);
    blend*=1.-.65*smoothstep(1.5,38.,travel);
    if(body)blend*=.78;
    gl_FragColor=vec4(max(vec3(0.),mix(c,decode(clipped),blend)),d);
  }
`;

export function createTemporal(src,pass){
  const motion={
    nearFar:{value:new T.Vector2()},ray:{value:new T.Vector4()},jitter:{value:new T.Vector2()},
    bodies:{value:0},reproject:{value:new T.Matrix4()},eyeToBody:{value:matrices()},
    oldProjection:{value:matrices()},carEye:{value:centres()},
    pods:{value:new Int32Array(maxCars)},
    shoulder:{value:centres()},
    flapTurn:{value:new Float32Array(maxCars*4)},
    kit:{value:new Float32Array(maxCars*wingStride*2)}
  };
  const resolve=pass({
    ...motion,src:{value:src.texture},depth:{value:src.depthTexture},
    pixel:{value:new T.Vector2()},trust:{value:0},history:{value:null},refine:{value:false}
  },resolveShader);
  const buffers=Array.from({length:2},()=>new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false}));
  const previousPose=matrices();
  const visible=Array(maxCars).fill(false);
  const priorWing=Array.from({length:maxCars},()=>new Float32Array(wingStride));
  const priorFlaps=new Float32Array(maxCars*4);
  const deployed=Array(maxCars).fill(false),priorShoulder=new Float32Array(maxCars);
  const prevCamera=new T.Matrix4(),viewProjection=new T.Matrix4(),bodyWorld=new T.Matrix4();
  const prevPos=new T.Vector3(),prevRot=new T.Quaternion(),savedProjection=new T.Matrix4();
  let phase=0,index=0,lastRace=null,lastTag=null,lastTime=0,accumulating=false;
  function reset(){
    lastRace=null;
    resolve.uniforms.history.value=null;
    phase=0;
    accumulating=false;
    for(const buffer of buffers)buffer.setSize(1,1);
  }
  function begin(camera,frame,settings,tag){
    const {models,t,dt,race}=frame;
    const active=settings.quality>=2&&settings.taa!==false&&dt>0;
    const cut=lastTag!==tag||lastRace!==race||t<lastTime||t-lastTime>.2||
      prevPos.distanceTo(camera.position)>Math.max(3,dt*150)||
      Math.abs(prevRot.dot(camera.quaternion))<.982||dt<=0||dt>.12;
    if(cut||!accumulating)phase=0;
    lastRace=race;lastTag=tag;lastTime=t;
    prevPos.copy(camera.position);prevRot.copy(camera.quaternion);
    viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    motion.reproject.value.multiplyMatrices(cut?viewProjection:prevCamera,camera.matrixWorld);
    prevCamera.copy(viewProjection);
    let n=0;
    for(let i=0;i<Math.min(maxCars,models.length);i++){
      const model=models[i];
      if(!model.visible){deployed[i]=visible[i]=false;continue}
      const {wingMotion:wing,flapAngles}=model.userData;
      bodyWorld.compose(model.position,model.quaternion,model.scale);
      const eye=motion.carEye.value[n].copy(model.position).applyMatrix4(camera.matrixWorldInverse);
      if(eye.z<(wing?5.5:3.2)&&eye.z>-200){
        eye.w=wing?29:10.4;
        motion.pods.value[n]=model.userData.thrusters?1:0;
        if(wing){
          const angle=model.userData.rootPanelAngle??0;
          const prev=deployed[i]&&!cut?priorShoulder[i]:angle;
          motion.shoulder.value[n].set(Math.cos(angle),Math.sin(angle),Math.cos(prev),Math.sin(prev));
          const base=2*wingStride*n;
          motion.kit.value.set(wing,base);
          motion.kit.value.set(deployed[i]&&!cut?priorWing[i]:wing,base+wingStride);
          for(let j=0;j<4;j++){
            motion.flapTurn.value[4*n+j]=deployed[i]&&!cut?priorFlaps[4*i+j]-flapAngles[j]:0;
          }
        }
        motion.eyeToBody.value[n].copy(bodyWorld).invert().multiply(camera.matrixWorld);
        if(visible[i]&&!cut)motion.oldProjection.value[n].copy(previousPose[i]);
        else motion.oldProjection.value[n].multiplyMatrices(viewProjection,bodyWorld);
        n++;
      }
      visible[i]=true;
      if(wing){
        priorWing[i].set(wing);
        priorFlaps.set(flapAngles,4*i);
        priorShoulder[i]=model.userData.rootPanelAngle??0;
      }
      deployed[i]=!!wing;
      previousPose[i].multiplyMatrices(viewProjection,bodyWorld);
    }
    motion.bodies.value=n;
    motion.nearFar.value.set(camera.near,camera.near/camera.far);
    const {width,height}=src;
    if(!active&&accumulating)for(const buffer of buffers)buffer.setSize(1,1);
    accumulating=active;
    if(active){
      for(const buffer of buffers)buffer.setSize(width,height);
      resolve.uniforms.pixel.value.set(1/width,1/height);
      resolve.uniforms.trust.value=Math.min(.84,phase/(phase+1));
      resolve.uniforms.refine.value=settings.preset===8&&settings.quality===3;
    }
    savedProjection.copy(camera.projectionMatrix);
    const [x,y]=sequence[phase%sequence.length];
    const amount=active&&phase>0?1:0;
    motion.jitter.value.set(x*amount/width,y*amount/height);
    const projection=camera.projectionMatrix.elements;
    projection[8]+=motion.jitter.value.x*2;
    projection[9]+=motion.jitter.value.y*2;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    motion.ray.value.set(1/projection[0],1/projection[5],projection[8],projection[9]);
    return cut;
  }
  function finish(camera,renderer,quad,view){
    camera.projectionMatrix.copy(savedProjection);
    camera.projectionMatrixInverse.copy(savedProjection).invert();
    if(!accumulating)return src;
    resolve.uniforms.history.value=phase?buffers[index].texture:src.texture;
    index=1-index;
    quad.material=resolve;
    renderer.setRenderTarget(buffers[index]);
    renderer.render(quad,view);
    phase++;
    return buffers[index];
  }
  function dispose(){
    lastRace=null;
    resolve.dispose();
    for(const buffer of buffers)buffer.dispose();
  }
  return {motion,reset,begin,finish,dispose};
}
