import {auroraLobe} from './polar-light.js';
import {columns,seabed} from './basalt.js';
import {waterline} from './waterline.js';
import * as T from 'three';
import {section} from './channel.js';
import {gates,launch,landing,split,merge,reference} from './course.js';
import {V,random} from './base.js';

const {sin,cos,PI,min,max,abs}=Math;
const bend=gates[1].s;
const {smoothstep}=T.MathUtils;

// Approximate transmission through porous ice with short and long path
// colours. Frost, lensing, inclusions and the sun-facing edge have separate
// frequencies. Absolute position keeps veins continuous across tile seams.
// Specialize each shader once so the silt, ice and columnar rock share
// caustic projections without paying for each other's surface detail.
function shelfMaterial(grain,clock,night,focus,surface='blue ice'){
  const stone=surface==='submarine basalt',bed=surface==='glacial silt'
  const mat=new T.MeshBasicMaterial({side:T.DoubleSide})
  mat.customProgramCacheKey=()=>surface
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{grain:{value:grain},focus:{value:focus},clock,night:{value:night}})
    shader.vertexShader='varying vec3 point;uniform float clock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      vec3 transformed=position;
      ${bed?'bedNormal=normal;':''}
      #ifdef USE_INSTANCING
        point=(instanceMatrix*vec4(transformed,1.)).xyz;
      #else
        point=position;
      #endif
    `)
    if(bed){
      shader.vertexShader='varying vec3 bedNormal;\n'+shader.vertexShader;
      shader.fragmentShader='varying vec3 bedNormal;\n'+shader.fragmentShader;
    }
    shader.fragmentShader=auroraLobe+'varying vec3 point;uniform float clock;uniform bool night;uniform sampler2D grain,focus;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        vec3 n=${bed?'normalize(bedNormal)':'normalize(cross(dFdx(point),dFdy(point)))'};
        vec3 ray=normalize(cameraPosition-point);
        // Pick the projection with the broadest face. A diagonal sum
        // would collapse detail to vertical stripes on angled facets.
        vec3 axis=abs(n);
        vec2 p=${bed?'point.xz':'axis.y>max(axis.x,axis.z)?point.xz:vec2(axis.z>axis.x?point.x:point.z,point.y)'};
        vec4 v=texture2D(grain,p*vec2(.0031,.008));
        vec4 k=texture2D(grain,p*vec2(.019,.04));
        vec4 fine=texture2D(grain,p*.081);
        float depth=max(-point.y,0.);
        float light=clamp(.36+.53*dot(n,normalize(vec3(-.47,.69,-.54)))+.32*v.r+.12*k.g,0.,1.);
        float edge=pow(1.-clamp(dot(ray,n),0.,1.),3.);
        vec2 sun=point.xz+point.y*vec2(.51,-.29);
        vec4 surf=texture2D(grain,sun*.008+clock*vec2(.001,.003));
        vec4 lens=texture2D(grain,sun.yx*.013-clock*vec2(.003,.006));
        vec2 lensA=sun*.038+.053*surf.rg+.028*lens.gr;
        vec2 lensB=sun.yx*.047+.063*lens.rg+.018*surf.gr;
        vec3 caustic=texture2D(focus,lensA+clock*vec2(.002,.006)).rgb;
        caustic+=texture2D(focus,lensB-clock*vec2(.004,.002)).rgb*.68;
        float band=smoothstep(.23,.81,surf.r+lens.g*.41);
        // Red falls away rapidly. Blue survives the extra path below
        // the septum, green is carried by the shallower channel.
        vec3 transmittance=exp(-depth*vec3(.089,.054,.028));
        vec3 sunbeam=(.32+.68*band)*transmittance;
        vec3 dapple=caustic*sunbeam*(.18+.82*light)*vec3(.92,1.31,1.42);
        float stria=point.y*3.2+point.z*.19+v.r*8.+k.g*1.6;
        // Attenuate thin bands below one screen pixel instead of leaving
        // high-contrast combs shimmering on receding faces.
        float lamina=.5+.5*sin(stria)*(1.-smoothstep(1.,4.,fwidth(stria)));
        ${bed?`
          // Cold silt alternates between exposed slate and scalloped
          // corrugations left by the channel current at the sea floor.
          float ridge=point.z*4.1+point.x*.78+5.7*v.r+3.8*k.g+.72*fine.r;
          float sand=smoothstep(.15,.95,.8*v.g+.29*k.r+.18*fine.b);
          float crest=cos(ridge)*(1.-smoothstep(1.2,3.5,fwidth(ridge)));
          vec3 silt=mix(vec3(.014,.052,.13),vec3(.11,.37,.46),sand);
          silt*=.63+.37*light+.29*crest*sand+.26*(fine.b-.5);
          diffuseColor.rgb=silt*(night?.14:.34)+dapple*1.52;
        `:stone?`
          // Broken column faces with dark recessed cleavage planes and
          // pale carbonate deposits on exposed, upward-facing ledges.
          vec2 splitUV=p*vec2(.027,.049)+.022*v.rg+.009*k.gr;
          vec3 cuts=texture2D(focus,splitUV).rgb;
          float mineral=smoothstep(.62,.91,.57*fine.g+.49*k.g);
          vec3 rock=mix(vec3(.013,.033,.087),vec3(.066,.174,.27),light);
          rock*=.27+.42*k.b+.31*lamina+.39*fine.a+.25*fine.r-.27*cuts.g;
          float silt=smoothstep(.58,1.13,n.y+.26*k.g);
          rock=mix(rock,vec3(.17,.32,.42)*(.58+.53*fine.r),silt*.69);
          vec3 gleam=night?vec3(.24,.67,.54):vec3(.42,.75,.88);
          diffuseColor.rgb=rock*(gleam+sunbeam)+dapple*1.22;
          diffuseColor.rgb+=vec3(.024,.46,.71)*mineral*cuts.b*(.62+.33*band);
          diffuseColor.rgb+=vec3(.014,.061,.095)*edge*light;
        `:`
          // Trapped air rests in parallel lenses. Project a second layer
          // slightly behind the face for parallax during a close pass.
          vec2 uv=p*vec2(.007,.004)+v.rg*.028+k.gr*.006;
          vec3 fractures=texture2D(focus,uv).rgb;
          vec3 seams=texture2D(focus,uv*vec2(2.54,4.5)+.012*fine.rg-.006*ray.xz).rgb;
          float rim=fractures.r*(.28+.49*k.g);
          float vein=fractures.b*(.42+.39*fine.b);
          float bubbles=smoothstep(.68,.88,.45*k.r+.37*fine.a+.31*fine.g);
          // Fine, wind-scoured strata sweep through the cut ice rather
          // than repeating across the flat faces of each large block.
          float layer=point.y*.38+point.z*.065+point.x*.057+v.r*.89+k.r*.14;
          float fissure=abs(fract(layer)-.5);
          float striation=exp(-fissure*31.)*(1.-smoothstep(.09,.37,fwidth(layer)));
          float scattering=.48*rim+.21*edge+.082*lamina+.17*vein+.16*seams.g+.19*bubbles;
          scattering+=striation*(.14+.17*v.g);
          float thin=light*.48+v.r*.31+v.g*.17+.24*scattering;
          vec3 under=mix(vec3(.005,.039,.104),vec3(.13,.72,.84),thin*thin);
          under+=vec3(.27,.81,.87)*scattering+vec3(.18,.47,.61)*max(0.,-n.y)*band;
          under*=vec3(.076,.137,.29)+sunbeam;
          under*=1.-.26*seams.b*(1.-lamina);
          under+=dapple*.72+.22*seams.r*vec3(.27,.98,1.)*(.21+.79*light);
          // A water-filled crevice cuts a dark lip into the bright walls.
          float cavity=smoothstep(.36,.81,fractures.b*.46+seams.g*.36+k.g*.39);
          under*=mix(vec3(.53,.76,.88),vec3(1.),v.g)*(1.-.43*cavity);
          under+=vec3(.007,.18,.14)*caustic.g*exp(-depth*.031)*band;
          vec3 core=mix(vec3(.008,.167,.34),vec3(.19,.74,.84),thin);
          float base=smoothstep(.18,.91,.38*light+n.y+.016*point.y+.17*v.g);
          vec3 land=mix(core,vec3(.91,.97,1.)*(.55+.63*light),base);
          land+=vec3(.46,.79,.87)*scattering+vec3(.2,.44,.49)*edge;
          land*=1.-.36*seams.b*(1.-base)-.38*cavity;
          float saltLine=1.-smoothstep(.51,3.4,abs(point.y)+.63*v.g);
          land*=mix(vec3(.63,.84,.97),vec3(1.),base);
          land+=saltLine*vec3(.04,.47,.38)*(.42+.68*caustic.g);
          if(night){
            vec3 r=reflect(-ray,normalize(n+.13*(k.gbr-.5)));
            land*=vec3(.028,.109,.173);
            land+=polarSky(r,grain,clock)*(.07+.59*edge+.13*base);
            land+=vec3(.008,.061,.054)*saltLine;
          }
          // The high blue ceiling catches bands of green and violet
          // from the northern lights. Daylight instead pools in the keels.
          vec3 skyTint=mix(vec3(.16,.89,.56),vec3(1.,.23,1.21),smoothstep(.25,.86,surf.r));
          vec3 color=mix(under*(night?skyTint:vec3(.93,1.,1.03)),land,smoothstep(-.89,.56,point.y));
          diffuseColor.rgb=color*(.52+.39*v.b+.23*fine.g+.18*fine.a+.12*k.g);
        `}
      `)
  }
  return mat
}

// Give the ice and the deep columns a common edge. Leave a clear
// window beyond the split boards and bays for the whale family.
function ledge(s,side){
  const shallow=reference(s,1).x*side,deep=reference(s,2).x*side;
  const open=abs(s-570)<85||side<0&&abs(s-bend-139)<73;
  return max(shallow,deep)+(open?53:25);
}

function ravine(scene,grain,clock,night,focus,detail){
  const rng=random(495919),rock=shelfMaterial(grain,clock,night,focus,'submarine basalt')
  const shape=new T.DodecahedronGeometry(1,1)
  const pos=shape.attributes.position
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i)
    const r=.93+.07*sin(12*x+6*y)*sin(11*z+4*y)
    pos.setXYZ(i,x*r,y*r,z*r)
  }
  const tr=new T.Object3D()
  for(let k=0;k<7;k++){
    const n=[23,39,58,77,105][detail],stones=new T.InstancedMesh(shape,rock,n)
    for(let i=0;i<n;i++){
      const w=2+7*rng(),h=5+rng()**2*23
      const side=i%2?1:-1
      const s=404+173*(k+rng())
      const x=side*(ledge(s,side)+w+18*rng())
      tr.position.copy(section(s)(x,-70+rng()*13))
      tr.rotation.set(.16*(rng()-.5),rng()*2*PI,.22*side*rng())
      tr.scale.set(w,h,w*.91)
      tr.updateMatrix()
      stones.setMatrixAt(i,tr.matrix)
    }
    stones.name='Basalt pinnacles'
    scene.add(stones)
  }
  return rock
}
export function shelf(scene,grain,clock,night,focus,detail,underwater=scene){
  const rand=random(310822);
  const mat=shelfMaterial(grain,clock,night,focus);
  const basalt=ravine(underwater,grain,clock,night,focus,detail);
  const points=[],tiles=new Map();
  function block(x,z,w,h,high,low,drift=0){
    // Separate index buffers allow the front and mirror cameras to skip
    // whole 170 m sections while sharing one set of world positions.
    const tile=Math.floor(z/170);
    if(!tiles.has(tile))tiles.set(tile,[]);
    const indices=tiles.get(tile);
    const start=points.length/3;
    const n=w>15?13:8;
    const phase=rand();
    const crest=high>10&&low<0;
    const bulge=Array.from({length:n},()=>.73+.23*rand());
    const lean=rand()*.18-.09;
    for(let k=0;k<6;k++){
      const rel=[0,.096,.39,.73,.965,1][k];
      const width=crest?[.36,.75,.94,1,.78,.33][k]:[.36,.75,.94,1,.86,.52][k];
      for(let i=0;i<n;i++){
        const u=(i+.22*rand())*PI*2/n+phase;
        const d=width*bulge[i]+rand()*.03;
        const y=low+(high-low)*(k===0?.041*rand():k===5?.987+.013*rand():rel+.063*(rand()-.5));
        // A hanging, fractured cornice on the exposed shelf. Keep the
        // keels and the roof of each submarine channel untouched.
        const cap=crest?high*rel*rel*(.12*cos(u+phase)+.067*sin(3*u)+.051*sin(7*u)):0;
        const cut=crest?rel*rel*.15*cos(2*u+phase):0;
        const at=section(-z-h*(d*cos(u)+lean*rel));
        const point=at(x+w*(d+cut)*sin(u)+drift*(1-rel),y+cap);
        points.push(point.x,point.y,point.z);
        const a=start+k*n+i,b=start+k*n+(i+1)%n;
        if(k)indices.push(a,b,a-n,a-n,b,b-n);
      }
    }
    for(let i=1;i<n-1;i++)for(const k of [0,5*n])indices.push(start+k,start+k+i,start+k+i+1);
  }
  // Overlapping long blocks sit back from the kerb while the teeth below
  // the water are concentrated on the inside of the linked bends.
  for(const side of [-1,1])for(let i=0;i<62;i++){
    const s=launch-42+i*20+rand()*12,major=.24+.77*rand();
    const w=13+21*rand(),margin=ledge(s,side)+6+6*sin(s*.021)+12*rand();
    const y=major*(17+32*rand());
    block(side*(margin+w),-s,w,14+22*rand(),y,-24-39*rand(),side*6*rand());
  }
  for(let i=0;i<180;i++){
    const s=337+rand()*(landing-255),w=1+rand()**4*9;
    const x=(rand()<.5?1:-1)*(w+22+68*rand());
    block(x,-s,w,w*(.66+.69*rand()),w*.6,-w*1.38);
  }
  // Overhead crevasses. The driver can reach -6 m in the approach
  // before diving into the slot, where the hull limit is -11 m.
  for(let s=split+32;s<merge-27;s+=21){
    const low=-1.8-3.72*smoothstep(min(s-bend+139,bend+99-s),0,47);
    for(const d of [-1,1]){
      block(d*(9+12*rand()),-s,15+15*rand(),13+12*rand(),2+8*rand(),low+1.1*rand());
    }
  }
  // A continuous divider follows every timing plane through the
  // pressure gates. Both noses end exactly on the collision boundaries.
  const start=bend-118,end=bend+118;
  for(const d of [-1,1]){
    for(let s=start+9;s<end;s+=15){
      const span=min(26,s-start,end-s);
      block(16*d,-s,25,span,-26.7,-31.85);
    }
  }
  for(const side of [-1,1]){
    for(let i=0;i<42+detail*16;i++){
      const s=bend-138+238*rand(),w=1+rand()*4;
      const x=reference(s,1).x+side*(15+w+rand()*11);
      block(x,-s,w,1.5+rand()*6,-1,-7-rand()*3.2,side*rand()*1.1);
    }
    for(let i=0;i<70+detail*15;i++){
      const s=(i%2?launch-41:landing-145)+rand()*210;
      const w=1+4*rand(),h=rand()*9;
      block(side*(ledge(s,side)+w+rand()*10),-s,w,w*1.7,1+h,-5-h,side*rand()*4);
    }
  }
  for(const side of [-1,1])for(let i=0;i<22+detail*8;i++){
    const s=(i%2?launch-27:landing-161)+rand()*185;
    const w=1.3+rand()*3.7,h=4+16*rand();
    block(side*(ledge(s,side)+w+rand()*14),-s,w,w*(.68+.73*rand()),h,-h*.66,side*rand()*6);
  }
  for(let i=0;i<detail*51;i++){
    const s=start+11+214*rand(),w=1+rand()*4;
    block((i%2?1:-1)*(9+w+8*rand()),-s,w,2*w,-26.6,-29.1-rand()*2.5);
  }
  const positions=new T.Float32BufferAttribute(points,3);
  const point=V();
  for(const indices of tiles.values()){
    const g=new T.BufferGeometry(),bounds=new T.Box3();
    for(const k of indices)bounds.expandByPoint(point.fromArray(points,3*k));
    g.setAttribute('position',positions);g.setIndex(indices);
    g.boundingSphere=bounds.getBoundingSphere(new T.Sphere());
    const ice=new T.Mesh(g,mat);
    ice.name='Borealis calving shelf';
    scene.add(ice);
  }

  const rock=new T.BoxGeometry(76,3,end-start,1,1,36);
  const pos=rock.attributes.position;
  for(let i=0;i<pos.count;i++){
    const at=section(bend-pos.getZ(i));
    const p=at(pos.getX(i)-3,pos.getY(i)-29);
    pos.setXYZ(i,p.x,p.y,p.z);
  }
  const wall=new T.Mesh(rock,mat);
  wall.name='Channel divider';
  scene.add(wall);
  columns(underwater,basalt,detail);
  seabed(underwater,shelfMaterial(grain,clock,night,focus,'glacial silt'),detail);
  return waterline(points,tiles);
}

// Individual light shafts are modelled as flared volumes with analytic
// edge falloff. They face along the glacier, taper towards the warm source
// and break apart into streaks moving with the ripples on the surface.
export function shafts(scene,grain,clock,quality,night){
  const rng=random(11451),p=[],tex=[],indices=[];
  const n=31+quality*5;
  for(let i=0;i<n;i++){
    const s=launch+17+i*(landing-launch-36)/n-9*rng();
    const sign=i%3===0?1:-1;
    const x=sign*(7+22*rng());
    const w=3+9*rng();
    for(const j of [0,1])for(const side of [-1,1]){
      const source=section(s)(x+w*(1+j*.57)*side+27*j,-.12-80*j,j*21+side*w*.23);
      p.push(source.x,source.y,source.z);
      tex.push((1+side)*.5,j);
    }
    const j=i*4;
    indices.push(j,j+1,j+2,j+1,j+3,j+2);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(tex,2));
  geometry.setIndex(indices);
  const mat=new T.ShaderMaterial({
    uniforms:{grain:{value:grain},clock,night:{value:night},rich:{value:quality>1}},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`varying vec2 v; varying float dist;varying float offset;
      void main(){
        vec4 eye=modelViewMatrix*vec4(position,1.);
        v=uv;offset=(position.z-uv.y*21.)*.003;
        dist=-eye.z;gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`uniform sampler2D grain;uniform float clock;uniform bool night,rich;
      varying vec2 v;varying float dist,offset;
      void main(){
        // The moving surface breaks each shaft into softer lobes.
        // Close to the bed blue light survives the long optical path.
        vec4 ripple=texture2D(grain,vec2(.175*v.x+offset,v.y*.141+.008*clock));
        float spread=v.x+.046*(ripple.r-.5)+.053*v.y*(ripple.g-.5);
        float f=max(0.,sin(3.141593*spread));
        vec4 ray=texture2D(grain,vec2(spread*.32+offset+.006*clock,offset+.002*clock));
        float slit=texture2D(grain,vec2(spread*.79-offset-.005*clock,offset+.003*clock)).g;
        float stripes=rich?.19*ray.g+.91*ray.g*ray.g+.39*ray.b*slit:.53*ray.g+.23*ray.b;
        float edge=smoothstep(0.,.18,v.x)*(1.-smoothstep(.82,1.,v.x));
        float amt=edge*(.04+f*stripes)*(1.-v.y)*smoothstep(0.,.043,v.y);
        amt*=.47+.38*smoothstep(.17,.89,slit)+.19*ripple.g;
        amt*=smoothstep(-1.36,.37,-cameraPosition.y);
        amt*=smoothstep(1.,29.,dist)*(1.-smoothstep(49.,155.,dist));
        vec3 beam=mix(vec3(.62,1.36,1.),vec3(.11,.43,1.),smoothstep(0.,.79,v.y));
        if(night)beam*=mix(vec3(.12,1.75,.72),vec3(1.6,.56,2.1),smoothstep(.28,.83,ray.r));
        beam*=mix(vec3(1.),vec3(.38,.75,1.),smoothstep(.21,.72,v.y));
        gl_FragColor=vec4(beam,amt*(night?.37:.59));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  scene.add(new T.Mesh(geometry,mat));
}
