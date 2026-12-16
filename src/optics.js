import * as T from 'three';
import {defocus} from './photoLens.js';
import {createTemporal,motionShader} from './temporal.js';
import {createTransport,gatherTransport} from './transport.js';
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
      // Invalid HDR samples must not poison every coarser bloom level.
      if(any(isnan(a))||any(isinf(a)))return vec3(0.);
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
  // Average the HDR scene without bloom. Mips provide a broad luminance
  // measurement and a lower-frequency image for reflections, at fixed cost.
  const field=new T.WebGLRenderTarget(192,108,{depthBuffer:false,type:T.HalfFloatType,
    generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
  const collect=pass({sceneImage:{value:null}},`
    varying vec2 v;
    uniform sampler2D sceneImage;
    void main(){
      vec2 d=vec2(.0013,.00231);
      vec3 c=texture2D(sceneImage,v+d).rgb+texture2D(sceneImage,v-d).rgb
            +texture2D(sceneImage,v+vec2(d.x,-d.y)).rgb+texture2D(sceneImage,v+vec2(-d.x,d.y)).rgb;
      if(any(isnan(c))||any(isinf(c)))c=vec3(1.);
      gl_FragColor=vec4(clamp(c*.25,vec3(0.),vec3(6.)),1.);
    }`);
  // Meter a strip of road around the vanishing point from the radiance
  // pyramid. A 1 × 1 ping-pong avoids a costly synchronous GPU readback.
  const pupils=[0,1].map(()=>new T.WebGLRenderTarget(1,1,{depthBuffer:false,type:T.HalfFloatType}));
  const sunUV={value:new T.Vector2(-1,-1)},sunEye=new T.Vector3();
  const adapt=pass({field:{value:field.texture},previous:{value:null},elapsed:{value:0},reset:{value:true},
    depth:{value:hdr.depthTexture},sunUV,disc:{value:new T.Vector2()}},`
    uniform sampler2D field,previous,depth;
    uniform vec2 sunUV,disc;
    uniform float elapsed;
    uniform bool reset;
    void main(){
      vec3 weights=vec3(.2126,.7152,.0722);
      vec3 area=textureLod(field,vec2(.50,.50),4.).rgb*.5
               +textureLod(field,vec2(.35,.53),4.).rgb*.25
               +textureLod(field,vec2(.65,.53),4.).rgb*.25;
      float target=clamp(.58+.23/sqrt(.041+dot(area,weights)),.84,1.36);
      vec2 old=texture2D(previous,vec2(.5)).rg;
      float rate=target>old.r?2.4:5.2;
      float gain=reset?target:mix(old.r,target,1.-exp(-rate*elapsed));
      // Sample the solar disk itself, ignoring bright car paint, buildings
      // and the halo silhouette. Smooth flicker through trees and fencing.
      float edge=max(abs(sunUV.x-.5),abs(sunUV.y-.5));
      float visible=0.;
      if(edge<.5){
        for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
          vec2 uv=sunUV+disc*vec2(i,j);
          visible+=step(.999999,texture2D(depth,uv).r)/9.;
        }
        visible*=smoothstep(1.4,4.8,dot(textureLod(field,sunUV,0.).rgb,weights));
        visible*=1.-smoothstep(.448,.50,edge);
        if(!reset)visible=mix(old.g,visible,1.-exp(-elapsed*28.));
      }
      gl_FragColor=vec4(gain,visible,0.,1.);
    }`);
  let pupil=0,adapting=false,collected=false;
  const temporal=createTemporal(hdr,pass);
  const transport=createTransport(hdr,pass,temporal.motion);
  const mat=pass({
    ...temporal.motion,
    sunUV,transport:{value:null},enhanced:{value:false},
    src:{value:hdr.texture},depth:{value:hdr.depthTexture},
    closeBloom:{value:glow[0].texture},midBloom:{value:glow[1].texture},
    wideBloom:{value:glow[2].texture},haze:{value:glow[3].texture},
    shutter:{value:0},rain:{value:1},
    wet:{value:true},aspect:{value:1},high:{value:true},
    meter:{value:null},evening:{value:false},dayField:{value:null},maxTaps:{value:7},heat:{value:0},time:{value:0}
  },`
    varying vec2 v;
    uniform sampler2D dayField,meter;
    uniform bool evening;
    uniform sampler2D src,depth,closeBloom,midBloom,wideBloom,haze;
    ${motionShader}
    ${gatherTransport}
    uniform float shutter,aspect,rain,heat,time;
    uniform vec2 sunUV;
    uniform bool wet,high;
    uniform int maxTaps;

    const vec3 luma=vec3(.2126,.7152,.0722);
    vec3 flare(){
      vec2 lens=vec2(aspect,1.);
      vec2 p=(v-.5)*lens, s=(sunUV-.5)*lens;
      vec2 d=p-s;
      float r=dot(d,d);
      vec3 glare=vec3(1.,.72,.39)*(.0012/(.009+r));
      glare+=vec3(.095,.067,.039)*exp(-abs(d.y)*310.-abs(d.x)*8.);
      float ghost=length(p+.64*s);
      float secondary=length(p-.32*s);
      glare+=vec3(.008,.024,.022)*(1.-smoothstep(.041,.056,ghost));
      glare+=vec3(.015,.007,.003)*(1.-smoothstep(.016,.032,secondary));
      return glare*smoothstep(.01,.16,length(s));
    }
    vec3 streak(float h){
      vec2 dx=vec2(h/aspect,0.);
      return texture2D(midBloom,v+dx).rgb+texture2D(midBloom,v-dx).rgb;
    }
    // Paired depth differences cancel the slope of a flat surface. Only
    // count concave edges within a small world-space neighbourhood.
    float crease(vec2 offset,float dist,float radius){
      float a=dist-eyeDepth(texture2D(depth,v-offset).r);
      float b=dist-eyeDepth(texture2D(depth,v+offset).r);
      float reject=smoothstep(radius*.52,radius,max(abs(a),abs(b)));
      return smoothstep(.025,.45,(a+b)/radius)*(1.-reject);
    }
    void main(){
      vec3 col=texture2D(src,v).rgb;
      float z=texture2D(depth,v).x;
      float dist=eyeDepth(z);
      float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
      if(shutter>0.){
        bool onCar;
        vec3 motion=motionAt(v,dist,onCar);
        vec2 velocity=motion.xy*shutter;
        // The scene, the chassis and each rival have distinct velocities.
        // Limit the shutter for surfaces rotating right beside the driver.
        if(onCar)velocity*=smoothstep(.85,4.25,dist);
        float amount=length(velocity*vec2(aspect,1.));
        velocity*=min(1.,.031/max(.0001,amount));
        if(motion.z>0.&&amount>.00055){
          float weight=1.;
          int taps=min(maxTaps,2+int(min(8.,amount*600.)));
          for(int i=1;i<=taps;i++){
            // Centre-weighted shutter. A small interleaved offset breaks
            // up separated samples on fences and moving wing end plates.
            float u=(float(i)-.5+.62*grain)/float(taps);
            vec2 uv=v+velocity*(u-.34);
            float other=eyeDepth(texture2D(depth,uv).x);
            float gap=abs(other-dist)/(.09+dist);
            float w=(1.-smoothstep(.045,.30,gap))*(1.-.63*abs(u*2.-1.));
            col+=texture2D(src,uv).rgb*w; weight+=w;
          }
          col/=weight;
        }
      }
      vec3 broad=texture2D(haze,v).rgb;
      if(enhanced)col=max(vec3(0.),col+indirectAt(v,dist));
      vec3 spill=texture2D(closeBloom,v).rgb*.095+texture2D(midBloom,v).rgb*.08+
        texture2D(wideBloom,v).rgb*.078+broad*.084;
      if(wet){
        // A slight horizontal component in the response of the lens to
        // bright lights. Scatter additional light in the distant rain.
        if(high)spill+=(streak(.018)+streak(.04)*.43)*vec3(.006,.008,.011);
        float air=1.-exp(-min(dist,260.)*.009);
        vec3 mist=vec3(.038,.053,.08)+min(broad,vec3(1.5))*.68;
        col=mix(col,mist,(.062+.073*rain)*air)+spill*(.90+.10*rain);
        // Cool low tones, keep neutral whites. Strengthen warm midtones
        // before ACES compresses very bright hues into the shoulder.
        float brightness=dot(col,luma);
        float warm=smoothstep(.09,.47,col.r-max(col.g,col.b));
        col*=mix(vec3(.94,.988,1.045),vec3(1.037,1.,.985),smoothstep(.015,.42,brightness));
        col*=mix(vec3(1.),vec3(1.1,.946,.968),warm);
        col=mix(vec3(dot(col,luma)),col,1.022);
      }else{
        if(high&&!enhanced&&dist<39.){
          float r=clamp(dist*.10,.044,.78);
          vec2 d=vec2(1./aspect,1.)*min(.012,.14*r/dist);
          float shade=crease(vec2(d.x,0.),dist,r)+crease(vec2(0.,d.y),dist,r)
                    +crease(d*.48,dist,r*.55)+crease(d*vec2(.48,-.48),dist,r*.55);
          col*=1.-.084*shade*(1.-smoothstep(22.,39.,dist));
        }
        // Distant desert air. Restrict to scenery on either side of the
        // racing line. Both original and refracted depths must be distant.
        if(heat>0.&&dist>145.&&abs(v.y-.5)<.18&&abs(v.x-.5)>.06){
          bool body;
          motionAt(v,dist,body);
          vec2 p=v*vec2(119.,325.);
          float wave=sin(p.x+p.y+time*3.1)+.6*sin(p.y*1.6-time*4.3+cos(p.x*2.));
          vec2 uv=v+vec2(.00034*cos(p.y+time),.00089*wave);
          float mask=smoothstep(145.,245.,min(dist,eyeDepth(texture2D(depth,uv).r)))
                    *(1.-smoothstep(.05,.18,abs(v.y-.5)))*smoothstep(.06,.13,abs(v.x-.5));
          if(!body)col=mix(col,texture2D(src,uv).rgb,heat*mask);
        }
        if(high){
          // Lift detail in deep shade and borrow colour from the surroundings.
          // Keep exposure changes modest enough to preserve the wheel display.
          vec3 around=textureLod(dayField,v,3.65).rgb;
          float lit=dot(around,luma);
          float room=smoothstep(1.5,7.,dist)*(1.-smoothstep(200.,1200.,dist));
          float shade=1.-smoothstep(.035,.46,dot(col,luma));
          vec3 bounce=min(around/(.12+lit),vec3(1.6));
          col+=room*shade*(.006+.018*min(lit,1.))*bounce;
          col*=1.+room*shade*.24*(1.-smoothstep(.13,.64,lit));
          // Soften shimmer from sub-pixel speculars while preserving glints.
          col=mix(col,min(col,vec3(3.2)+around*3.),room*.48);
          float spread=smoothstep(.85,3.6,lit);
          col+=spread*room*vec3(.045,.034,.019);
        }
        if(high){
          // Keep instrument luminance stable and protect the sun disc from
          // overexposure when leaving a long section in shadow.
          float room=smoothstep(1.35,5.,dist)*(1.-smoothstep(450.,1600.,dist));
          vec2 exposure=texture2D(meter,vec2(.5)).rg;
          col*=mix(1.,exposure.r,room*(evening?1.:.42));
          if(exposure.g>.001)col+=exposure.g*flare();
        }
        col+=spill*.28;
        float sun=smoothstep(.10,.9,dot(col,luma));
        col*=mix(vec3(.954,1.,1.083),vec3(1.032,1.,.958),sun);
        col=mix(vec3(dot(col,luma)),col,1.046);
      }
      gl_FragColor=vec4(max(col,vec3(0.)),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      // Gentle film contrast with a soft toe to retain carbon fibre detail.
      vec3 film=gl_FragColor.rgb;
      gl_FragColor.rgb+=film*(1.-film)*(film-.40)*(wet?.24:.32);
      gl_FragColor.rgb+=vec3(.004,.006,.01)*(1.-smoothstep(.0,.28,dot(film,luma)));
      gl_FragColor.rgb+=grain*.008;
    }`);
  function resize(q,w,h,profile5060=false,ultraPlus=q===3){
    // Low skips render() entirely, so release the half-size image here.
    if(!ultraPlus){
      transport.reset();
      mat.uniforms.enhanced.value=false;
      mat.uniforms.transport.value=null;
    }
    const samples=q>=3?4:q>=2?2:0;
    if(samples!==hdr.samples){
      hdr.dispose();
      hdr.samples=samples;
    }
    hdr.setSize(q?w:8,q?h:8);
    // Retain full resolution MSAA edges on the 5060 profile but start
    // bloom at quarter width. This removes ~44% of the bloom pass pixels.
    const balanced=q===2&&profile5060;
    mat.uniforms.maxTaps.value=balanced?7:q>1?9:4;
    glow.forEach((target,i)=>{
      const scale=(q===1?5:balanced?4:3)*2**i;
      target.setSize(q?Math.max(1,Math.ceil(w/scale)):8,q?Math.max(1,Math.ceil(h/scale)):8);
    });
    temporal.reset();
  }
  function render(scene,camera,dt,settings,tag,nearby,frame){
    const cut=temporal.begin(camera,frame,settings,tag);
    const day=!settings.wet&&settings.quality>=2;
    const paint=frame.models?.[0]?.userData.coat;
    if(paint){
      paint.roadRadiance.value=day&&collected?field.texture:null;
      paint.localCoat.value=day&&collected&&!cut?1:0;
    }
    renderer.setRenderTarget(hdr);
    renderer.render(scene,camera);
    const picture=defocus(renderer,camera,temporal.finish(camera,renderer,quad,view),hdr.depthTexture);
    const enhanced=settings.preset===8&&settings.quality===3;
    const damp=frame.race.surface?.damp??(settings.wet?1:0);
    mat.uniforms.enhanced.value=enhanced;
    mat.uniforms.transport.value=transport(renderer,quad,view,picture,damp,enhanced,scene,camera,settings.reflections!==0);
    if(day){
      collect.uniforms.sceneImage.value=picture.texture;
      quad.material=collect;
      renderer.setRenderTarget(field);
      renderer.render(quad,view);
    }
    const evening=day&&frame.golden===true;
    if(day){
      const u=adapt.uniforms;
      const solar=scene.userData.solar?.sun?.value;
      const air=scene.userData.atmosphere;
      sunUV.value.set(-1,-1);
      if(solar&&!air?.sky.night.value&&camera.position.y>(air?.seaLevel??-Infinity)){
        sunEye.copy(solar).transformDirection(camera.matrixWorldInverse);
        if(sunEye.z<-.05){
          const scale=.0045/-sunEye.z;
          const projection=camera.projectionMatrix.elements;
          u.disc.value.set(scale*projection[0],scale*projection[5]);
          sunEye.applyMatrix4(camera.projectionMatrix);
          sunUV.value.set(sunEye.x*.5+.5,sunEye.y*.5+.5);
        }
      }
      u.previous.value=pupils[pupil].texture;
      u.elapsed.value=dt;
      u.reset.value=cut||!adapting;
      pupil=1-pupil;
      quad.material=adapt;
      renderer.setRenderTarget(pupils[pupil]);
      renderer.render(quad,view);
    }
    adapting=day;
    mat.uniforms.evening.value=evening;
    mat.uniforms.meter.value=day?pupils[pupil].texture:null;
    collected=day;
    mat.uniforms.dayField.value=day?field.texture:null;
    quad.material=blur;
    for(let i=0;i<glow.length;i++){
      const target=glow[i];
      blur.uniforms.first.value=i===0;
      blur.uniforms.src.value=(i?glow[i-1]:picture).texture;
      blur.uniforms.offset.value.set(.54/target.width,.54/target.height);
      renderer.setRenderTarget(target);
      renderer.render(quad,view);
    }
    const u=mat.uniforms;
    u.src.value=picture.texture;
    u.rain.value=frame.race.surface?.rain??1;
    u.shutter.value=!cut&&dt>0 ? Math.min(.92,.012/dt)*settings.blur : 0;
    u.aspect.value=camera.aspect;
    u.time.value=frame.t;
    u.heat.value=frame.heat||0;
    u.wet.value=settings.wet;
    u.high.value=settings.quality>=2;
    quad.material=mat;
    renderer.setRenderTarget(null);
    renderer.render(quad,view);
    visor.render(view,frame,settings,picture.texture);
  }
  let disposed=false;
  function dispose(){
    if(disposed)return;
    disposed=true;
    visor.dispose();
    temporal.dispose();
    transport.dispose();
    for(const target of [hdr,...glow,field,...pupils])target.dispose();
    for(const material of [mat,blur,collect,adapt])material.dispose();
    quad.geometry.dispose();
  }
  return {resize,render,hdr,dispose,prepareBeads:()=>visor.prepareBeads(view)};
}
