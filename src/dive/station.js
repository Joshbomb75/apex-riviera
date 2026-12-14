import * as T from 'three';
import {sample,width,launch,landing,length,hairpin,returnTurn} from './course.js';
import {V,random,structure,panel} from './base.js';

const {sin,cos,PI}=Math;
const orange=0xfa5217,amber=0xff9b44,cyan=0x41eeff,snow=0xe1edf4,iron=0x294253,navy=0x132237;
function frame(s,x=0,y=0){
  const f=sample(s);
  return V(f.x+x*cos(f.yaw),f.y+y,f.z-x*sin(f.yaw));
}

function tarmac(scene,grain,night){
  // The lamp bands repeat precisely between posts. Flecks in the wet lane
  // reflect cyan and amber, while tyre marks soften highlights on dry asphalt.
  const surface=new T.MeshStandardMaterial({roughness:.77,metalness:.08});
  surface.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{grit:{value:grain},aurora:{value:night}});
    shader.vertexShader='varying vec2 road; varying vec3 point;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nroad=uv;point=position;');
    shader.fragmentShader='varying vec2 road; varying vec3 point; uniform sampler2D grit;uniform bool aurora;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        vec4 salt=texture2D(grit,road*.056),stone=texture2D(grit,road*.21);
        float line=abs(road.x);
        float tyre=1.-smoothstep(.1,.48,abs(line-.84));
        float rough=.62*salt.a+.65*stone.a+.43*salt.b+.26*stone.b;
        float rubber=smoothstep(.0,.8,texture2D(grit,road*vec2(.18,.011)).b);
        float puddle=1.-smoothstep(3.7,9.8,point.y+(salt.r-.5)*5.);
        vec3 base=vec3(.089,.11,.142)*rough*(1.-.43*tyre*rubber-.39*puddle);
        float band=smoothstep(8.22,8.26,line);
        float edge=mod(road.y+(line-8.)*.47,4.);
        vec3 kerb=mix(vec3(.97,.12,.024),vec3(.87,.93,.98),step(2.,edge));
        base=mix(base,kerb,band);
        if(abs(line-7.9)<.096 || (abs(line-3.9)<.055&&mod(road.y,18.)<5.))base=vec3(.81,.91,.94);
        float grid=min(road.y,abs(road.y-${length.toFixed(3)}));
        if(grid<1.2)base=vec3(mod(floor(line/.6)+floor(road.y/.6),2.)*.82+.07);
        float drift=texture2D(grit,road*vec2(.038,.004)).r;
        float shoulder=smoothstep(8.53,9.71,line+.27*salt.r+.53*drift-.43);
        float snow=shoulder*smoothstep(3.,9.,point.y)*smoothstep(.21,.61,drift+.34*stone.g);
        base=mix(base,vec3(.77,.91,1.)*(.8+.32*stone.b),snow);
        diffuseColor.rgb=base*mix(1.,.42,aurora?1.:0.);
      `).replace('#include <roughnessmap_fragment>',`
        float roughnessFactor=mix(mix(.83,.34,puddle)+.16*(stone.g-.5),.96,snow);
      `).replace('#include <emissivemap_fragment>',`
        float phase=mod(road.y+11.,22.)-11.;
        float shine=1./(1.+.045*phase*phase+.26*pow(9.5-line,2.));
        totalEmissiveRadiance+=vec3(.036,.13,.19)*shine*(aurora?1.:.33);
        vec3 ray=normalize(point-cameraPosition);
        float streak=exp(-abs(line-6.+2.*(stone.b-.5))*1.52);
        totalEmissiveRadiance+=puddle*vec3(.21,.66,.83)*streak*(.4+.9*rough)*shine;
        totalEmissiveRadiance+=puddle*vec3(.16,.31,.42)*pow(1.-abs(ray.y),5.)*rough*(aurora?.28:.8);
      `);
  };
  // Duplicate the starting line only at the seam, preserving the same
  // longitudinal coordinates throughout each of the two road segments.
  for(const [a,b] of [[0,launch],[landing,length]]){
    const n=Math.ceil((b-a)*.72),p=[],uv=[],indices=[];
    for(let i=0;i<=n;i++){
      const s=a+(b-a)*i/n;
      for(const dir of [-1,1]){
        p.push(...frame(s,dir*width*.5).toArray());uv.push(dir*width*.5,s);
      }
      const k=2*i;if(i)indices.push(k-2,k-1,k,k,k-1,k+1);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(indices);g.computeVertexNormals();
    const strip=new T.Mesh(g,surface);strip.name='Borealis slipway';strip.receiveShadow=true;
    scene.add(strip);
  }
}

function researchBase(structure,x,z,dir,large){
  const {add,beam,box,cyl,ball}=structure;
  const rand=random(333+z);
  function wall(u,h,v,w,y,d,color,lit){
    add(box,V(x+u*dir,10+h,z+v),w,y,d,color,lit);
  }
  for(let j=-1;j<=1;j++){
    const center=32*j,h=j===0&&large?15:8+rand()*4;
    wall(0,0,center,18,8,30,navy);
    wall(0,h/2+2,center,19,h,28,orange);
    wall(0,h+2,center,21,.68,30,snow);
    wall(0,h+1,center,19.4,.21,28.4,iron);
    wall(0,h-2,center,19.2,4,28.5,navy);
    for(let i=-6;i<=6;i++){
      wall(-9.66,h-2,center+2*i,.19,2.45,1.7,rand()>.2?0xffb866:0x81c1e5,.4+rand()*3);
      wall(-9.83,h-2.35,center+2*i,.18,.10,2.07,iron);
      if(!(i%2))wall(-9.74,.6,center+2*i,1.1,7.4,1.1,iron);
    }
    for(let i=-4;i<=4;i++){
      wall(2*i,h-2,center+14.32,1.62,2.45,.17,0xffb869,.47+rand()*2);
      wall(2*i,h-2.27,center+14.45,1.75,.101,.12,iron)
      wall(2*i,h-2,center+14.45,.09,2.45,.12,iron)
      wall(2*i,h-3.58,center+14.51,1.93,.14,.68,snow)
    }
    for(const d of [-1,1]){
      wall(-9.88,h-2,center+d*13.66,.8,8.3,.78,snow);
      wall(0,h+3,center+d*11,4,1.54,1.96,iron);
    }
    for(const d of [-1,1]){
      wall(d*9.22,h*.48+.51,center+14.43,.49,h*.94,.59,snow)
      wall(d*8.4,h*.42+.51,center+14.29,.4,h*.79,.36,iron)
      wall(d*8.4,h-.33,center+14.43,.25,.25,.23,0xff3710,5.6)
    }
    wall(0,h-4.36,center+14.29,17.7,.23,.58,iron)
    wall(0,.21,center+14.29,17.7,.24,.56,snow)
    // Insulated service catwalks, vertical frame members and steam pipes.
    wall(-10.5,h-3.74,center,2.19,.28,28.36,iron)
    for(const y of [h-2.87,h-2.48])wall(-11.46,y,center,.095,.09,28.44,amber)
    for(let i=-6;i<=6;i++){
      wall(-11.46,h-3.04,center+2.21*i,.091,1.22,.091,iron)
      wall(2.15*i,.56,center+14.18,.13,6.91,.19,iron)
      wall(-9.74,h+.27,center+2.18*i,.18,2.71,.12,snow)
    }
    for(const i of [-1,1]){
      const height=h-5.26+i*.34
      add(cyl,V(x-10.06*dir,10+height,z+center),.41,28.3,.41,i>0?snow:iron,0,0,PI/2)
      wall(5.8*i,h+2.89,center,3.7,1.54,8.91,iron)
      for(let j=-3;j<=3;j++)wall(5.8*i,h+3.76,center+j*1.17,3.71,.16,.38,snow)
    }
    if(j<1)wall(0,h-3,center+16,7.2,3.12,6.6,snow);
    if(j===0){
      add(cyl,V(x,h+14,z),11,4,11,iron);
      add(ball,V(x,h+16,z),12,12,12,snow);
      add(cyl,V(x+11*dir,24,z-6),.64,52,.64,snow);
      add(cyl,V(x+11*dir,50,z-6),.95,.9,.95,0xff260d,9);
      for(const side of [-1,1])beam(V(x+11*dir,46,z-6),V(x,11,z-6+side*18),.09,.09,iron);
      for(let y=29;y<47;y+=4)wall(11,y-10,-6,.81,1.44,.81,orange);
    }
  }
}

// Open parabolic dishes with a segmented back frame, trussed service crane
// and a pair of navigation masts give the station a recognizable silhouette.
function equipment(scene,kit){
  const {add,beam,cyl,box}=kit
  const dish=new T.LatheGeometry(Array.from({length:12},(_,i)=>{
    const r=8.6*i/11
    return new T.Vector2(r,r*r*.032)
  }),40)
  const face=new T.MeshStandardMaterial({color:0xddedf2,side:T.DoubleSide,roughness:.48,metalness:.29})
  for(const [x,z,yaw] of [[-44,-153,.72],[42,-265,-.91],[-62,-1729,1.24],[411,-474,-1.5],[493,-279,.52]]){
    const panel=new T.Mesh(dish,face)
    panel.position.set(x,22,z)
    panel.rotation.set(.86,yaw,0,'YXZ')
    panel.updateMatrix()
    panel.receiveShadow=panel.castShadow=true
    scene.add(panel)
    const at=(r,a,h)=>V(r*cos(a),h,r*sin(a)).applyMatrix4(panel.matrix)
    add(cyl,V(x,14,z),2.86,14,2.86,iron)
    add(cyl,V(x,20,z),4.08,3,4.08,orange)
    add(cyl,V(x,20,z),4.16,.27,4.16,snow)
    for(let j=0;j<24;j++){
      const a=j*PI/12
      beam(at(8.6,a,2.34),at(8.6,a+PI/12,2.34),.18,.17,iron)
      beam(at(8.6,a,2.34),at(2.5,a,-.62),.115,.11,navy)
      if(j%6===0)beam(at(8.6,a,2.34),at(0,0,7.81),.13,.13,iron)
    }
    beam(at(0,0,7.11),at(0,0,8.02),.96,.96,orange)
    beam(at(0,0,8.02),at(0,0,8.24),.68,.68,amber,3.8)
  }
  for(const [x,z,sign] of [[-52,-261,1],[44,-1702,-1]]){
    const at=(a,h,d)=>V(x+sign*a,h,z+d)
    add(cyl,at(0,17,0),3.6,20,3.6,navy)
    add(cyl,at(0,26,0),4.8,3.8,4.8,orange)
    add(box,at(0,30,0),6.1,4.4,4.9,snow)
    add(box,at(0,30.4,0),6.22,1.87,5.01,navy)
    for(const d of [-1.25,1.25]){
      beam(at(-9,33,d),at(29,33,d),.51,.37,orange)
      beam(at(-9,35,d),at(29,35,d),.42,.32,orange)
      for(let i=0;i<19;i++){
        const a=i*2-9
        beam(at(a,i%2?33:35,d),at(a+2,i%2?35:33,d),.22,.17,orange)
      }
      beam(at(0,34,d),at(0,43,d),.53,.53,iron)
      for(const a of [-9,19,29])beam(at(0,43,d),at(a,35,d),.098,.1,iron)
      beam(at(24,33,d),at(24,19,0),.1,.1,navy)
    }
    add(box,at(-6,31,0),5.8,4.2,4.4,iron)
    add(box,at(24,19,0),1.2,1.6,1.6,amber)
    add(cyl,at(0,43,0),.71,.89,.71,0xff5013,8.5)
  }
}

export function station(scene,grain,night){
  tarmac(scene,grain,night);
  const kit=structure(scene),{box,beam,add,cyl}=kit;
  const h=width/2;
  for(let s=landing;s<length+launch;s+=4){
    const t=Math.min(length+launch,s+4);
    for(const side of [-1,1]){
      function rail(x,y,w,H,c,power){beam(frame(s,side*x,y),frame(t,side*x,y),w,H,c,power)}
      rail(h+.22,-.62,.64,3.4,iron);
      rail(h+.12,1.14,.77,.18,snow);
      rail(h-.02,.8,.46,.073,cyan,3);
      if(s%12===2)rail(h-.02,.39,.52,.5,orange);
      if(s%16===2)beam(frame(s,side*(h-.05),.02),frame(s,side*(h-.05),1.2),.15,.15,snow);
    }
    beam(frame(s,0,-1.9),frame(t,0,-1.9),19.4,3.58,navy);
    if(s%20===10)for(const d of [-1,1])add(cyl,frame(s,d*7.8,-13),2.8,23,2.8,iron);
  }
  for(let s=landing;s<length+launch;s+=22){
    for(const d of [-1,1]){
      const p=frame(s,10.31*d),yaw=sample(s).yaw;
      add(cyl,p.clone().add(V(0,2,0)),.22,5.1,.22,iron);
      add(box,frame(s,d*10.31,3.26),.31,2,.34,cyan,2.8,yaw);
      if(s<landing+48||s>length+launch-61)continue;
      beam(frame(s,d*10.32,4.2),frame(s,d*9.42,8.12),.19,.18,snow);
      add(box,frame(s,d*8.95,8.12),1.92,.21,.55,navy,0,yaw);
      add(box,frame(s,d*8.95,7.98),1.94,.105,.52,0xddffff,7,yaw);
    }
  }
  function bridge(s,msg,accent){
    const yaw=sample(s).yaw;
    for(const side of [-1,1]){
      beam(frame(s,side*11,0),frame(s,side*10.3,8.7),1.2,1.3,orange);
      beam(frame(s,side*10.55,1),frame(s,side*9.94,7.83),.23,1.37,amber,4);
    }
    add(box,frame(s,0,8.3),22.5,2.89,1.42,navy,0,yaw);
    add(box,frame(s,0,9.7),22.6,.24,1.48,snow,0,yaw);
    add(box,frame(s,0,6.87),22.4,.15,1.52,cyan,3,yaw);
    panel(scene,frame(s-.8,0,8.27),yaw,21.9,2.56,msg,accent);
  }
  bridge(0,'BOREALIS   /   SOUND');
  bridge(285,'D I V E    /    0 1','#ff933f');
  bridge(landing+119,'SURFACE   /   0 2');
  bridge(length-799,'POLAR   RESEARCH');
  for(const corner of [hairpin,hairpin+535,returnTurn]){
    for(const d of [150,100,50]){
      const s=corner-d,dir=corner===hairpin+535?1:-1;
      panel(scene,frame(s,dir*11.9,2.85),sample(s).yaw,3.5,2.1,String(d),'#091729','#ffac34');
      beam(frame(s+.15,dir*11.9,2.84),frame(s+.15,dir*11.9,-.62),.19,.2,snow);
    }
  }
  for(const [s,w,dir] of [[hairpin,202,-1],[hairpin+535,112,1],[hairpin+959,115,-1],[returnTurn,620,-1]]){
    for(let q=s+12;q<s+w;q+=48){
      const x=12.84*dir;
      panel(scene,frame(q,x,2.17),sample(q).yaw,5.5,1.52,dir>0?'❮ ❮ ❮':'❯ ❯ ❯','#ff9117');
      beam(frame(q+.18,x,2.17),frame(q+.18,x,-2),.18,.18,iron);
    }
  }
  for(const base of [[-32,-99,-1,true],[41,-213,1],[-39,-1665,-1,true],[67,-1825,1],
      [190,-1444,1],[398,-543,-1,true],[463,-333,1],[384,-202,-1]])researchBase(kit,...base);
  equipment(scene,kit);
  kit.render();
}
