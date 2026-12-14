import * as T from 'three';

// Work in linear light until the last pass. Downsample highlights into a
// small glow pyramid, then integrate the camera shutter and tone map once.
export function createOptics(renderer){
  if(!renderer.extensions.has('EXT_color_buffer_float'))return null;
  const hdr=new T.WebGLRenderTarget(8,8,{
    type:T.HalfFloatType,depthTexture:new T.DepthTexture(8,8,T.UnsignedIntType)
  });
  const glow=Array.from({length:4},()=>new T.WebGLRenderTarget(8,8,{type:T.HalfFloatType,depthBuffer:false}));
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
      return min(vec3(12.),a*smoothstep(.75,2.,brightness));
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
    wet:{value:true},aspect:{value:1}
  },`
    varying vec2 v;
    uniform sampler2D src,depth,closeBloom,midBloom,wideBloom,haze;
    uniform mat4 lastFrame;
    uniform float shutter,nearby,aspect;
    uniform bool wet;
    void main(){
      vec3 col=texture2D(src,v).rgb;
      float z=texture2D(depth,v).x;
      if(shutter>0.){
        vec4 last=lastFrame*vec4(vec3(v,z)*2.-1.,1.);
        vec2 velocity=(last.xy/max(.01,last.w)*.5+.5-v)*shutter;
        float dist=.064/max(.000015,1.-z);
        // Keep the player and near cockpit in focus. Limit smearing at a cut
        // or after a slow frame and avoid pulling foreground across edges.
        velocity*=smoothstep(nearby,nearby+1.65,dist);
        float amount=length(velocity*vec2(aspect,1.));
        velocity*=min(1.,.056/max(.0001,amount));
        if(amount>.00065) {
          float weight=1.;
          for(int i=1;i<=7;i++){
            vec2 uv=v+velocity*(float(i)/7.);
            float w=smoothstep(-.003,-.0004,texture2D(depth,uv).x-z);
            col+=texture2D(src,uv).rgb*w; weight+=w;
          }
          col/=weight;
        }
      }
      vec3 spill=texture2D(closeBloom,v).rgb*.12+texture2D(midBloom,v).rgb*.095+
        texture2D(wideBloom,v).rgb*.087+texture2D(haze,v).rgb*.072;
      col+=spill*(wet?1.:.25);
      if(wet){
        col*=vec3(1.034,1.,.98);
        col=mix(vec3(dot(col,vec3(.2126,.7152,.0722))),col,1.055);
      }
      gl_FragColor=vec4(max(col,vec3(0.)),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
      gl_FragColor.rgb+=grain*.008;
    }`);
  const last=new T.Matrix4(),vp=new T.Matrix4(),prevPos=new T.Vector3();
  let previous=null;
  function resize(q,w,h){
    const samples=q>=3?4:q>=2?2:0;
    if(samples!==hdr.samples){
      hdr.dispose();
      hdr.samples=samples;
    }
    hdr.setSize(q?w:8,q?h:8);
    glow.forEach((target,i)=>{
      const scale=(q===1?5:3)*2**i;
      target.setSize(q?Math.max(1,Math.ceil(w/scale)):8,q?Math.max(1,Math.ceil(h/scale)):8);
    });
    previous=null;
  }
  function render(scene,camera,dt,settings,tag,nearby){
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
    previous=tag;
    last.copy(vp);
    quad.material=mat;
    renderer.setRenderTarget(null);
    renderer.render(quad,view);
  }
  return {resize,render};
}
