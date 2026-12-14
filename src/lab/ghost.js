import * as T from 'three';
import {bodyPlan,getChassis} from '../constructor.js';

// One translucent draw. Reuse the garage's loft stations and wheel centres
// without an extra car simulation, shadow pass, dynamic textures or labels.
function silhouette(plan){
  const position=[],normal=[],trim=[],pivot=[],indices=[];
  function attach(g,tone=1,pin=0){
    const offset=trim.length;
    const {position:p,normal:n}=g.attributes;
    for(let i=0;i<p.count;i++){
      position.push(p.getX(i),p.getY(i),p.getZ(i));
      normal.push(n.getX(i),n.getY(i),n.getZ(i));
      trim.push(tone);
      pivot.push(pin);
    }
    for(const i of g.index.array)indices.push(offset+i);
  }
  function box(x,y,z,w,h,d,tone=1,angle=0){
    attach(new T.BoxGeometry(w,h,d).rotateX(angle).translate(x,y,z),tone);
  }
  function loft(rows,side=0){
    const points=[],faces=[],n=16;
    rows.forEach(([z,w,lo,hi,cx=0],i)=>{
      for(let j=0;j<n;j++){
        const a=j*2*Math.PI/n;
        points.push(cx*side+w*Math.cos(a),(lo+hi+(hi-lo)*Math.sin(a))/2,z);
        if(i){
          const a=i*n+j,b=i*n+(j+1)%n;
          faces.push(a-n,b-n,a,a,b-n,b);
        }
      }
    });
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(points,3));
    g.setIndex(faces);
    g.computeVertexNormals();
    attach(g);
  }
  loft(plan.nose);loft(plan.cowling);
  box(0,.085,.49,1.77,.077,1.99,.38);
  box(0,.41,.25,.68,.65,1.52,.77);
  box(0,.43,1.52,.4,.34,1.28,.55);
  attach(new T.SphereGeometry(.17,12,8).translate(0,1.02,.31),1.35);
  attach(new T.TorusGeometry(.36,.03,6,24).rotateX(1.24).scale(1,1,1.54).translate(0,1.17,.03));
  box(0,1.05,-.46,.045,.55,.055);
  box(0,.89,2.44,1.22,.06,.38,1,-.28);
  box(0,plan.root+plan.flapHeight*.5,2.63,1.22,plan.flapHeight,.055,1.3);
  box(0,1.065,2.67,1.17,.022,.04,2);
  box(0,.31,2.23,.11,.17,.13,2.8);
  for(let i=0;i<plan.wingCount;i++)box(0,.09+i*.042,-2.58+i*.104,1.94,.035,.133,.85,-.25);
  for(const sign of [-1,1]){
    loft(plan.pod||[[-.3,.01,.51,.54,.55],[-.24,.26,.27,.68,.56],
      [.13,.27,.22,.67,.57],[.88,.21,.17,.47,.46],[1.55,.01,.18,.21,.28]],sign);
    box(.6*sign,.78,2.48,.048,.68,.45,.74);
    box(.18*sign,.6,2.39,.051,.56,.1);
    box(.95*sign,.18,-2.4,.03,.28,.54);
    box(.61*sign,.78,-.5,.24,.093,.12);
    for(const front of [true,false]){
      const x=(front?.839:.801)*sign,z=front?-1.63:1.855,w=front?.31:.399;
      const axle=front?x:0;
      attach(new T.CylinderGeometry(.36,.36,w,28).rotateZ(Math.PI/2).translate(x,.36,z),.45,axle);
      attach(new T.TorusGeometry(.242,.018,6,22).rotateY(Math.PI/2).translate(x+w*sign/2,.36,z),1.72,axle);
      for(const d of [-1,1])box(x*.58,.33,z+.14*d,.84,.05,.052,.6,.1);
    }
  }
  const geo=new T.BufferGeometry();
  for(const [name,data,n] of [['position',position,3],['normal',normal,3],['tone',trim,1],['pin',pivot,1]])
    geo.setAttribute(name,new T.Float32BufferAttribute(data,n));
  geo.setIndex(indices);
  return geo;
}

function ghostMaterial(){
  return new T.ShaderMaterial({
    uniforms:{opacity:{value:0},steer:{value:0}},transparent:true,depthWrite:false,
    vertexShader:`
      attribute float tone,pin;
      uniform float steer;
      varying float edge,light;
      void main(){
        vec3 p=position,n=normal;
        if(pin!=0.){
          vec2 axis=vec2(pin,-1.63);
          float c=cos(steer),s=sin(steer);
          mat2 rot=mat2(c,s,-s,c);
          p.xz=axis+rot*(p.xz-axis);
          n.xz=rot*n.xz;
        }
        vec4 eye=modelViewMatrix*vec4(p,1.);
        edge=pow(1.-clamp(dot(normalize(normalMatrix*n),normalize(-eye.xyz)),0.,1.),2.);
        light=tone*(.81+.19*n.y);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      uniform float opacity;
      varying float edge,light;
      void main(){
        vec3 c=mix(vec3(.017,.35,.49),vec3(.19,1.44,1.65),edge)*light;
        gl_FragColor=vec4(c,opacity*min(.72,.29*light+.38*edge));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
}

export function createGhost(scene,track){
  const basis=new T.Matrix4();
  let mesh,model;
  return {
    update(p){
      if(!p){if(mesh)mesh.visible=false;return}
      const code=getChassis(p.chassis).code;
      if(!mesh||model!==code){
        const geo=silhouette(bodyPlan[code]);
        if(!mesh){
          mesh=new T.Mesh(geo,ghostMaterial());
          mesh.name='Time trial reference';
          scene.add(mesh);
        }else{
          mesh.geometry.dispose();
          mesh.geometry=geo;
        }
        model=code;
      }
      mesh.visible=true;
      const f=track.sample(p.s);
      mesh.position.copy(f.pos).addScaledVector(f.right,p.x).addScaledVector(f.up,.012);
      basis.makeBasis(f.right,f.up,f.forward.negate());
      mesh.setRotationFromMatrix(basis);
      mesh.rotateY(-p.yaw);mesh.rotateX(p.pitch);mesh.rotateZ(p.roll);
      mesh.material.uniforms.opacity.value=p.alpha;
      mesh.material.uniforms.steer.value=p.steer;
    }
  };
}
