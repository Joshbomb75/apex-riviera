import {schools} from './shoals.js';
import {section} from './channel.js';
import {reference,sample,gates} from './course.js';
import {seals} from './seals.js';
// Atlantic cod turn below the ice. Three migrating humpbacks pass in the
// deeper water alongside the competition channel. Every animation is a
// function of event time, so seeking a replay also rewinds the current.
import * as T from 'three';
import {random} from './base.js';

const {sin,cos,PI}=Math;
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
      float glancing=pow(1.-min(1.,abs(dot(normalize(vViewPosition),normalize(vNormal)))),3.);
      totalEmissiveRadiance+=vec3(.17,.59,.84)*glancing+vec3(.012,.023,.041);
      float silver=smoothstep(.16,1.54,skin.y+.52*salt.r);
      totalEmissiveRadiance+=vec3(.023,.085,.124)*silver;;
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
  // Use a fixed tangent frame for each bay. The bodies turn with
  // their velocity rather than bending with the adjacent racing line.
  for(const [s,x,y,scale,offset] of [
    [565,-30,-12.5,1.21,-1.44],[572,-41,-17,.72,-1.01],
    [gates[1].s+139,-35,-44,1.17,.42]
  ]){
    const whale=new T.Mesh(geo,mat);whale.name='Humpback';
    whale.scale.setScalar(scale);
    const center=reference(s,2).x+x;
    family.push({at:section(s),yaw:sample(s).yaw,center,y,offset,whale});scene.add(whale);
  }
  return t=>{
    // Face the direction of travel around a slow ellipse within the
    // two open bays. The calf follows slightly behind the adult.
    for(const {at,yaw,center,y,offset,whale} of family){
      const a=t*.136-offset
      const dx=-5*cos(a),dz=-18*sin(a),dy=3.6*cos(a*2)
      whale.position.copy(at(center-5*sin(a),y+1.8*sin(a*2),18*cos(a)));
      whale.rotation.set(.135*sin(a*2.3),yaw+Math.atan2(dz,-dx),-Math.atan2(dy,Math.hypot(dx,dz)),'YZX');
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
  return (t,models,eye)=>{fish(models,eye);whales(t);pod?.(t)};
}
