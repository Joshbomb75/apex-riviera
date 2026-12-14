import * as T from 'three'
import {V} from './base.js'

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

export function sea(scene,grain,clock,night,detail,reflection,shoreMap){
  const size=Math.round([0,0,690,1024,1408][detail]*reflection)
  const target=size?new T.WebGLRenderTarget(size,Math.round(size*.5625),{type:T.HalfFloatType}):null
  const mirror=reflectedView()
  const uniforms={iceEdge:{value:shoreMap},seaMap:{value:grain},clock,night:{value:night},image:{value:target?.texture},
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
    shader.fragmentShader=`
      uniform sampler2D seaMap,image,iceEdge;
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
      vec2 n=-slope+.21*(wide.rg+chop.gr-1.)+.094*(ripple.rg-.5);
      vec3 waterNormal=normalize(vec3(n.x,1.,n.y));
      vec3 r=reflect(-eye,waterNormal);
      float spec=max(0.,dot(r,normalize(vec3(-.55,.34,-.71))));
      float fresnel=.037+.96*pow(1.-min(1.,abs(dot(eye,waterNormal))),4.3);
      vec3 base=mix(vec3(.004,.031,.073),vec3(.024,.31,.38),chop.r*wide.r);
      vec3 sky=mix(vec3(.29,.56,.67),vec3(.69,.87,1.),smoothstep(0.,.52,r.y));
      if(night){
        base*=.26;
        sky=vec3(.017,.048,.103)+vec3(.01,.24,.14)*wide.g;
      }
      if(strength>0.&&reflected.w>0.){
        vec2 mirrorUv=.5+.5*reflected.xy/reflected.w+n*vec2(.061,.21);
        vec2 margin=min(mirrorUv,1.-mirrorUv);
        float blend=smoothstep(.0,.09,min(margin.x,margin.y));
        sky=mix(sky,texture2D(image,mirrorUv).rgb,blend*strength);
      }
      vec3 above=mix(base,sky,fresnel);
      above+=vec3(5.,4.6,3.8)*(pow(spec,145.)+.34*pow(spec,34.))*(night?.019:1.);
      // From below, only directions within Snell's window receive
      // direct skylight. Use ripple normals for a soft critical angle.
      float window=smoothstep(.595,.731,-dot(eye,waterNormal));
      vec3 below=mix(vec3(.012,.17,.26),vec3(.58,1.,1.2),window);
      below*=.59+.68*wide.r+.41*chop.g;
      // Attenuate the bright surface through the water column, and
      // cross-fade with the sky over the same span in both directions.
      below*=exp(-max(0.,-cameraPosition.y)*vec3(.056,.022,.009));
      if(night)below*=.34;
      float foam=smoothstep(.49,.76,.28*wide.b+.47*chop.g+.22*ripple.b+.3*surface.y);
      // Crest froth curls back off the ice. Keep the contact band fixed
      // to the shelf as individual filaments drift with the swell.
      vec2 shoreUV=(uv+vec2(128.,1664.)+1.15*(wide.rg-.5))/vec2(256.,1408.);
      float edge=texture2D(iceEdge,shoreUV).r*(1.-smoothstep(117.,128.,abs(uv.x)));
      float wash=.43*wide.r+.34*chop.g+.23*ripple.g+.18*surface.y;
      float froth=smoothstep(.72,1.13,edge+wash*.65);
      foam=max(foam,froth*smoothstep(.12,.58,wash)*smoothstep(-.6,.55,cameraPosition.y));
      vec3 color=mix(below,above,smoothstep(-.4,.4,cameraPosition.y));
      diffuseColor.rgb=mix(color,vec3(.8,.94,1.),foam*(night?.16:.81));
      diffuseColor.a=mix(.11,.995,smoothstep(2.,19.,dist))+min(.07,.17*foam);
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
    const gap=Math.min(Math.abs(z+405),Math.abs(z+1535))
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
  return {reflect,dispose(){target?.dispose()}}
}
