// The film sits on the pressure canopy, outside the helmet glass. Resolve
// the wet surface after temporal AA so displaced cockpit pixels cannot
// contaminate history. No extra screen pass on a dry lap or in chase view.
import * as T from 'three'
import {distance,waterIn,waterOut} from './course.js'
import {random} from './base.js'

const {smoothstep:smooth}=T.MathUtils
export function filmAt(s){
  const p=distance(s),enter=p-waterIn,exit=p-waterOut
  const spray=smooth(enter,-5,3)*(1-smooth(enter,6,27))
  const bubbles=smooth(enter,3,18)*(1-smooth(enter,23,87))
  const sheet=smooth(exit,-14,-5)*(1-smooth(exit,-2,33))
  const beads=smooth(exit,-5,8)*(1-smooth(exit,37,157))
  return {spray,bubbles,sheet,beads}
}

export function canopyFilm(renderer,grain){
  const scene=new T.Scene(),camera=new T.Camera()
  const u={crossing:{value:0},screen:{value:null},grain:{value:grain},clock:{value:0},phase:{value:new T.Vector4()},
    runoff:{value:0},aspect:{value:1}}
  const mat=new T.ShaderMaterial({
    uniforms:u,depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      uniform sampler2D screen,grain;
      uniform float clock,aspect,crossing,runoff;
      uniform vec4 phase;
      varying vec2 st;
      // Randomly offset spherical caps in cells. Distort each normal
      // into a long tail under the pressure of the oncoming flow.
      vec3 cap(vec2 p,float slide){
        p.y+=slide;
        vec2 id=floor(p),uv=fract(p)-.5;
        vec4 h=texture2D(grain,(id+.5)/512.);
        uv-=(h.ba-.5)*.39;
        float size=.035+.21*pow(h.a,2.);
        uv.y*=.73;
        vec2 q=uv/size;
        float d=length(q);
        float rim=1.-smoothstep(.79,1.,d);
        return vec3(q*rim,rim*pow(min(d,1.),2.));
      }
      void main(){
        vec2 p=(st-.5)*vec2(aspect,1.);
        float splash=phase.x,bubbles=phase.y,sheet=phase.z,beads=phase.w;
        float t=mod(clock,2048.);
        float edge=smoothstep(.17,.63,length(p*vec2(.9,1.35)));
        vec2 flow=vec2(p.x,p.y-.84*t-.41*p.x*p.x);
        vec4 foam=texture2D(grain,flow*.37);
        vec4 wash=texture2D(grain,flow*vec2(.71,.11)+foam.rg*.019);
        // The waterline climbs to eye level on entry and drains down
        // again at the slipway. Match the band to this camera's height.
        float meniscus=p.y+crossing+.11*(wash.g-.5)+.055*(foam.b-.5);
        float line=(1.-smoothstep(.012,.091,abs(meniscus)))*max(splash,sheet);
        float front=1.-smoothstep(-.07,.21,meniscus-.09-.44*splash);
        float draining=smoothstep(.34,.67,sheet*.82+.47*edge+.35*wash.r-.29);
        float film=max(front*splash,draining*sheet);
        // Drops on the hydrophobic top coat accelerate away from the
        // sight line as we climb the ramp. Drive drift by metres travelled
        // so backing up a replay restores each individual drop.
        vec2 bead=vec2(p.x*exp(-runoff*.38),p.y-.19*p.x*p.x-.22*runoff);
        float run=runoff*runoff;
        vec3 drops=cap(bead*19.,-run*4.85)+cap(bead*47.,-run*7.1)*.68;
        vec3 air=cap(flow*20.,t*1.8)+cap(flow*51.,-t*.93)*.61;
        vec3 lens=drops*beads*(.37+.63*edge)+air*bubbles*(.48+.63*edge);
        // Keep instruments, gloves and the lower cockpit surround on
        // the dry side of the shell. Leave a sight line to the road as
        // the film thins out from the centre after the break-through.
        float glass=smoothstep(.32,.49+.06*abs(p.x),st.y);
        float clearing=mix(.44,.97,edge);
        film*=glass*clearing;
        lens*=glass;
        vec2 bend=(foam.gb+wash.gr-1.)*film*.032+lens.xy*.008;
        bend.y+=glass*.027*line*meniscus/(.048+abs(meniscus));
        vec3 c=texture2D(screen,clamp(st+bend/vec2(aspect,1.),0.,1.)).rgb;
        float white=smoothstep(.43,.79,.4*wash.g+.39*foam.b+.21*foam.a);
        vec3 froth=mix(vec3(.21,.51,.65),vec3(.95,1.,1.),white);
        c=mix(c,froth,film*(.35*splash+.25+.21*white));
        // Shining upper rim and a narrow shadow at the base of each bead.
        c+=vec3(.66,.89,1.)*(lens.z*.44+.49*lens.y);
        float glint=pow(max(0.,.8*drops.y-.6*drops.x),8.);
        c+=vec3(.84,.94,1.)*min(glint,.9)*beads*glass*.41;
        c+=film*smoothstep(.58,.86,wash.g)*.25;
        c+=glass*vec3(.33,.51,.62)*line*(.36+.54*foam.g);
        gl_FragColor=vec4(c,1.);
      }`
  })
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),mat)
  quad.frustumCulled=false
  scene.add(quad)
  const size=new T.Vector2()
  function screen(){
    renderer.getDrawingBufferSize(size)
    const current=u.screen.value
    if(!current||current.image.width!==size.x||current.image.height!==size.y){
      current?.dispose()
      const frame=u.screen.value=new T.FramebufferTexture(size.x,size.y)
      frame.magFilter=frame.minFilter=T.LinearFilter
      renderer.initTexture(frame)
    }
    return u.screen.value
  }
  function prepare(cockpit){
    // Warm the lens even on chase starts. Reserve the full-size copy
    // only for a cockpit, including its first paused seat preview.
    if(cockpit)screen()
    renderer.render(scene,camera)
  }
  function draw(t,car,eye){
    const frame=screen()
    const {spray,bubbles,sheet,beads}=filmAt(car.s)
    if(!car.canopy||!(spray+bubbles+sheet+beads))return
    u.crossing.value=eye*.71
    u.runoff.value=smooth(distance(car.s)-waterOut,-8,151)
    u.clock.value=t
    u.aspect.value=size.x/size.y
    u.phase.value.set(spray,bubbles,sheet,beads)
    renderer.copyFramebufferToTexture(frame)
    renderer.render(scene,camera)
  }
  return {draw,prepare,dispose(){u.screen.value?.dispose();quad.geometry.dispose();mat.dispose()}}
}

// Two outward sheets of spray from the bow of each car. Ballistic arcs
// start on the actual water plane, so the hull cuts through the splash.
export function bowSpray(scene,clock,quality){
  const rand=random(13435),points=[]
  for(let i=0;i<[420,740,1250,1820,2600][quality];i++)points.push(rand(),rand(),rand())
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  const clouds=[]
  function ensure(count){
    while(clouds.length<count){
      const mat=new T.ShaderMaterial({
        uniforms:{clock,speed:{value:0},height:{value:0}},
        transparent:true,depthWrite:false,
        vertexShader:`
          uniform float clock,speed,height;
          varying float fade,seed;
          void main(){
            float age=fract(position.y+clock*(1.63+.81*position.z));
            float side=sign(position.x-.5);
            float r=abs(position.x-.5)*2.;
            float scale=clamp(speed/46.,.05,1.25);
            vec3 p=vec3(side*(.81+age*(1.9+3.6*r)*scale),
                        age*(4.2+5.1*position.z-7.7*age)*scale,
                        -1.66+age*(4.+speed*.28)+r);
            vec4 v=modelViewMatrix*vec4(p,1.);
            gl_Position=projectionMatrix*v;
            gl_PointSize=clamp((18.+141.*pow(r,4.))/max(.5,-v.z),1.2,32.);
            fade=(1.-age)*(.5+.31*position.z)*(1.-smoothstep(.71,2.83,abs(height)))*
                 scale*smoothstep(.73,2.2,-v.z)*(1.-smoothstep(44.,109.,-v.z));
            seed=r;
          }`,
        fragmentShader:`
          varying float fade,seed;
          void main(){
            vec2 drop=gl_PointCoord*2.-1.;
            drop.x=drop.x*(1.17+seed*.81)+.46*drop.y;
            float d=length(drop);
            float edge=smoothstep(.27,.73,d);
            float sparkle=pow(max(0.,1.-length(drop+vec2(.22,.41))),3.);
            float density=(.61+.32*edge)*(1.-smoothstep(.41,.99,d));
            gl_FragColor=vec4(vec3(.42,.84,1.1)+sparkle*1.92,fade*density*(1.-.52*seed));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`
      })
      const cloud=new T.Points(geo,mat)
      cloud.name='Slipway spray'
      cloud.renderOrder=9
      cloud.frustumCulled=false
      cloud.visible=false
      scene.add(cloud)
      clouds.push(cloud)
    }
  }
  function update(models,cars){
    ensure(models.length)
    clouds.forEach((cloud,i)=>{
      const model=models[i],c=cars[i]
      cloud.visible=!!c&&model.visible&&Math.abs(c.y)<2.83&&c.speed>2
      if(!cloud.visible)return
      cloud.position.set(model.position.x,0,model.position.z)
      cloud.material.uniforms.height.value=c.y
      cloud.material.uniforms.speed.value=c.speed
    })
  }
  // All five cars share this geometry and shader.
  ensure(1)
  update.first=clouds[0]
  return update
}

// Use the actual scene lights and render target formats before the grid.
// A compile alone leaves geometry, instancing buffers and sign textures
// until the first draw. An empty scissor keeps the grid and mirrors clean.
export function prepareCrossing(renderer,scene,camera,{ocean,spray,wakes,optics,film,cockpit,mirror,rival}){
  const target=renderer.getRenderTarget()
  const scissor=renderer.getScissor(new T.Vector4()),enabled=renderer.getScissorTest()
  const lens=camera.clone(),layer=31,marked=[]
  lens.position.set(0,1,8)
  lens.layers.set(layer)
  const mark=root=>root.traverse(o=>{
    if(!o.layers.isEnabled(layer)){o.layers.enable(layer);marked.push(o)}
  })
  function clip(rt){
    renderer.setRenderTarget(rt)
    renderer.setScissor(0,0,0,0)
    renderer.setScissorTest(true)
  }
  const visible=spray.visible
  try{
    for(const o of scene.children)if(o.isLight)mark(o)
    spray.visible=true
    mark(ocean)
    mark(spray)
    wakes.forEach(mark)
    clip(optics?.hdr??null)
    renderer.render(scene,lens)
    // Low alone uses different linear programs in the rear target.
    // Linking without a draw still defers driver work to the splash.
    if(!optics){
      for(const name of ['Borealis swell','Borealis calving shelf','Drifting brash ice']){
        mark(scene.getObjectByName(name))
      }
      if(rival)mark(rival)
      clip(mirror)
      renderer.render(scene,lens)
    }
    clip(null)
    film.prepare(cockpit)
    optics?.prepareBeads()
  }finally{
    for(const o of marked)o.layers.disable(layer)
    spray.visible=visible
    renderer.setScissor(scissor)
    renderer.setScissorTest(enabled)
    renderer.setRenderTarget(target)
  }
}
