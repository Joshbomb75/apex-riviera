import * as T from 'three'
import {windSail} from './sail.js'

const {sin,cos,PI,min,max,abs,sign}=Math
const tau=2*PI
const V=(x,y,z)=>new T.Vector3(x,y,z)
const stone=0xffedd2,bronze=0xc37942,steel=0x334553,shade=0x452d33
const light=(hex,n)=>new T.Color(hex).multiplyScalar(n)
const gold=light(0xffb761,2.35),aqua=light(0x56fbea,2.09)

// Reuse the sky probe baked for the car. World-space reflection rays keep
// the sun in place even when passing lighting rigs rotate the paint probe.
// Keep the mullions, blinds and marquee out of the glass.
export function siroccoGlass(w,map,emissiveMap,resort=false){
  const glass=w.lit({map,emissiveMap})
  const probe={value:null}
  glass.customProgramCacheKey=()=>resort?'sirocco-terrace':'sirocco-tower'
  glass.onBeforeCompile=shader=>{
    shader.uniforms.dusk=w.night
    shader.uniforms.time=w.clock
    shader.uniforms.skyProbe=probe
    const image=w.scene.environment?.image
    const sample=image?`
      #define ENVMAP_TYPE_CUBE_UV
      #define CUBEUV_TEXEL_WIDTH ${1/image.width}
      #define CUBEUV_TEXEL_HEIGHT ${1/image.height}
      #define CUBEUV_MAX_MIP ${Math.log2(image.height/4).toFixed(1)}
      #include <cube_uv_reflection_fragment>
      vec3 reflection(vec3 dir){return textureCubeUV(skyProbe,dir,.105).rgb;}
    `:`
      vec3 reflection(vec3 dir){
        return mix(vec3(1.2,.72,.48),vec3(.06,.21,.46),smoothstep(-.08,.54,dir.y));
      }
    `
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`
      #include <common>
      uniform float dusk,time;
      uniform sampler2D skyProbe;
      ${sample}
    `).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      if(${resort?'vMapUv.y < .625':'true'}) {
        vec3 eye=normalize(vViewPosition);
        vec3 ray=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
        float viewAngle=clamp(abs(dot(normal,eye)),0.,1.);
        float fres=.21+.59*pow(1.-viewAngle,5.);
        // Reflected light is stronger on the blue-green film of each pane.
        float pane=smoothstep(.025,.128,sampledDiffuseColor.b-sampledDiffuseColor.r);
        if(dusk<.5){
          vec3 sky=reflection(ray)*vec3(.51,.82,.98);
          vec3 sand=vec3(.48,.26,.135);
          sky=mix(sand,sky,smoothstep(-.08,.025,ray.y));
          diffuseColor.rgb*=1.-fres*pane;
          totalEmissiveRadiance+=pane*fres*min(sky,vec3(8.,5.,3.));
        }else{
          totalEmissiveRadiance+=pane*fres*vec3(.014,.068,.146);
        }
      } else {
        float sweep=fract(.098*time)*1.6-.3;
        totalEmissiveRadiance+=vec3(1.,.7,.36)*diffuseColor.rgb*(1.-smoothstep(.0,.21,abs(vMapUv.x-sweep)));
      }
    `)
  }
  w.update.push((t,night)=>{
    probe.value=w.scene.environment
    glass.emissive.setScalar(night?(resort?1.62:1.26):0)
    glass.color.setScalar(night?(resort?.13:.19):1)
  })
  return glass
}

// One atlas for recessed glazing, softly lit rooms and the resort marquee.
// The two maps share the same mullions so the windows line up at dusk.
function curtainWall(w){
  const atlas=lamps=>w.canvasMap(1024,512,c=>{
    c.fillStyle=lamps?'#02070f':'#173548'
    c.fillRect(0,0,1024,512)
    for(let j=0;j<2;j++)for(let k=0;k<8;k++){
      const x=128*k,y=192+160*j
      const pane=c.createLinearGradient(x,y,x+9,y+158)
      pane.addColorStop(0,'#152832')
      pane.addColorStop(.53,['#4d9caf','#398897','#4f879f','#4799aa'][k%4])
      pane.addColorStop(.78,'#296274');pane.addColorStop(1,'#0d3341')
      const hue=['#ffb458','#01050a','#ffda97','#326b81','#080e16','#ffc279','#9f5843'][(j*3+k)%7]
      c.fillStyle=lamps?hue:pane
      c.fillRect(x+4,y+6,121,146)
      c.fillStyle=lamps?'#000813':'#244954'
      c.fillRect(x+63,y,4,160)
      c.fillRect(x,y+28,128,4)
      c.fillStyle=lamps?'#170f1e':'#142935'
      for(let i=0;i<4;i++)c.fillRect(x+7+30*i,y+112+14*sin(i+k),23,45)
      c.fillStyle=lamps?'#ffe5bf53':'#bce1d740'
      c.fillRect(x+5,y+5,11+22*(k%2),148)
      c.fillRect(x+107,y+5,15,148)
    }
    c.fillStyle=lamps?'#140819':'#4b192a'
    c.fillRect(0,0,1024,192)
    c.fillStyle='#ffbe67'
    for(let i=0;i<6;i++){
      c.beginPath()
      c.moveTo(37+i*23,147);c.lineTo(56+i*23,147)
      c.lineTo(90+i*21,53+24*cos(i*1.22));c.lineTo(73+i*21,53+24*cos(i*1.22));c.fill()
    }
    c.fillStyle='#fff5cb';c.font='italic 900 122px sans-serif'
    c.textAlign='center';c.fillText('S I R O C C O',605,141,756)
  })
  return siroccoGlass(w,atlas(false),atlas(true),true)
}

// Test a rotated footprint in small cells so a long building can run parallel
// to the racing surface. Reserve the entire plot before any planting starts.
function site(w,s,side,depth,span,offset){
  const {pos,right,forward}=w.track.sample(s)
  right.y=forward.y=0
  right.normalize().multiplyScalar(side);forward.normalize()
  const p=(x,y,z)=>pos.clone().addScaledVector(right,x+offset).addScaledVector(forward,z).add(V(0,y,0))
  const cells=[]
  let low=0,high=0
  for(let x=5-depth;x<depth;x+=10)for(let z=5-span;z<span;z+=10){
    const q=p(x,0,z)
    if(!w.free(q.x,q.z,7.2))return
    const h=w.ground(q.x,q.z)-pos.y
    high=max(h,high);low=min(h,low)
    cells.push(q)
  }
  if(high-low>20)return
  for(const q of cells)w.reserve(q.x,q.z,7.2)
  const {x,z}=p(0,0,0)
  return {p,b:w.batch(x,z),low:low-6,high,x,z}
}

function resort(w,glass){
  const plot=site(w,481,1,30,80,46)
  if(!plot)return
  const {p,b,low,x,z}=plot,windows=w.batch(x,z,glass,750,false)
  const led=w.luminous,segments=44,levels=9
  // Broad end balconies taper towards the dunes. A continuous parapet
  // sweeps up above the roof terrace at the end facing the start lights.
  const round=v=>sign(v)*abs(v)**.71
  function at(i,f,r=0,lift=0){
    const a=i*tau/segments,u=f/levels
    const dx=round(sin(a)),dz=round(cos(a))
    const rx=18+1.83*sin(3*u+2*a)+r
    const rz=74-12*u*u+r
    return p(dx*rx-3*sin(4*u),f*4.62+lift+2.7,-dz*rz-11*u*u)
  }
  for(let i=-segments/2;i<segments/2;i++){
    const n=i+1
    const base=(j,h)=>at(j,0,3.7,h)
    const sill=j=>4.62+7.6*max(0,sin(j*tau/segments))
    b.quad(base(i,low),base(n,low),base(n,sill(n)),base(i,sill(i)),shade)
    b.quad(base(i,sill(i)),base(n,sill(n)),at(n,1,0,sill(n)-4.62),at(i,1,0,sill(i)-4.62),stone)
    if(i<0){
      // Deeply shaded arcade, with a projecting header over the doors.
      const facade=(j,y)=>at(j,0,3.83,y)
      const u=(i+24)%8/8
      windows.quad(facade(i,-2.6),facade(n,-2.6),facade(n,3.32),facade(i,3.32),
        0x718d94,u,.004,u+.124,.307)
      b.pole(facade(i,low),facade(i,4.62),.33,bronze)
      b.pole(facade(i,3.62),facade(n,3.62),.21,stone)
      led.pole(facade(i,3.21),facade(n,3.21),.096,gold)
      // A cantilevered entrance runs around the corner below the sign.
      // Stay inside the reserved footprint, even beside the main straight.
      if(i>=-10&&i<=-2){
        const lip=(k,h=0)=>at(k,0,7.26,3.08+h)
        b.quad(facade(i,3.74),facade(n,3.74),lip(n),lip(i),i%3?stone:0xd79347)
        b.quad(lip(i),lip(n),lip(n,-.36),lip(i,-.36),bronze)
        b.pole(facade(i,4.52),lip(i),.061,steel)
        led.pole(lip(i,-.39),lip(n,-.39),.067,gold)
        if(i%2===0)b.pole(lip(i,-.34),lip(i,low-3.08),.126,stone)
      }
    }
    for(let f=1;f<=levels;f++){
      const edge=(j,h,r=3.08)=>at(j,f,r,h)
      const fascia=(d,h0,h1,color,m=b)=>m.quad(edge(i,h0,d),edge(n,h0,d),edge(n,h1,d),edge(i,h1,d),color)
      b.quad(edge(i,0),edge(n,0),edge(n,-.27,-.4),edge(i,-.27,-.4),0x7a5542)
      b.quad(edge(i,.66),edge(n,.66),edge(n,.66,-.3),edge(i,.66,-.3),0xd8b287)
      fascia(3.08,0,.68,stone)
      fascia(3.12,.14,.31,f%3?gold:aqua,led)
      if(f===levels)continue
      const marquee=f===3&&i>=-4&&i<0
      const u=marquee?(i+4)/4:(i+24+(f%3))%8/8
      const v=marquee?.629:(f%2)*.3125+.003
      const wall=(j,k)=>at(j,k,marquee?3.05:0,k===f?.65:-.02)
      windows.quad(wall(i,f),wall(n,f),wall(n,f+1),wall(i,f+1),0xffffff,
        u,v,u+(marquee?.25:.124),v+(marquee?.367:.306))
      if(marquee)continue
      fascia(2.34,.66,1.51,0x285564)
      fascia(2.37,1.51,1.63,bronze)
      if((i+f)%3===0){
        b.pole(edge(i,.66,2.51),at(n,f+1,2.51),.21,stone)
        b.pole(edge(n,.66,2.51),at(i,f+1,2.51),.21,stone)
      }
      b.pole(edge(i,.58,.49),at(i,f+1,.49),.13,bronze)
      if(i%5===0&&f%2===1)w.glow(edge(i,.37,3.3),gold,3.1)
    }
    const crown=(j,h=0,r=3.68)=>{
      const a=tau*j/segments
      return at(j,levels,r,h+8.31+3.53*cos(3*a)+2.9*cos(a))
    }
    const center=p(0,48,-11)
    b.tri(crown(i),crown(n),center,stone)
    b.quad(crown(i),crown(n),crown(n,-1.32),crown(i,-1.32),bronze)
    led.quad(crown(i,-.21,3.76),crown(n,-.21,3.76),crown(n,-.58,3.76),crown(i,-.58,3.76),gold)
    b.tri(at(i,levels,0,.6),at(n,levels,0,.6),p(0,45,-11),steel)
    b.pole(at(i,levels,2,.6),crown(n,-1.2),.2,stone)
    b.pole(at(n,levels,2,.6),crown(i,-1.2),.2,stone)
    if(i%3===0)w.glow(crown(i,-.38,3.9),gold,4.21)
  }
}

// Saddle-shaped roofs stitched from eight scalloped gores per mast. Tension
// cables meet the seams at the backing truss and the front lip of the roof.
function pavilion(w,glass,s,side,count){
  const plot=site(w,s,side,10,count*10,31)
  if(!plot)return
  const {p,b,low,high,x,z}=plot,led=w.luminous
  const suite=w.batch(x,z,glass,750,false)
  const edge=count*10-.4,h=3.76+min(4,high*.53),roof=h+6.22
  const face=(x,y,u,v,col,m=b)=>m.quad(p(x,y,-edge),p(x,y,edge),p(u,v,edge),p(u,v,-edge),col)
  face(-7.2,low,-7.2,h,shade)
  face(8.9,low,8.9,roof,steel)
  face(-7.2,h,8.9,h,stone)
  face(-7.36,h-.62,-7.36,h+.14,stone)
  face(-7.41,h-.19,-7.41,h+.07,aqua,led)
  face(-6.93,h,-6.93,h+.86,steel)
  face(-6.93,h+.86,-6.93,h+.98,bronze)
  face(-2,h+4,8.95,roof,shade)
  for(const k of [-edge,edge]){
    b.quad(p(-7.2,low,k),p(8.9,low,k),p(8.9,h,k),p(-7.2,h,k),shade)
    b.quad(p(-2,h,k),p(8.9,h,k),p(8.9,roof,k),p(-2,h+4,k),bronze)
    const outer=k+sign(k)*.05
    const logo=(a,y)=>p(3.45-a*side*sign(k),h+y,outer)
    suite.quad(logo(-5,.59),logo(5,.59),logo(5,3.42),logo(-5,3.42),0xffffff,.001,.629,.999,.995)
    for(let j=0;j<=8;j++){
      const anchor=-6.9+j*1.96
      b.pole(p(anchor,low,outer),p(anchor,h,outer),.103,bronze)
    }
    b.pole(p(-7.2,h,outer),p(8.9,h,outer),.17,stone)
    led.pole(p(-7.2,h-.37,outer),p(8.9,h-.37,outer),.105,aqua)
  }
  for(let j=0;j<count;j++){
    const c=20*j-(count-1)*10
    const top=roof+8.2+2.1*sin(j*2+s)
    b.pole(p(3,h,c),p(3,top+1.57,c),.23,steel,5,.09)
    w.glow(p(3,top+1.61,c),gold,4.2)
    for(let k=0;k<5;k++){
      const a=c-10+4*k,u=(j+k)%8/8
      suite.quad(p(-2,h,a),p(-2,h,a+4),p(-2,h+4,a+4),p(-2,h+4,a),0xffffff,u,.005,u+.124,.307)
      b.pole(p(-2.4,h,a),p(-2.4,h+4,a),.15,stone)
      b.pole(p(-7.23,low,a),p(-7.23,h-.61,a),.12,bronze)
    }
    const rim=[[-9,-10],[-7.6,0],[-9,10],[0,8.8],[9,10],[8.1,0],[9,-10],[0,-8.8]]
    function seam(i,t){
      const [x,z]=rim[i%8]
      return p(3+(x-3)*(1-t),roof+(i%2?-.8:1.08)*(1-t)+(top-roof)*t**2.46,c+z*(1-t))
    }
    for(let i=0;i<8;i++){
      if(i%2===0){
        b.pole(seam(i,0),p(3,top+1.46,c),.049,steel)
        b.pole(p(rim[i][0]*.77,h-.31,c+rim[i][1]*.78),seam(i,0),.114,stone)
      }
      const tint=i%4===1?0xffd29a:stone
      for(let k=0;k<4;k++){
        const a=k/5,d=a+.2
        b.quad(seam(i,a),seam(i+1,a),seam(i+1,d),seam(i,d),tint)
      }
      b.tri(seam(i,.8),seam(i+1,.8),seam(i,1),tint)
      led.pole(seam(i,0),seam(i+1,0),.082,gold)
    }
    w.glow(p(-7.6,roof-1,c),gold,4.75)
  }
}

export function siroccoDetail(w){
  windSail(w)
  const glass=curtainWall(w)
  resort(w,glass)
  for(const [s,side,count] of [
    [504,-1,5],[665,-1,3],[1285,-1,4],[1820,-1,3],
    [2475,1,3],[2930,1,3],[3600,-1,3],[4000,-1,4],
    [4695,1,4],[5400,-1,3],[5690,1,4]
  ])pavilion(w,glass,s,side,count)
}

// Each district adds a single draw for the sunshades around the recessed
// windows. The glass, structural bands and crown stay in the distant model.
// Bake all transforms at construction, including on the twisting towers.
export function towerScreens(w){
  const cube=new T.BoxGeometry()
  const material=new T.MeshLambertMaterial()
  const pieces=[],districts=[],ranges=[220,350,480,540]
  const axis=V(0,0,0),centre=V(0,0,0),normal=V(0,0,0),across=V(0,0,0)
  function beam(a,b,breadth,depth,color){
    axis.subVectors(b,a)
    const length=axis.length()
    axis.normalize()
    across.crossVectors(normal,axis).normalize()
    const out=V(0,0,0).crossVectors(axis,across)
    centre.lerpVectors(a,b,.5).addScaledVector(out,depth*.31)
    const matrix=new T.Matrix4().makeBasis(axis,across,out)
    matrix.scale(V(length+.06,breadth,depth)).setPosition(centre)
    pieces.push({matrix,color})
  }
  function bay(a,b,c,d,panes,color){
    // Follow the panel edges as the tower twists. The local outward axis
    // keeps most of each shade proud of the glass.
    normal.set(a.z-b.z,0,b.x-a.x).normalize()
    for(let k=1;k<=4;k++){
      const y=k/4
      beam(a.clone().lerp(d,y),b.clone().lerp(c,y),k===4?.31:.18,k===4?1.16:.87,color)
    }
    for(let k=2;k<panes;k+=2){
      const x=k/panes
      beam(a.clone().lerp(b,x),d.clone().lerp(c,x),.18,1.08,bronze)
    }
  }
  function finish(x,z){
    if(!pieces.length)return
    const screens=new T.InstancedMesh(cube,material,pieces.length)
    screens.name='Recessed window surrounds'
    const tint=new T.Color()
    pieces.forEach(({matrix,color},i)=>{
      screens.setMatrixAt(i,matrix)
      screens.setColorAt(i,tint.setHex(color))
    })
    screens.computeBoundingSphere()
    pieces.length=0
    const district=new T.LOD()
    district.name='Sirocco sunshades'
    district.position.set(x,65,z)
    screens.position.copy(district.position).negate()
    district.addLevel(screens,0)
    district.addLevel(new T.Group(),540)
    w.scene.add(district)
    districts.push(district)
  }
  w.update.push((t,night)=>{
    material.color.setScalar(night?.31:1)
    for(const district of districts)district.levels[1].distance=ranges[w.quality.value]
  })
  return {bay,finish}
}
