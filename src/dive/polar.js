import * as T from 'three'
import {random} from './base.js'

// Small floes move with the same swells as the sea. Limit horizontal
// drift near the ramps to protect the clear width of the launch.
function floes(scene,clock,night,detail){
  const rand=random(77124),n=76+32*detail
  const ice=new T.CylinderGeometry(.87,1,1,8)
  const mat=new T.MeshBasicMaterial()
  mat.onBeforeCompile=shader=>{
    shader.uniforms.clock=clock
    shader.uniforms.night={value:night}
    shader.vertexShader='uniform float clock;varying float frost;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      vec3 p=position;
      vec2 home=instanceMatrix[3].xz;
      float wave=dot(home,vec2(.28,.47))-.96*clock;
      float sway=dot(home,vec2(-.53,.26))+1.34*clock;
      float h=.36*sin(wave)+.21*sin(sway);
      p.y+=h/length(instanceMatrix[1].xyz)+.22*dot(p.xz,vec2(cos(wave),cos(sway)));
      p.xz+=vec2(sin(clock*.29+home.x),cos(clock*.39+home.y))*.37;
      frost=position.y+.06*position.z;
      vec3 transformed=p;
    `)
    shader.fragmentShader='uniform bool night;varying float frost;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      diffuseColor.rgb=mix(vec3(.034,.39,.59),vec3(.91,1.,1.),smoothstep(.03,.53,frost));
      diffuseColor.rgb*=night?.16:1.;
    `)
  }
  const mesh=new T.InstancedMesh(ice,mat,n),tr=new T.Object3D()
  for(let i=0;i<n;i++){
    const span=.42+rand()**2*2.12
    tr.position.set((i%2?1:-1)*(13+span+rand()*15),0,-422-(i%3?0:935)-rand()*157)
    tr.scale.set(span,.52+rand()*.73,span*(.41+.5*rand()))
    tr.rotation.y=rand()*6.28
    tr.updateMatrix()
    mesh.setMatrixAt(i,tr.matrix)
  }
  mesh.name='Drifting brash ice'
  scene.add(mesh)
}

// Windborne powder. Particles wrap by fixed world-space cells and fade
// before reaching the boundary, so acceleration gives proper parallax.
function spindrift(scene,clock,detail,night){
  const rand=random(7593),points=[]
  for(let i=0;i<[1400,2600,5300,8400,12800][detail];i++)points.push(rand(),rand(),rand())
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  const mat=new T.ShaderMaterial({
    uniforms:{clock,night:{value:night}},
    transparent:true,depthWrite:false,
    vertexShader:`
      uniform float clock;
      uniform bool night;
      varying float brightness,alpha;
      void main(){
        vec3 cell=vec3(88.,36.,88.);
        vec3 p=position*cell+vec3(8.2,-1.3,1.74)*clock;
        p+=vec3(1.9*sin(clock*1.9+position.z*87.),sin(clock*2.+position.x*132.),0.);
        p=mod(p-cameraPosition+cell*.5,cell)-.5*cell;
        float d=length(p);
        vec4 view=viewMatrix*vec4(cameraPosition+p,1.);
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp((4.+position.y*25.)/max(1.,d),1.,4.2);
        alpha=.76*smoothstep(1.,4.,d)*(1.-smoothstep(12.,39.,d))*
              (1.-smoothstep(10.,18.,abs(p.y)))*smoothstep(0.,2.,cameraPosition.y+p.y);
        brightness=night?.52:1.45;
      }`,
    fragmentShader:`
      varying float brightness,alpha;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float r=length(vec2(p.x,p.y*1.58+.39*p.x));
        gl_FragColor=vec4(vec3(.82,.94,1.)*brightness,alpha*(1.-smoothstep(.08,.5,r)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const snow=new T.Points(geo,mat)
  snow.name='Windblown snow'
  snow.frustumCulled=false
  scene.add(snow)
}

// Layered ribbons of changing density behind the station, kept below
// the ridge and clear of the player's near field.
function fogBanks(scene,clock,grain,night){
  const rand=random(919188),patches=[]
  for(let i=0;i<71;i++)patches.push((rand()-.36)*1100,5+rand()*38,415-rand()*2600,181+rand()*440)
  const geo=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry())
  geo.instanceCount=patches.length/4
  geo.setAttribute('bank',new T.InstancedBufferAttribute(new Float32Array(patches),4))
  const mat=new T.ShaderMaterial({
    uniforms:{grain:{value:grain},clock,night:{value:night}},transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec4 bank;
      varying vec2 coord;
      varying float dist,seed;
      void main(){
        vec4 v=viewMatrix*vec4(bank.xyz,1.);
        v.xy+=position.xy*bank.w*vec2(1.,.19);
        gl_Position=projectionMatrix*v;
        dist=-v.z;
        seed=bank.z*.056;
        coord=uv;
      }`,
    fragmentShader:`
      uniform sampler2D grain;
      uniform float clock;
      uniform bool night;
      varying vec2 coord;
      varying float dist,seed;
      void main(){
        vec4 f=texture2D(grain,coord*vec2(.38,.16)+vec2(seed-clock*.004,seed+.001*clock));
        float shape=1.-smoothstep(.13,.52,length(coord-.5));
        float density=shape*smoothstep(.21,.81,f.r*.71+f.g*.24+f.b*.11);
        density*=smoothstep(90.,276.,dist)*(1.-smoothstep(620.,1260.,dist));
        gl_FragColor=vec4(night?vec3(.024,.063,.12):vec3(.81,.93,1.),.29*density);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const mist=new T.Mesh(geo,mat)
  mist.name='Sea smoke'
  mist.frustumCulled=false
  scene.add(mist)
}

export function polarWeather(scene,clock,grain,night,detail){
  spindrift(scene,clock,detail,night)
  floes(scene,clock,night,detail)
  fogBanks(scene,clock,grain,night)
}
