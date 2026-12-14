import * as T from 'three';
import {createVisor} from './visor.js';

// Work in linear light until the last pass. Downsample highlights into a
// small glow pyramid, then integrate the camera shutter and tone map once.
export function createOptics(renderer){
  if(!renderer.extensions.has('EXT_color_buffer_float'))return null;
  const hdr=new T.WebGLRenderTarget(8,8,{
    type:T.HalfFloatType,depthTexture:new T.DepthTexture(8,8,T.UnsignedIntType)
  });
  const glow=Array.from({length:4},()=>new T.WebGLRenderTarget(8,8,{type:T.HalfFloatType,depthBuffer:false}));
  const visor=createVisor(renderer,hdr.texture,glow[1].texture);
  const quad=new T.Mesh(new T.PlaneGeometry(2,2));
  const view=new T.OrthographicCamera(-1,1,1,-1,0,1);
  quad.frustumCulled=false;
  const vertexShader='varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
  function pass(uniforms,fragmentShader){
    return new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,depthWrite:false,depthTest:false});
  }
  const blur=pass({src:{value:null},offset:{value:new T.Vector2()},first:{value:true}},`
    varying vec2 v;
    uniform vec2 offset;
    uniform sampler2D src;
    uniform bool first;
    vec3 tap(vec2 d){
      vec3 a=texture2D(src,v+offset*d).rgb;
      if(!first)return a;
      float brightness=max(max(a.x,a.y),a.z);
      // A soft knee around white keeps small chrome glints without making
      // every illuminated window flare as brightly as a floodlight.
      return min(vec3(10.),a*smoothstep(.86,2.2,brightness));
    }
    void main(){
      vec3 c=tap(vec2(0.))*.20;
      c+=.1*(tap(vec2(1.,1.))+tap(vec2(1.,-1.))+tap(vec2(-1.,1.))+tap(vec2(-1.,-1.)));
      c+=.1*(tap(vec2(1.,0.))+tap(vec2(-1.,0.))+tap(vec2(0.,1.))+tap(vec2(0.,-1.)));
      gl_FragColor=vec4(c,1.);
    }`);
  const mat=pass({
    src:{value:hdr.texture},depth:{value:hdr.depthTexture},
    closeBloom:{value:glow[0].texture},midBloom:{value:glow[1].texture},
    wideBloom:{value:glow[2].texture},haze:{value:glow[3].texture},
    lastFrame:{value:new T.Matrix4()},shutter:{value:0},nearby:{value:3},
    wet:{value:true},aspect:{value:1},nearFar:{value:new T.Vector2()},high:{value:true},
    maxTaps:{value:7}
  },`
    varying vec2 v;
    uniform sampler2D src,depth,closeBloom,midBloom,wideBloom,haze;
    uniform mat4 lastFrame;
    uniform float shutter,nearby,aspect;
    uniform bool wet,high;
    uniform int maxTaps;
    uniform vec2 nearFar;
    const vec3 luma=vec3(.2126,.7152,.0722);
    vec3 streak(float h){
      vec2 dx=vec2(h/aspect,0.);
      return texture2D(midBloom,v+dx).rgb+texture2D(midBloom,v-dx).rgb;
    }
    void main(){
      vec3 col=texture2D(src,v).rgb;
      float z=texture2D(depth,v).x;
      float dist=nearFar.x/max(nearFar.y,1.-z+z*nearFar.y);
      float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
      if(shutter>0.){
        vec4 last=lastFrame*vec4(vec3(v,z)*2.-1.,1.);
        vec2 velocity=(last.xy/max(.01,last.w)*.5+.5-v)*shutter;
        // Keep the player and near cockpit in focus. Limit smearing at a cut
        // or after a slow frame and avoid pulling foreground across edges.
        velocity*=smoothstep(nearby,nearby+1.65,dist);
        float amount=length(velocity*vec2(aspect,1.));
        velocity*=min(1.,.042/max(.0001,amount));
        if(amount>.00065) {
          float weight=1.;
          int taps=min(maxTaps,2+int(min(6.,amount*500.)));
          for(int i=1;i<=taps;i++){
            vec2 uv=v+velocity*((float(i)+.52*grain)/float(taps));
            float w=smoothstep(-.003,-.0004,texture2D(depth,uv).x-z);
            col+=texture2D(src,uv).rgb*w; weight+=w;
          }
          col/=weight;
        }
      }
      vec3 broad=texture2D(haze,v).rgb;
      vec3 spill=texture2D(closeBloom,v).rgb*.095+texture2D(midBloom,v).rgb*.08+
        texture2D(wideBloom,v).rgb*.078+broad*.084;
      if(wet){
        // A slight horizontal component in the response of the lens to
        // bright lights. Scatter additional light in the distant rain.
        if(high)spill+=(streak(.018)+streak(.04)*.43)*vec3(.006,.008,.011);
        float air=1.-exp(-min(dist,260.)*.009);
        vec3 mist=vec3(.038,.053,.08)+min(broad,vec3(1.5))*.68;
        col=mix(col,mist,.135*air)+spill;
        // Cool low tones, keep neutral whites. Strengthen warm midtones
        // before ACES compresses very bright hues into the shoulder.
        float brightness=dot(col,luma);
        float warm=smoothstep(.09,.47,col.r-max(col.g,col.b));
        col*=mix(vec3(.94,.988,1.045),vec3(1.037,1.,.985),smoothstep(.015,.42,brightness));
        col*=mix(vec3(1.),vec3(1.1,.946,.968),warm);
        col=mix(vec3(dot(col,luma)),col,1.022);
      }else{
        col+=spill*.22;
        float sun=smoothstep(.12,.91,dot(col,luma));
        col*=mix(vec3(.977,1.,1.025),vec3(1.016,1.,.966),sun);
      }
      gl_FragColor=vec4(max(col,vec3(0.)),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      // Gentle film contrast with a soft toe to retain carbon fibre detail.
      vec3 film=gl_FragColor.rgb;
      gl_FragColor.rgb+=film*(1.-film)*(film-.40)*(wet?.24:.155);
      gl_FragColor.rgb+=vec3(.004,.006,.01)*(1.-smoothstep(.0,.28,dot(film,luma)));
      gl_FragColor.rgb+=grain*.008;
    }`);
  const last=new T.Matrix4(),vp=new T.Matrix4(),prevPos=new T.Vector3();
  let previous=null;
  function resize(q,w,h,profile5060=false){
    const samples=q>=3?4:q>=2?2:0;
    if(samples!==hdr.samples){
      hdr.dispose();
      hdr.samples=samples;
    }
    hdr.setSize(q?w:8,q?h:8);
    // Retain full resolution MSAA edges on the 5060 profile but start
    // bloom at quarter width. This removes ~44% of the bloom pass pixels.
    const balanced=q===2&&profile5060;
    mat.uniforms.maxTaps.value=balanced?5:q>1?7:4;
    glow.forEach((target,i)=>{
      const scale=(q===1?5:balanced?4:3)*2**i;
      target.setSize(q?Math.max(1,Math.ceil(w/scale)):8,q?Math.max(1,Math.ceil(h/scale)):8);
    });
    previous=null;
  }
  function render(scene,camera,dt,settings,tag,nearby,frame){
    renderer.setRenderTarget(hdr);
    renderer.render(scene,camera);
    quad.material=blur;
    for(let i=0;i<glow.length;i++){
      const target=glow[i];
      blur.uniforms.first.value=i===0;
      blur.uniforms.src.value=(i?glow[i-1]:hdr).texture;
      blur.uniforms.offset.value.set(.54/target.width,.54/target.height);
      renderer.setRenderTarget(target);
      renderer.render(quad,view);
    }
    const u=mat.uniforms;
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    u.lastFrame.value.copy(vp).invert().premultiply(last);
    const cut=previous!==tag||camera.position.distanceTo(prevPos)>Math.max(3,dt*150);
    prevPos.copy(camera.position);
    u.shutter.value=!cut&&dt>0 ? Math.min(.92,.012/dt)*settings.blur : 0;
    u.nearby.value=nearby;
    u.aspect.value=camera.aspect;
    u.wet.value=settings.wet;
    u.nearFar.value.set(camera.near,camera.near/camera.far);
    u.high.value=settings.quality>=2;
    previous=tag;
    last.copy(vp);
    quad.material=mat;
    renderer.setRenderTarget(null);
    renderer.render(quad,view);
    if(settings.wet&&frame?.cockpit&&!frame.menu&&!frame.behind)visor(view,frame);
  }
  return {resize,render};
}
