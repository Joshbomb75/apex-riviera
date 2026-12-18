// Col du Vent. The railway and cuttings use the same dressed stone. The
// independent seed keeps vegetation, chalets and track lighting repeatable.
import * as T from 'three'
import {alpineClouds} from './highlands.js'
import {village,mountainStandard,flowerBox} from './village.js'

const V=(...v)=>new T.Vector3(...v)
const {sin,cos,PI,floor,abs,min,max}=Math
const tint=(shade,gain=1)=>new T.Color(shade).multiplyScalar(gain)
const iron=0x283339,steel=0x707e81,granite=0xa7a195,ivory=0xfff3d9
const amber=tint(0xffbe6b,2.7)
const railZ=-299,deck=24.4

function stonework(w){
  let seed=720274
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const map=w.canvasMap(1024,512,c=>{
    c.fillStyle='#423e37';c.fillRect(0,0,1024,512)
    // Broken courses. Wrap edge stones, including their chipped bevels.
    for(let j=0;j<10;j++){
      const y=j*51.2+1,h=49
      const count=9+floor(5*rand())
      let x=-rand()*96,start=x
      for(let k=0;k<count;k++){
        const width=k===count-1?start+1024-x:(start+1024-x)/(count-k)*(.73+.54*rand())
        const g=135+floor(65*rand()),tone=floor(19*rand())-7
        const base='rgb('+(g+tone)+','+g+','+(g-10-tone)+')'
        const shape=[[1,9],[5,2],[width*.52,rand()*2],[width-7,1],[width-2,6],
          [width-2,h-6],[width-8,h],[8,h-1],[1,h-6]]
        for(const u of [x,x+1024]){
          c.save();c.translate(u,y)
          c.beginPath();for(const p of shape)c.lineTo(...p)
          c.closePath();c.clip()
          c.fillStyle=base;c.fillRect(0,0,width,h)
          const shade=c.createLinearGradient(0,0,1,h)
          for(const [step,col] of [[0,'#e5e6cdb4'],[.08,'#f5e6c509'],[.73,'#45341914'],[1,'#201914c9']])shade.addColorStop(step,col)
          c.fillStyle=shade;c.fillRect(0,0,width,h)
          c.fillStyle='#1d232539';c.fillRect(width-6,0,6,h)
          c.restore()
        }
        x+=width
      }
    }
    const image=c.getImageData(0,0,1024,512),data=image.data
    for(let i=0;i<1024;i++){
      const streak=rand()*12
      for(let y=0;y<512;y++){
        const n=4*(i+1024*y),a=rand()
        const grain=57*(a-.5)+8*sin(.12*i+.4*sin(y*.3)+y*.19)+streak-6
        const stain=9*sin(i*.043+y*.003)+6*sin(i*.013+y*.037)
        for(let channel=0;channel<3;channel++)data[n+channel]+=grain+stain+(a<.044?-23:0)
      }
    }
    c.putImageData(image,0,0)
  })
  const stone=new T.MeshPhongMaterial({map,bumpMap:map,bumpScale:.042,
    color:0xfffcf3,specular:0x171813,shininess:8,vertexColors:true,side:T.DoubleSide})
  stone.onBeforeCompile=shader=>{
    alpineClouds(shader,w)
    // Drainage stains and moss extend down multiple courses of masonry.
    // Use world coordinates so they cross the keystones and the buttresses.
    shader.vertexShader='varying vec3 masonry;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nmasonry=position;')
    shader.uniforms.patina={value:w.erosion}
    shader.fragmentShader='varying vec3 masonry; uniform sampler2D patina;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 surface=vec2(masonry.x+.77*masonry.z,masonry.y);
      vec3 stains=texture2D(patina,surface*vec2(.022,.004)).rgb;
      float wash=smoothstep(.46,.82,dot(stains,vec3(.46,.38,.16)));
      float moss=wash*(1.-smoothstep(6.,23.,masonry.y));
      diffuseColor.rgb*=mix(vec3(1.),vec3(.57,.6,.64),wash)*mix(vec3(1.),vec3(.72,.94,.46),moss);
    `)
  }
  w.update.push((time,wet)=>{
    stone.color.setScalar(wet?.53:1)
    stone.bumpScale=(w.quality?.value??2)>1?.042:.012
  })
  return stone
}

// Unroll the masonry along the façade so grout lines continue around
// the arch, instead of stretching the image to fit each wedge.
function facade(b,a,c,d,e,col,uv){
  const k=b.p.length/3
  for(const p of [a,c,d,e])b.point(p,col,...uv(p))
  b.i.push(k,k+1,k+2,k,k+2,k+3)
}

function viaduct(w,stone){
  const {batch,glow,luminous}=w
  const z=railZ
  // The centre arch spans 34 metres, rising to 17.8 m above the racing
  // surface. Even the haunches clear the flood banks and catch fencing.
  const occupied=[]
  for(let x=-108;x<=108;x+=4){
    if(abs(x)<18)continue
    if(!w.free(x,z,4.7))return
    occupied.push(x)
  }
  for(const x of occupied)w.reserve(x,z,6.4)
  const b=batch(0,z),wall=batch(0,z,stone)
  const uv=p=>[p.x/9,p.y/4.5],cap=0xb7ac93
  const spring=7.3,r=17,rise=14.5
  const face=(a,c,d,e,col)=>facade(wall,a,c,d,e,col,uv)
  for(let j=-2;j<=2;j++){
    const cx=38*j
    for(let i=0;i<29;i++){
      const from=PI*i/29,to=PI*(i+1)/29
      const point=(theta,d,h=0)=>V(cx+(r+h)*cos(theta),spring+(rise+h)*sin(theta),z+d)
      const soffit=i%2?0x746f68:0x88817b
      wall.quad(point(from,-3),point(to,-3),point(to,3),point(from,3),soffit,i*.19,0,(i+1)*.19,1.22)
      for(const s of [-1,1]){
        const a=point(from,s*3),c=point(to,s*3)
        face(a,c,V(c.x,deck,c.z),V(a.x,deck,a.z),0xe4d9c6)
        const key=i===14
        const h=key?1.48:1.14,d=s*(key?3.39:3.23)
        const st=from+.0011,en=to-.0011
        const p=point(st,d),q=point(en,d),m=point(en,d,h),n=point(st,d,h)
        const col=key?ivory:i%3===0?0xbab3a7:0xd8cfc0
        wall.quad(p,q,m,n,col,.101,.409,.188,.488)
        b.quad(a,c,q,p,0x6a6151)
        b.quad(m,n,point(st,s*3,h),point(en,s*3,h),granite)
        b.quad(p,n,point(st,s*3,h),a,0x746456)
        // A second band follows the arch. A recessed joint separates
        // the alternating stones and traces the curve round the keystone.
        const lintel=s*3.12
        b.quad(point(st,lintel,h+.05),point(en,lintel,h+.05),
          point(en,lintel,h+.35),point(st,lintel,h+.35),i%3?0x6c5643:0x89735c)
        if(key){
          const crest=(x,y,d=3.44)=>V(cx+x,spring+rise+y,z+s*d)
          b.quad(crest(-.6,.22),crest(.6,.22),crest(.6,1.33),crest(-.6,1.33),iron)
          b.tri(crest(-.51,.42,3.47),crest(.07,1.19,3.47),crest(.51,.42,3.47),ivory)
        }
      }
    }
  }
  for(const x of [-95,-57,-19,19,57,95]){
    for(const s of [-1,1]){
      const p=(dx,h,d=3)=>V(x+dx,h,z+d*s)
      face(p(-2,-4),p(2,-4),p(2,deck),p(-2,deck),0xddd3c1)
      face(p(-2.64,-4,3.96),p(2.64,-4,3.96),p(1.66,spring,3.36),p(-1.66,spring,3.36),0xe2d4b8)
      if(s===1&&abs(x)<60){
        mountainStandard(b,(dx,h,d)=>p(dx,20.56+h,4.78+d))
        flowerBox(b,(dx,d,h)=>p(dx,10.22+h,3.17+d))
      }
      const edge=s*2
      wall.quad(V(x+edge,-4,z-3.5),V(x+edge,-4,z+3.5),V(x+edge,spring,z+3.5),V(x+edge,spring,z-3.5),0xafa798,0,0,.75,2.48)
      for(const v of [-1,1])b.quad(p(v*2.64,-4,3.96),p(v*2.64,-4,3),p(v*1.66,spring,3),p(v*1.66,spring,3.36),granite)
      b.pole(p(0,spring,3.25),p(0,deck,3.17),.18,iron)
      for(let k=0;k<5;k++)b.pole(p(0,8+3*k,3.25),p(0,8.19+3*k,3.25),.226,steel)
      b.box(x,spring+.32,z+s*3.96,.86,.58,.44,iron)
      luminous.box(x,spring+.24,z+s*4.21,.63,.25,.072,amber)
      glow(p(0,spring+.24,4.24),amber,5.3)
    }
    b.box(x,spring-.53,z,4.8,.58,7.78,0x796b58)
    b.box(x,spring-.14,z,5.24,.33,8.09,cap)
    b.box(x,deck-.69,z,4.31,.59,7.37,granite)
  }
  b.box(0,deck-.28,z,196,.68,7.24,granite)
  b.box(0,deck+.08,z,196,.23,6.25,iron)
  for(const s of [-1,1]){
    const p=(x,y,d=3.33)=>V(x,deck+y,z+s*d)
    for(let i=-96;i<=96;i+=3)b.pole(p(i,.03),p(i,1.23),.066,iron)
    for(const h of [.55,1.21])b.pole(p(-96,h),p(96,h),.067,iron)
    b.pole(p(-99,.23,.74),p(99,.23,.74),.09,steel)
    b.box(0,deck-.61,z+s*3.25,192,.128,.67,0x41372f)
    // Short stone portals tie the train into both valley walls.
    const x=s*101
    b.box(x,deck-7,z,11,29,11.4,0x585759)
    b.box(x,deck+7.56,z,12,.61,12.2,cap)
    b.box(x-s*5.57,deck+3.03,z,.24,6.12,6.64,0x111319)
    for(const side of [-1,1]){
      const a=side*5.75
      face(p(x-5.6,-17,a),p(x+5.6,-17,a),p(x+5.6,7.33,a),p(x-5.6,7.33,a),0xd3cab8)
      b.box(x-s*5.84,deck+3.07,z+side*3.71,1.29,6.2,.84,granite)
    }
    b.box(x-s*5.84,deck+6.31,z,1.29,.71,8.22,cap)
  }
  // Catenary droppers, cantilevers and a shallow parabolic messenger.
  const wire=(x,h)=>V(x,deck+h,z)
  for(let x=-90;x<=90;x+=30){
    b.pole(V(x,deck,z-2.5),V(x,deck+7,z-2.5),.103,steel)
    b.pole(V(x,deck+6.28,z-2.5),V(x,deck+6.28,z+.44),.07,iron)
    b.pole(V(x,deck+5.03,z-2.5),wire(x,6.31),.06,iron)
    if(x===90)break
    for(let j=0;j<6;j++){
      const at=t=>wire(x+5*t,6.23-.48*sin(PI*t/6))
      b.pole(at(j),at(j+1),.028,iron)
      b.pole(at(j),wire(x+5*j,5.52),.015,iron)
    }
  }
  b.pole(wire(-96,5.52),wire(96,5.52),.033,iron)
  train(w)
}

function train(w){
  const cars=new w.Batch(),glass=new w.Batch()
  const red=0xe21a22,black=0x171d23
  const n=6,length=17.6
  for(let i=0;i<n;i++){
    const x=(i-(n-1)*.5)*length
    cars.box(x,.73,0,16.7,.56,2.54,black)
    cars.box(x,2.48,0,17.18,3.13,2.97,red)
    cars.box(x,4.12,0,17.32,.22,3.02,0xd6d3c8)
    cars.box(x,4.35,0,9.14,.26,2.23,steel)
    if(i<n-1)cars.box(x+8.8,2.33,0,.51,2.84,2.37,black)
    for(const s of [-1,1]){
      const P=(u,y,d=1.52)=>V(x+u,y,s*d)
      cars.box(x,2.69,s*1.486,17.18,1.77,.041,0x121d2a)
      cars.box(x,1.74,s*1.51,17.15,.15,.033,ivory)
      for(let k=-3;k<=3;k++){
        const u=k*1.94
        glass.quad(P(u-.856,2.03),P(u+.856,2.03),P(u+.856,3.49),P(u-.856,3.49),k%3?0xd9e9ff:0xe0c797)
        cars.box(x+u,3.28,s*1.535,1.72,.045,.041,black)
        if((i+2*k)%3!==0){
          const a=u+.29*sin(x-k),coat=k%2?0x263647:0x322e3a
          cars.quad(P(a-.23,2.04,1.53),P(a+.23,2.04,1.53),P(a+.14,2.44,1.53),P(a-.14,2.44,1.53),coat)
          cars.pole(P(a,2.39,1.53),P(a,2.63,1.53),.105,coat,5,.093)
        }
      }
      for(const d of [-1,1]){
        cars.box(x+d*7.59,2.3,s*1.54,1.49,2.93,.067,0xf13732)
        cars.box(x+d*7.59,2.8,s*1.59,.92,1.26,.053,0x263644)
        if(s===1)cars.pole(P(d*5.94,.69,-1.19),P(d*5.94,.69,1.19),.4,black,8)
      }
      if(i===0||i===n-1){
        const u=i===0?-1:1
        if(s===1)cars.box(x+u*8.62,2.88,0,.15,1.51,2.88,black)
        glass.box(x+u*8.76,1.47,s*.99,.19,.32,.47,ivory)
      }
    }
    if(i===0||i===4){
      for(const s of [-1,1]){
        cars.pole(V(x,4.48,.32*s),V(x-1,5.07,.32*s),.054,iron)
        cars.pole(V(x-1,5.07,.32*s),V(x+.27,5.46,.32*s),.052,iron)
      }
      cars.box(x+.28,5.47,0,.14,.09,1.84,black)
    }
  }
  const body=w.lit(),windows=w.lit()
  for(const material of [body,windows]){
    // Clip inside the portals, including in mirrors, without changing the
    // scene's clipping planes or writing moving geometry every frame.
    material.onBeforeCompile=shader=>{
      shader.vertexShader='varying float viaductX;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nviaductX=position.x+modelMatrix[3].x;')
      shader.fragmentShader='varying float viaductX;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nif(abs(viaductX)>97.)discard;')
    }
  }
  const train=cars.mesh(w.scene,body,false),cabin=glass.mesh(w.scene,windows,false)
  train.userData.moving=cabin.userData.moving=true
  train.name='Col du Vent express'
  cabin.name='Panoramic carriage windows'
  w.update.push((t,wet)=>{
    const x=((t*12+108)%321+321)%321-161
    train.position.set(x,deck,railZ)
    cabin.position.copy(train.position)
    body.color.setScalar(wet?.49:1)
    windows.color.setHex(wet?0xf1ac58:0x435a72)
    windows.emissive.setHex(wet?0xff9e46:0x101723)
    windows.emissiveIntensity=wet?.76:.27
  })
}

// Irregular rock benches exposed behind the catch fences. Each profile
// starts under the wall cap and terminates below the backfill. Preserve the
// stone wall, the rockfall space, and the view over the ends of the run.
function rockFace(w,run){
  const first=run[0]
  const b=w.batch(first.bay.x,first.bay.z,w.rock,480)
  let previous
  for(let j=0;j<=2*(run.length-1);j++){
    const left=run[floor(j/2)],right=run[Math.ceil(j/2)]
    const distance=left.s+(j%2)*2.5
    const taper=T.MathUtils.smoothstep(min(j,2*run.length-2-j),0,6)
    const at=(d,y)=>left.at(d,left.h+y).lerp(right.at(d,right.h+y),.5)
    const ridge=2.4+1.93*sin(first.s*.067)+2.3*cos(distance*.086)+1.2*sin(distance*.49)
    const top=taper*max(.72,ridge+2.36)
    const cut=.62*sin(distance*.68)+.45*cos(distance*.21)
    const lip=.6+.39*sin(distance*.35)
    const seam=top*(.56+.12*cos(distance*.13))
    const profile=[at(17.02,-1.46),at(18.47+cut,-.04),at(19.57+cut,seam-.25),
      at(19.57+cut-lip,seam),at(20.49+cut,seam+.25),
      at(22.16+cut,top),at(23.45+cut,top-.17),left.far.clone().lerp(right.far,.5)]
    if(previous){
      for(let k=0;k<profile.length-1;k++){
        const tone=[.44,.85,.41,.97,.86,1.12,.83][k]*(.89+.14*cos(distance*.37+k))
        const col=tint(0xfffcf4,tone)
        b.tri(previous[k],profile[k],profile[k+1],col)
        b.tri(previous[k],profile[k+1],previous[k+1],col)
      }
    }
    previous=profile
  }
}

// Surveyed uphill edges. Each 5 m bay is set out perpendicular to the
// track and rejected if its face or backfill would run through a building.
function cuttings(w,stone){
  const sections=[
    [185,270,-1,4.7],[333,397,-1,6.1],[575,707,1,5],
    [982,1182,-1,6.8],[1420,1595,1,5.3],[2065,2200,-1,5.6],
    [3410,3535,-1,7.6],[3805,3950,1,6.8]
  ]
  const wire=w.canvasMap(128,128,c=>{
    c.lineWidth=3.1;c.strokeStyle='#444d48'
    for(let x=-128;x<256;x+=64){
      c.beginPath();c.moveTo(x,0);c.lineTo(x+128,128);c.stroke()
      c.beginPath();c.moveTo(x,0);c.lineTo(x-128,128);c.stroke()
    }
  })
  // Alpha-to-coverage softens the galvanized catch mesh where MSAA is on.
  const net=w.lit({map:wire,alphaTest:.245,alphaToCoverage:true})
  for(const [start,end,side,height] of sections){
    const rows=[]
    for(let s=start;s<=end;s+=5){
      const {pos,right}=w.track.sample(s)
      right.y=0;right.normalize().multiplyScalar(side)
      const at=(x,h=0)=>V(pos.x+right.x*x,pos.y+h,pos.z+right.z*x)
      const bay=at(17.8),back=at(25)
      if(!w.free(bay.x,bay.z,4.5)||!w.free(back.x,back.z,5)){
        rows.push(null)
        continue
      }
      rows.push({at,bay,back,s})
    }
    // Taper the ends of each run rather than exposing a tall section
    // through the edge of a building or between two access roads.
    for(let j=0;j<rows.length;){
      if(!rows[j]){j++;continue}
      const from=j
      while(j<rows.length&&rows[j])j++
      const count=j-from
      if(count<6)continue
      const run=rows.slice(from,j)
      for(const [index,node] of run.entries()){
        const {bay,back,at}=node
        w.reserve(bay.x,bay.z,4.35)
        w.reserve(back.x,back.z,4.82)
        const rise=T.MathUtils.smoothstep(min(index,count-1-index),-1,3)
        const h=1.1+rise*(height-1.1+.29*sin(node.s*.073))
        const far=at(29)
        far.y=w.ground(far.x,far.z)-.36
        const near=at(15.08,-4),top=at(15.75,h)
        const post=at(16.33,h+.25)
        const tip=at(15.39,h+.25+2.18*rise)
        Object.assign(node,{far,near,top,post,tip,h})
      }
      rockFace(w,run)
      for(let k=0;k<count-1;k++){
        const a=run[k],d=run[k+1]
        const b=w.batch(a.bay.x,a.bay.z)
        const panel=w.batch(a.bay.x,a.bay.z,stone,575)
        const u=a.s/9
        const col=tint(0xe2ddd1,.87+.072*cos(a.s*.49))
        const id=panel.p.length/3
        for(const [node,v] of [[a,u],[d,u+5/9]]){
          panel.point(node.near,col,v,-4/4.5)
          panel.point(node.top,col,v,node.h/4.5)
        }
        panel.i.push(id,id+2,id+3,id,id+3,id+1)
        const over=(n,x,y)=>n.at(x,n.h+y)
        const strip=(x,y,X,Y,tone)=>b.quad(over(a,x,y),over(d,x,y),over(d,X,Y),over(a,X,Y),tone)
        strip(15.47,-.29,15.47,-.02,0x625d50)
        strip(15.40,-.06,15.40,.21,0xb6b3a6)
        strip(15.40,.21,16.85,.21,0xa8a593)
        strip(16.85,.21,16.85,-.12,0x665d4e)
        b.quad(over(a,16.85,-.1),over(d,16.85,-.1),d.far,a.far,0x5b663d)
        b.pole(a.near,a.top,.115,0x65645b)
        // Pinned diagonal buttresses, cables and a fine steel net.
        b.pole(a.post,a.tip,.088,iron)
        b.pole(over(a,17.74,-.36),a.tip,.058,steel)
        b.pole(a.tip,d.tip,.048,iron)
        const join=(n,f)=>n.post.clone().lerp(n.tip,f)
        b.pole(join(a,.38),join(d,.38),.032,steel)
        b.pole(join(a,.12),join(d,.87),.028,iron)
        if(k%3===0)b.pole(join(a,.87),join(d,.12),.028,iron)
        const catchment=w.batch(a.bay.x,a.bay.z,net,687,false)
        catchment.quad(a.post,d.post,d.tip,a.tip,0xe8ecf4,0,0,4,2)
        if(k%5===2&&min(a.h,d.h)>4&&a.s<3600){
          const base=min(a.h,d.h)-1.61
          flowerBox(b,(x,out,y)=>a.at(15.62-out,base+y).lerp(d.at(15.62-out,base+y),.5+x/5))
        }
        if(k%5===1){
          const p=over(a,15.48,-.87)
          b.pole(over(a,15.6,-.93),over(a,15.21,-.93),.189,iron,6)
          w.luminous.pole(over(a,15.21,-.93),over(a,15.12,-.93),.124,amber,6)
          w.glow(p,amber,3.27)
        }
        if(k%4===0){
          // Snow stakes double as high contrast range cues against rock.
          for(let i=0;i<5;i++)b.pole(over(a,15.57,.12+i*.43),over(a,15.57,.55+i*.43),.061,i%2?ivory:0xf04323)
        }
      }
      for(const n of [run[0],run.at(-1)]){
        const b=w.batch(n.bay.x,n.bay.z)
        b.quad(n.near,n.top,n.far,n.at(29,-6),0x605e50)
        b.pole(n.post,n.tip,.092,iron)
      }
    }
  }
}

export function alpineDetail(w){
  if(!w.alpine)return
  const stone=stonework(w)
  viaduct(w,stone)
  cuttings(w,stone)
  village(w,stone)
}
