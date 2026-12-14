// Prefabricated polar observatories sit above the drifts on steel trestles.
// A chamfered gallery wraps each module, with a recessed band of insulated
// glazing behind the outer weather frame. Reuse the existing steelwork
// batches so a bank of windows does not become a bank of draw calls.
import {V,random,panel} from './base.js'

const {cos,sin,PI}=Math
const iron=0x26394a,navy=0x101b2a,oxide=0xec491b,amber=0xffad41
const snow=0xdeeef4,steel=0x7994a3,glacier=0x5899a8

export function researchBase(scene,kit,night,x,z,dir,large){
  const {add,beam,box,cyl,ball}=kit,rand=random(333+z)
  const at=(u,h,v)=>V(x+u*dir,10+h,z+v)
  const wall=(u,h,v,w,y,d,color,lit)=>add(box,at(u,h,v),w,y,d,color,lit)
  for(let j=-1;j<=1;j++){
    const mid=32*j,tall=j===0&&large,h=tall?14:7.3+rand()*3
    const paint=j===1||tall?oxide:j===0?glacier:snow
    // Cross-braced elevated substructure, loading bays, access lights.
    wall(0,.38,mid,16.8,5.96,24,navy)
    for(let k=-2;k<=2;k++){
      const v=mid+k*5
      wall(-8.53,1.44,v,.31,3.6,4.5,iron)
      for(let l=0;l<5;l++)wall(-8.73,.5+l*.49,v,.1,.09,4.4,steel)
      wall(-8.97,3.16,v,.41,.18,3.7,amber,1.91)
      for(const d of [-1,1])beam(at(10.4*d,-2.4,v),at(8.9*d,4.4,v),.44,.44,steel)
    }
    for(const d of [-1,1]){
      beam(at(-9.6,-1.33,mid+d*12),at(-9,4,mid),.36,.32,oxide)
      wall(0,.81,mid+d*12.4,15.3,4.5,.81,iron)
      for(let i=-2;i<=2;i++){
        const u=i*3.11
        beam(at(u-1.46,-1.79,mid+d*13.04),at(u+1.46,3.21,mid+d*13.04),.3,.34,steel)
        wall(u,2.62,mid+d*13,.94,.16,.19,amber,2.1)
      }
      wall(0,3.29,mid+d*13.5,15.7,.16,.84,snow)
    }
    wall(0,h*.5+2.3,mid,16,h,25,navy)
    wall(0,h+2.13,mid,16.5,.58,28.9,snow)
    wall(0,h+2.13,mid,19.7,.57,24.7,snow)
    const plan=[[-7.5,14],[7.5,14],[9.5,12],[9.5,-12],[7.5,-14],[-7.5,-14],[-9.5,-12],[-9.5,12]]
    for(const [i,[u,v]] of plan.entries()){
      const [U,W]=plan[(i+1)%8],len=Math.hypot(U-u,W-v)
      const edge=(t,y,offset=0)=>at(u+(U-u)*t+(v-W)*offset/len,y,mid+v+(W-v)*t+(U-u)*offset/len)
      const band=(y,w,b,c,lit=0,d=0)=>beam(edge(0,y,d),edge(1,y,d),w,b,c,lit)
      band((h-1.28+3.36)*.5,.77,h-4.64,paint)
      band(3.45,1.02,.46,steel)
      band(h-.6,.68,4.5,navy)
      band(h+1.37,1.21,1.45,paint)
      band(h+2.08,1.49,.37,snow)
      band(h-2.4,1.17,.35,iron)
      band(h-2.18,.85,.13,snow,0,.31)
      band(h+.89,1.32,.21,navy)
      const bays=i%2?1:i%4===0?7:11
      for(let k=0;k<bays;k++){
        const t=k/bays,T=(k+1)/bays,lit=rand()
        const color=lit>(night?.4:.68)?0xffb35f:lit>.22?0x77bfdb:0x175278
        const flux=lit<.22?.46:(night?.71:.21)*(.64+1.46*rand())
        beam(edge(t,h-.71,.36),edge(T,h-.71,.36),.12,2.56,color,flux)
        beam(edge(t,h+.36,.44),edge(T,h+.36,.44),.105,.138,lit>.4?0xffce86:0x9ce8fb,flux*2.6)
        add(box,edge(t,h-.64,.45),.16,2.99,.15,iron)
        if(k%3===0||i%2)add(box,edge(t,h-.33,.61),.24,4.33,.25,snow)
      }
      band(h-1.33,.15,.063,iron,0,.46)
      if(i%2){
        beam(edge(.5,2.32,-.15),edge(.5,h-2.4,.61),.71,.68,steel)
        band(h+1.35,.18,.22,amber,4,.7)
      }
    }
    // Service catwalk and steam pipes along the road-facing elevation.
    wall(-10.3,h-2.64,mid,2.26,.32,24,iron)
    for(const y of [h-2.04,h-1.52])wall(-11.35,y,mid,.083,.092,24,amber)
    for(let i=-6;i<=6;i++){
      wall(-11.35,h-2.07,mid+2*i,.093,1.22,.091,steel)
      if(!(i%2))beam(at(-9.84,h-4.2,mid+2*i),at(-11.32,h-2.72,mid+2*i),.17,.17,iron)
    }
    for(const i of [-1,1]){
      const height=h-3.65+i*.29
      add(cyl,at(-10.18,height,mid),.4,24,.4,i>0?snow:iron,0,0,PI/2)
      wall(5*i,h+2.98,mid,3.5,1.62,8.42,iron)
      for(let k=-3;k<=3;k++)wall(5*i,h+3.76,mid+k*1.17,3.57,.19,.48,snow)
    }
    // Mast-mounted beacons and service links between the modules.
    if(j<1)wall(0,h-3,mid+16,6.21,3.58,6.6,snow)
    if(j!==0)continue
    add(cyl,at(0,h+4,0),10.5,3.2,10.5,iron)
    add(ball,at(0,h+5,0),10.1,10.1,10.1,snow)
    add(cyl,at(0,h+5,0),10.62,.37,10.62,oxide)
    for(const d of [-1,1]){
      beam(at(12,35,-6),at(1,3,d*17),.099,.099,iron)
      beam(at(12,35,-6),at(19,0,d*14),.082,.082,iron)
    }
    mast(kit,at(12,0,-6),38)
    if(large){
      // Tall instrument enclosure with its own hoist, warning stripes and ID.
      wall(8,9,36,6,19,9,iron)
      wall(8,10,40.65,6.18,14.4,.71,oxide)
      wall(8,18.63,36,6.85,.71,9.53,snow)
      for(const d of [-1,1]){
        wall(8+2.9*d,8.3,41.17,.33,19.44,.32,steel)
        wall(8+2.9*d,16.82,41.33,.17,1.33,.12,amber,4)
      }
      for(let k=0;k<5;k++)wall(8,6.15+k*.48,41.25,4.93,.28,.35,iron)
      panel(scene,at(8,13.65,41.16),0,4.9,4.12,z<-1000?'02':'01','#f2fffe','#0d283e')
      mast(kit,at(8,19,36),9)
    }
  }
}

function mast({add,beam,cyl},p,h){
  const at=(x,y,z)=>V(x,y,z).add(p)
  add(cyl,at(0,h*.5,0),.43,h,.43,snow)
  add(cyl,at(0,h+.3,0),.58,.78,.58,0xff3412,7.6)
  for(let y=h-2;y>h*.48;y-=3.5)add(cyl,at(0,y,0),.5,1.6,.5,oxide)
  for(const d of [-1,1]){
    beam(at(0,h-4,0),at(d*1.9,h-4,0),.12,.11,steel)
    add(cyl,at(d*1.9,h-3.6,0),.35,1.67,.35,snow)
  }
}

// Glass-sided marine traffic control room in a circular wind baffle. The
// two decks and tapering column share the existing instanced geometry.
export function watchtower(kit,x,z,night){
  const {add,beam,cyl}=kit
  const at=(r,y,a)=>V(x+r*cos(a),10+y,z+r*sin(a))
  function ring(y,r,h,c,lit){add(cyl,at(0,y,0),r*2,h,2*r,c,lit)}
  ring(5.7,3.57,17.6,iron)
  ring(6.32,3.84,7.04,oxide)
  ring(10,4.16,.61,snow)
  ring(13.48,5.66,2.7,navy)
  ring(14.66,8.26,.69,snow)
  ring(15.31,7.08,.72,iron)
  ring(17.22,5.76,4.83,navy)
  ring(19.18,8.4,1.38,oxide)
  ring(19.93,8.7,.42,snow)
  ring(21.12,3.85,2.23,steel)
  ring(22.22,4.01,.24,snow)
  for(let k=0;k<18;k++){
    const a=2*PI*k/18,b=2*PI*(k+1)/18
    beam(at(6.94,17.06,a),at(6.94,17.06,b),.23,3.3,k%5===2?0x244c67:k%4?0xffbc69:0x6ba5c9,night?1.13:.32)
    beam(at(6.2,15.5,a),at(7.99,18.7,a),.29,.28,navy)
    beam(at(7.32,18.54,a),at(7.32,18.54,b),.31,.14,amber,2.2)
    beam(at(8.14,15.91,a),at(8.14,15.91,b),.099,.092,iron)
    beam(at(8.14,14.95,a),at(8.14,15.91,a),.092,.092,iron)
    if(k%3)continue
    beam(at(3.27,8.1,a),at(8.06,14.43,a),.46,.46,snow)
    beam(at(3.27,-1.6,a),at(3.76,10.6,a),.51,.53,steel)
    beam(at(3.73,4.5,a),at(3.98,8.93,a),.12,.12,amber,2.82)
  }
  mast(kit,at(0,22,0),11)
}

// Stamp ribs, edge wear and snow onto the existing instance materials.
// For the glazing, local beam coordinates give each pane a sill, blinds
// and a soft ceiling bounce that follows the corners of the gallery.
export function weatherproof({metal,glow},grain){
  metal.onBeforeCompile=shader=>{
    shader.uniforms.salt={value:grain}
    shader.vertexShader='varying vec3 coating;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      coating=(instanceMatrix*vec4(position,1.)).xyz;
    `)
    shader.fragmentShader='varying vec3 coating;uniform sampler2D salt;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 faceNormal=normalize(cross(dFdx(coating),dFdy(coating)));
      vec2 st=abs(faceNormal.y)>.72?coating.xz:vec2(coating.x+coating.z,coating.y);
      vec4 wear=texture2D(salt,st*vec2(.033,.009));
      float crease=abs(fract(st.x*.51)-.5);
      float seam=(1.-smoothstep(.0,.021,crease))*(1.-smoothstep(.013,.084,fwidth(st.x)));
      float ribs=.096*cos(st.x*29.)*(1.-smoothstep(.044,.13,fwidth(st.x)));
      diffuseColor.rgb*=.76+.24*wear.r+.19*wear.b+ribs-.38*seam;
      float drift=smoothstep(.85,1.26,faceNormal.y+.26*wear.r+.23*wear.b);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.73,.86),drift*.61);
    `)
  }
  glow.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 glazing;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      glazing=vec3(position.zy+.5,step(2.5,length(instanceMatrix[1].xyz)));
    `)
    shader.fragmentShader='varying vec3 glazing;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float shade=.47+.53*smoothstep(.03,.89,glazing.y);
      float blinds=.13*cos(glazing.y*72.)*(1.-smoothstep(.011,.051,fwidth(glazing.y)));
      float border=smoothstep(.0,.064,min(glazing.x,1.-glazing.x));
      diffuseColor.rgb*=mix(1.,(.62+.38*border)*(shade+blinds),glazing.z);
    `)
  }
}
