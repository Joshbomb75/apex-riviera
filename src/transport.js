import * as T from 'three';
import {aerialShader,aerialUniforms,updateAir} from './daylight.js';

// Half-resolution indirect lighting. Reconstruct a view-space tangent frame
// from the nearest connected surface rather than drawing the world a second
// time for normals. Store the signed change in radiance and the hit depth.
const shader=`
  varying vec2 v;
  uniform sampler2D depth,src;
  uniform vec2 pixel,nearFar;
  uniform vec4 ray;
  uniform float rain;
  uniform bool traceReflections;
  ${aerialShader}

  float distanceAt(vec2 uv){
    float z=texture2D(depth,uv).r;
    return nearFar.x/max(nearFar.y,(1.-z)+z*nearFar.y);
  }
  vec3 unproject(vec2 uv){
    return vec3((2.*uv-1.+ray.zw)*ray.xy,-1.)*distanceAt(uv);
  }
  vec3 tangentAt(vec2 uv,vec3 p,vec2 stepUV){
    vec3 a=p-unproject(uv-stepUV),b=unproject(uv+stepUV)-p;
    return abs(a.z)<abs(b.z)?a:b;
  }
  vec2 projectPoint(vec3 q){
    return .5*(1.-ray.zw-q.xy/(q.z*ray.xy));
  }
  // Follow a reflected ray through perspective depth. A hit needs a
  // front-to-back crossing, a locally plausible thickness, and agreement
  // after refinement. Misses keep the existing probes and planar mirrors.
  vec3 reflection(vec3 p,vec3 N,vec3 V,vec3 base,float facing){
    float reach=1.-smoothstep(17.,48.,-p.z);
    float sheen=pow(1.-facing,3.);
    float weight=reach*(.023+.084*sheen+rain*(.026+.148*sheen));
    // Keep deep cockpit trim and rubber from taking a mirror finish.
    weight*=.38+.62*smoothstep(.006,.091,max(base.r,max(base.g,base.b)));
    if(weight<.018||facing<.028)return vec3(0.);
    vec3 R=reflect(-V,N);
    vec3 start=p+N*(.009-.0012*p.z);
    float previousT=0.;
    float stride=clamp(-p.z*.26,.26,2.1);
    for(int i=1;i<=14;i++){
      float t=float(i);
      t=stride*t*(.093+.059*t);
      vec3 q=start+R*t;
      if(q.z>-.1)break;
      vec2 uv=projectPoint(q);
      if(max(abs(uv.x-.5),abs(uv.y-.5))>.499)break;
      float gap=-q.z-distanceAt(uv);
      if(gap>0.){
        float lo=previousT,hi=t;
        for(int j=0;j<4;j++){
          float m=(lo+hi)*.5;
          vec3 point=start+R*m;
          if(-point.z>distanceAt(projectPoint(point)))hi=m;
          else lo=m;
        }
        q=start+R*hi;
        uv=projectPoint(q);
        float thickness=.035-.017*q.z;
        float error=abs(-q.z-distanceAt(uv));
        float confidence=1.-smoothstep(.38*thickness,thickness,error);
        confidence*=1.-smoothstep(.32,.499,max(abs(uv.x-.5),abs(uv.y-.5)));
        confidence*=smoothstep(.025,.12,hi)*(1.-smoothstep(7.,14.,hi/stride));
        // Approximate a rough reflection footprint. The diffuse colour is
        // never replaced, especially on already bright reflective paint.
        vec2 s=pixel*clamp(1.+hi*.65,1.,5.)*(1.-.48*rain);
        // A ray can land on a thin fence in front of the sun. Fade out
        // where the cone straddles unrelated layers to avoid hot specks.
        float spread=max(abs(distanceAt(uv+s)+q.z),abs(distanceAt(uv-s)+q.z));
        confidence*=1.-smoothstep(.09,.38,spread/max(.5,-q.z));
        vec3 lit=texture2D(src,uv).rgb*.4+
          .15*(texture2D(src,uv+s).rgb+texture2D(src,uv-s).rgb+
              texture2D(src,uv+vec2(s.x,-s.y)).rgb+texture2D(src,uv+vec2(-s.x,s.y)).rgb);
        return (min(lit,vec3(.74+rain*1.06))-.38*base)*weight*confidence;
      }
      previousT=t;
    }
    return vec3(0.);
  }
  void main(){
    // Pick an actual input texel centre even when the output size is odd.
    vec2 uv=(floor(v/pixel)+.5)*pixel;
    vec3 p=unproject(uv);
    float d=-p.z;
    gl_FragColor=vec4(inScatter(p),min(d,65000.));
    if(d>85.)return;
    vec3 dx=tangentAt(uv,p,vec2(pixel.x,0.));
    vec3 dy=tangentAt(uv,p,vec2(0.,pixel.y));
    vec3 N=cross(dx,dy);
    float norm=length(N);
    if(norm<1e-11)return;
    N/=norm;
    vec3 V=normalize(-p);
    float facing=clamp(dot(N,V),0.,1.);
    // View-space hemisphere integral. The inner samples cover switchgear
    // and wheel arches, the outer ones walls, curbs and under-car shadows.
    float radius=clamp(.13*d,.13,1.48);
    vec2 extent=min(.5*radius/d,.088)/ray.xy;
    vec2 axis=vec2(.92388,.38268);
    float blocked=0.;
    for(int i=0;i<16;i++){
      float r=(float(i)+.5)/16.;
      vec2 sampleUV=uv+axis*extent*(.065+.895*r*r);
      // A depth fetch is nearest-neighbour. Recover the point at that
      // texel's actual centre or a sloping flat road shadows itself.
      sampleUV=(floor(sampleUV/pixel)+.5)*pixel;
      sampleUV=clamp(sampleUV,.5*pixel,1.-.5*pixel);
      vec3 h=unproject(sampleUV)-p;
      float dd=dot(h,h);
      float horizon=dot(h,N)*inversesqrt(max(dd,1e-9));
      blocked+=max(0.,horizon-.105)*max(0.,1.-dd/(radius*radius));
      axis=mat2(-.737369,.67549,-.67549,-.737369)*axis;
    }
    float occ=min(.46,.135*blocked)*(1.-smoothstep(44.,85.,d));
    vec3 base=clamp(texture2D(src,uv).rgb,vec3(0.),vec3(1.5));
    vec3 delta=-base*occ;
    if(traceReflections)delta+=reflection(p,N,V,base,facing);
    if(!any(isnan(delta))&&!any(isinf(delta)))gl_FragColor.rgb+=delta;
  }
`;

export const gatherTransport=`
  uniform sampler2D transport;
  uniform bool enhanced;
  // Four bilateral taps reject samples on the far side of a silhouette.
  // Add a small neutral weight so missing neighbours fade out gracefully.
  vec3 indirectAt(vec2 uv,float d){
    vec2 size=vec2(textureSize(transport,0));
    vec2 cell=uv*size-.5,origin=floor(cell),f=fract(cell);
    vec3 sum=vec3(0.);
    float norm=.022;
    for(int i=0;i<4;i++){
      vec2 offset=vec2(i%2,i/2);
      vec4 tap=texture2D(transport,(origin+offset+.5)/size);
      vec2 w=mix(1.-f,f,offset);
      float a=w.x*w.y*(1.-smoothstep(.009,.051,abs(tap.a-d)/d));
      sum+=tap.rgb*a;
      norm+=a;
    }
    return sum/norm;
  }
`;

export function createTransport(hdr,pass,motion){
  const output=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false,
    minFilter:T.NearestFilter,magFilter:T.NearestFilter});
  const material=pass({...aerialUniforms(),ray:motion.ray,nearFar:motion.nearFar,src:{value:null},
    depth:{value:hdr.depthTexture},pixel:{value:new T.Vector2()},traceReflections:{value:true},rain:{value:0}},shader);
  function reset(){
    material.uniforms.src.value=material.uniforms.sunShadows.value=null;
    output.setSize(1,1);
  }
  function render(renderer,quad,view,picture,rain,enabled,scene,camera,reflect=true){
    if(!enabled){
      reset();
      return null;
    }
    output.setSize(Math.ceil(hdr.width/2),Math.ceil(hdr.height/2));
    material.uniforms.pixel.value.set(1/hdr.width,1/hdr.height);
    material.uniforms.src.value=picture.texture;
    material.uniforms.rain.value=rain;
    material.uniforms.traceReflections.value=reflect;
    updateAir(material.uniforms,scene,camera);
    quad.material=material;
    renderer.setRenderTarget(output);
    renderer.render(quad,view);
    return output.texture;
  }
  render.reset=reset;
  render.dispose=()=>{
    output.dispose();
    material.dispose();
  };
  return render;
}
