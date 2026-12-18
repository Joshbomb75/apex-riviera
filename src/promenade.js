// The port is visible out of the last bend and again beyond the pit lane.
// Keep its buildings and planting independent of the hillside hotel survey.
import {DoubleSide, MeshLambertMaterial, Vector3, Color} from 'three'

const {cos,sin,PI,abs}=Math
const V=(x,y,z)=>new Vector3(x,y,z)
const ivory=0xffefcb,stone=0xead5b3,oak=0x705044,iron=0x153c42,verdigris=0x277875
const plasterGold=0xeab474,brass=0xe8b25a,light=new Color(0xffbd70).multiplyScalar(2.1)

// Leave clearance for the crowns as well as the trunks. Apply after sampling
// each tree so the same seeds still give the same planting everywhere else.
export function oldTownPlot(x,z){
  return (x>12&&x<38&&z< -148&&z> -250)||
    (x>55&&x<144&&z>238&&z<264)||
    (abs(x-519)<27&&abs(z+323)<10)
}

// One set of windows, wrought iron flower boxes, stone and enamel signs.
// Paint a smaller companion atlas for the window light at dusk and in rain.
// All colours that should stay dark, including the railings, have black ink
// in that map. Cutouts use the day map's alpha in both lighting conditions.
function paint(c,night){
  const rect=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)}
  const disc=(x,y,r,col)=>{
    c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,2*PI);c.fill()
  }
  const gold=night?'#ffcf72':'#fbc671'
  if(night){
    c.scale(.5,.5)
    rect(0,0,1024,1024,'#000')
  }
  for(let k=0;k<4;k++){
    c.save()
    c.translate(256*k,0)
    const paint=['#16786a','#2b5768','#886243','#236079'][k]
    if(!night){
      rect(0,0,256,256,'#ffe4ba')
      rect(0,0,256,26,'#71524033')
      rect(54,14,148,238,'#77563e')
      rect(54,9,144,235,'#fff4d1')
      for(const x of [1,200]){
        rect(x,23,54,216,'#784f3e')
        rect(x,19,50,214,paint)
        for(let i=28;i<224;i+=9){
          rect(x+5,i,40,3,'#00000075')
          rect(x+5,i+3,40,2,'#ffffff44')
        }
      }
    }
    const open=k!==1
    const glass=c.createLinearGradient(0,21,0,229)
    glass.addColorStop(0,night?(open?'#fff4b5':'#241e24'):'#19364b')
    glass.addColorStop(1,night?(open?'#f3933e':'#151520'):'#78a3ae')
    rect(65,21,122,210,glass)
    const ink=night?'#21131a':'#203b48'
    rect(63,21,k===3?54:21,211,'#33213063')
    rect(65,21,122,k===0?56:19,'#130a2280')
    for(let i=60;i<224;i+=42)rect(65,i,122,4,ink)
    rect(121,19,8,215,ink)
    // Recessed arched cafe doors and pendant lamps.
    c.translate(0,256)
    if(!night)rect(0,0,256,256,'#fbe1b7')
    for(const [r,col] of [[110,'#a37d5d'],[101,'#fff5d4'],[90,'#193039']]){
      disc(128,119,r,night?'#000':col)
      rect(128-r,119,2*r,137,night?'#000':col)
    }
    const room=night?'#ec923b':'#435765'
    disc(128,119,81,room);rect(47,119,162,136,room)
    for(const x of [68,128,188]){
      const y=x===128?77:103
      rect(x-2,y-28,4,30,ink)
      disc(x,y,9,night?'#fff2b4':'#fdce85')
    }
    rect(47,171,162,84,'#1b11277a')
    for(let i=0;i<6;i++)rect(47,163+14*i,162,4,ink)
    rect(39,119,179,8,ink)
    for(const x of [86,126,166])rect(x,126,5,132,ink)
    c.restore()
  }
  // Harbour clock. Brass hands over dark enamel read at a distance.
  rect(0,512,256,256,night?'#000':'#ffe2b6')
  for(const [r,col] of [[118,'#18383c'],[109,gold],[101,'#103444']])
    disc(128,640,r,col)
  c.save();c.translate(128,640)
  for(let k=0;k<12;k++){rect(-3,-96,6,k%3?12:23,gold);c.rotate(PI/6)}
  c.rotate(-PI/3);rect(-6,-63,12,70,gold)
  c.rotate(PI*.67);rect(-4,-82,8,93,gold)
  disc(0,0,11,gold)
  c.restore()
  if(!night){
    let seed=11
    const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
    for(const y of [512,640]){
      rect(256,y+8,768,7,'#17424a')
      rect(256,y+88,768,5,'#17424a')
      for(let i=262;i<1020;i+=23){
        rect(i,y+9,4,82,'#16303c')
        disc(i+2,y+35,5,'#102634')
      }
      for(const x of [326,554,853]){
        rect(x,y+64,120,25,'#a74b2b')
        for(let k=0;k<230;k++){
          const a=(rnd()-.5)*158
          const b=rnd()*(abs(a)>54?78:46)
          const palette=k<110?['#23391c','#366936','#689129']:
            y===512?['#e11068','#aa2158','#ff679d']:['#e75b21','#bb331d','#fff2bb']
          disc(x+60+a,y+32+b,3+6*rnd(),palette[Math.floor(3*rnd())])
        }
      }
    }
    rect(0,768,512,256,'#a78e71')
    for(let i=0;i<4;i++)for(let j=0;j<5;j++){
      const x=j*128-(i%2)*64
      rect(x,768+i*64,126,61,['#edd0a9','#fff0ce','#f6ddb3'][(i+j)%3])
      rect(x,768+i*64,126,5,'#fff6de')
    }
  }
  if(night){
    const wash=c.createLinearGradient(0,768,0,1024)
    wash.addColorStop(0,'#9b7853');wash.addColorStop(1,'#3c2c23')
    rect(0,768,512,256,wash)
  }
  for(const [i,text] of ['PORT  AZUR','BELLE RIVE'].entries()){
    const y=768+i*128
    rect(512,y,512,128,night?'#0d1618':'#0e4f54')
    for(const h of [7,116])rect(520,y+h,496,5,gold)
    c.fillStyle=gold;c.font='bold 76px serif';c.textAlign='center'
    c.fillText(text,768,y+91,464)
  }
}

// A slight inset keeps the neighbouring tile out of oblique mirror samples.
function panel(g,a,b,c,d,x,y,w=256,h=256){
  g.quad(a,b,c,d,0xffffff,(x+3)/1024,1-(y+h-3)/1024,(x+w-3)/1024,1-(y+3)/1024)
}

// Oxidised copper roofs for the station clock and the city gate.
function cupola(b,lights,x,y,z,r){
  const point=h=>V(x,y+h*r,z)
  const band=(lo,hi,r0,r1,col)=>b.pole(point(lo),point(hi),r0*r,col,12,r1*r)
  band(0,.16,1,1,iron)
  band(.16,.25,1,.95,brass)
  band(.25,.72,.95,.87,verdigris)
  band(.72,1.09,.87,.6,verdigris)
  band(1.09,1.37,.6,.3,verdigris)
  band(1.37,1.46,.3,.3,brass)
  band(1.46,1.82,.3,.055,iron)
  band(1.82,2.38,.055,0,brass)
  lights.pole(point(.16),point(.22),1.04*r,light,12)
}

function terrace(b,g,lights,quay,i){
  const x=quay?26:126-16*i,z=quay?-164.5-16*i:253
  const floors=quay?[4,3,5,4,6]:[5,3,4,3],stories=floors[i]
  const style=(i+(quay?0:2))%4, plaster=[0xf09f70,0xf4d482,0xd38868,0xffdebd][style]
  const tile=[0xbd5037,0xde7741,0xac4130,0xd1684c][style],top=5+stories*3.6
  const trim=style%2?0x287b77:0xc74a31
  b.box(x,3+top/2,z,15.98,top,15.98,plaster)
  b.box(x,3+top,z,16.55,.53,16.55,ivory)
  b.box(x,2.55+top,z,16.25,.35,16.25,oak)
  const roof=(u,h,v)=>V(x+u,3.24+top+h,z+v)
  for(const k of [-1,1]){
    b.quad(roof(-8.25,0,k*8.25),roof(8.25,0,k*8.25),roof(4,2.7,0),roof(-4,2.7,0),tile)
    b.tri(roof(k*8.25,0,-8.25),roof(k*8.25,0,8.25),roof(k*4,2.7,0),tile)
  }
  b.box(x+5,5+top,z+4,1.2,3.6,1,ivory)
  b.box(x+5,6.8+top,z+4,1.46,.33,1.26,tile)
  const clock=quay&&!i
  if(clock){
    b.box(x,top+7,z,7.8,9,7.8,stone)
    b.box(x,top+11.5,z,8.6,.63,8.6,ivory)
    cupola(b,lights,x,top+11.8,z,4.1)
  }
  // Local u runs to the right when looking at the building from the street.
  function front(dx,dz,neighbour=0){
    const p=(u,h,v)=>V(x+dz*u+dx*v,3+h,z-dx*u+dz*v)
    const block=(u,h,v,w,height,d,col)=>{
      const a=p(u,h,v)
      b.box(a.x,a.y,a.z,dx?d:w,height,dx?w:d,col)
    }
    const inset=(u,h,v,w,height,...uv)=>panel(g,p(u-w/2,h,v),p(u+w/2,h,v),
      p(u+w/2,h+height,v),p(u-w/2,h+height,v),...uv)
    // Windows on a party wall clear the lower neighbour’s pitched roof.
    if(neighbour){
      for(let row=neighbour+1;row<=stories;row++)for(const u of [-6,-3,3,6]){
        inset(u,5.54+(row-1)*3.6,8.08,2.1,2.35,style*256,0)
      }
      return
    }
    if(clock){
      inset(0,top+1.25,3.96,6.3,6.3,0,512)
      for(const a of [-3.5,3.5])block(a,top+4.4,4,.54,8,.4,ivory)
    }
    for(const a of [-7.6,7.6])block(a,top/2,8,.55,top,.44,stone)
    for(let row=0;row<=stories;row++){
      const h=row?5+(row-1)*3.6:.5
      for(let j=0;j<4;j++){
        const bay=(style+j+3*row)%4
        inset(j*3.7-5.55,h+.14,8.07,row?2.75:3.53,row?2.97:4.24,bay*256,row?0:256)
      }
      if(row!==1&&row!==stories-1)continue
      block(0,h,8.51,14.8,.23,1.2,ivory)
      inset(0,h+.09,9.12,14.8,1.37,256,512+128*((row+i)%2),768,128)
      for(const u of [-6,-2,2,6])block(u,h-.38,8.43,.26,.57,.79,stone)
    }
    // Scalloped cafe valance beneath the first balcony.
    for(let j=0;j<20;j++){
      const a=(j-10)*.72,d=a+.72,col=j%2?ivory:trim
      b.quad(p(a,3.56,9.8),p(d,3.56,9.8),p(d,4.55,8.1),p(a,4.55,8.1),col)
      b.quad(p(a,3.28,9.8),p(d,3.28,9.8),p(d,3.56,9.8),p(a,3.56,9.8),col)
      b.tri(p(a,3.28,9.8),p(d,3.28,9.8),p(a+.36,3.09,9.8),col)
    }
    lights.quad(p(-7,3.34,9.74),p(7,3.34,9.74),p(7,3.51,9.24),p(-7,3.51,9.24),light)
    if(clock)inset(0,top-1,8.42,8,2,512,896,512,128)
  }
  if(quay)front(-1,0)
  else front(0,-1)
  for(const d of [-1,1]){
    const adjacent=floors[i-d]??0
    if(stories>adjacent)front(quay?0:d,quay?d:0,adjacent)
  }
}

// A double-faced triumphal arch with a continuous barrel vault. Both bases
// stand outside the catch fencing. Carry the arch high over the racing line.
function seaGate(b,g,lights){
  const p=(x,y,z)=>V(519+x,17+y,-323+z)
  for(const side of [-1,1]){
    const x=519+side*17
    b.box(x,26,-323,8,36,8,stone)
    for(const [h,w,d,col] of [[2,9,1,ivory],[5,9,.69,ivory],[18.8,9,.72,oak],[24,9,.76,ivory],[27,9,.78,ivory]])
      b.box(x,17+h,-323,w,d,w,col)
    for(const a of [-1,1]){
      for(const c of [-1,1]){
        b.box(x+c*3,26,-323+a*4,.88,32,.84,ivory)
        b.box(x+c*3,39,-323+a*4,.93,3,.94,brass)
      }
      const window=(u,h,d=4.08)=>V(x+a*u,17+h,-323+a*d)
      // Recessed lantern gallery, with masonry courses down to the paving.
      for(const h of [-.5,2.5])panel(g,window(-4,h,4.04),window(4,h,4.04),
        window(4,h+2.9,4.04),window(-4,h+2.9,4.04),0,768,512,256)
      b.box(x,24.93,-323+a*4.55,5.4,.32,1.4,ivory)
      panel(g,window(-2.6,8.09,5.28),window(2.6,8.09,5.28),
        window(2.6,9.5,5.28),window(-2.6,9.5,5.28),256,512,768,128)
      panel(g,window(-2,8),window(2,8),window(2,16),window(-2,16),0,256)
      panel(g,window(-2.38,19.32),window(2.38,19.32),window(2.38,23.54),window(-2.38,23.54),0,512)
    }
    cupola(b,lights,x,44.4,-323,4.32)
  }
  b.box(519,39,-323,26,4,6,plasterGold)
  b.box(519,41,-323,27,.62,7,ivory)
  b.box(519,37.2,-323,27,.62,7,ivory)
  for(const a of [-1,1]){
    b.box(519,39,-323+a*3,25.8,1.56,.22,verdigris)
    b.box(519,39,-323+a*3.14,12.48,3.31,.32,brass)
    for(const k of [-11,-9,-7,7,9,11])b.box(519+k,39,-323+a*3.16,.35,1,.21,brass)
    panel(g,p(-6*a,20.55,3.35*a),p(6*a,20.55,3.35*a),p(6*a,23.55,3.35*a),p(-6*a,23.55,3.35*a),512,768,512,128)
  }
  const n=25
  for(let i=0;i<n;i++){
    const ring=(j,r,d)=>p(r*cos(PI*j/n),5+r*sin(PI*j/n),d)
    b.quad(ring(i,13,-3),ring(i+1,13,-3),ring(i+1,13,3),ring(i,13,3),stone)
    for(const a of [-1,1]){
      const d=a*3,s=ring(i,13,d),t=ring(i+1,13,d)
      b.quad(s,t,V(t.x,37,t.z),V(s.x,37,s.z),plasterGold)
      const key=i===12,outer=key?15.49:14.5
      b.quad(ring(i,13,d*1.02),ring(i+1,13,d*1.02),ring(i+1,outer,d*1.02),ring(i,outer,d*1.02),key?brass:i%2?ivory:stone)
      b.quad(ring(i,14.5,d*1.012),ring(i+1,14.5,d*1.012),
        ring(i+1,14.94,d*1.012),ring(i,14.94,d*1.012),verdigris)
      // Set back from the lip so the reverse strip cannot show through
      // the vault as a broken second line when viewed from the road.
      lights.quad(ring(i,13.3,d*1.035),ring(i+1,13.3,d*1.035),ring(i+1,13.47,d*1.035),ring(i,13.47,d*1.035),light)
    }
  }
}

// Two permanent changes of silhouette behind the existing coastal barrier.
// A tall harbour lamp lines up with the 100 m board. The limestone parapet
// ends beside a low mooring post, before the 50. Keep all three boards free.
function quay(b,g,lights,start){
  const p=(h,t)=>V(-9.53,4+h,-start+t)
  const lamp=(h,t)=>V(-10.36,4+h,-start+t)
  b.box(-9.95,4.8,-start+83,.8,.9,34,stone)
  for(let i=0;i<8;i++){
    const t=100-i*4.25
    panel(g,p(.75,t),p(.75,t-4.25),p(1.26,t-4.25),p(1.26,t),0,768,512,256)
  }
  b.box(-9.95,5.31,-start+83,.99,.12,34.1,ivory)
  lights.box(-9.52,5.19,-start+83,.046,.055,34,light)
  for(const t of [100,66]){
    const band=(lo,hi,r,col,r2=r)=>b.pole(lamp(lo,t),lamp(hi,t),r,col,8,r2)
    // Connect successive profiles. Pole builds just the outside wall.
    band(-1,1.35,.87,stone)
    band(1.35,1.52,.87,ivory,.57)
    band(1.52,2.15,.57,iron,.4)
    band(2.15,2.19,.4,brass,.62)
    band(2.19,2.3,.62,brass,.5)
    if(t===66){
      band(2.3,2.61,.5,ivory)
      band(2.61,2.75,.5,brass,0)
      lights.pole(lamp(2.3,t),lamp(2.61,t),.51,light,8)
      continue
    }
    band(2.3,4.4,.5,verdigris,.27)
    band(4.4,4.84,.27,iron,.82)
    band(4.84,4.98,.82,brass)
    band(4.98,5.02,.82,brass,.65)
    band(5.02,6.23,.65,ivory)
    const pt=h=>lamp(h,t)
    lights.pole(pt(5.02),pt(6.23),.67,light,8)
    for(let i=0;i<8;i++){
      const d=V(.68*cos(i*PI/4),0,.68*sin(i*PI/4))
      b.pole(pt(5).add(d),pt(6.24).add(d),.052,iron)
    }
    band(6.23,6.29,.65,iron,.89)
    band(6.29,7.2,.89,verdigris,.11)
    band(7.2,7.75,.11,brass,0)
  }
}

export function promenade({batch,lights,track,canvasMap}){
  const enamel=new MeshLambertMaterial({
    side:DoubleSide,vertexColors:true,alphaTest:.35,
    map:canvasMap(1024,1024,c=>paint(c,false)),
    emissiveMap:canvasMap(512,512,c=>paint(c,true))
  })
  enamel.name='Port Azur enamel and windows'
  const atlas=(x,z)=>batch(x,z,enamel,300,false)
  const port=atlas(26,-170)
  quay(batch(-10,-132),port,lights,track.turns[0].start)
  const station=batch(26,-170),cafes=batch(110,253),shops=atlas(110,253)
  for(let i=0;i<5;i++)terrace(station,port,lights,true,i)
  for(let i=0;i<4;i++)terrace(cafes,shops,lights,false,i)
  seaGate(batch(519,-323),atlas(519,-323),lights)
  return (wet,gold)=>{
    enamel.emissive.setScalar(wet?1.35:.84*Math.max(0,(gold-.4)/.6))
    enamel.color.setScalar(wet?.48:1)
  }
}
