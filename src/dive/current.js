import {seals} from './seals.js';
// Arctic cod turn below the ice. Three migrating humpbacks pass in the
// deeper water alongside the competition channel. Every animation is a
// function of event time, so seeking a replay also rewinds the current.
import * as T from 'three';
import {V,random} from './base.js';

const {sin,cos,PI}=Math;
function schools(scene,clock,detail){
  const rand=random(4491),points=[],colors=[],triangles=[]
  const dorsal=[.024,.083,.119],silver=[.45,.64,.71],belly=[.77,.89,.94]
  const ring=[[-.49,.008,.019],[-.39,.071,.092],[-.21,.107,.138],
    [.06,.091,.108],[.25,.041,.052],[.35,.025,.029]]
  const push=(p,c)=>{points.push(...p);colors.push(...c)}
  for(const [i,[x,w,h]] of ring.entries()){
    for(let j=0;j<10;j++){
      const a=j*PI/5
      push([x,h*cos(a),w*sin(a)],cos(a)<-.34?belly:cos(a)>.25?dorsal:silver)
      if(!i)continue
      const k=i*10+j,l=i*10+(j+1)%10
      triangles.push(k,l,k-10,l,l-10,k-10)
    }
  }
  function fin(a,b,c,color=dorsal){
    const k=points.length/3
    push(a,color);push(b,color);push(c,color)
    triangles.push(k,k+1,k+2)
  }
  for(const d of [-1,1]){
    fin([.29,.011*d,0],[.52,.15*d,0],[.47,0,0])
    fin([-.28,.01,.11*d],[.034,-.05,d*.16],[-.19,-.041,.1*d],silver)
    fin([-.426,.042,d*.071],[-.376,.065,d*.083],[-.379,-.001,d*.088],[.001,.004,.007])
  }
  fin([-.21,.13,0],[-.124,.233,0],[.054,.104,0])
  fin([.02,-.097,0],[.164,-.14,0],[.23,-.052,0],silver)
  const fish=new T.BufferGeometry()
  fish.setAttribute('position',new T.Float32BufferAttribute(points,3))
  fish.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  fish.setIndex(triangles)
  fish.computeVertexNormals()
  const cars=Array.from({length:5},()=>V(0,1000,0))
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  material.onBeforeCompile=shader=>{
    shader.uniforms.clock=clock
    shader.uniforms.hulls={value:cars}
    shader.vertexShader='uniform float clock;uniform vec3 hulls[5];\n'+shader.vertexShader
      .replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      vec3 home=instanceMatrix[3].xyz;
      // Widen the downstream buffer after a pass. Compute the lean and
      // turn once, then transform both skin and normal with that pose.
      float alarm=0.;
      for(int i=0;i<5;i++){
        vec3 delta=home-hulls[i];
        delta.x*=1.37;
        delta.z*=delta.z<0.?.68:.33;
        alarm=max(alarm,1.-smoothstep(6.,31.,length(delta)));
      }
      float seed=home.z+home.y*.65;
      float shoal=clock*.87+home.z*.21;
      float flex=clock*(9.7+.6*sin(seed))-seed-position.x*5.;
      float pitch=alarm*(.45+.22*sin(seed))+.13*sin(shoal);
      float turn=-alarm*(2.2+.19*cos(seed))+.2*cos(shoal);
      mat2 dip=mat2(cos(pitch),sin(pitch),-sin(pitch),cos(pitch));
      mat2 steer=mat2(cos(turn),-sin(turn),sin(turn),cos(turn));
      objectNormal.xy=dip*objectNormal.xy;
      objectNormal.xz=steer*objectNormal.xz;
    `).replace('#include <begin_vertex>',`
      vec3 transformed=position;
      // Propagate a wave from the trunk to the tail. Do not rotate the
      // displacement from the schooling motion when steering away.
      transformed.z+=smoothstep(-.34,.51,position.x)*(.096+.14*alarm)*sin(flex);
      transformed.xy=dip*transformed.xy;
      transformed.xz=steer*transformed.xz;
      transformed.x+=sin(clock*.46+seed*.01)*1.47;
      transformed.y+=sin(shoal+seed*.18)*.32;
      vec3 escape=vec3(6.2*sign(home.x),-2.9+2.7*sin(seed),3.8*cos(seed))*alarm;
      mat3 basis=mat3(instanceMatrix);
      transformed+=transpose(basis)*escape/dot(basis[0],basis[0]);
    `)
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`
      totalEmissiveRadiance+=vColor*vec3(.15,.21,.28)*pow(1.-abs(dot(normalize(vViewPosition),normal)),2.);
    `)
  }
  const tr=new T.Object3D()
  for(const [x,y,s] of [[13,-11,503],[-12,-21,594],[12,-16,702],[13,-48,850],
    [-14,-53,944],[14,-48,1051],[-12,-15,966],[12,-19,1098],
    [12,-39,1178],[-13,-16,1343],[12,-13,1423]]){
    const count=[24,43,65,87,117][detail]
    const shoal=new T.InstancedMesh(fish,material,count)
    for(let j=0;j<count;j++){
      const z=(rand()-.5)*18,offset=rand()-.5
      tr.position.set(x+offset*8+sin(z*.22),y+offset*5+rand()*3,-s+z)
      tr.rotation.set(.16*rand(),(x>0?-.49:2.29)+.53*rand(),rand()*.3)
      tr.scale.setScalar(.41+rand()*.63)
      tr.updateMatrix()
      shoal.setMatrixAt(j,tr.matrix)
    }
    shoal.computeBoundingSphere()
    shoal.boundingSphere.radius+=10
    shoal.name='Arctic cod';scene.add(shoal)
  }
  return models=>cars.forEach((p,i)=>{
    if(models[i]?.visible)p.copy(models[i].position)
    else p.set(0,1000,0)
  })
}
// The broad rostrum, paired flukes and scalloped pectorals share one
// deforming skin. Wave propagation delays the tail relative to the back.
function humpbacks(scene,clock,grain){
  const p=[],colors=[],indices=[];
  const back=[.029,.047,.068],belly=[.32,.38,.46];
  function span(rows,count,vertex){
    const start=p.length/3;
    for(const [i,row] of rows.entries())for(let j=0;j<count;j++){
      const [x,y,z,col]=vertex(row,j*2*PI/count);
      p.push(x,y,z);colors.push(...col);
      if(!i)continue;
      const a=start+i*count+j,b=start+i*count+(j+1)%count;
      indices.push(a-count,b-count,a,a,b-count,b);
    }
  }
  // Local +X points toward the flukes. The belly has a soft white edge.
  span([[-7.8,.08,.12,.34],[-7.45,.67,.41,.25],[-6.65,1.18,.73,.13],
    [-5.25,1.53,1.05,.07],[-4.28,1.62,1.38,.04],[-2.56,1.7,1.65,0],[-.58,1.57,1.61,.04],
    [.94,1.26,1.42,.04],[2.49,.92,1.11,-.02],[4.01,.58,.85,-.12],
    [5.35,.34,.54,-.17],[6.52,.25,.33,-.2],[7.22,.21,.15,-.17],[7.88,.01,.03,-.17]],
    44,([x,w,h,c],a)=>[x,c+h*cos(a),w*sin(a),cos(a)<-.57?belly:back]);
  // The raised tubercles on the rostrum, eye folds and paired blowholes
  // are real silhouettes travelling with the rest of the deforming skin.
  function bead(x,y,z,w,h,d,color){
    span([-.99,-.71,0,.71,.99],8,(u,a)=>[
      x+w*u,y+h*Math.sqrt(1-u*u)*cos(a),z+d*Math.sqrt(1-u*u)*sin(a),color])
  }
  for(const side of [-1,1]){
    bead(-4.41,.11,1.59*side,.23,.116,.093,[.17,.2,.21])
    bead(-4.46,.115,1.66*side,.109,.082,.052,[.001,.002,.003])
    bead(-3.53,1.48,.13*side,.23,.04,.056,[.009,.017,.022])
    for(let i=0;i<7;i++){
      const x=-7.4+.33*i
      bead(x,.64+.072*i,(.32+.11*i)*side,.086,.113,.103,[.09,.135,.15])
    }
  }
  span([[.07,.94,.14],[.49,.65,.11],[.68,.23,.06],[.81,.018,.013]],9,
    ([h,w,r],a)=>[2.32+h+w*cos(a),1.044+h,r*sin(a),back]);
  for(const side of [-1,1]){
    span([[0,7,.8],[.72,7,1.24],[1.37,7.16,1.1],[2.09,7.51,.77],[2.92,7.96,.44],[3.38,8.28,.04]],
      12,([dist,x,w],a)=>[x+w*cos(a),-.17+.13*dist+.13*w*sin(a),dist*side,sin(a)<-.35?belly:back]);
    span([[1.12,-3.34,.77],[1.96,-2.77,.69],[2.71,-2.17,.6],[3.22,-1.83,.45],[3.61,-1.54,.52],
      [4.14,-1.1,.41],[4.74,-.37,.28],[5.08,.24,.043]],
      10,([d,x,w],a)=>[x+w*cos(a),-.27*d+.22*w*sin(a),side*d,d>3.26||sin(a)<0?belly:back]);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.clock=clock;
    shader.uniforms.grain={value:grain};
    shader.fragmentShader='varying vec3 skin;uniform sampler2D grain;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float pleat=cos(67.*atan(skin.y,abs(skin.z)));
      vec4 salt=texture2D(grain,vec2(skin.x,skin.y+skin.z)*.13);
      float jaw=smoothstep(-.15,.47,skin.y)*(1.-smoothstep(-5.1,-4.36,skin.x));
      float lip=1.-smoothstep(.01,.062,abs(skin.y-.19-.033*(skin.x+5.)));
      diffuseColor.rgb*=.76+.24*salt.g+.27*salt.b-.79*jaw*lip;
      diffuseColor.rgb*=1.+.25*pleat*(1.-smoothstep(-1.1,-.1,skin.y));
      diffuseColor.rgb+=vec3(.18,.34,.41)*smoothstep(.83,.97,salt.g)*salt.b;
    `);
    shader.vertexShader='uniform float clock;varying vec3 skin;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      skin=position;
      vec3 transformed=position;
      float phase=clock*1.59-position.x*.32+modelMatrix[3].y*.39;
      transformed.y+=.24*sin(phase)+smoothstep(.6,8.1,position.x)*1.24*sin(phase);
      float flipper=smoothstep(1.4,4.75,abs(position.z))*(1.-smoothstep(1.,3.,position.x));
      transformed.y+=flipper*.61*sin(phase*.76+.51*sign(position.z));
      transformed.x+=flipper*.42*cos(phase*.76);
      transformed.z+=.14*sin(phase*.6)*smoothstep(-4.,6.,position.x);
    `);
  };
  const family=[];
  for(const [x,y,z,scale,offset] of [[-29,-14,-550,1.31,.3],[-36,-19,-554,.72,.56],[29,-45,-1141,1.29,-1.8]]){
    const whale=new T.Mesh(geo,mat);whale.name='Humpback';
    whale.scale.setScalar(scale);
    family.push({x,y,z,offset,whale});scene.add(whale);
  }
  return t=>{
    // Face the direction of travel around a slow ellipse within the
    // two open bays. The calf follows slightly behind the adult.
    for(const {x,y,z,offset,whale} of family){
      const a=t*.136-offset,side=Math.sign(x)
      const dx=side*5*cos(a),dz=-18*sin(a),dy=3.6*cos(a*2)
      whale.position.set(x+side*5*sin(a),y+1.8*sin(a*2),z+18*cos(a));
      whale.rotation.set(.135*sin(a*2.3),Math.atan2(dz,-dx),-Math.atan2(dy,Math.hypot(dx,dz)),'YZX');
    }
  };
}

export function current(scene,clock,quality,grain){
  const rand=random(52177);
  const seeds=[],count=[1450,2700,4900,7300,10300][quality];
  for(let i=0;i<count;i++)seeds.push(rand(),rand(),rand());
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(seeds,3));
  const material=new T.ShaderMaterial({
    uniforms:{clock},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float clock;
      varying float a,sediment,air;
      void main(){
        // Wrap the field around the viewer on whole-cell boundaries.
        vec3 extent=vec3(50.,38.,107.);
        vec3 w=extent*position;
        // A size-dependent rise separates trapped air from settling grit.
        // Seed a different drift for each particle. Computing speed from
        // wrapped Y made the whole column lurch after a long submersion.
        air=smoothstep(.66,.92,fract(position.x*17.+position.z*31.));
        float rise=mix(-.082,.23+.33*position.y,air);
        float speed=.32+.51*position.z;
        w+=vec3(sin(position.z*103.+clock*.42),rise*clock+.38*sin(clock*.62+position.x*23.),-clock*speed);
        vec3 point=cameraPosition+mod(w-cameraPosition+extent*.5,extent)-extent*.5;
        vec4 p=viewMatrix*vec4(point,1.);
        gl_Position=projectionMatrix*p;
        float d=length(p.xyz);
        a=smoothstep(2.5,6.,d)*(1.-smoothstep(9.,43.,d))*smoothstep(0.,3.,-point.y);
        a*=1.-smoothstep(13.,18.9,abs(point.y-cameraPosition.y));
        a*=1.-smoothstep(20.,24.9,abs(point.x-cameraPosition.x));
        sediment=smoothstep(24.,55.,-point.y)*(1.-air);
        gl_PointSize=clamp((6.+position.y*28.+air*16.)/max(.1,d),1.,9.);
      }`,
    fragmentShader:`
      varying float a,sediment,air;
      void main(){
        vec2 uv=2.*gl_PointCoord-1.;
        float r=length(uv);
        float edge=smoothstep(.29,.73,r);
        float glint=smoothstep(.19,.79,-dot(uv,vec2(.65,.76)));
        float shape=mix(.51,.08+.47*edge+.76*glint,air);
        gl_FragColor=vec4(mix(vec3(.51,.79,1.),vec3(.45,.29,.66),sediment),a*shape*(1.-smoothstep(.6,1.,r)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const bubbles=new T.Points(geometry,material);
  bubbles.name='Drifting sediment and entrained air';bubbles.frustumCulled=false;
  scene.add(bubbles);
  const fish=schools(scene,clock,quality),whales=humpbacks(scene,clock,grain);
  const pod=quality>0?seals(scene,clock,grain):null;
  return (t,models)=>{fish(models);whales(t);pod?.(t)};

}
