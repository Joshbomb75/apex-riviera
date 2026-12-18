import * as T from 'three'
import {V} from './base.js'
import {auroraLobe} from './polar-light.js'
import {waterIn,waterOut,slope,width,sample} from './course.js'

// Reflect the shore in a second perspective camera only during the short
// window where the water is in view at the slipways. Oblique near clipping
// removes all geometry below the mean water plane (Lengyel's projection).
function reflectedView(){
  const camera=new T.PerspectiveCamera(),aim=V(),normal=V(0,1,0)
  const plane=new T.Plane(),clip=new T.Vector4(),corner=new T.Vector4()
  return (source,projection)=>{
    camera.position.copy(source.position).reflect(normal)
    camera.up.set(0,1,0).applyQuaternion(source.quaternion).reflect(normal)
    source.getWorldDirection(aim).reflect(normal).add(camera.position)
    camera.lookAt(aim)
    camera.far=source.far
    camera.updateMatrixWorld()
    const view=camera.matrixWorldInverse
    camera.projectionMatrix.copy(source.projectionMatrix)
    projection.multiplyMatrices(camera.projectionMatrix,view)
    plane.set(normal,0).applyMatrix4(view)
    clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant)
    corner.set(Math.sign(clip.x),Math.sign(clip.y),1,1).applyMatrix4(source.projectionMatrixInverse)
    clip.multiplyScalar(2/clip.dot(corner))
    const m=camera.projectionMatrix.elements
    m[2]=clip.x;m[6]=clip.y;m[10]=clip.z+1;m[14]=clip.w
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    return camera
  }
}

// Only a hull that is intersecting the surface can make a bow wave.
// No frame history is needed, so scrubbing a replay immediately restores
// all five wakes at the right location, even across the lap timer seam.
export function hullWakes(trails,models,cars){
  const {smoothstep}=T.MathUtils
  let active=false
  for(const [i,trail] of trails.entries()){
    const model=models[i],car=cars?.[i]
    if(!model?.visible||!car){trail.set(0,0,0,0);continue}
    const p=model.position
    const intensity=(1-smoothstep(Math.abs(p.y),.68,4.1))*smoothstep(car.speed,3,42)
    trail.set(p.x,p.z,intensity,Math.sin(car.heading||0))
    active ||= intensity>0
  }
  return active
}

export function sea(scene,grain,clock,night,detail,reflection,shoreMap,focus){
  const farSlip=-sample(waterOut).z
  const size=Math.round([0,0,690,1024,1408][detail]*reflection)
  const target=size?new T.WebGLRenderTarget(size,Math.round(size*.5625),{type:T.HalfFloatType}):null
  const mirror=reflectedView()
  const trails=Array.from({length:5},()=>new T.Vector4())
  const uniforms={trails:{value:trails},crossing:{value:false},cells:{value:focus},iceEdge:{value:shoreMap},
    seaMap:{value:grain},clock,night:{value:night},image:{value:target?.texture},
    projection:{value:new T.Matrix4()},strength:{value:0}}
  const mat=new T.MeshBasicMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true})
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms)
    shader.vertexShader=`
      uniform float clock;
      uniform mat4 projection;
      varying vec3 surface;
      varying vec2 slope;
      varying vec4 reflected;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      vec3 transformed=position;
      vec2 xz=position.xz;
      vec3 phase=vec3(dot(xz,vec2(.28,.47))-.96*clock,
                      dot(xz,vec2(-.53,.26))+1.34*clock,
                      dot(xz,vec2(.45,1.13))-1.84*clock);
      // Reduce amplitude only over the concrete crossing. Keep the
      // simulation's waterline fixed even under a large wave crest.
      float ramp=smoothstep(5.,25.,abs(xz.x));
      vec3 wave=vec3(.36,.21,.10)*(.31+.69*ramp);
      transformed.y=dot(wave,sin(phase));
      vec3 grad=wave*cos(phase);
      slope=vec2(dot(grad,vec3(.28,-.53,.45)),dot(grad,vec3(.47,.26,1.13)));
      surface=transformed;
      reflected=projection*vec4(position,1.);
    `)
    shader.fragmentShader=auroraLobe+`
      uniform sampler2D seaMap,image,iceEdge,cells;
      uniform vec4 trails[5];
      uniform bool crossing;
      uniform float clock,strength;
      uniform bool night;
      varying vec3 surface;
      varying vec2 slope;
      varying vec4 reflected;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      vec2 uv=surface.xz;
      vec2 a=vec2(.006,-.019)*clock;
      vec4 wide=texture2D(seaMap,uv*vec2(.009,.027)+a);
      vec4 chop=texture2D(seaMap,uv.yx*.041-a);
      vec4 ripple=texture2D(seaMap,uv*.101+wide.rg*.02-a*.7);
      vec3 eye=normalize(cameraPosition-surface);
      float dist=length(cameraPosition-surface);
      // Project a Kelvin V and a pair of shorter, rolling bow shoulders
      // into the swell. Restrict the five-hull loop to the two slipways.
      float run=min(-uv.y-${waterIn.toFixed(4)},${farSlip.toFixed(4)}+uv.y);
      float turbulent=0.;
      vec2 bow=vec2(0.);
      if(crossing&&abs(run)<73.&&abs(uv.x)<24.){
        for(int i=0;i<5;i++){
          vec4 hull=trails[i];
          vec2 q=uv-hull.xy;
          q.x+=hull.w*q.y;
          float tail=q.y+2.29;
          float life=hull.z*smoothstep(-1.,.71,tail)*(1.-smoothstep(3.,29.,tail));
          float ridge=abs(q.x)-.85-.34*tail+.41*(chop.g-.5);
          float crest=life/(1.+4.*ridge*ridge);
          turbulent=max(turbulent,crest+.49*life*(1.-smoothstep(.0,1.3,ridge)));
          bow+=vec2(sign(q.x),-.34)*crest*sin(ridge*4.);
        }
      }
      vec2 n=-slope+.215*(wide.rg+chop.gr-1.)+.116*(ripple.rg-.5)+.37*bow;
      vec3 waterNormal=normalize(vec3(n.x,1.,n.y));
      vec3 r=reflect(-eye,waterNormal);
      float spec=max(0.,dot(r,normalize(vec3(-.55,.34,-.71))));
      float fresnel=.037+.96*pow(1.-min(1.,abs(dot(eye,waterNormal))),4.3);
      // Trace the transmitted ray to a shallow bed. The path through the
      // water varies with the measured grade into the Sound. Tint and bend
      // the light on the submerged concrete while the actual road, cars and
      // rocks remain visible through the transparent near surface.
      vec3 bent=refract(-eye,waterNormal,1./1.333);
      float depth=clamp(run*${Math.abs(slope(waterIn)).toFixed(5)}+surface.y,.0,22.);
      float path=depth/max(.51,-bent.y);
      vec2 floorUV=uv+bent.xz*path;
      vec3 transmission=exp(-path*vec3(.52,.169,.094));
      float sand=(1.-smoothstep(2.2,4.7,depth))*(1.-smoothstep(9.,${width/2}+.4,abs(floorUV.x)));
      vec3 light=texture2D(cells,floorUV*.049+.026*wide.rg-.17*a).rgb;
      vec3 base=mix(vec3(.002,.019,.052),vec3(.018,.23,.31),chop.r*wide.r);
      base+=vec3(.063,.36,.43)*transmission*(.24+.65*light)*sand;
      base+=vec3(.014,.087,.107)*(wide.b+chop.g)*smoothstep(.11,.48,surface.y);
      vec3 sky=mix(vec3(.29,.56,.67),vec3(.69,.87,1.),smoothstep(0.,.52,r.y));
      if(night){
        base*=.21;
        sky=vec3(.009,.031,.091)+polarSky(r,seaMap,clock);
      }
      if(strength>0.&&reflected.w>0.){
        vec2 mirrorUv=.5+.5*reflected.xy/reflected.w+n*vec2(.061,.21);
        vec2 margin=min(mirrorUv,1.-mirrorUv);
        float blend=smoothstep(.0,.09,min(margin.x,margin.y));
        sky=mix(sky,texture2D(image,mirrorUv).rgb,blend*strength*(night?.77:.94));
      }
      vec3 above=mix(base,sky,fresnel);
      above+=vec3(5.,4.6,3.8)*(pow(spec,145.)+.34*pow(spec,34.))*(night?.019:1.);
      if(night){
        float moon=max(0.,dot(r,normalize(vec3(.34,.35,-.91))));
        above+=vec3(.42,.89,1.24)*(pow(moon,164.)+.21*pow(moon,24.));
      }
      // From below, only directions within Snell's window receive
      // direct skylight. Use ripple normals for a soft critical angle.
      float window=smoothstep(.595,.731,-dot(eye,waterNormal));
      vec3 below=mix(vec3(.009,.14,.24),vec3(.58,1.,1.2),window);
      below+=vec3(.062,.31,.28)*light.g*smoothstep(.07,.23,window);
      below+=vec3(.27,.71,.75)*exp(-12.*abs(window-.41));
      below*=.59+.68*wide.r+.41*chop.g;
      // Attenuate the bright surface through the water column, and
      // cross-fade with the sky over the same span in both directions.
      below*=exp(-max(0.,-cameraPosition.y)*vec3(.056,.022,.009));
      if(night)below*=.34;
      float foam=smoothstep(.61,.86,.28*wide.b+.47*chop.g+.22*ripple.b+.39*surface.y);
      // Crest froth curls back off the ice. Keep the contact band fixed
      // to the shelf as individual filaments drift with the swell.
      vec2 shoreUV=(uv+vec2(320.,1664.)+1.15*(wide.rg-.5))/vec2(448.,1408.);
      float edge=texture2D(iceEdge,shoreUV).r*(1.-smoothstep(213.,224.,abs(uv.x+96.)));
      float wash=.43*wide.r+.34*chop.g+.23*ripple.g+.18*surface.y;
      float froth=smoothstep(.68,1.12,edge+wash*.65);
      // Ribbons stretch parallel to the ice edge. A finer cellular mask
      // cuts bubble holes through the crest, wash and aerated wheel tracks.
      vec2 flow=uv*vec2(.086,.053)+.078*wide.rg+.024*chop.gr-.41*a;
      vec3 lace=texture2D(cells,flow).rgb;
      float beads=.24+.43*ripple.g+.39*lace.b+.36*lace.g;
      float slip=1.-smoothstep(.42,4.4,abs(run+6.3*surface.y+1.61*(chop.r-.5)));
      slip*=1.-smoothstep(9.4,10.2,abs(uv.x));
      foam=max(foam,max(froth,slip)*smoothstep(.1,.59,wash));
      foam=clamp(max(foam,turbulent)*beads,0.,1.);
      above+=vec3(.026,.19,.24)*(froth+.79*turbulent)*(night?.42:1.);
      vec3 color=mix(below,above,smoothstep(-.4,.4,cameraPosition.y));
      vec3 white=night?vec3(.13,.48,.61):vec3(.82,.95,1.);
      float lit=smoothstep(-.39,.47,cameraPosition.y);
      diffuseColor.rgb=mix(color,white,foam*(.24+.72*lit));
      diffuseColor.a=min(.998,mix(.13,.996,smoothstep(2.,21.,dist))+.29*foam);
    `)
  }
  // Concentrate displacement under the driver's sight line. Independent
  // strips allow the short submerged frustum to skip distant wave crests.
  // All patches use identical edge coordinates and share the same shader.
  const water=new T.Group()
  const step=[7.5,5,3.6,2.65,1.9][detail]
  const knots=[]
  for(const [a,b,spacing] of [[-2210,-250,80],[-250,-64,12],[-64,64,step],[64,190,11]]){
    const count=Math.ceil((b-a)/spacing)
    for(let i=0;i<count;i++)knots.push(a+(b-a)*i/count)
  }
  knots.push(190)
  for(let k=0;k<9;k++){
    // Keep the distant tail separate so large bounding spheres do not
    // defeat culling of the high-detail strip around the slipways.
    const split=knots.indexOf(-250)
    for(const columns of [knots.slice(0,split+1),knots.slice(split)]){
      const geo=new T.PlaneGeometry(1,160,columns.length-1,Math.ceil(160/step))
      geo.rotateX(-Math.PI/2).translate(0,0,-330-160*k)
      const p=geo.attributes.position
      for(let i=0;i<p.count;i++)p.setX(i,columns[i%columns.length])
      const patch=new T.Mesh(geo,mat)
      patch.name='Borealis swell'
      patch.renderOrder=4
      water.add(patch)
    }
  }
  scene.add(water)
  function reflect(renderer,camera){
    const {x,y,z}=camera.position
    const gap=Math.min(Math.abs(z+waterIn),Math.abs(z+farSlip))
    uniforms.strength.value=target?T.MathUtils.smoothstep(y,.26,1.2)*
      (1-T.MathUtils.smoothstep(gap,71,136))*(1-T.MathUtils.smoothstep(Math.abs(x),12,37)):0
    if(!uniforms.strength.value)return
    const reflected=mirror(camera,uniforms.projection.value)
    const rt=renderer.getRenderTarget()
    water.visible=false
    renderer.setRenderTarget(target)
    renderer.render(scene,reflected)
    renderer.setRenderTarget(rt)
    water.visible=true
  }
  function wakes(models,cars){uniforms.crossing.value=hullWakes(trails,models,cars)}
  // Allocate the existing slipway target once while loading. Keep the
  // reflected camera and its draws confined to the live waterline.
  function prepare(renderer){if(target)renderer.initRenderTarget(target)}
  return {reflect,wakes,prepare,dispose(){target?.dispose()}}
}
