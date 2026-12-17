import {motes} from '../roadLife.js'
import * as T from 'three'
import {ridgeMist} from './clouds.js'
import {flightCourse} from './course.js'

const {PI,abs,cos,sin,min,max,pow,sqrt,floor}=Math
const TAU=2*PI
const v=(x,y,z)=>new T.Vector3(x,y,z)
const clamp=n=>min(1,max(0,n))
const smooth=x=>(x=clamp(x),x*x*(3-2*x))
const color=(hex,gain=1)=>new T.Color(hex).multiplyScalar(gain)
function random(seed){
  return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
}

// Four tileable scales of stone grain, also reused for the water surface.
// No canvas, asset fetches, or per-frame texture uploads.
export function noiseTexture(){
  const n=512,pixels=new Uint8Array(n*n*4),rand=random(8315)
  for(const [channel,k] of [12,42,132,512].entries()){
    const grid=Float32Array.from({length:k*k},()=>rand()*255)
    for(let y=0;y<n;y++){
      const b=y*k/n,j=floor(b),t=smooth(b-j),q=j*k,r=(j+1)%k*k
      for(let x=0;x<n;x++){
        const a=x*k/n,i=floor(a),u=smooth(a-i),l=(i+1)%k
        pixels[(x+n*y)*4+channel]=
          (1-t)*((1-u)*grid[q+i]+u*grid[q+l])+t*((1-u)*grid[r+i]+u*grid[r+l])
      }
    }
  }
  const map=new T.DataTexture(pixels,n,n)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}

// The car's shadow frustum is only 18 metres wide. Rasterize the far static
// rock silhouettes once, projected down the sun direction. Encode highest
// blocker elevation in metres, with linear filtering to soften distant edges.
function bakeSun(stone){
  const size=2048,texels=new Uint8Array(size*size)
  const xy=new Float32Array(stone.points.length)
  for(let i=0;i<xy.length;i+=3){
    const y=stone.points[i+1]
    xy[i]=1024+stone.points[i]+310/270*y
    xy[i+1]=1334+stone.points[i+2]+430/270*y
    xy[i+2]=(y+126)/2
  }
  for(let i=0;i<stone.faces.length;i+=3){
    const a=3*stone.faces[i],b=3*stone.faces[i+1],c=3*stone.faces[i+2]
    const ax=xy[a],ay=xy[a+1],az=xy[a+2]
    const bx=xy[b],by=xy[b+1],bz=xy[b+2],cx=xy[c],cy=xy[c+1],cz=xy[c+2]
    const det=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax)
    if(abs(det)<.025)continue
    const x0=max(0,floor(min(ax,bx,cx))),x1=min(size-1,floor(max(ax,bx,cx)))
    const y0=max(0,floor(min(ay,by,cy))),y1=min(size-1,floor(max(ay,by,cy)))
    const ux=(cy-ay)/det,uy=(ax-cx)/det,vx=(ay-by)/det,vy=(bx-ax)/det
    for(let y=y0;y<=y1;y++){
      let u=(x0+.5-ax)*ux+(y+.5-ay)*uy,v=(x0+.5-ax)*vx+(y+.5-ay)*vy
      for(let x=x0;x<=x1;x++,u+=ux,v+=vx){
        if(u<0||v<0||u+v>1)continue
        const k=x+y*size
        texels[k]=max(texels[k],az+u*(bz-az)+v*(cz-az))
      }
    }
  }
  const projection=new T.DataTexture(texels,size,size,T.RedFormat)
  projection.minFilter=projection.magFilter=T.LinearFilter
  projection.needsUpdate=true
  return projection
}

const shadowGLSL=`
  uniform sampler2D mesas;
  float sunOcclusion(vec3 p){
    vec2 uv=(p.xz+vec2(1024.,1334.)+p.y*vec2(310.,430.)/270.)/2048.;
    float edge=1.-smoothstep(.41,.5,max(abs(uv.x-.5),abs(uv.y-.5)));
    vec2 cell=uv*2048.-.5,w=fract(cell);
    vec2 a=(floor(cell)+.5)/2048.;
    vec2 d=vec2(1./2048.,0.);
    vec4 depth=vec4(texture2D(mesas,a).r,texture2D(mesas,a+d.xy).r,
      texture2D(mesas,a+d.yx).r,texture2D(mesas,a+d.xx).r);
    vec4 mask=smoothstep(2.,10.,depth*510.-126.-p.y);
    return edge*mix(mix(mask.x,mask.y,w.x),mix(mask.z,mask.w,w.x),w.y);
  }
`

function sandstone(noise,projection,clock){
  const mat=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true,flatShading:false})
  mat.onBeforeCompile=shader=>{
    shader.uniforms.stoneNoise={value:noise}
    shader.uniforms.clock=clock
    shader.uniforms.mesas={value:projection}
    shader.vertexShader='varying vec3 rock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      rock=position;
    `)
    shader.fragmentShader=shadowGLSL+'varying vec3 rock;uniform sampler2D stoneNoise;uniform float clock;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 n=abs(normalize(cross(dFdx(rock),dFdy(rock))));
        vec3 weights=n*n;
        // The same slope is used for projections and weathering. Retain
        // some outcrop facets in the lighting without exposing the mesh.
        vec3 facet=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
        vec4 grit=weights.x*texture2D(stoneNoise,rock.zy*.035)
                 +weights.y*texture2D(stoneNoise,rock.xz*.035)
                 +weights.z*texture2D(stoneNoise,rock.xy*.035);
        vec2 face=vec2(rock.x+.8*rock.z,rock.y);
        vec4 cliff=texture2D(stoneNoise,face*vec2(.013,.003));
        // Sediment beds run across adjoining formations. Broad iron seams
        // and caprock alternate with thin, wavy, wind-eroded bands.
        float h=rock.y+.023*rock.x+.014*rock.z+1.8*sin(.023*face.x)
                 +1.3*cliff.r+.21*grit.r+.085*grit.g;
        vec4 sediment=texture2D(stoneNoise,vec2(.21,.0026*h));
        float coarse=smoothstep(.21,.79,sediment.x*.63+sediment.y*.37);
        vec3 bed=mix(vec3(.49,.16,.069),vec3(1.,.64,.37),coarse);
        float thickness=.25*sin(.52*h)+.53*sediment.y+.22*sediment.z;
        bed=mix(bed,vec3(.39,.097,.048),.56*smoothstep(.61,.77,thickness));
        bed+=vec3(.23,.17,.09)*smoothstep(.81,.94,sediment.z);
        float grain=dot(grit-.5,vec4(.31,.32,.31,.4));
        float seam=1.-smoothstep(.0,.055,abs(cliff.g+.17*grit.x-.53));
        float shade=.83+grain+.28*cliff.b+.15*(sediment.w-.5)-.24*seam;
        // Narrow, iron-stained joints interrupt the continuous beds.
        // Anisotropic grain follows the direction of water runoff.
        vec4 rill=texture2D(stoneNoise,face*vec2(.039,.006)+.003*cliff.xy);
        float streak=smoothstep(.53,.83,rill.r*.71+rill.g*.29+.11*grit.y);
        float wall=1.-smoothstep(.16,.84,n.y);
        float cleft=abs(fract(h*.137+.08*sediment.g)-.5);
        float lip=1.-smoothstep(.0,.038+fwidth(h)*.08,cleft);
        bed*=mix(vec3(1.),vec3(.48,.33,.37),streak*wall);
        bed*=1.-.33*lip*wall*(1.-smoothstep(.25,1.6,fwidth(h)));
        bed+=vec3(.15,.11,.06)*wall*smoothstep(.55,.91,rill.g);
        vec3 cap=mix(vec3(.58,.254,.108),vec3(.94,.605,.31),grit.x*.3+.7*cliff.x);
        // Planar fractures stop or change direction at the harder beds.
        // Taper their width into the distance to keep the horizon stable.
        float faultCoord=face.x*.29+sin(h*.32)*.16+cliff.g+.3*grit.r;
        float footprint=fwidth(faultCoord);
        float fault=1.-smoothstep(.01,.083+.3*footprint,abs(fract(faultCoord)-.5));
        fault*=wall*(1.-smoothstep(.13,.9,footprint))*smoothstep(.24,.68,rill.r);
        float relief=.41*grit.r+.23*grit.g+.15*sediment.y+.27*cliff.g
                     -.49*fault-.24*lip*wall-.15*seam;
        vec3 mineral=mix(bed,cap,smoothstep(.36,.9,n.y))*max(.29,shade);
        mineral*=1.-.51*fault;
        // Mineral varnish around the wet mouths and dark waterline.
        float wetFace=min(distance(rock.xz,vec2(75.,-208.)),distance(rock.xz,vec2(-90.,-393.)));
        float stain=(1.-smoothstep(18.,39.,wetFace+grit.r*3.))*wall*(1.-smoothstep(31.,52.,rock.y));
        mineral*=mix(vec3(1.),vec3(.35,.47,.57),stain*(.57+.37*rill.r));
        mineral*=.62+.38*smoothstep(-105.,-102.8,rock.y+.32*grit.g);
        diffuseColor.rgb*=mineral;
      `)
      .replace('#include <normal_fragment_begin>',`
        #include <normal_fragment_begin>
        // Differential bump mapping uses the existing sediment samples.
        // Clamp the relief near silhouettes where the projected slope
        // loses precision or the face is nearly tangential.
        vec3 vx=-dFdx(vViewPosition),vy=-dFdy(vViewPosition);
        vec3 rockNormal=normalize(mix(normal,facet,.32));
        vec3 ax=cross(vy,rockNormal),ay=cross(rockNormal,vx);
        float det=dot(vx,ax);
        vec3 gradient=(ax*dFdx(relief)+ay*dFdy(relief))*sign(det)/max(1.e-6,abs(det));
        normal=normalize(rockNormal-.51*gradient/(1.+length(gradient)));
      `)
      .replace('#include <lights_fragment_end>',`
        #include <lights_fragment_end>
        float occlusion=sunOcclusion(rock);
        vec2 projected=rock.xz+rock.y*vec2(1.148,1.593);
        vec4 vapour=texture2D(stoneNoise,(projected-vec2(4.2,1.1)*clock)*.00039);
        float penumbra=smoothstep(.48,.88,vapour.r*.71+vapour.g*.29);
        reflectedLight.directDiffuse*=(1.-.96*occlusion)*(1.-.61*penumbra);
        vec3 dust=vec3(.13,.067,.038)*smoothstep(12.,103.,-rock.y)
          *smoothstep(25.,275.,distance(cameraPosition,rock));
        reflectedLight.indirectDiffuse+=dust*diffuseColor.rgb;
        reflectedLight.indirectDiffuse*=mix(vec3(1.),vec3(.81,.9,1.08),occlusion);
      `)
  }
  return mat
}

// Regular grids are indexed once. Rocks, river and plants each have one
// draw call, independent of the number of formations around the gorge.
class Surface {
  points=[]; colors=[]; faces=[]
  add(p,c){
    this.points.push(p.x,p.y,p.z)
    this.colors.push(c.r,c.g,c.b)
    return this.points.length/3-1
  }
  grid(cols,rows,point){
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const [p,c]=point(i,j)
      const k=this.add(p,c)
      if(i&&j)this.faces.push(k-cols-2,k-1,k,k-cols-2,k,k-cols-1)
    }
  }
  tri(a,b,c,tint){
    this.faces.push(this.add(a,tint),this.add(b,tint),this.add(c,tint))
  }
  mesh(scene,name,material){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.points,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3))
    g.setIndex(this.faces)
    g.computeVertexNormals()
    const mesh=new T.Mesh(g,material)
    mesh.name=name
    mesh.receiveShadow=true
    scene.add(mesh)
    return mesh
  }
}

// Cut both grades into the rim. The rising and falling arcs use course
// metres, so project onto their plan view and interpolate deck height.
// Keep the launch plateau flat under the separate takeoff ramp.
function roadSurvey({sample,north,length,bridge}){
  const road=[sample(0)]
  for(let s=north;s<bridge.start;s+=5)road.push(sample(s))
  road.push(sample(bridge.start))
  for(let s=bridge.end;s<length;s+=5)road.push(sample(s))
  road.push(sample(length))
  const chords=road.slice(1).map((b,i)=>{
    const {x,y,z}=road[i],dx=b.x-x,dz=b.z-z
    return {x,y,z,dx,dz,dy:b.y-y,inv:1/(dx*dx+dz*dz)}
  })
  return (x,z)=>{
    let nearest=Infinity,height=0
    for(const a of chords){
      const u=x-a.x,w=z-a.z,t=clamp((u*a.dx+w*a.dz)*a.inv)
      const d=(u-a.dx*t)**2+(w-a.dz*t)**2
      if(d<nearest){
        nearest=d
        height=a.y+t*a.dy
      }
    }
    return {distance:sqrt(nearest),height}
  }
}

// The original scripted film has a level runway and no return.
function rimHeight(x,z,survey){
  const {distance,height}=survey?survey(x,z):{distance:abs(x),height:0}
  const d=distance-(survey?82:24)
  const bank=39+5*cos(z*.058)+3*sin(x*.11-z*.037)
  return -.09+height*(1-smooth((distance-26)/bank))+
    smooth(d/130)*(7+5*sin(.017*x+.03*z)+2.4*cos(.083*x-.067*z)+.86*sin(.23*x+.29*z))
}

// Two hard lips. The profile only starts to vary outside the roadway, and
// the lower slopes fan out into talus before meeting the alluvial floor.
function shelves(stone,survey){
  const ledge=[[-111,90],[-92,61],[-77,26],[-71,21],[-68,11],[-51,10],
    [-47,11],[-44,5],[-40,3],[-22,3],[-16,7],[-14,1],[-8,-1],[-3,0],[0,0]]
  const teeth=x=>.45*sin(x*.063)+.24*sin(x*.121)+.16*cos(x*.33)+.15*sin(x*.59)
  // Subdivide only where the deck changes height. Coarse triangles can
  // cut through the outside lane at the first reversal or on the climb.
  function refine(axis,from,to){
    if(!survey)return axis
    const result=[axis[0]]
    for(let i=1;i<axis.length;i++){
      const a=axis[i-1],b=axis[i]
      const n=b>from&&a<to?Math.ceil((b-a)/15):1
      for(let k=1;k<n;k++)result.push(a+(b-a)*k/n)
      result.push(b)
    }
    return result
  }
  const xs=refine(Array.from({length:107},(_,i)=>{
    const t=(i-53)/53
    return t*238+pow(t,7)*1580
  }),0,300)
  const decks={}
  for(const sign of [-1,1]){
    const lip=sign>0?0:-620
    const edge=x=>lip+sign*smooth((abs(x)-17)/83)*(11+10*teeth(x))
    const axis=[0,7,15,25,42,64,92,126,160,202,264,366,515,665,920,1350,2000]
    if(survey)axis.splice(axis.indexOf(515),1,410,450,490,530,570,610)
    const levels=sign<0?refine(axis,30,425):refine(axis,318,580)
    const heights=[]
    decks[sign]={edge,levels,heights}
    stone.grid(xs.length-1,levels.length-1,(i,j)=>{
      const x=xs[i],z=edge(x)+levels[j]*sign
      const y=rimHeight(x,z,survey)
      heights.push(y)
      return [v(x,y,z),color(0xfad4a8,.93+.056*sin(x*.039+.081*z))]
    })
    stone.grid(xs.length-1,ledge.length-1,(i,j)=>{
      const x=xs[i], [h,w]=ledge[j]
      const rough=teeth(x),f=smooth(-h/6)
      const y=heights[i]+h+f*(2*rough+1.43*sin(x*.041+j))
      const depth=smooth((abs(x)-15)/22)*(w+f*(7*rough+sin(.13*x-.7*j)*1.9))
      const shade=(.75+.17*rough+.085*cos(x*.79)+.12*sin(j*1.6))*(1-.38*smooth(-h/85))
      return [v(x,y,edge(x)-sign*depth),color(0xffeee1,shade)]
    })
  }
  // Match the actual triangulation under foreground rocks and vegetation.
  return (x,z)=>{
    const sign=z>0?1:-1,{edge,levels,heights}=decks[sign]
    const i=xs.findIndex(n=>n>x)
    const a=xs[i-1],b=xs[i],u=(x-a)/(b-a)
    const depth=sign*(z-edge(a)*(1-u)-edge(b)*u)
    if(depth<0)return -20
    const j=levels.findIndex(n=>n>depth)
    const l=levels[j-1],r=levels[j],t=(depth-l)/(r-l)
    const k=xs.length*j+i
    return heights[k-xs.length-1]*(1-max(u,t))+heights[k]*min(u,t)
      +abs(u-t)*heights[u>t?k-xs.length:k-1]
  }
}

// A squared-off, scalloped cross section gives the buttes alternating
// buttresses, shelves and hard capstones. The same profile scales down to
// the pinnacles on the canyon rim and simplifies in the far distance.
function buttes(stone,rand,course,quality){
  const profile=[
    [0,1.36],[.126,1.13],[.245,.88],[.28,.81],[.31,.75],[.395,.74],[.416,.79],
    [.439,.72],[.46,.57],[.56,.56],[.593,.61],[.624,.54],[.64,.51],[.808,.47],
    [.868,.48],[.88,.38],[.95,.39],[.972,.419],[1,.34]
  ]
  const middle=[0,2,4,5,7,8,11,13,15,17,18],far=[0,2,5,8,11,14,18]
  function rock(x,base,z,w,d,h,lod=0){
    if(course&&x>0&&x<655&&z>-1480&&z<885){
      // The return bridge runs just east of the largest arch. Move the
      // river mouth's columns and the tablelands beyond the bridge piers.
      if(base< -100){
        if(x>=210)x+=x>300?150:126
        else x-=19
      }else if(x<250&&w<80){
        // Clusters on the centre island are bounded on all sides by road.
        x=92+((x*1.3)%38)
        z=min(417,max(-1037,z))
        w=min(34,w)
        d=min(36,d)
      }else x=max(x,245+w*1.74)
    }
    if(course&&base>-100){
      // A side view can see under a mesa whose flared foot hangs over
      // the gorge. The rim recedes up to 21 m and the lowest ring can
      // reach 1.7 times the rock depth. Narrow the broadest outcrops
      // near the lip so they stay distinct from the next row inland.
      const side=z< -310?-1:1
      const inland=max(z,-620-z)
      d=min(d,max(80,(inland-21)/1.7))
      z+=side*max(0,21+1.7*d-inland)
    }
    carve(x,base,z,w,d,h,lod,rand)
  }
  function carve(x,base,z,w,d,h,lod,rand){
    const rings=lod===0?profile:(lod===1?middle:far).map(i=>profile[i])
    const n=[19,13,8][lod],start=rand()*TAU
    const lean=(rand()-.5)*(lod===2?.39:.17)
    const tilt=(rand()-.5)*(lod===2?.226:.091)
    const strength=.63+rand()*.4
    const ridge=Array.from({length:n},()=>rand())
    const square=t=>Math.sign(t)*pow(abs(t),.68)
    const shape=Array.from({length:n},(_,i)=>{
      const a=start+TAU*i/n
      return [square(cos(a)),square(sin(a))]
    })
    // Eroded ribs between the original survey points. Only nearby
    // outcrops need the narrow fluting visible through the cockpit.
    const divisions=max(1,quality-lod),cols=n*divisions
    const cap=[]
    stone.grid(cols,rings.length-1,(i,j)=>{
      const u=i%cols/divisions,k=floor(u),m=(k+1)%n,f=u-k
      const [t,scale]=rings[j]
      const a=shape[k][0]*(1-f)+shape[m][0]*f,b=shape[k][1]*(1-f)+shape[m][1]*f
      const crag=ridge[k]*(1-f)+ridge[m]*f
      const crown=lod===2?1+t*(.35*cos(x*.09)+.18):1
      const flute=sin(PI*f)*(.034*sin(16*u+x+2*t)+.029*cos(9*u+5*t))
      const radius=scale*crown*(.76+.33*crag+.047*cos(u*7+t*11)+.033*sin(4*u+38*t)+flute)
      const y=t+(tilt*a+.029*(crag-.47)+.009*sin(21*u)*sin(PI*f))*smooth(t*2)
      const p=v(x+w*(a*radius+lean*t),base+h*y,z+d*b*radius)
      if(j===rings.length-1)cap.push(p)
      const exposure=.63+.37*crag+1.8*flute-.19*(j>0&&rings[j-1][1]<scale?1:0)
      return [p,color(0xfff1e1,strength*exposure*(.6+.45*smooth(3*t)))]
    })
    const center=v(x+w*lean,base+h*(lod===2?.986:1.015),z)
    for(let i=0;i<cols;i++)stone.tri(cap[i],cap[i+1],center,color(0xffeec2,strength))
  }

  // Climbing fins on the approach and beyond the landing frame both views.
  for(const sign of [-1,1]){
    const z0=sign===1?0:-620
    for(const side of [-1,1]){
      for(let i=0;i<6;i++){
        const x=side*(107+rand()*107), z=z0+sign*(28+i*130+rand()*45)
        const w=27+rand()*24
        const height=53+rand()*113
        rock(x,-9,z,w,w*1.14,height,i<3?0:1)
        rock(x+side*w*.5,-9,z+41,w*.45,w*.59,height*(.57+.36*rand()),1)
      }
      for(let j=0;j<5;j++){
        const x=side*(291+rand()*146),z=z0+sign*(j*260)
        rock(x,-22,z,120,160,125+rand()*158,1)
      }
    }
    // Landmarks above the road's vanishing point, well behind its ends.
    rock(72*sign,-21,z0+sign*940,129,125,169,1)
    rock(-29*sign,-21,z0+sign*1020,83,101,194,1)
  }
  for(const side of [-1,1]){
    // Breaks in the fins line up with the two mouths of the river.
    for(let i=0;i<8;i++){
      const z=-29-i*79
      if(abs(z+(side<0?132:491))<96)continue
      const x=side*(218+rand()*51)
      rock(x,-115,z,64+rand()*8,71,138+rand()*101,0)
      rock(x+side*42,-115,z+31,37,56,206+rand()*101,1)
    }
    for(let j=0;j<6;j++){
      const z=-48-j*116
      if(abs(z+(side<0?132:491))<90)continue
      rock(side*(423+rand()*94),-129,z,148,118,236+rand()*111,1)
    }
  }
  // Distant tablelands with tall isolated needles silhouetted against them.
  for(let i=0;i<48;i++){
    const a=i*TAU/48,distance=923+rand()*441
    const x=distance*cos(a),z=-310+1.49*distance*sin(a)
    rock(x,-155,z,213+rand()*134,256+rand()*136,246+rand()*262,2)
  }
  // Broken fins near the arches give their piers broad, asymmetric roots.
  for(const side of [-1,1]){
    const base=side<0?-363:-214
    for(const end of [-1,1]){
      const z=base+end*(side<0?89:79)
      rock(side*163,-114,z,33,51,112+29*end*side,1)
      rock(side*147,-114,z+end*28,20,24,71,1)
      rock(side*162,-113,z-end*12,31,37,84,1)
    }
  }
  if(!course)return

  // A broken sandstone fin forces the ridge road out to the left. The
  // notch between the two shoulders frames the first suspension tower.
  const spur=random(6346)
  for(const [x,z,w,d,h] of [
    [181,-871,19,32,48],[199,-825,16,30,85],[185,-801,23,25,56],
    [194,-786,14,17,39],[312,-764,27,31,67],[297,-736,16,22,37]
  ])carve(x,-22,z,w,d,h,1,spur)

  // A high window on the outside of the climb. Its exposed ribs taper
  // towards the crown and widen into two flared roots below the rim.
  const {x,z,yaw}=course.sample(course.south+98)
  const point=(along,h,out)=>v(x-along*sin(yaw)-out*cos(yaw),h,z-along*cos(yaw)+out*sin(yaw))
  const n=16,shoulder=112
  stone.grid(n,36,(i,j)=>{
    const a=i%n*TAU/n,b=j*PI/36
    const rise=sin(b)**.72,side=cos(b)
    const radius=(22-13*rise+3*side)*(1+.08*sin(5*a)+.074*sin(j*1.3+a))
    const along=(45+radius*cos(a))*side+9*rise
    const y=-22+rise*(73+1.37*radius*cos(a)+6*side+1.1*sin(j*2.7+a))
    const out=shoulder+radius*sin(a)+2*cos(b*5)
    return [point(along,y,out),color(0xffe9d1,.7+.18*cos(a)+.12*rise)]
  })
  for(const sign of [-1,1]){
    const foot=point(sign*45,0,shoulder)
    carve(foot.x,-22,foot.z,22,25,sign<0?36:52,1,spur)
  }
}

function bridges(stone,course){
  // Incomplete erosion through a sandstone fin leaves a natural arch, with a
  // thicker eastern pier and an irregular underside over a tall open window.
  for(const side of [-1,1]){
    const x=149*side-(course&&side>0?19:0),z=side<0?-363:-214
    const width=side<0?89:79,top=side<0?72:98
    const n=29,m=13
    stone.grid(m,n,(i,j)=>{
      const a=(i%m)*TAU/m,t=j/n,b=t*PI
      const off=(1-.61*sin(b))*(1+.131*sin(a*5)+.124*cos(j*1.4+i%m))
      const dx=off*cos(a)*26
      const dy=off*sin(a)*(29+7*side*cos(b*3))
      const rise=pow(max(0,sin(b)),.34+.11*cos(b)*side)
      const erosion=3.2*cos(21*t)+2.26*sin(a*7)+2.94*cos(49*t+.77*sin(a))
      const y=-110+(top+110)*rise+dy*rise+erosion
      const zz=z+width*cos(b)+dy*cos(b)+side*9*sin(b)+.87*erosion
      return [v(x+dx+side*(3+7*sin(4*b)),y,zz),color(0xffdfc5,.68+.21*sin(a)+.12*rise)]
    })
  }
}

function current(noise,clock,projection,wet){
  const mat=new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true,color:wet?0x829fdc:0xffffff})
  mat.onBeforeCompile=s=>{
    s.uniforms.waterNoise={value:noise}
    s.uniforms.time=clock
    s.uniforms.mesas={value:projection}
    s.vertexShader='varying vec3 river;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      river=position;
    `)
    s.fragmentShader=shadowGLSL+'varying vec3 river;uniform sampler2D waterNoise;uniform float time;\n'+s.fragmentShader
      .replace('#include <color_fragment>',`
        vec2 flow=normalize(vColor.gb);
        vec2 drift=river.xz*.031;
        vec4 a=texture2D(waterNoise,drift+.017*time);
        vec4 b=texture2D(waterNoise,drift*vec2(1.1,2.6)-time*.026);
        vec2 ripple=(a.xy+b.yz-1.)*.117+(a.zw-.5)*.04;
        vec3 view=normalize(cameraPosition-river);
        vec3 ray=reflect(-view,normalize(vec3(ripple.x,1.,ripple.y)));
        float h=vColor.r+.12*(a.y-.5)+.08*(b.z-.5);
        float shallow=smoothstep(.5,1.,h);
        vec3 water=mix(vec3(.005,.119,.154),vec3(.029,.407,.323),shallow);
        water*=.58+.45*a.r+.25*b.r;
        vec4 froth=texture2D(waterNoise,river.xz*.026-time*.023*flow+ripple*.07);
        float wakes=smoothstep(.68,.91,.72*froth.r+.28*froth.g);
        vec2 across=vec2(-flow.y,flow.x);
        vec2 belt=vec2(dot(river.xz,across)*.056,dot(river.xz,flow)*.012);
        vec4 rips=texture2D(waterNoise,belt+vec2(.005*a.r,-.061*time));
        float chop=smoothstep(.59,.89,.6*rips.r+.21*rips.g+.19*froth.b);
        water+=vec3(.25,.46,.41)*(wakes+chop)*(.16+shallow);
        float pool=min(distance(river.xz,vec2(38.,-208.)),distance(river.xz,vec2(-49.,-393.)));
        water+=vec3(.53,.95,1.)*(1.-smoothstep(5.,29.,pool+6.*rips.g))*froth.b;
        water+=vec3(.41,.51,.41)*smoothstep(.92,1.07,h)*froth.b;
        float fresnel=.046+.48*pow(1.-max(view.y,0.),3.);
        vec3 reflected=mix(vec3(.21,.116,.074),vec3(.74,.76,.73),smoothstep(.0,.73,ray.y));
        float glint=pow(max(0.,dot(normalize(vec3(-310.,270.,-430.)),ray)),135.);
        float sunFraction=1.-sunOcclusion(river);
        water*=mix(vec3(.39,.48,.67),vec3(1.),sunFraction);
        diffuseColor.rgb=diffuse*(mix(water,reflected,fresnel)+vec3(2.7,1.93,1.12)*glint*sunFraction);
      `)
  }
  return mat
}

// The water and both banks are sampled from the same meander. Project the
// nearest point onto each segment, to keep the channel smooth at low LOD.
function gorge(stone,water){
  const route=new T.CatmullRomCurve3([
    [-1940,-143],[-478,-122],[-221,-145],[-57,-118],[31,-176],
    [28,-223],[-31,-315],[-46,-396],[16,-471],[211,-493],[665,-485],[1810,-509]
  ].map(([x,z])=>v(x,-105,z)))
  const spine=route.getPoints(110)
  for(let i=1;i<spine.length;i++){
    const a=spine[i-1],b=spine[i],dx=b.x-a.x,dz=b.z-a.z
    a.dx=dx;a.dz=dz;a.inv=1/(dx*dx+dz*dz)
  }
  function channel(x,z){
    let minDist=Infinity,u=0,w=0
    for(let i=0;i<spine.length-1;i++){
      const a=spine[i],sx=x-a.x,sz=z-a.z
      const t=clamp((a.dx*sx+a.dz*sz)*a.inv)
      const d=(sx-t*a.dx)**2+(sz-t*a.dz)**2
      if(d<minDist){
        minDist=d
        u=a.dx*sqrt(a.inv)
        w=a.dz*sqrt(a.inv)
      }
    }
    const width=29+4.8*cos(z*.047-.023*x)+2.1*sin(x*.087+z*.13)
    const relative=sqrt(minDist)/width
    const sand=2.5+.32*sin(.029*z-.13*x)+.46*sin(.17*z+.03*x)
    const height=-105+7.6*(relative-1)
    const slope=smooth((relative-1)/3.4)
    const y=max(-111,min(-105+sand,height)+slope*(11+4*cos(.041*x-.031*z)+3*sin(.09*x)))
    return {y,relative,u,w}
  }
  const samples=[]
  for(let j=0;j<=72;j++){
    for(let i=0;i<=120;i++){
      const a=(i-60)/60,x=366*a+pow(a,9)*1520,z=-632+j*9
      samples.push({x,z,...channel(x,z)})
    }
  }
  stone.grid(120,72,(i,j)=>{
    const {x,y,z,relative}=samples[j*121+i]
    const strength=.86-.42*smooth((relative-1.5)/4)
    return [v(x,y,z),color(0xffeac6,strength)]
  })
  // Only emit water triangles for cells near a bank or the channel floor.
  for(let k=0;k<samples.length;k++){
    const {x,z,relative,u,w}=samples[k]
    water.add(v(x,-105,z),new T.Color(relative,u,w))
    if(k>120&&k%121&&min(relative,samples[k-1].relative,samples[k-121].relative,samples[k-122].relative)<1.15)
      water.faces.push(k-122,k-1,k,k-122,k,k-121)
  }
  return channel
}

function details(stone,plants,rand,channel,surface,survey){
  const soil=[
    color(0x555a28),color(0x8b8a3e),color(0xcab260),
    color(0x707b4c),color(0x868c5d),color(0xaeb77a)
  ]
  function agave(x,y,z,r){
    const p=v(x,y-.08,z)
    for(let i=0;i<11;i++){
      const a=i*2.39996+x
      const radius=r*(.24+rand()*.61)
      const h=r*(1.21-radius/r+.21*rand())
      const dx=cos(a)*radius,dz=sin(a)*radius
      const c=soil[floor(rand()*6)]
      plants.tri(p,v(x+dx,y+h,z+dz),v(x+.36*dx-.22*dz,y+.25*h,z+.36*dz+.22*dx),c)
    }
  }
  // Rounded debris and clumps of low foliage along the water.
  function lump(mesh,x,y,z,r,base){
    const apex=v(x+.21*r,y+.68*r,z+.16*r)
    const ring=Array.from({length:5},(_,i)=>{
      const a=i*TAU/5+.4
      return v(x+cos(a)*r*(.61+.39*rand()),y+.24*r*rand(),z+sin(a)*r*.72)
    })
    for(let i=0;i<5;i++){
      const p=ring[i],q=ring[(i+1)%5]
      mesh.tri(p,q,apex,base)
      mesh.tri(p,q,v(x,y-1.3*r,z),base)
    }
  }
  function cactus(x,y,z,h){
    const r=h*.051,green=color(0x596a37),tips=color(0x9d9a46),n=6
    function tube(points){
      plants.grid(n,points.length-1,(i,j)=>{
        const [d,t,scale]=points[j],a=(i%n)*TAU/n
        return [v(x+d+r*scale*cos(a),y+t*h,z+r*scale*sin(a)),j===points.length-1?tips:green]
      })
    }
    tube([[0,-.16,.76],[0,.61,1],[0,.96,.87],[0,1,.08]])
    for(const side of [-1,1]){
      const k=side*r,t=.26+rand()*.36,d=2.76+rand()*.91
      tube([[0,t,.62],[k*d,t+.05,.67],[k*(d+.41),t+.1,.7],
        [k*(d+.45),t+.29,.57],[k*(d+.45),t+.32,.04]])
    }
  }

  for(const sign of [-1,1]){
    const lip=sign>0?0:-620
    for(let i=0;i<195;i++){
      const x=(rand()<.5?-1:1)*(11.8+pow(rand(),1.75)*96)
      const z=lip+sign*(12+rand()*534)
      if(survey&&survey(x,z).distance<16)continue
      const y=surface(x,z)
      const r=.34+rand()*(abs(x)>25?3.28:.69)
      lump(stone,x,y,z,r,color(0xd8bc9e,.62+.42*rand()))
      if(i%2===0)agave(x+r,survey?surface(x+r,z-.63*r):y,z-.63*r,.62+rand()*1.4)
      if(i%14===0&&abs(x)<64)cactus(x-.84*r,survey?surface(x-.84*r,z+r):y,z+r,2.26+rand()*2.93)
    }
    // Rocks and scrub at the very edge of the take-off and landing views.
    for(let i=0;i<50;i++){
      const x=(rand()<.5?-1:1)*(12+rand()*23)
      const z=lip+sign*(5+70*rand())
      const y=surface(x,z)
      agave(x,y,z,.46+rand()*1.26)
      if(i%2)lump(stone,x,y,z,.25+.47*rand(),color(0xe3bc8f))
    }
  }
  if(survey)for(let i=0;i<2650;i++){
    // Scrub and broken sandstone along both causeways and both hairpins.
    const x=rand()*376-80,z=rand()*1880-1240
    if(z> -642&&z<24)continue
    const {distance}=survey(x,z)
    if(distance<14||distance>70)continue
    const y=surface(x,z),r=.4+rand()*min(3.3,.19*(distance-9))
    lump(stone,x,y,z,r,color(0xe1c2a5,.54+.48*rand()))
    if(rand()<.76)agave(x+r,surface(x+r,z-.63*r),z-.63*r,.6+rand()*1.45)
    if(rand()<.123)cactus(x-.72*r,surface(x-.72*r,z+r),z+r,1.9+rand()*3.5)
  }
  for(let i=0;i<(survey?4510:2560);i++){
    const x=rand()*470-235,z=-562+rand()*504
    const {relative,y}=channel(x,z)
    if(relative<.85||relative>1.69)continue
    const r=.66+rand()*2.94
    if(relative>1.06&&rand()<.54){
      lump(plants,x,y-.49,z,r,soil[floor(rand()*4)])
      if(rand()<.43)lump(plants,x+r*.63,y+.27,z-.52,r*1.1,soil[floor(rand()*4)])
    }else lump(stone,x,y-.33,z,r,color(0xc99a7c))
  }
}

// Two tributaries in hanging valleys. The falling sheets start out flat,
// curl over an undercut lip and accelerate into the channel at -105 m.
function cascades(scene,stone,noise,clock,wet,quality){
  const water=new Surface(),spray=new Surface()
  for(const [side,x,z,height,width,reach] of [[1,75,-208,36,23,37],[-1,-90,-393,53,29,41]]){
    const rand=random(z+948)
    // A cap rock overhangs each recessed wall. Split vertical buttresses
    // around the outlet keep the source embedded from every camera angle.
    for(let i=-4;i<=4;i++){
      const at=z+i*width*.38
      const tall=height+(abs(i)<2?-2:4+rand()*51)
      const left=side*(abs(i)<2?1:-10+rand()*15)
      const h=tall+112
      const tooth=Array.from({length:24},rand)
      const cap=[]
      stone.grid(24,24,(j,k)=>{
        const u=k/24,a=j%24*TAU/24
        const swell=.91+.14*tooth[j%24]+.081*cos(k*1.53)+.23*(1-u)
        const tip=k>=23&&abs(i)<2?.35:0
        const point=v(x+left+side*(27+(22*swell+tip*22)*cos(a)),
          -112+u*h+.72*sin(3*a+u*16),at+12*swell*sin(a))
        if(k===24)cap.push(point)
        return [point,color(0xf5d4ac,.52+.16*tooth[j%24]+.15*u+.083*cos(5*k))]
      })
      for(let j=0;j<24;j++)stone.tri(cap[j],cap[j+1],v(x+left+side*27,tall,at),color(0xd7b687))
    }
    // Separate streams strike the river at different distances. Retain
    // a continuous ribbon into the outlet, then peel narrower veils off
    // the lip with independent fall speeds and a little wind drift.
    const sheets=3+quality*2
    for(let strip=0;strip<=sheets;strip++){
      const core=strip===0,cols=core?40+12*quality:3+2*quality,rows=core?24+8*quality:14+4*quality
      const centre=core?0:((strip-.5)/sheets-.5)*.954+.046*(rand()-.5)
      const span=core?1:.055+.142*rand()
      const offset=core?0:(strip%2?1:-1)*(1.2+6.8*rand())
      water.grid(cols,rows,(i,j)=>{
        const u=centre+span*(i/cols-.5),t=core?(j-6)/(rows-6):j/rows
        const a=max(0,t)
        const run=t*reach*(t<0?2.6:1)+1.36*sin(17*u)+a*(1.74*sin(52*u)+.65*sin(115*u)+offset)
        const ledge=x-side*run
        const curl=(core?.07:.47)*width*a*a*sin(strip*19+1.6*a)
        const p=v(ledge,height-(106+height)*a*a+.33*sin(27*u)-1.7*max(0,-t*7),z+u*width*(1+.29*a)+.35*sin(29*u+3*a)+curl)
        return [p,new T.Color(i/cols,strip,t)]
      })
    }
    // Mist plume at the plunge pool. It is separate from the stream so
    // its outer silhouette dissipates as it rises.
    for(let i=0;i<8;i++){
      const a=i*2.4,cx=x-side*reach+9*cos(a),cz=z+9*sin(a)
      spray.grid(1,1,(j,k)=>[v(cx+(j-.5)*68*cos(a),-110+(37+i*3)*k,cz+(j-.5)*68*sin(a)),
        new T.Color(j,k,i*.17)])
    }
  }
  const material=new T.ShaderMaterial({
    uniforms:{noise:{value:noise},clock,night:{value:wet}},vertexColors:true,
    transparent:true,forceSinglePass:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:`
      varying vec3 stream;
      uniform float clock;
      void main(){
        stream=color;
        vec3 p=position;
        #ifndef MIST
          float fall=max(stream.z,0.);
          float phase=18.*stream.y+5.*stream.x-1.7*clock;
          p.xz+=fall*fall*vec2(1.2*sin(phase),1.47*cos(phase-12.*fall));
        #endif
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 stream;
      uniform float clock;
      uniform bool night;
      uniform sampler2D noise;
      void main(){
        #ifdef MIST
          vec2 d=stream.xy-vec2(.5,.15);
          vec4 grit=texture2D(noise,stream.xy*.25+vec2(stream.z+.016*clock,-.057*clock));
          vec4 micro=texture2D(noise,stream.xy*.56+vec2(stream.z-.031*clock,-.088*clock));
          float haze=smoothstep(.06,.74,.54*grit.r+.31*grit.g+.27*micro.r-2.3*d.x*d.x-d.y*d.y);
          vec3 col=mix(vec3(.37,.66,.77),vec3(1.45,1.51,1.37),micro.r);
          float opacity=haze*.54*(1.-smoothstep(.35,.5,abs(d.x)))*(1.-smoothstep(.43,.84,d.y));
        #else
          // Local time is proportional to sqrt(fall distance), so
          // air pockets elongate as the stream accelerates downwards.
          float u=stream.x,a=max(0.,stream.z),veer=stream.y;
          float t=stream.z-clock*(.18+.002*veer);
          float rim=min(1.,veer);
          vec2 q=vec2((u+1.53*veer)*(.44/(1.+min(1.,veer)*2.)),t*.33);
          vec4 wave=texture2D(noise,q);
          vec4 split=texture2D(noise,q*vec2(2.13,.36)+.03*wave.rg);
          vec4 foam=texture2D(noise,vec2(4.*q.x+.051*split.g,.54*t-.071*clock));
          float filament=dot(split.rgb,vec3(.59,.27,.14));
          float lace=dot(foam.rga,vec3(.41,.46,.13));
          float d=min(u,1.-u)+(.38*a+.055)*(wave.g-.57);
          float edge=smoothstep(0.,.13,d)*smoothstep(0.,.071,min(u,1.-u));
          float torn=smoothstep(.29,.82,filament+.27*wave.g+.51*a*(lace-.66));
          // A layer of detached whitewater appears as moving knots
          // of spray instead of continuous rods from crest to pool.
          float knots=smoothstep(.41,.81,.61*wave.r+.32*split.g+.26*foam.r);
          float vapour=mix(1.,knots,rim*smoothstep(.02,.31,a));
          float aeration=smoothstep(.39,.94,.54*filament+.23*wave.r+.35*lace+.13*a+.10*rim);
          vec3 col=mix(vec3(.025,.14,.186),vec3(1.14,1.32,1.45),aeration);
          col*=.51+.57*lace+.25*wave.b;
          col*=mix(vec3(.52,.73,.82),vec3(1.),smoothstep(-.02,.39,a));
          float opacity=edge*mix(.38+.57*torn,.55*torn,rim)*vapour;
          opacity*=1.-smoothstep(.80,1.,a)*.62;
        #endif
        gl_FragColor=vec4(night?col*vec3(.12,.2,.38):col,opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  water.mesh(scene,'Hanging falls',material)
  const mist=material.clone()
  mist.uniforms=material.uniforms
  mist.defines={MIST:1}
  spray.mesh(scene,'Plunge pool spray',mist).renderOrder=1
}

// One rig shared by a kettle of soaring eagles. Distinct primary feathers,
// fanned tail and two-segment wingbeats read in silhouette against the mist.
function eagles(scene){
  const plumage=new Surface(),wing=new Surface()
  const umber=color(0x341f14),bronze=color(0x6e492d),ivory=color(0xffecca)
  plumage.grid(10,9,(i,j)=>{
    const a=TAU*i/10,r=.113*sin(PI*j/9)
    return [v(r*cos(a),r*sin(a),j*.081-.47),j<3?ivory:umber]
  })
  plumage.tri(v(0,0,-.55),v(0,.044,-.38),v(0,-.027,-.38),color(0xffcc36))
  plumage.tri(v(0,0,.06),v(.19,-.04,.48),v(-.19,-.04,.48),ivory)
  wing.grid(10,2,(i,j)=>{
    const u=i/10
    return [v(.98*u,.03+.078*sin(PI*u),-.17+.19*j+.068*cos(6*u)+.04*u),j===2?umber:bronze]
  })
  for(let i=0;i<7;i++){
    const a=i/6,z=-.139+.32*a
    wing.tri(v(.83,.04,z-.04),v(.85,.04,z+.072),v(1.1+.21*sin(PI*a),.035,z+.18*a),umber)
  }
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,flatShading:true})
  const first=new T.Group()
  plumage.mesh(first,'Golden eagle',mat)
  const wings=wing.mesh(first,'Primaries',mat)
  const other=wings.clone()
  other.scale.x=-1
  first.add(other)
  const birds=Array.from({length:6},()=>first.clone())
  scene.add(...birds)
  return t=>birds.forEach((bird,i)=>{
    const a=t*(.227+i*.017)+i*2.4
    const radius=14+i*2
    bird.position.set((i%2===0?-1:1)*(45+radius*cos(a)),18+3.3*i+5*cos(.73*a),-126-i*54+radius*sin(a))
    bird.rotation.set(.04*cos(a),i%2?a+PI:PI-a,.31*cos(a),'YXZ')
    const beat=.16+.068*cos(t*2.04+i)+.48*max(0,sin(t*1.56+i))**4*sin(t*15+i)
    bird.children[1].rotation.z=beat
    bird.children[2].rotation.z=-beat
  })
}

export function createCanyon(scene,{course=false,wet=false,quality=course?2:0}={}){
  const seed=random(572843)
  const stone=new Surface(),water=new Surface(),plants=new Surface()
  const noise=noiseTexture(),clock={value:0}
  const route=course&&flightCourse('canyon')
  const survey=course&&roadSurvey(route)
  const mist=course?ridgeMist(scene,noise,clock,wet,false,route.bridge):null
  const surface=shelves(stone,survey)
  buttes(stone,seed,route,quality)
  bridges(stone,course)
  const channel=gorge(stone,water)
  details(stone,plants,seed,channel,surface,survey)
  if(course)cascades(scene,stone,noise,clock,wet,quality)
  if(course&&!wet&&quality>0)motes(scene,clock,true)
  const soar=course?eagles(scene):null
  const projection=bakeSun(stone)
  const cliffs=sandstone(noise,projection,clock)
  // Expose the baked map to releaseScene. Both shaders sample it through
  // onBeforeCompile, outside Three's built-in texture slots.
  cliffs.mesas=projection
  if(wet)cliffs.color.set(0x738ebb)
  stone.mesh(scene,'Wind-carved sandstone',cliffs)
  plants.mesh(scene,'High desert and riverbank',new T.MeshLambertMaterial({
    side:T.DoubleSide,flatShading:true,vertexColors:true
  }))
  water.mesh(scene,'Green river',current(noise,clock,projection,wet))
  const update=seconds=>{clock.value=seconds;soar?.(seconds)}
  update.mist=mist
  // The roadway is static, so shade its vertex colours once from the same
  // light-space map as the rock formations. Preserve moving car shadows.
  update.shade=(x,y,z)=>{
    if(wet)return 1
    const u=floor(1024+x+y*310/270),d=floor(1334+z+y*430/270)
    return 1-.56*smooth((projection.image.data[u+d*2048]*2-128-y)/8)
  }
  return update
}
