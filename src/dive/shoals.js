// Silver cod turn close to the ice. Atlantic bluefin, which follow the
// herring into northern waters, circle farther out in the blue light.
import * as T from 'three'
import {random,V} from './base.js'
import {along} from './channel.js'
import {sample,gates,merge} from './course.js'

const {cos,sin,PI}=Math

// Loft a fusiform body from nose to tail. Each row sets x, width and
// height as fractions of the fish's length. Fins share the swimming wave.
function fish(bluefin){
  const points=[],colors=[],triangles=[]
  const ink=[.008,.026,.074],silver=[.48,.78,.94],belly=[.89,.94,.98]
  const gold=[1,.48,.055],back=bluefin?ink:[.045,.23,.26]
  const ring=bluefin?[
    [-.5,.01,.021],[-.41,.065,.066],[-.3,.098,.115],[-.15,.111,.139],
    [.02,.089,.123],[.15,.065,.083],[.26,.033,.042],[.385,.014,.017]
  ]:[
    [-.49,.012,.024],[-.38,.07,.093],[-.19,.09,.118],
    [.06,.073,.093],[.25,.037,.039],[.36,.022,.027]
  ]
  const push=(p,c)=>{points.push(...p);colors.push(...c)}
  const n=bluefin?16:8
  for(const [i,[x,w,h]] of ring.entries()){
    for(let j=0;j<n;j++){
      const a=j*PI*2/n,t=cos(a)
      push([x,h*t,w*sin(a)],t<-.29?belly:t>.38?back:silver)
      if(!i)continue
      const k=i*n+j,l=i*n+(j+1)%n
      triangles.push(k,k-n,l,l,k-n,l-n)
    }
  }
  function fin(a,b,c,color=back){
    const k=points.length/3
    push(a,color);push(b,color);push(c,color)
    triangles.push(k,k+1,k+2)
  }
  for(const d of [-1,1]){
    // Bluefin have a thin crescent tail with a long leading edge.
    if(bluefin){
      fin([.334,.009*d,0],[.51,.151*d,0],[.418,.031*d,0],ink)
      fin([.334,.009*d,0],[.418,.031*d,0],[.403,0,0],ink)
      fin([-.21,.021,.103*d],[.031,-.064,.163*d],[-.115,-.04,.103*d],ink)
      for(let i=0;i<7;i++){
        const x=.115+.031*i,y=.102-.012*i
        fin([x,d*y,0],[x+.033,d*(y+.02),0],[x+.027,d*(y-.023),0],gold)
      }
    }else{
      fin([.31,.019*d,0],[.52,.12*d,0],[.476,-.011*d,0])
      fin([-.26,.023,.09*d],[-.05,-.076,.145*d],[-.2,-.04,.08*d],gold)
    }
    fin([-.425,.035,d*.071],[-.365,.059,d*.087],[-.377,-.003,d*.086],ink)
  }
  if(bluefin){
    fin([-.22,.12,0],[-.123,.211,0],[-.021,.114,0])
    fin([-.069,.12,0],[.091,.181,0],[.063,.09,0],gold)
    fin([.027,-.107,0],[.16,-.168,0],[.116,-.088,0],gold)
  }else{
    for(const [x,h] of [[-.21,.11],[-.074,.105],[.081,.077]]){
      fin([x,h,0],[x+.054,h+.057,0],[x+.14,h-.024,0])
    }
    fin([.01,-.086,0],[.164,-.14,0],[.23,-.042,0],silver)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setIndex(triangles)
  geo.computeVertexNormals()
  return geo
}

function skin(clock,cars){
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  material.onBeforeCompile=shader=>{
    shader.uniforms.clock=clock
    shader.uniforms.hulls={value:cars}
    shader.vertexShader='uniform float clock;uniform vec3 hulls[5];\n'+shader.vertexShader
      .replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      vec3 home=instanceMatrix[3].xyz;
      // Local X points away from the guide on both sides of every bend.
      float size=length(instanceMatrix[0].xyz);
      vec3 outward=instanceMatrix[0].xyz/size;
      float large=step(1.6,size);
      float seed=dot(home,vec3(.061,.104,.071));
      // The larger school sweeps with a travelling wave. Delay each
      // turn farther down the channel and let neighbours peel off.
      float phase=mix(clock*.64+seed,clock*.35+.008*home.z+.34*sin(seed*.35),large);
      float r=mix(1.73,2.6,large);
      vec2 orbit=r*vec2(sin(phase),-.76*cos(phase));
      float scatter=0.;
      for(int i=0;i<5;i++){
        vec3 delta=home-hulls[i];
        // A passing hull above or below the septum should not
        // displace fish on the other side.
        float approach=1.-smoothstep(12.,39.,length(delta));
        approach*=1.-smoothstep(7.,12.,abs(delta.y));
        scatter=max(scatter,approach*max(0.,6.5-dot(delta,outward)-orbit.x));
      }
      float alarm=smoothstep(0.,5.,scatter);
      float turn=atan(.76*sin(phase),-cos(phase));
      turn+=alarm*1.7*sin(turn);
      float pitch=.17*cos(phase*2.)+.35*alarm*sin(13.*seed);
      mat2 dip=mat2(cos(pitch),sin(pitch),-sin(pitch),cos(pitch));
      mat2 steer=mat2(cos(turn),-sin(turn),sin(turn),cos(turn));
      objectNormal.xy=dip*objectNormal.xy;
      objectNormal.xz=steer*objectNormal.xz;
    `).replace('#include <begin_vertex>',`
      vec3 transformed=position;
      float wave=clock*(10.-4.*large+.67*sin(seed*19.))-position.x*6.-seed*3.;
      transformed.z+=smoothstep(-.24,.51,position.x)*(.112+.057*alarm)*sin(wave);
      transformed.xy=dip*transformed.xy;
      transformed.xz=steer*transformed.xz;
      transformed+=vec3(orbit.x+scatter,.37*sin(2.*phase),orbit.y)/size;
    `)
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`
      float flank=abs(dot(normalize(vViewPosition),normal));
      float flash=smoothstep(.6,.98,flank);
      totalEmissiveRadiance+=vColor*vec3(.87,1.,1.15)*(.52+1.04*flash);
    `).replace('#include <fog_fragment>',`
      #include <fog_fragment>
      #ifdef USE_FOG
        // Water also absorbs glints near the periphery of a wide lens.
        float water=smoothstep(1.5,5.,-cameraPosition.y);
        float haze=smoothstep(134.,164.,length(vViewPosition));
        gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,water*haze);
      #endif
    `)
  }
  return material
}

export function schools(scene,clock,detail){
  const rand=random(4491),tr=new T.Object3D()
  const cars=Array.from({length:5},()=>V(0,1000,0))
  const material=skin(clock,cars),groups=[]
  const cod=fish(false),tuna=fish(true),bend=gates[1].s
  // Leading edge, outside bank, counter-bend, then a shared school on
  // the ascent. Keep the interior of the gate approaches free.
  function school(s,lane,side,high,large){
    const count=large?5:[36,51,68,84,101][detail]
    const mesh=new T.InstancedMesh(large?tuna:cod,material,count)
    for(let j=0;j<count;j++){
      const lag=large?(j-2)*4:(rand()-.5)*21,offset=rand()-.5
      const t=s+lag
      const x=large?(lane===2?21:18)+offset*3:11+offset*5+sin(lag*.28)
      const y=high+offset*(large?7:4.1)+rand()*2.4-1.2+sin(lag*.17)
      tr.position.copy(along(t,lane,side*x,y))
      tr.rotation.y=sample(t).yaw+(side<0?PI:0)
      tr.scale.setScalar(large?2.61+.57*rand():.65+.6*rand())
      tr.updateMatrix()
      mesh.setMatrixAt(j,tr.matrix)
    }
    mesh.computeBoundingSphere()
    mesh.boundingSphere.radius+=18
    mesh.name=large?'Atlantic bluefin':'Atlantic cod'
    scene.add(mesh)
    groups.push(mesh)
  }
  for(const [s,lane,side,h] of [
    [510,1,1,2],[646,1,-1,2],[746,1,1,3],[853,1,-1,2],[bend-48,1,-1,1],
    [bend+51,1,1,2],[bend+167,1,1,1],[merge-78,1,1,3],
    [794,2,-1,1],[881,2,1,2],[bend-32,2,-1,2],[bend+87,2,1,3],
    [bend+181,2,-1,1],[merge-61,2,1,1],[merge+53,1,-1,2],[merge+166,1,1,2]
  ])school(s,lane,side,h,false)
  for(const [s,lane,side,h] of [
    [806,1,1,3],[bend+87,1,-1,2],[merge-120,1,1,3],
    [853,2,1,3],[bend+50,2,-1,3],[merge-150,2,1,4]
  ])school(s,lane,side,h,true)
  return (models,eye)=>{
    // Match the radial extinction in the shader. Bounds already include
    // escape motion. Allow extra space for the cockpit mirror at the rear.
    for(const group of groups){
      const {center,radius}=group.boundingSphere
      group.visible=!eye||eye.y>-5||eye.distanceToSquared(center)<(170+radius)**2
    }
    cars.forEach((p,i)=>{
      if(models[i]?.visible)p.copy(models[i].position)
      else p.set(0,1000,0)
    })
  }
}
