import {plantLandscape} from './vegetation.js'
import {highlands,landscapeHaze} from './highlands.js'
import {alpineDetail} from './alpine.js'
import {siroccoDetail,siroccoGlass,towerScreens} from './sirocco.js'
import * as T from 'three'

const {PI,sin,cos,abs,max,min,hypot,floor,pow,sqrt}=Math
const tau=2*PI
const V=(...v)=>new T.Vector3(...v)
const tint=(color,gain=1)=>new T.Color(color).multiplyScalar(gain)
const sat=t=>max(0,min(1,t))
const smooth=t=>(t=sat(t),t*t*(3-2*t))
const mix=(x,y,t)=>x+(y-x)*t
function random(seed){
  return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
}
function noise(x,y){
  const i=floor(x),j=floor(y)
  function hash(a,b){
    let n=Math.imul(a,73856093)^Math.imul(b,19349663)
    n=Math.imul(n^(n>>>14),0x45d9f3b)
    return ((n^(n>>>15))>>>0)/2147483648-1
  }
  const s=smooth(x-i),t=smooth(y-j)
  return mix(mix(hash(i,j),hash(i+1,j),s),mix(hash(i,j+1),hash(i+1,j+1),s),t)
}

// Nearest track samples within a local 3 x 3 neighbourhood. Keep the same
// clearance routine for terrain, trees, towers, rocks and spectator areas.
function corridor(track){
  const route=new Map()
  const key=(x,z)=>floor(x/120)+128*floor(z/120)
  for(let s=0;s<track.length;s+=5){
    const p=track.sample(s).pos,k=key(p.x,p.z)
    if(!route.has(k))route.set(k,[])
    route.get(k).push(p)
  }
  return (x,z)=>{
    const k=key(x,z)
    let squared=120*120
    for(let row=k-128;row<=k+128;row+=128){
      for(let cell=row-1;cell<=row+1;cell++){
        const points=route.get(cell)
        if(!points)continue
        for(const p of points)squared=min(squared,(p.x-x)**2+(p.z-z)**2)
      }
    }
    return sqrt(squared)
  }
}

// A graded platform around the track blends into alpine folds or wind-sculpted
// dunes. All near-ground structures reference exactly this elevation function.
function topography(track,alpine,clearance){
  return (x,z,d=clearance(x,z))=>{
    const h=track.elevation(x,z)-(alpine?1.92:1.35)
    if(d<26)return h
    const exclusion=x<44&&x>-32&&abs(z)<155
    const offset=exclusion?0:smooth((d-26)/94)
    const ridge=max(x-1170,-x-25,abs(z+80)-842,0)
    const n=noise(x/223,z/244),small=noise(x/71,z/58)
    if(alpine){
      const shoulder=.5+noise(x/493,z/577)*.38
      const high=smooth(ridge/520)
      const roll=22+44*n+17*small+6*noise(x/30,z/27)
      return h+offset*(roll+min(ridge,600)*shoulder*.35+high*(58+36*n+25*small))
    }
    const high=smooth((ridge+44)/360)
    // Steep slip face and broad windward face, with meandering crest lines.
    const ripple=x*.026+z*.014+1.55*n+.51*small
    const ripple2=z*.032-x*.007+2.52*n
    const crest=sin(ripple)+.36*sin(2*ripple+.54)
    return h+offset*((1+high*1.31)*(13+10*crest+7*sin(ripple2)+11*n+2*small)+high*30)
  }
}

// Geometry is indexed once across sector boundaries. Each view culls its
// own tiles without duplicating positions, UVs or normals along their edges.
function terrain(w){
  const {ground,alpine,scene,Batch,canvasMap,lit}=w
  const randomGrain=random(348761)
  const gravel=canvasMap(512,512,c=>{
    const pixels=c.createImageData(512,512)
    for(let j=0;j<512;j++)for(let i=0;i<512;i++){
      const m=4*(i+512*j)
      const p=noise(i/23,j/18)*.77+noise(i/9,j/7)*.23
      const grade=alpine?212+41*p+59*(randomGrain()-.5):225+15*p+43*(randomGrain()-.5)
      pixels.data[m]=grade+7;pixels.data[m+1]=grade+2
      pixels.data[m+2]=grade;pixels.data[m+3]=255
    }
    c.putImageData(pixels,0,0)
  })
  const material=lit({map:gravel})
  material.customProgramCacheKey=()=>alpine?'meadow':'windward'
  material.onBeforeCompile=shader=>{
    shader.uniforms.soil={value:w.erosion}
    shader.fragmentShader='uniform sampler2D soil;\n'+shader.fragmentShader
    landscapeHaze(shader,w)
    // The vegetation pass paints its contact shadows after the terrain is built.
    if(w.vegetationAO){
      shader.uniforms.plantShade={value:w.vegetationAO}
      shader.fragmentShader='uniform sampler2D plantShade;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 treeUV=(vMapUv*23.+vec2(448.,1224.))/vec2(2048.,2448.);
        diffuseColor.rgb*=mix(.26,1.,texture2D(plantShade,clamp(treeUV,0.,1.)).r);
      `)
    }
    // Wind aligned ripples have a shallow windward side, a sharper lee
    // and small breaks in their crests. Fade each octave before aliasing.
    const sediment=alpine?`
      vec3 slope=inverseTransformDirection(normal,viewMatrix);
      vec3 soilNoise=texture2D(soil,hillside.xz*.0029).rgb;
      float meadow=dot(soilNoise-.5,vec3(.6,.34,.2));
      float shale=smoothstep(.39,.61,1.-slope.y+.8*meadow+.25*detail.r);
      diffuseColor.rgb=mix(diffuseColor.rgb*max(.62,1.+meadow),
        diffuse*vec3(.173,.16,.147)*(.58+detail.r),shale);
    `:`
      vec2 wind=mat2(.89,-.456,.456,.89)*hillside.xz;
      vec4 eddy=texture2D(soil,.0037*wind).rgba;
      float arc=wind.x+3.85*eddy.x+1.96*eddy.y+.59*eddy.z;
      float phase=arc*4.08+1.12*eddy.a;
      float visible=1.-smoothstep(.84,3.8,fwidth(phase));
      float crest=sin(phase)+.29*sin(phase*2.+.77);
      float curl=cos(phase)+.53*cos(phase*2.+.77);
      float small=0.;
      if(hillDetail>1.5){
        float ripples=phase*4.77+2.23*eddy.y+.76*eddy.a;
        small=cos(ripples)*(1.-smoothstep(.72,3.1,fwidth(ripples)));
      }
      float bank=smoothstep(.12,.66,.67*eddy.z+.33*eddy.x);
      float fan=dot(eddy-.5,vec4(.23,.18,.12,.09));
      float drift=bank*(visible*curl+.49*small)*(1.-.4*dusk);
      normal=normalize(normal+mat3(viewMatrix)*vec3(.193,0.,.099)*drift);
      diffuseColor.rgb*=1.+fan+.073*visible*bank*crest+.043*small;
      diffuseColor.rgb*=mix(vec3(.96,.89,.78),vec3(1.05,1.09,1.14),eddy.y);
    `
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',
      '#include <normal_fragment_maps>\n'+sediment).replace('#include <map_fragment>',`
      #include <map_fragment>
      vec3 detail=texture2D(map,mat2(.16,.21,-.21,.16)*vMapUv).rgb;
      diffuseColor.rgb*=.58+.55*detail;
    `).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      totalEmissiveRadiance+=dusk*diffuseColor.rgb*.12;
    `)
  }
  const line=(start,end,a,b)=>{
    const points=[]
    for(let v=start;v<end;){
      points.push(v)
      const far=max(0,a-v,v-b)
      v+=far>560?65:far>120?29:10
    }
    return points
  }
  const xs=line(-1990,3040,-28,1180),zs=line(-2650,2660,-919,736)
  const b=new Batch(),n=xs.length
  const region=new Map()
  for(let j=0;j<zs.length;j++)for(let i=0;i<n;i++){
    const x=xs[i],z=zs[j],k=i+j*n,h=ground(x,z)
    const small=noise(x*.026,z*.029),wide=noise(x*.008,z*.005)
    const col=alpine?
      tint(0x576740).lerp(tint(0x93a364),sat(.46+.48*wide+.21*small))
        .lerp(tint(0x8b8982),smooth((h-91+19*small)/100)):
      tint(0xd48044).lerp(tint(0xffcd86),sat(.62+.24*wide+.21*small))
    b.point(V(x,h,z),col.multiplyScalar(.94+.085*small),x/23,z/23)
    if(!i||!j)continue
    const key=128*floor(z/540)+floor(x/540)
    if(!region.has(key))region.set(key,[])
    const indices=[k-n-1,k-1,k,k-n-1,k,k-n]
    b.i.push(...indices)
    region.get(key).push(...indices)
  }
  const data=new T.BufferGeometry()
  for(const [key,values,size] of [['position',b.p,3],['color',b.c,3],['uv',b.uv,2]])
    data.setAttribute(key,new T.Float32BufferAttribute(values,size))
  data.setIndex(b.i); data.computeVertexNormals()
  w.groundOccluder=data
  // Use the same split diagonal as the drawn grid so that close foliage is
  // bedded in the slope even on the coarser triangles outside the circuit.
  function cell(points,x){
    let lo=0,hi=points.length-1
    while(hi-lo>1){
      const mid=(hi+lo)>>1
      if(points[mid]>x)hi=mid
      else lo=mid
    }
    return lo
  }
  const heights=data.attributes.position
  w.surface=(x,z)=>{
    const i=cell(xs,x),j=cell(zs,z),k=i+n*j
    const u=sat((x-xs[i])/(xs[i+1]-xs[i])),v=sat((z-zs[j])/(zs[j+1]-zs[j]))
    return heights.getY(k)*(1-max(u,v))+heights.getY(k+n+1)*min(u,v)
      +heights.getY(k+(u>v?1:n))*abs(u-v)
  }
  // Broad valleys receive less bounce light than exposed crests. Bake
  // into the existing colours once without another lookup during racing.
  const colors=data.attributes.color
  const directions=[[2,0],[-2,0],[0,2],[0,-2]]
  for(let j=1;j<zs.length-1;j++)for(let i=1;i<n-1;i++){
    const k=i+n*j,h=heights.getY(k)
    let occlusion=0
    for(const [dx,dz] of directions){
      const x=i+dx,z=j+dz
      if(x<0||x>=n||z<0||z>=zs.length)continue
      const distance=abs(xs[x]-xs[i])+abs(zs[z]-zs[j])
      occlusion+=sat((heights.getY(x+n*z)-h)/distance)
    }
    const gain=1.-.084*occlusion
    colors.setXYZ(k,colors.getX(k)*gain,colors.getY(k)*gain,colors.getZ(k)*gain)
  }
  const v=V()
  for(const index of region.values()){
    const g=new T.BufferGeometry(),bounds=new T.Box3()
    g.attributes=data.attributes
    g.setIndex(index)
    for(const k of index)bounds.expandByPoint(v.fromArray(b.p,3*k))
    g.boundingBox=bounds
    g.boundingSphere=bounds.getBoundingSphere(new T.Sphere())
    const mesh=new T.Mesh(g,material)
    mesh.receiveShadow=true
    mesh.name=alpine?'Alpine meadow':'Sand drift'
    scene.add(mesh)
  }
  w.update.push((t,wet)=>material.color.setScalar(wet?.32:1))
}

export function buildLandscape(scene,track,kit){
  const {Batch,canvasMap,lightHalos}=kit
  const alpine=track.id==='summit'
  const rand=random(alpine?476248:1813495)
  const clock={value:0},night={value:0}
  const lit=(o={})=>new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,...o})
  const block=lit()
  const luminous=new Batch()
  const halos=[],colors=[],radii=[],phases=[]
  const glow=(p,color,size,flash=false)=>{
    halos.push(p.x,p.y,p.z)
    colors.push(color.r,color.g,color.b)
    radii.push(size)
    phases.push(flash?1+13*rand():0)
  }
  const groups=new Map()
  function batch(x,z,mat=block,size=297,shadow=true){
    const key=[mat.id,size,+shadow,floor(x/size),floor(z/size)].join()
    if(!groups.has(key))groups.set(key,{batch:new Batch(),mat,shadow})
    return groups.get(key).batch
  }
  const clearance=corridor(track)
  const ground=topography(track,alpine,clearance)
  const reserved=[]
  const reserve=(x,z,r)=>reserved.push([x,z,r])
  const free=(x,z,r)=>{
    if(clearance(x,z)<r+13)return false
    if(x>-42-r&&x<49+r&&abs(z)<175+r)return false
    if(x<0&&x>-145-r&&z>0&&z<170+r)return false
    for(const [a,b,rad] of reserved)if(abs(a-x)<r+rad&&abs(b-z)<r+rad)return false
    return true
  }
  const update=[]
  const quality={value:2}
  const w={...kit,alpine,scene,track,rand,clock,night,lit,block,batch,luminous,glow,clearance,ground,reserve,free,update,quality}
  terrain(w)
  paddock(w)
  if(alpine)cableway(w)
  else desertGate(w)
  highlands(w,noise,random)
  if(alpine)chalets(w)
  else skyline(w)
  if(alpine)alpineDetail(w)
  else siroccoDetail(w)
  plantLandscape(w,random,noise)
  for(const {batch:b,mat,shadow} of groups.values())b.mesh(scene,mat,shadow)
  const lamps=luminous.mesh(scene,new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true}),false)
  const bloom=lightHalos(scene,halos,colors,radii,phases,clock)
  function advance(t,wet=false,level=2){
    quality.value=level
    clock.value=t
    night.value=wet?1:0
    block.color.setScalar(wet?.47:1)
    lamps.visible=bloom.visible=wet
    for(const f of update)f(t,wet)
  }
  advance(0)
  return advance
}

const warm=tint(0xffc277,2.37),ice=tint(0xb1e1ff,2.62),white=0xeef2f4
const rust=0xb54921,steel=0x546677,slate=0x19293b,timber=0x775036

function paddock(w){
  const {alpine,track,scene,rand,lit,canvasMap,clock,Batch,batch,glow,luminous:led}=w
  const accent=alpine?0xc51b28:0xfa6722
  const stripe=alpine?0x174273:0x690f3b
  const tone=alpine?ice:warm
  const ai=alpine?0xe1cdab:0xfce7c1
  const service=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,map:w.interiorsMap()})
  const guests=w.spectators(lit,clock)
  const panelMap=canvasMap(1024,128,c=>{
    const {ink,accent}=track.circuit
    c.fillStyle=ink;c.fillRect(0,0,1024,128)
    c.fillStyle=accent;c.fillRect(0,118,1024,10)
    c.fillStyle='#fff';c.font='italic 900 82px sans-serif';c.textAlign='center'
    c.fillText(track.name.toUpperCase().split('').join(' '),512,90,780)
    for(const x of [30,932])for(let i=0;i<3;i++){
      c.fillStyle=i===1?'#fff':accent
      c.beginPath();c.moveTo(x+i*18,97);c.lineTo(x+13+i*18,97)
      c.lineTo(x+41+i*18,24);c.lineTo(x+28+i*18,24);c.fill()
    }
  })
  const panels=lit({map:panelMap,emissiveMap:panelMap})
  const flags=lit()
  flags.onBeforeCompile=shader=>{
    shader.uniforms.clock=clock
    shader.vertexShader='uniform float clock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float gust=sin(.74*clock+.033*position.x+.026*position.z);
      float wave=uv.x*7.-clock*5.2+position.z*.46+uv.y*.7+gust*1.6;
      transformed.x+=.26*uv.x*sin(wave);
      transformed.y+=(.16+.068*gust)*uv.x*sin(wave*1.26);
      transformed.z-=.11*uv.x*cos(wave);
    `)
  }
  function pennant(origin,index,b){
    const shade=alpine?[[accent,white,accent],[0x2966d5,white,0xf72c26],[0x185382,0x8ecaff,white]]:
        [[stripe,0xee5841,ai],[0x0ab6a4,white,slate],[0xfd932e,white,0xd33740]]
    const pole=origin.clone().add(V(0,4.6,0))
    b.pole(origin,pole,.041,white)
    const plane=batch(origin.x,origin.z,flags,473,false)
    const place=(a,y)=>pole.clone().add(V(.75*a,-y-.37*a,2.4*a))
    for(let i=0;i<6;i++){
      const u=i/6,v=u+1/6
      plane.quad(place(u,0),place(v,0),place(v,1.36),place(u,1.36),shade[index%3][floor(i/2)],u,0,v,1)
    }
  }
  function gallery(s,side,length,rows,major=false){
    const {pos,right,forward}=track.sample(s)
    right.y=0;right.normalize().multiplyScalar(side)
    const P=(x,y,z)=>pos.clone().addScaledVector(right,x).addScaledVector(forward,z).add(V(0,y,0))
    const near=major?13:15.5,end=near+rows*1.03,half=length/2
    const start=P(.5*(end+near),0,0)
    const m=batch(start.x,start.z),fans=batch(start.x,start.z,guests,372,false)
    const placard=batch(start.x,start.z,panels,456,false)
    const face=(x,y,u,v,col,target=m)=>target.quad(P(x,y,-half),P(x,y,half),P(u,v,half),P(u,v,-half),col)
    const base=major?3.3:2.6,top=base+rows*.59
    if(!major)w.reserve(start.x,start.z,half+2)
    face(near,-4,near,base,steel)
    face(end,-4,end,top+.5,slate)
    const a=half*side
    placard.quad(P(near-.02,base-1.49,a),P(near-.02,base-1.49,-a),P(near-.02,base,-a),P(near-.02,base,a),white,0,0,Math.round(length/13),1)
    for(const z of [-half,half])m.quad(P(near,-5,z),P(end,-5,z),P(end,top,z),P(near,base,z),stripe)
    const count=Math.round(length/.7)
    for(let row=0;row<rows;row++){
      const x=near+1.03*row,y=base+.59*row
      face(x,y,x+1.03,y,row%3===0?slate:steel)
      face(x+1.03,y,x+1.03,y+.61,row%3===0?accent:stripe)
      for(let j=0;j<count;j++){
        if(j%22<2||rand()<.063)continue
        const z=-half+j*(length/count)+.18+.1*rand()
        const px=x+.2+.27*rand(),h=y+1.73+.33*rand()
        const cell=floor(rand()*128)
        const u=(cell%16+.02)/16,v=(floor(cell/16)+.016)/8
        fans.quad(P(px,y,z-.49),P(px,y,z+.49),P(px,h,z+.49),P(px,h,z-.49),
          tint(0xfafcff,.51+.49*rand()),u,v,u+.96/16,v+.968/8)
        if(rand()<.051)glow(P(px-.09,h-.22,z),ice,2.23,true)
      }
    }
    const bays=Math.round(length/10),step=length/bays
    for(let j=0;j<bays;j++){
      const z=-half+step*j,n=z+step,c=z+.5*step
      const u=near-1,roof=top+3.3
      const peak=alpine?1.68:4.5
      const rear=end+1.1
      m.pole(P(rear,-2,z),P(rear,roof+1.13,z),.17,steel)
      m.pole(P(rear,top,z),P(rear-4,roof-.51,z),.106,white)
      m.pole(P(rear,roof-.8,z),P(u,roof,z),.15,alpine?timber:white)
      m.pole(P(rear,roof+1.13,z),P(u+.36,roof,z),.044,steel)
      m.pole(P(near,base,z),P(near,base+1.24,z),.056,white)
      // A deep fascia and soffit shade the top row.
      m.quad(P(u,roof,z),P(u,roof,n),P(u,roof-.29,n),P(u,roof-.29,z),stripe)
      m.quad(P(u,roof-.29,z),P(u,roof-.29,n),P(u+.88,roof-.19,n),P(u+.88,roof-.19,z),steel)
      m.pole(P(u+.7,roof-.17,z),P(u+.7,roof-.17,n),.084,white)
      m.pole(P(near-.045,base+.66,z),P(near-.045,base+.66,n),.038,steel)
      // Match the exposed support trusses at both ends of the stand.
      if(j===0||j===bays-1){
        const outer=j===0?z:n
        m.pole(P(u,roof-.24,outer),P(rear,roof-1.42,outer),.1,white)
        for(let k=0;k<8;k++){
          const node=i=>P(mix(u,rear,i/8),roof-1.09*i/8-(i%2?.52:0),outer)
          m.pole(node(k),node(k+1),.07,steel)
        }
      }
      if(alpine){
        m.quad(P(u,roof,z),P(u,roof,n),P(rear,roof-.8,n),P(rear,roof-.8,z),slate)
        m.quad(P(u,roof,z),P(u,roof,n),P(u,roof+.46,n),P(u,roof+.46,z),accent)
      }else{
        const peakPoint=P(end-.5,roof+peak,c)
        const corners=[P(u,roof,z),P(u,roof,n),P(rear,roof-.8,n),P(rear,roof-.8,z)]
        for(let k=0;k<4;k++)m.tri(corners[k],corners[(k+1)%4],peakPoint,k%2?white:ai)
        m.pole(P(end-.5,top+.3,c),P(end-.5,roof+peak+.7,c),.083,steel)
        glow(P(end-.5,roof+peak+.74,c),warm,3.52)
      }
      glow(P(u,roof-.19,c),tone,5.72)
      if(j%2===0)pennant(P(rear,roof,z),j,m)
    }
    m.pole(P(near,base+1.24,-half),P(near,base+1.24,half),.063,white)
    face(near-.03,base,near-.03,base+.49,stripe)
    face(near-.06,base+.41,near-.06,base+.5,ai)
    face(near-1.09,top+3.12,near-1.09,top+3.27,tone,led)
    face(near-.04,base-.1,near-.04,base+.04,tone,led)
  }
  // The first three galleries flank the grid and the two heavy braking zones.
  gallery(26,-1,184,8,true)
  for(let i=0;i<track.turns.length;i++){
    if(i===1||i===5||i===8)continue
    const c=track.turns[i],s=c.start+(c.end-c.start)*.43
    gallery(s,-c.dir,42,6)
  }
  const garages=batch(24,0),bay=new Batch()
  const front=18.9
  const terrace=batch(17,0,guests,372,false)
  // The pit suites overhang the garages. Keep all supports attached to
  // the building, leaving the service apron and the pit lane unobstructed.
  garages.box(17.63,8.77,0,2.67,.33,224,alpine?timber:ai)
  garages.box(16.31,8.75,0,.16,.44,224,stripe)
  garages.box(16.35,10.05,0,.12,.094,224,ai)
  garages.box(16.35,9.42,0,.074,.063,224,steel)
  garages.box(17.43,13.27,0,2.09,.22,224,alpine?timber:steel)
  garages.box(16.36,13.31,0,.24,.41,224,accent)
  garages.box(29,6.2,0,20,5.4,224,slate)
  garages.box(28,3.82,0,21,.38,225,0xb6b3af)
  garages.box(29,11,0,19.85,4.6,224,alpine?timber:slate)
  garages.box(28,8.73,0,21,.47,225,ai)
  const palettes=[0xff5715,0x38eac7,0xffce21,0x3878ff,white,0xa74ee2,0xff3b76]
  for(let j=0;j<28;j++){
    const z=108-j*8
    const team=floor(j*.25),col=tint(palettes[team],1.64)
    const rect=(x,y0,y1,z0,z1,tone,u,v,w,h)=>{
      const dest=u==null?led:bay
      dest.quad(V(x,y0,z0),V(x,y0,z1),V(x,y1,z1),V(x,y1,z0),tone,u,v,w,h)
    }
    rect(front,4.01,6.98,z-3.71,z+3.71,tint(white,.87+.48*rand()),(j%4)*.25+.001,.503,(j%4)*.25+.249,.999)
    rect(front,7.16,8.26,z-2.18,z+2.18,white,(team+.006)/8,.004,(team+.99)/8,.122)
    rect(front,8.29,8.42,z-3.76,z+3.76,col)
    for(const sign of [-1,1]){
      const k=z+sign*1.93
      const u=floor(rand()*5)/8
      rect(front,9.4,12.61,k-1.75,k+1.75,(j%3?ice:warm).clone().multiplyScalar(.41+.55*rand()),u+.001,.128,u+.124,.497)
    }
    garages.box(18.66,6.11,z-4,.39,4.68,.41,steel)
    garages.box(18.66,11.13,z-4,.59,4.66,.48,alpine?timber:ai)
    garages.box(18.5,13.28,z,.56,.51,7.96,stripe)
    garages.box(16.35,9.48,z,.084,1.1,.084,steel)
    garages.box(16.37,11.04,z-4,.19,4.34,.17,alpine?timber:ai)
    garages.pole(V(18.63,7.03,z-4),V(16.38,8.67,z-4),.107,steel)
    garages.pole(V(16.38,13.31,z-4),V(19.16,14.33,z-4),.069,steel)
    garages.box(16.2,8.8,z,.08,.23,7.58,palettes[team])
    led.box(16.28,13.04,z,.08,.11,7.78,tone)
    for(let k=0;k<9;k++){
      if((j*7+k*11)%8<3)continue
      const id=(j*13+k*19)%64,u=(id%16+.02)/16,v=(floor(id/16)+.016)/8
      const x=16.99+.23*cos(k*4+j),q=z-3.25+k*.81
      const h=10.86+.08*sin(k*3+j)
      terrace.quad(V(x,8.93,q-.49),V(x,8.93,q+.49),V(x,h,q+.49),V(x,h,q-.49),
        white,u,v,u+.96/16,v+.968/8)
    }
    glow(V(18.28,8.26,z+2.3),col,3.59)
  }
  for(let j=0;j<14;j++){
    const z=-112+16*j
    if(alpine){
      garages.quad(V(17.81,13.3,z),V(17.81,13.3,z+16),V(28.5,17.55,z+16),V(28.5,17.55,z),slate)
      garages.quad(V(28.5,17.55,z),V(28.5,17.55,z+16),V(40,13.3,z+16),V(40,13.3,z),slate)
      garages.box(28.5,17.6,z+8,.55,.49,16,accent)
      garages.pole(V(17.81,13.45,z),V(28.5,17.7,z),.13,ai)
      garages.pole(V(28.5,17.7,z),V(40,13.45,z),.13,ai)
      if(j%2===0)garages.box(34,16.66,z+3.4,1.41,4.31,1.77,0x786760)
    }else{
      const peak=V(29,19.68,z+8)
      const corners=[V(17.7,13.54,z),V(17.7,13.54,z+16),V(40,13.54,z+16),V(40,13.54,z)]
      for(let k=0;k<4;k++){
        garages.tri(corners[k],corners[(k+1)%4],peak,ai)
        garages.pole(corners[k],peak,.146,white)
      }
      garages.pole(peak,V(29,22,z+8),.12,steel)
      glow(V(29,22,z+8),warm,3.42)
    }
    if(j%2)pennant(V(18.56,13.6,z),j,garages)
    led.box(17.75,13.21,z+8,.24,.17,15.8,tone)
  }
  const box=bay.mesh(scene,service,false)
  box.name='Garages and pit suites'
  const sign=batch(18,0,panels,230,false)
  for(const z of [-112,112]){
    garages.box(29,11,z,20,.45,.65,ai)
    garages.box(29,13,z,20,2.86,.86,stripe)
    sign.quad(V(19.5,11.81,z+.5),V(38.5,11.81,z+.5),V(38.5,14.14,z+.5),V(19.5,14.14,z+.5),white)
  }
  w.update.push((t,wet)=>{
    panels.emissive.setScalar(wet?.68:0)
    guests.emissive.setScalar(wet?.21:0)
    service.color.setScalar(wet?.89:.31)
  })
}

// Two identical haul ropes share a parabolic sag profile. Joined at the
// stations, the cabins travel in opposite directions on the two spans.
function cableway(w){
  const {scene,ground,free,reserve,batch,lit,Batch,luminous:led,glow}=w
  const path=[[-198,-193],[-100,-211],[-34,-223],[41,-237],[112,-250],[190,-265]]
  const towers=path.map(([x,z],i)=>{
    const g=ground(x,z),station=i===0||i===path.length-1
    const p=V(x,max(g+13,24+abs(i-2.4)*10),z)
    const b=batch(x,z)
    const height=p.y-g
    reserve(x,z,station?23:8)
    if(station){
      // Embedded masonry footing and glazed galleries below the lift.
      // The slope can drop away from the centre by several metres.
      const top=p.y-6.25,foot=g-12,floors=max(1,floor((top-g+2)/4.6))
      b.box(x,(foot+top)/2,z,27,top-foot,18,0x686761)
      for(let j=0;j<floors;j++){
        const deck=top-j*4.6
        b.box(x,deck-.16,z,28.4,.42,19.7,slate)
        b.box(x,deck-.51,z,27.6,.43,19.2,0x965529)
        b.box(x,deck-2.26,z,27.28,2.98,18.32,0x273948)
        for(const side of [-1,1]){
          for(let u=-4;u<=4;u++){
            b.box(x+u*3.12,deck-2.42,z+9.28*side,.38,4.28,.38,timber)
            if(u<4&&(j+u)%3!==0)led.box(x+u*3.12+1.55,deck-2.22,z+9.18*side,2.7,2.5,.032,warm)
          }
          for(let u=-2;u<=2;u++)b.box(x+13.79*side,deck-2.4,z+u*3.31,.5,4.32,.41,timber)
        }
      }
      for(const side of [-1,1])for(const end of [-1,1])
        b.box(x+13*side,(foot+top)/2,z+8.69*end,1.63,top-foot,1.65,0x9b9788)
      b.box(x,p.y-2.55,z,28,7.69,20,0xb72c23)
      b.box(x,p.y+.89,z,31,.85,22,slate)
      b.box(x,p.y-1.55,z,28.33,3.22,20.27,0x31415b)
      for(let j=-4;j<=4;j++){
        b.box(x+j*3,p.y-1.6,z+10.28,.19,3.77,.26,white)
        led.box(x+j*3,p.y-1.6,z+10.22,2.55,2.66,.044,j%3?warm:ice)
      }
      for(const side of [-1,1]){
        b.box(x+side*14.27,p.y-2.31,z,.19,4.56,10.93,0x0f1b2d)
        led.box(x+side*14.39,p.y-.08,z,.11,.12,10.93,warm)
      }
    }else{
      b.box(x,g,z,3.4,6.1,3.4,0xb6b9b6)
      for(const side of [-1,1]){
        b.pole(V(x,g+1,z+side*1.21),V(x,p.y-.7,z+side*.41),.34,0x495667,6,.23)
        for(let j=1;j<7;j++){
          const p1=(j-1)/6,p2=j/6
          const a=V(x,g+height*p1,z+side*(1.21-.8*p1))
          const c=V(x,g+height*p2,z-side*(1.21-.8*p2))
          b.pole(a,c,.073,0x7b929b)
        }
        b.pole(V(x,p.y-5.13,z),V(x,p.y-.47,z+side*4.83),.21,steel)
        b.box(x,p.y-.21,z+side*4.1,4.6,.45,.66,slate)
        for(let j=-2;j<=2;j++)b.pole(V(x+j*.86,p.y-.26,z+side*3.83),V(x+j*.86,p.y-.26,z+side*4.42),.31,steel,8)
      }
      b.box(x,p.y-.65,z,1.21,.86,10.66,0x9e352b)
      led.box(x,p.y-.5,z+5.37,.91,.43,.11,warm)
      glow(V(x,p.y-.42,z+5.49),warm,4.85)
    }
    return p
  })
  const length=[0]
  for(let i=1;i<towers.length;i++)length.push(length[i-1]+towers[i].distanceTo(towers[i-1]))
  const total=length.at(-1)
  const at=(j,t,side)=>{
    const p=towers[j].clone().lerp(towers[j+1],t)
    p.y-=4*t*(1-t)*(length[j+1]-length[j])*.038
    p.z+=side*4.1
    return p
  }
  for(let j=0;j<towers.length-1;j++){
    const b=batch(towers[j].x,towers[j].z)
    for(let i=0;i<12;i++)for(const side of [-1,1]){
      const u=at(j,i/12,side),v=at(j,(i+1)/12,side)
      b.pole(u,v,.071,slate)
      if(side<0)continue
      u.y+=.62;v.y+=.62
      b.pole(u,v,.039,steel)
    }
  }
  // Bent panoramic glazing and tapered undersides share a single shell.
  // Grip, hangers and skirt move on the same pivot as the passenger cabin.
  const shell=new Batch(),panes=new Batch()
  const ring=(i,y,scale=1)=>{
    const a=i*tau/20
    const square=t=>Math.sign(t)*pow(abs(t),.49)
    return V(2.17*scale*square(sin(a)),y,1.89*scale*square(cos(a)))
  }
  const trim=0xd5dce3,body=0xe93621
  for(let j=0;j<20;j++){
    const section=(h0,r0,h1,r1,color,b=shell)=>{
      b.quad(ring(j,h0,r0),ring(j+1,h0,r0),ring(j+1,h1,r1),ring(j,h1,r1),color)
    }
    section(-4.18,.74,-3.91,.91,slate)
    section(-3.91,.91,-3.57,.985,body)
    section(-3.57,.985,-3.44,1.003,trim)
    section(-3.44,1.003,-3.27,1.01,body)
    section(-3.27,1.01,-1.8,.973,white,panes)
    section(-1.8,.973,-1.71,.99,slate)
    section(-1.71,.99,-1.52,1,trim)
    section(-1.52,1,-1.43,.81,steel)
    shell.tri(V(0,-4.18,0),ring(j,-4.18,.74),ring(j+1,-4.18,.74),0x151d2b)
    shell.tri(V(0,-1.43,0),ring(j,-1.43,.81),ring(j+1,-1.43,.81),slate)
    if(j%5===0||j%5===2||j%5===3)
      shell.pole(ring(j,-3.47,1.011),ring(j,-1.71,.973),.057,j%5?trim:slate)
  }
  for(const side of [-1,1]){
    shell.pole(V(.16*side,0,0),V(.85*side,-1.57,.07),.088,steel,5)
    shell.box(.85*side,-1.45,0,.37,.14,1.98,white)
    shell.pole(V(.41*side,-.09,-.22),V(.41*side,-.09,.22),.214,slate,8)
    for(let j=-2;j<3;j++)shell.box(j*.47,-4.205,.47*side,.12,.083,.83,steel)
  }
  shell.box(0,-.15,0,1.2,.34,.48,slate)
  shell.box(0,-4.23,0,.91,.13,.39,0x191c23)
  const glass=lit()
  glass.onBeforeCompile=shader=>{
    shader.uniforms.darkness=w.night
    shader.fragmentShader='uniform float darkness;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      vec3 skyRay=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      vec3 pane=mix(vec3(.024,.054,.079),vec3(.39,.73,1.),smoothstep(.07,.58,skyRay.y));
      vec3 glow=vec3(1.55,.82,.35)*(.7+.6*cabinHeight);
      totalEmissiveRadiance+=mix(.45*pane,glow,darkness);
      diffuseColor.rgb*=vec3(.035,.074,.132);
    `)
    shader.fragmentShader='varying float cabinHeight;\n'+shader.fragmentShader
    shader.vertexShader='varying float cabinHeight;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ncabinHeight=uv.y;')
  }
  const count=15,pose=new T.Matrix4()
  const instances=(b,material)=>{
    const source=b.mesh(scene,material,false)
    scene.remove(source)
    const cars=new T.InstancedMesh(source.geometry,material,count)
    cars.instanceMatrix.setUsage(T.DynamicDrawUsage)
    cars.boundingSphere=new T.Sphere(V(0,47,-227),246)
    scene.add(cars)
    return cars
  }
  const cars=instances(shell,lit()),windows=instances(panes,glass)
  cars.name='Col du Vent gondolas'
  cars.userData.moving=windows.userData.moving=true
  const roll=new T.Matrix4()
  w.update.push((t,wet)=>{
    cars.material.color.setScalar(wet?.54:1)
    for(let i=0;i<count;i++){
      const d=(i/count*2*total+5.37*t)%(2*total)
      const travel=min(d,2*total-d)
      let j=0
      while(j<length.length-2&&length[j+1]<travel)j++
      const u=(travel-length[j])/(length[j+1]-length[j])
      const p=at(j,u,d<total?1:-1)
      const sway=.022*sin(1.64*t+i*1.59)+.013*sin(.57*t+p.x*.017)
      pose.makeRotationY(.186).multiply(roll.makeRotationX(sway))
      pose.setPosition(p)
      cars.setMatrixAt(i,pose)
      windows.setMatrixAt(i,pose)
    }
    cars.instanceMatrix.needsUpdate=true
    windows.instanceMatrix.needsUpdate=true
  })
}

// Sirocco's landmark is a run of copper hoops. Each leans into the next,
// separated from the track's lighting crossarms and clear of the racing view.
function desertGate(w){
  const {batch,luminous:led,glow,reserve}=w
  const copper=0xe59a65,pearl=0xffe3b8
  const cladding=new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,
    shininess:63,specular:0xe8b989})
  // A coarse satin finish catches the low sun on the outer face.
  // Project vertically so the seams follow the panels around the bend.
  cladding.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 copperPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ncopperPos=position;')
    shader.uniforms.gateGrain={value:w.erosion}
    shader.fragmentShader='varying vec3 copperPos; uniform sampler2D gateGrain;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 brush=vec2(copperPos.x+copperPos.z*.4,copperPos.y);
        vec3 dust=texture2D(gateGrain,brush*vec2(.042,.008)).rgb;
        float oxide=smoothstep(.44,.91,dot(dust,vec3(.51,.33,.16)));
        diffuseColor.rgb*=mix(vec3(1.),vec3(.58,.79,.83),oxide);
      `)
  }
  w.update.push((t,wet)=>{
    cladding.color.setScalar(wet?.49:1)
    cladding.specular.setHex(wet?0x615987:0xe8b989)
  })
  const cyan=tint(0x22ffef,2.84),rose=tint(0xff286d,2.66)
  for(let k=0;k<5;k++){
    const z=-248-k*24,b=batch(0,z,cladding,520),r=24+.92*abs(k-2)
    const tone=k%2?rose:cyan
    function point(t,depth=0,radial=0){
      const a=t*PI
      return V((r+radial)*cos(a),2+(34+radial)*sin(a),z+depth-13*sin(a)+1.12*cos(a*2))
    }
    for(const side of [-1,1]){
      reserve(side*r,z,8)
      b.box(side*r,1.39,z,6.36,10,8.12,0x764451)
      b.box(side*r,5.33,z,7.05,.69,8.93,pearl)
      glow(V(side*(r-3.14),5.21,z+4.65),tone,5.7)
      // Glazed tilework, fluted uprights and tall sculpted bases.
      for(let i=-3;i<=3;i++){
        const u=side*(r+i*.55)
        b.box(u,5.01,z+4.11,.36,2.66,.18,i%2?copper:pearl)
      }
      b.box(side*r,6.25,z+4.03,5.97,.38,.57,0x4b3037)
      const high=side===1?.103:.897
      for(const dx of [-1,1]){
        b.pole(V(side*r+dx*2.6,6.39,z+3.56),point(high,.42,dx*side*.92),.18,copper,6,.11)
        b.pole(V(side*r+dx*2.6,6.39,z-3.56),point(high,-1.59,dx*side*.92),.18,pearl,6,.11)
      }
    }
    for(let i=0;i<36;i++){
      const a=i/36,c=(i+1)/36
      const q=(d,l,u,col,m=b)=>m.quad(point(a,d,l),point(c,d,l),point(c,d,u),point(a,d,u),col)
      q(1.8,-1.28,1.28,i%3===0?0xc87248:copper)
      q(-1.8,-1.28,1.28,pearl)
      for(const radial of [-1.28,1.28])b.quad(point(a,-1.8,radial),point(c,-1.8,radial),point(c,1.8,radial),point(a,1.8,radial),radial<0?0x6f4040:pearl)
      // Recessed enamel channels remain visible between the illuminated
      // inlays when the night lighting switches off.
      q(1.84,-1.09,-.46,k%2?0x882745:0x166267)
      q(1.84,.54,.92,0xf7c376)
      q(1.87,-.93,-.55,tone,led);q(1.87,.63,.77,warm,led)
      q(-1.87,-.19,.07,tone,led)
      if(i%3===1)glow(point(a,2.1,-.73),tone,5.3)
      for(const direction of [-1,1])b.pole(point(a,1.95,direction*.56),point(c,1.95,-direction*.56),.087,pearl)
      b.pole(point(a,1.89,1.23),point(c,1.89,1.23),.15,pearl)
      // Offset inner ribs and brass rosettes at each bolted segment.
      b.pole(point(a,-1.88,-1.28),point(c,-1.88,-1.28),.096,0xd99a60,5)
      b.pole(point(a,-1.73,-1.29),point(a,1.77,-1.29),.094,pearl,5)
      if(i%2===1)b.pole(point(a,1.82,0),point(a,2.15,0),.185,0xf4c274,7,.14)
      if(k>0){
        // Connect to the exact radius of the preceding hoop. Stretch
        // textile shades between the two shoulders, above the fencing.
        const dr=.92*(abs(k-3)-abs(k-2))
        const previous=t=>{
          const p=point(t,22.24,0)
          p.x+=dr*cos(t*PI)
          return p
        }
        if(i%4===0)b.pole(point(a,1,0),previous(a),.126,0x906456,6)
        if((i>=4&&i<11)||(i>=25&&i<32)){
          const sa=point(a,1.64),sb=point(c,1.64),pa=previous(a),pb=previous(c)
          const shade=(i+k)%3?0xf2c997:0xb46841
          const midA=sa.clone().lerp(pa,.5),midB=sb.clone().lerp(pb,.5)
          midA.y-=i%2?.39:1.46;midB.y-=i%2?1.46:.39
          b.tri(sa,sb,midB,shade)
          b.tri(sa,midB,midA,shade)
          b.tri(midA,midB,pb,shade)
          b.tri(midA,pb,pa,shade)
          b.pole(sa,midA,.075,pearl)
          b.pole(midA,pa,.075,pearl)
        }
      }
    }
  }
}

// Multi-storey chalets share timber siding and shutters from a small atlas.
// Foreground lodges also have projecting galleries with slatted balustrades.
function chalets(w){
  const {rand,ground,clearance,batch,free,reserve,lit,canvasMap,luminous:led,glow}=w
  const wood=canvasMap(512,512,c=>{
    for(let i=0;i<4;i++)for(let j=0;j<4;j++){
      c.save();c.translate(i*128,j*128)
      for(let k=0;k<16;k++){
        c.fillStyle='#9b5e37';c.fillRect(0,k*8,128,8)
        c.fillStyle='rgba(38,20,13,'+(.1+.33*rand())+')';c.fillRect(0,k*8,128,7)
        c.fillStyle='#3b2623';c.fillRect(0,k*8,128,1)
        for(let n=0;n<9;n++){
          c.fillStyle=rand()<.5?'#f1b6861f':'#250f1a41'
          c.fillRect(rand()*110,k*8+rand()*7,rand()*46,.6)
        }
      }
      c.fillStyle='#e7d8ba';c.fillRect(34,13,60,78)
      c.fillStyle='#243749';c.fillRect(38,17,52,70)
      c.fillStyle='#506880';c.fillRect(38,17,52,33)
      c.fillStyle='#ece4dd'
      c.fillRect(62,15,4,74);c.fillRect(37,47,54,4)
      c.fillRect(37,68,54,2);c.fillRect(37,30,54,2)
      for(const a of [8,96]){
        c.fillStyle=['#285149','#9f2720','#536171','#ca5935'][i]
        c.fillRect(a,14,24,76)
        c.fillStyle='#12182780'
        for(let k=0;k<12;k++)c.fillRect(a+2,18+k*6,21,2)
      }
      c.fillStyle='#273f22';c.fillRect(26,90,74,11)
      for(let k=0;k<53;k++){
        c.fillStyle=['#f2eee4','#ad2133','#4d7518','#d03931','#89a337'][k%5]
        c.fillRect(24+rand()*78,83+rand()*18,4,5)
      }
      c.fillStyle='#321c1c';c.fillRect(24,101,80,13)
      const shadow=c.createLinearGradient(0,0,0,80)
      shadow.addColorStop(0,'#291312bc');shadow.addColorStop(1,'#100b0900')
      c.fillStyle=shadow;c.fillRect(0,0,128,80)
      c.restore()
    }
  })
  const lanterns=canvasMap(512,512,c=>{
    c.fillStyle='#000';c.fillRect(0,0,512,512)
    for(let i=0;i<4;i++)for(let j=0;j<4;j++){
      if(rand()<.33)continue
      c.fillStyle=['#ffd78f','#bf6326','#ffac3c','#d98449'][floor(rand()*4)]
      for(const u of [38,66])for(const v of [17,32,51,70])c.fillRect(128*i+u,128*j+v,24,13)
    }
  })
  const wall=lit({map:wood,emissiveMap:lanterns})
  function chalet(x,z,small=false){
    const width=small?8+rand()*4:12+rand()*8
    const depth=small?8:11+rand()*4
    if(!free(x,z,hypot(width,depth)*.5+1))return
    reserve(x,z,max(width,depth)*.5)
    const y=ground(x,z),a=width*.5,b=depth*.5
    const floorCount=small?1:2+floor(rand()*2)
    const ridge=y+3.3+3.18*floorCount,peak=ridge+a*.5
    const roof=[0x303c49,0x88483a,0x8e4232,0x463835][floor(rand()*4)]
    const m=batch(x,z),panels=batch(x,z,wall,416,false)
    m.box(x,y-2.77,z,width-.46,12.84,depth-.33,0xdacdb3)
    const A=V(x-a,y+3.21,z+b),B=V(x+a,y+3.21,z+b),C=V(x+a,y+3.21,z-b),D=V(x-a,y+3.21,z-b)
    for(const [p,q,d] of [[A,B,width],[B,C,depth],[C,D,width],[D,A,depth]]){
      const u=floor(rand()*4)/4,v=floor(rand()*4)/4
      panels.quad(p,q,V(q.x,ridge,q.z),V(p.x,ridge,p.z),white,u,v,u+Math.round(d/4)*.25,v+floorCount*.25)
    }
    const near=clearance(x,z)<92
    for(const sign of [-1,1]){
      const e=x+sign*(a+1.42)
      const overhang=z+sign*b
      m.quad(V(e,ridge-.32,z+b+1),V(x,peak,z+b+1),V(x,peak,z-b-1),V(e,ridge-.32,z-b-1),roof)
      m.tri(V(x-a,ridge,overhang),V(x+a,ridge,overhang),V(x,peak,overhang),timber)
      m.box(e,ridge-.39,z,.19,.36,depth+2,0x593425)
      if(near){
        // Projecting heads, reveals and lintels break up the timber walls.
        const face=overhang+sign*.09
        const gable=(u,h)=>V(x+u,ridge+h,face)
        const fanWidth=min(a*.32,1.86)
        m.tri(gable(-fanWidth,.21),gable(fanWidth,.21),gable(0,fanWidth+.21),0x183341)
        m.box(x,ridge+.12,face,fanWidth*2.34,.18,.24,0xd6b387)
        for(let j=-3;j<=3;j++){
          const h=(1-abs(j)*.25)*fanWidth
          m.box(x+fanWidth*j*.25,ridge+.21+h*.5,face+sign*.07,.087,h,.084,0xcba979)
        }
        const doorZ=overhang-sign*.114
        m.box(x,y+1.31,doorZ,1.66,2.83,.17,0x36231e)
        m.box(x,y+2.77,doorZ+sign*.21,2.18,.24,.71,timber)
        for(const side of [-1,1]){
          const ox=x+side*a*.53
          m.box(ox,y+1.7,doorZ,2.2,1.61,.21,0x193847)
          m.box(ox,y+1.7,doorZ+sign*.14,.12,1.67,.12,0xe1d8bb)
          m.box(ox,y+.89,doorZ+sign*.14,2.49,.17,.28,timber)
          m.pole(V(ox,y+2.23,doorZ),V(ox,y+3.23,face+sign*.91),.12,timber)
        }
        for(let k=0;k<floorCount;k++){
          const h=y+3.27+k*3.18,fz=overhang+sign*1.06
          m.box(x,h,overhang+sign*.44,width+.96,.24,1.26,0x75442a)
          m.box(x,h+.77,fz,width+.93,.59,.17,timber)
          m.box(x,h+1.14,fz,width+.97,.131,.24,0xc99d68)
          for(let i=-a;i<a;i+=1.31)m.box(x+i,h+.69,fz,.106,1.01,.23,0x3a2924)
          if(k===0)led.box(x,h-.19,fz,width,.065,.06,warm)
        }
        for(const side of [-1,1])m.pole(V(x+side*(a+1.5),ridge-.39,overhang+sign),V(x,peak,overhang+sign),.177,0xceaa78)
        glow(V(x,y+2.7,overhang+sign*.66),warm,4.88)
      }
    }
    m.box(x+a*.4,peak-.83,z+1.87,1.08,4.6,1.28,0x80796e)
    m.box(x+a*.4,peak+1.5,z+1.87,1.29,.19,1.47,slate)
  }
  const clockFace=canvasMap(256,256,c=>{
    c.fillStyle='#1a293a';c.fillRect(0,0,256,256)
    c.fillStyle='#fff9de';c.beginPath();c.arc(128,128,115,0,tau);c.fill()
    c.translate(128,128)
    c.fillStyle='#12233a'
    for(let i=0;i<60;i++){
      const size=i%5===0?24:9,w=i%5===0?9:3
      c.fillRect(-w*.5,-107,w,size)
      c.rotate(tau/60)
    }
    c.rotate(-.82);c.fillRect(-6,-66,12,74)
    c.rotate(1.86);c.fillRect(-4,-90,8,98)
    c.fillStyle='#cc2d24';c.beginPath();c.arc(0,0,10,0,tau);c.fill()
  })
  const dial=lit({map:clockFace,emissiveMap:clockFace})
  function tower(x,z){
    if(!free(x,z,13))return
    reserve(x,z,14)
    const b=batch(x,z),sign=batch(x,z,dial,631,false)
    const y=ground(x,z),base=y+27
    b.box(x,y+7,z,9,34,9,0xf3ddaa)
    b.box(x,y+22,z,9.64,.82,9.64,timber)
    b.box(x,base-2.38,z,9.23,4.2,9.23,slate)
    b.box(x,base,z,10.19,.72,10.19,timber)
    for(let i=0;i<4;i++){
      const a=i*PI*.5
      const p=(u,h,d=4.58)=>V(x+u*cos(a)+d*sin(a),base+h,z+d*cos(a)-u*sin(a))
      b.tri(p(-5.4,0,5.4),p(5.4,0,5.4),V(x,base+16.64,z),0x235257)
      b.pole(p(-5.4,0,5.4),V(x,base+16.64,z),.105,0xa4bead)
      sign.quad(p(-2.43,-10.96),p(2.43,-10.96),p(2.43,-6.1),p(-2.43,-6.1),white)
      for(let k=-3;k<=3;k+=2)led.quad(p(k-.57,-4.02,4.64),p(k+.57,-4.02,4.64),p(k+.57,-.86,4.64),p(k-.57,-.86,4.64),warm)
      glow(p(0,-2.41,4.78),warm,5.46)
    }
    b.pole(V(x,base+16,z),V(x,base+20,z),.123,0xeec261)
    glow(V(x,base+19.81,z),tint(0xff5d20,3),3.32)
  }
  for(const [x,z] of [[-47,-380],[61,248],[186,-519],[693,-470],[912,326],[477,542],[589,40]]){
    tower(x,z)
    for(let j=0;j<32;j++)chalet(x+rand()*151-76,z+rand()*135-67,j%3===0)
  }
  for(let j=0;j<260;j++){
    const x=rand()*1434-110,z=rand()*1620-760
    if(clearance(x,z)<90)chalet(x,z,rand()<.61)
  }
  w.update.push((t,wet)=>{
    wall.color.setScalar(wet?.41:1)
    wall.emissive.setScalar(wet?1.72:0)
    dial.emissive.setScalar(wet?1.21:0)
  })
}

// Twisting office towers share the same atlas by day and night. Keep the
// floor heights aligned with the baked surrounds as the towers taper.
function skyline(w){
  const {rand,ground,batch,free,reserve,canvasMap,luminous:led,glow}=w
  const screens=towerScreens(w)
  const windows=canvasMap(1024,1024,c=>{
    for(let i=0;i<16;i++)for(let j=0;j<16;j++){
      const x=i*64,y=j*64
      c.fillStyle=['#508197','#518390','#719aa3','#486d81','#507590'][floor(rand()*5)]
      c.fillRect(x,y,64,64)
      c.fillStyle='#1a364d';c.fillRect(x,y,64,7)
      c.fillStyle='#2d3c50';c.fillRect(x,y+53,64,11)
      c.fillStyle='#afa693';c.fillRect(x,y+52,64,3)
      c.fillStyle='#8fa0a7';c.fillRect(x,y,3,54)
      c.fillStyle='#385565';c.fillRect(x+32,y,2,54)
      // Vary the blinds independently on each side of a mullion.
      for(let k=0;k<2;k++){
        const stop=(13*i+19*j+7*k)%9
        c.fillStyle='#c7e8f162'
        for(let m=0;m<stop;m++)c.fillRect(x+4+31*k,y+8+4*m,27,2)
      }
      const shadow=c.createLinearGradient(x,y,x,y+64)
      shadow.addColorStop(0,'#041535d5');shadow.addColorStop(.56,'#04153518')
      shadow.addColorStop(1,'#00283a99')
      c.fillStyle=shadow;c.fillRect(x,y,64,64)
    }
  })
  const lightMap=canvasMap(1024,1024,c=>{
    c.fillStyle='#000';c.fillRect(0,0,1024,1024)
    for(let i=0;i<16;i++)for(let j=0;j<16;j++){
      const dark=rand()<.54,x=i*64,y=j*64
      // Entire lobby levels share a ceiling ribbon and warm downlights.
      // Preserve the existing random stream for the skyline and trees.
      if(j===2||j===13){
        c.fillStyle=j===2?'#80cefc':'#ffbe72'
        c.globalAlpha=.72
        for(const dx of [4,35]){
          c.fillRect(x+dx,y+8,27,5)
          c.fillRect(x+dx+3,y+16,3,19)
        }
      }
      if(dark)continue
      c.fillStyle=['#9acbef','#bddfff','#d48d69','#fed297','#ffe7b9','#ffeab2'][floor(rand()*6)]
      c.globalAlpha=.22+.64*rand()
      c.fillRect(x+4,y+8,27,41);c.fillRect(x+35,y+8,27,41)
      c.fillStyle='#fff6cd'
      c.fillRect(x+8,y+11,19,3);c.fillRect(x+39,y+11,19,3)
      c.fillStyle='#0b1824'
      for(let k=0;k<5;k++)c.fillRect(x+4+rand()*46,y+27+rand()*16,9,24)
    }
    c.globalAlpha=1
  })
  const glass=siroccoGlass(w,windows,lightMap)
  const amber=tint(0xffaa45,2.56),mint=tint(0x21ffcf,2.1)
  function tower(x,z,r,storeys,index){
    if(!free(x,z,1.4*r))return
    reserve(x,z,r*1.27)
    const base=ground(x,z),height=storeys*4.1
    const b=batch(x,z),front=batch(x,z,glass,410,false),n=index%2?8:6
    const style=index%4,twist=[.05,.85,0,-.75][style]
    const col=[white,0xb9cbe4,0xffdeaf,0xa6f6f2][style]
    const tone=[amber,mint,ice,tint(0xff468a,1.45)][style]
    const sections=max(2,floor(storeys/4))
    const at=(k,u,dr=0)=>{
      const angle=k*tau/n+u*twist
      const off=style===1?u*r*.48:0
      const radius=r*(1.-u*(style===2?.34:.07))+dr
      return V(x+radius*sin(angle)+off,base+u*height,z+radius*cos(angle))
    }
    const panes=floor(r*.3)
    const top=at(0,1)
    const peak=V(x+(style===1?r*.48:0),top.y+1,z)
    for(let i=0;i<n;i++){
      for(let j=-1;j<sections;j++){
        const a=j/sections,c=(j+1)/sections
        const l=at(i,a),r=at(i+1,a),tr=at(i+1,c),tl=at(i,c)
        const u=(i*panes+index)/16,v=j*.25+index/16
        front.quad(l,r,tr,tl,col,u,v,u+panes/16,v+.25)
        if(j<0)continue
        screens.bay(l,r,tr,tl,panes,col)
        if(index%2===0||i%2===0){
          b.quad(at(i,a,.44),at(i+.05,a,.44),at(i+.05,c,.44),at(i,c,.44),0xf9d79d)
          led.quad(at(i,a,.49),at(i+.025,a,.49),at(i+.025,c,.49),at(i,c,.49),tone)
        }
        if((style===1||style===3)&&j%2===0){
          // Recessed shadow bands below the projecting terrace lips.
          b.quad(at(i,c,.07),at(i+1,c,.07),at(i+1,c,1.16),at(i,c,1.16),slate)
          b.quad(at(i,c,1.16),at(i+1,c,1.16),at(i+1,c+.59/height,1.16),at(i,c+.59/height,1.16),col)
        }
        if(style===2||j===sections-1){
          b.quad(at(i,c-.77/height,.79),at(i+1,c-.77/height,.79),at(i+1,c,.79),at(i,c,.79),white)
          led.quad(at(i,c-.54/height,.83),at(i+1,c-.54/height,.83),at(i+1,c,.83),at(i,c,.83),tone)
        }
      }
      b.tri(at(i,1,.79),at(i+1,1,.79),peak,steel)
      // Set-back roof plant behind scalloped fins and a lit parapet.
      const crown=(k,y,d=.48)=>at(k,1,d).add(V(0,y,0))
      const rise=k=>2.3+(style===2?6.1:3.3)*(.5+.5*cos((k+index)*tau/n*(1+style%2)))
      b.quad(crown(i,.02),crown(i+1,.02),crown(i+1,1.21),crown(i,1.21),steel)
      b.pole(crown(i,0),crown(i,rise(i)),.47,col,5,.27)
      b.pole(crown(i,rise(i)),crown(i+1,rise(i+1)),.28,col)
      led.pole(crown(i,rise(i)-.38),crown(i+1,rise(i+1)-.38),.14,tone)
      if(i%2===style%2){
        b.pole(crown(i,rise(i)-.26),crown(i+1,1.23),.22,steel)
        b.pole(crown(i,1.23),crown(i+1,rise(i+1)-.26),.22,steel)
      }
    }
    b.box(peak.x,peak.y+2,z,r*.77,4.41,r*.64,steel)
    b.box(peak.x,peak.y+4.29,z,r*.84,.38,r*.71,col)
    for(const side of [-1,1]){
      const u=peak.x+side*r*.23
      b.box(u,peak.y+5.14,z,r*.23,1.4,r*.49,slate)
      for(let i=-2;i<=2;i++)b.box(u,peak.y+5.92,z+i*r*.095,r*.24,.22,.42,steel)
    }
    const tip=V(peak.x,peak.y+height*.15,z)
    if(storeys>19){
      b.pole(peak,tip,.34,steel,4,.077)
      glow(tip,tint(0xff291f,4.1),6.5)
    }
    glow(at(1,1,.94),tone,7.4)
  }
  for(const [x,z,count] of [[-156,-685,16],[285,-542,11],[772,-121,11],[405,362,14],[1015,689,13],[-139,307,14]]){
    for(let i=0;i<count;i++){
      tower(x+rand()*237-117,z+rand()*187-92,12+rand()*13,13+floor(rand()*31),i)
    }
    screens.finish(x,z)
  }
}
