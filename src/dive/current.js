// Arctic cod turn below the ice. Two migrating humpbacks pass in the
// deeper water alongside the competition channel. Every animation is a
// function of event time, so seeking a replay also rewinds the current.
import * as T from 'three';
import {V,random} from './base.js';

const {sin,cos,PI}=Math;
function schools(scene,clock){
  const rand=random(4491);
  const p=[],colors=[];
  const top=[.042,.094,.14],silver=[.31,.42,.53],belly=[.63,.84,.91];
  const nose=[-.39,0,0],back=[.23,0,0],dorsal=[-.1,.101,0],keel=[-.12,-.092,0];
  for(const side of [-1,1]){
    const flank=[-.079,0,side*.081];
    for(const [a,b,c,color] of [[nose,dorsal,flank,top],[flank,dorsal,back,silver],
      [nose,keel,flank,belly],[flank,keel,back,silver],[back,[.43,.111*side,0],[.39,0,0],top]]){
      p.push(...a,...b,...c);colors.push(...color,...color,...color);
    }
  }
  const fish=new T.BufferGeometry();
  fish.setAttribute('position',new T.Float32BufferAttribute(p,3));
  fish.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  fish.computeVertexNormals();
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  material.onBeforeCompile=shader=>{
    shader.uniforms.clock=clock;
    shader.vertexShader='uniform float clock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      vec3 transformed=position;
      float seed=instanceMatrix[3].z;
      transformed.z+=smoothstep(.01,.41,position.x)*.13*sin(clock*11.17-seed);
      transformed.x+=sin(clock*.46+seed*.01)*1.97;
      transformed.y+=sin(clock*1.24+seed)*.36;
    `);
  };
  const shoal=new T.InstancedMesh(fish,material,416),tr=new T.Object3D();
  let i=0;
  for(const [x,y,s] of [[18,-13,548],[-16,-24,728],[20,-49,880],
    [-18,-53,1003],[15,-15,1098],[16,-41,1178],[-19,-13,1343],[18,-20,1423]]){
    for(let j=0;j<52;j++){
      const offset=rand()-.5;
      tr.position.set(x+offset*6,y+offset*5+rand()*4,s*-1+rand()*18);
      tr.rotation.set(.16*rand(),(x>0?-.6:2.29)+.53*rand(),rand()*.3);
      tr.scale.setScalar(.57+rand()*.81);tr.updateMatrix();
      shoal.setMatrixAt(i++,tr.matrix);
    }
  }
  shoal.name='Arctic cod';scene.add(shoal);
}

// The broad rostrum, paired flukes and scalloped pectorals share one
// deforming skin. Wave propagation delays the tail relative to the back.
function humpbacks(scene,clock){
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
    26,([x,w,h,c],a)=>[x,c+h*cos(a),w*sin(a),cos(a)<-.57?belly:back]);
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
    shader.vertexShader='uniform float clock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      vec3 transformed=position;
      float phase=clock*1.59-position.x*.32;
      transformed.y+=.24*sin(phase)+smoothstep(.6,8.1,position.x)*1.24*sin(phase);
      transformed.y+=smoothstep(1.4,4.75,abs(position.z))*.61*sin(phase*.76);
    `);
  };
  const family=[];
  for(const [x,y,z,scale,yaw] of [[-27,-15,-557,1.22,.39],[-33,-22,-560,.8,.41],[27,-47,-1120,1.19,-2.48]]){
    const whale=new T.Mesh(geo,mat);whale.name='Humpback';
    whale.scale.setScalar(scale);whale.rotation.y=yaw;
    family.push({x,y,z,whale});scene.add(whale);
  }
  return t=>{
    for(const {x,y,z,whale} of family){
      whale.position.set(x*(1.12+.09*sin(t*.32)),y+.95*sin(t*.56),z+5*cos(t*.29));
      whale.rotation.z=.19*sin(t*.49);
    }
  };
}

export function current(scene,clock,quality){
  const rand=random(52177);
  const seeds=[],count=[650,1200,2500,3900][quality];
  for(let i=0;i<count;i++)seeds.push(rand(),rand(),rand());
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(seeds,3));
  const material=new T.ShaderMaterial({
    uniforms:{clock},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float clock;
      varying float a;
      void main(){
        // Wrap the field around the viewer on whole-cell boundaries.
        vec3 extent=vec3(50.,38.,107.);
        vec3 w=extent*position;
        // Use the particle's own depth to choose its current so diving
        // cannot drag the entire bubble field along with the camera.
        float y=cameraPosition.y+mod(w.y-cameraPosition.y+19.,38.)-19.;
        float speed=.4+smoothstep(21.,44.,-y)*2.4;
        w+=vec3(sin(position.z*103.+clock*.42),.81*sin(clock*.62+position.x*23.),-clock*speed);
        vec3 point=cameraPosition+mod(w-cameraPosition+extent*.5,extent)-extent*.5;
        vec4 p=viewMatrix*vec4(point,1.);
        gl_Position=projectionMatrix*p;
        float d=length(p.xyz);
        a=smoothstep(2.5,6.,d)*(1.-smoothstep(9.,43.,d))*smoothstep(0.,3.,-point.y);
        gl_PointSize=clamp((2.+position.y*21.)/max(.1,d),.94,6.);
      }`,
    fragmentShader:`
      varying float a;
      void main(){
        float r=length(gl_PointCoord-.5)*2.;
        gl_FragColor=vec4(vec3(.42,.76,1.),a*.37*(1.-smoothstep(.55,1.,r)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const bubbles=new T.Points(geometry,material);bubbles.frustumCulled=false;
  scene.add(bubbles);schools(scene,clock);
  return humpbacks(scene,clock);
}
