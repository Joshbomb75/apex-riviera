import {Color,Vector3} from 'three'

const {PI,sin,cos}=Math
const ivory=0xfff0cd, copper=0xbd7543, blue=0x087488
const amber=new Color(0xffb875).multiplyScalar(1.92)
const aqua=new Color(0x65fbff).multiplyScalar(1.66)
const point=(x,y,z)=>new Vector3(x,y,z)

// Follow the banking with a continuous inlay on the outside of Turn 3.
// The tessellation belongs to a mipmapped tile so it reads as one band
// at a distance. Both the wall and its end marker survive with shadows off.
function mosaic(w,end){
  const map=w.canvasMap(512,128,c=>{
    c.fillStyle='#006c81'
    c.fillRect(0,0,512,128)
    c.strokeStyle='#ffe0a0'
    c.lineWidth=3
    for(let i=0;i<5;i++){
      const x=128*i
      for(const y of [0,128,64]){
        const cx=x-(y===64?64:0)
        c.beginPath()
        for(let j=0;j<16;j++){
          const a=j*PI/8,r=j%2?29:50
          c.lineTo(cx+r*sin(a),y+r*cos(a))
        }
        c.closePath()
        c.fillStyle=(i+(y===64?1:0))%2?'#14aaa3':'#008892'
        c.fill()
        c.stroke()
        for(const dir of [-1,1]){
          c.beginPath()
          c.moveTo(cx+dir*50,y)
          c.lineTo(cx+dir*78,y)
          c.moveTo(cx,y+dir*50)
          c.lineTo(cx,y+dir*78)
          c.stroke()
        }
      }
    }
    c.fillStyle='#fde5b3'
    for(const y of [0,123])c.fillRect(0,y,512,5)
  })
  const enamel=w.lit({map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.25})
  w.update.push((t,wet)=>{enamel.emissiveIntensity=wet?.52:.25})
  const {pos}=w.track.sample(end)
  const wall=w.batch(pos.x,pos.z,enamel,297,false),rim=w.batch(pos.x,pos.z)
  const sample=(s,h)=>{
    const f=w.track.sample(s)
    return f.pos.addScaledVector(f.right,-8.936).addScaledVector(f.up,h)
  }
  for(let i=-112;i<6;i+=2){
    const p=h=>sample(end+i,h),q=h=>sample(end+i+2,h)
    const a=i<0?wall:rim
    a.quad(p(.115),q(.115),q(1.15),p(1.15),i<0?0xffffff:ivory,i/4,0,(i+2)/4,1)
  }

  // A bone-white fin turns its edge to the racing line. The illuminated
  // return sits behind the catch fence and below the light banks.
  const f=w.track.sample(end)
  const at=(a,h,d)=>pos.clone().addScaledVector(f.right,-a)
    .addScaledVector(f.up,h).addScaledVector(f.forward,d)
  const fin=(t,r)=>at(11.4+5*t*t+r*(1-.8*t),-3+11*t,1.7*t-r)
  for(let i=0;i<10;i++){
    const u=i/10,v=(i+1)/10
    rim.quad(fin(u,-1),fin(v,-1),fin(v,2),fin(u,2),ivory)
    rim.pole(fin(u,-1),fin(v,-1),.21,copper)
    rim.pole(fin(u,2),fin(v,2),.19,blue)
    w.luminous.pole(fin(u,2),fin(v,2),.245,aqua)
  }
}

// One asymmetric cantilever, facing the approach. The two sprung feet
// land behind the Turn 3 grandstand. A continuous skin
// gives a single sweep of shade across the road as the sun moves.
function sail(w,station){
  const {pos,right,forward}=w.track.sample(station)
  right.setY(0).normalize()
  forward.setY(0).normalize()
  const at=(x,h,z)=>pos.clone().addScaledVector(right,x)
    .addScaledVector(forward,z).add(point(0,h,0))
  const ribs=w.batch(pos.x,pos.z)
  const fabric=w.lit({emissive:0xffce8c,emissiveIntensity:.29})
  const silk=w.batch(pos.x,pos.z,fabric)
  w.update.push((t,wet)=>{
    fabric.emissiveIntensity=wet?.42:.29
    fabric.color.setScalar(wet?.56:1)
  })
  // Ruled gores converge on the tip. Each one billows slightly between
  // seams. The lightest part of the cloth is over the track.
  const gores=12,steps=16
  function wing(t,u,lip=0){
    const width=24*(1-t*t*t)+10*sin(PI*t)+.6
    const arch=6+5*cos(t*PI)
    const billow=.37*sin(PI*t)*sin(PI*u*gores)**2
    return at(-29+79*t,16.8+arch*(2*u-1)**2+5*t**3+billow+lip,
      8+20*t-12*sin(PI*t)+(2*u-1)*width)
  }
  const hem=(t,u)=>wing(t,u,-.43)
  for(let i=0;i<steps;i++){
    const t=i/steps,v=(i+1)/steps
    for(let j=0;j<gores;j++){
      const a=j/gores,c=(j+1)/gores,h=(a+c)*.5
      const colour=j===0||j===gores-1?blue:j%4===0?0xffda9b:ivory
      silk.quad(wing(t,a),wing(v,a),wing(v,h),wing(t,h),colour)
      silk.quad(wing(t,h),wing(v,h),wing(v,c),wing(t,c),colour)
      if(j%2===0)ribs.pole(wing(t,a),wing(v,a),.09,copper)
    }
    for(const edge of [0,1]){
      ribs.quad(wing(t,edge),wing(v,edge),hem(v,edge),hem(t,edge),copper)
      ribs.pole(hem(t,edge),hem(v,edge),.21,blue)
      w.luminous.pole(hem(t,edge),hem(v,edge),.29,amber)
    }
  }
  for(let j=0;j<gores;j++){
    const a=j/gores,c=(j+1)/gores
    ribs.pole(wing(0,a),wing(0,c),.46,copper)
  }
  // The cantilever branches out from the same pair of concrete plinths.
  for(const side of [-1,1]){
    const base=at(-28,-2,side*13),fork=at(-28,7,side*13)
    ribs.pole(base,fork,1.66,blue,8,1.12)
    for(const u of [0,.25,.5]){
      const top=wing(0,side<0?u:1-u)
      ribs.pole(fork,top,1,ivory,6,.36)
    }
    const arm=t=>wing(t,.5+side*.25,-.68*(1-t))
    ribs.pole(fork,arm(1/steps),1.08,ivory,6,.72)
    for(let i=0;i<steps;i++){
      const t=i/steps,v=(i+1)/steps
      ribs.pole(arm(t),arm(v),.75-.64*t,ivory,6,.75-.64*v)
    }
  }
  ribs.pole(wing(1,0),wing(1,1),.35,copper)
  w.glow(wing(1,.5),amber,6)
}

// From Turn 10 the crest above the eastern straight reads as a sundial.
// Orient it across the approach. A pierced copper rim and a swept needle
// leave the skyline visible through the centre on the way into Turn 11.
function sundial(w){
  const x=1153,z=344
  const metal=w.batch(x,z),led=w.luminous
  const at=(d,y,f)=>point(x-.6*d+.8*f,y,z+.8*d+.6*f)
  const dial=(a,r,f)=>at(sin(a)*r,78+cos(a)*r,f-4*cos(a))
  const n=48
  for(let i=0;i<n;i++){
    const a=2*PI*i/n,b=2*PI*(i+1)/n
    const band=(r,f,l,v,tone,batch=metal)=>batch.quad(dial(a,r,f),dial(b,r,f),dial(b,l,v),dial(a,l,v),tone)
    band(43,-2,43,2,copper)
    band(34,2,34,-2,blue)
    for(const dir of [-1,1]){
      const face=(r,l,color,m)=>band(r,dir*2,l,dir*2,color,m)
      face(34,35.5,copper)
      face(35.5,38,blue)
      face(38,42,i%4?ivory:copper)
      face(42,43,copper)
      band(36,dir*2.1,37.5,dir*2.1,aqua,led)
      if(i%4===0){
        const d=dir*2.23
        metal.pole(dial(a,30,d),dial(a,42,d),.89,copper,5,.55)
        led.pole(dial(a,30,d+dir*.76),dial(a,42,d+dir*.49),.48,amber,5,.29)
      }
    }
  }
  for(const side of [-1,1]){
    const foot=at(side*19,10,3)
    metal.pole(foot,dial(PI-side*.44,42,0),6.5,copper,8,3)
    metal.pole(foot,dial(PI-side*.89,38,0),3,ivory,6,1.7)
  }
  // Sculpt the pointer like a folded sail. Its bronze keel projects out
  // of the dial, with a trail of lit facets along the windward edge.
  const keel=dial(PI-.57,39,0),tip=dial(-.61,42,0)
  const ridge=at(-4,77,-12),edge=at(19,70,-1)
  metal.tri(keel,ridge,tip,ivory)
  metal.tri(keel,ridge,edge,copper)
  metal.tri(edge,ridge,tip,0xffcf85)
  metal.pole(keel,tip,.8,copper)
  led.pole(keel,ridge,.62,amber)
  led.pole(ridge,tip,.62,amber)
  led.pole(tip,edge,.51,aqua)
  led.pole(keel,edge,.51,aqua)
}

export function windSail(w){
  sundial(w)
  const turn=w.track.turns[2]
  sail(w,turn.start+(turn.end-turn.start)*.43)
  mosaic(w,w.track.turns[3].start-194)
}
