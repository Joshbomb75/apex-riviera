import * as T from 'three';

// Thousands of foil strips released just above the barriers. Evaluate the
// trajectories from race film time instead of simulating during normal play.
export function createCelebration(scene){
  const primitive=new T.PlaneGeometry(1,1);
  const geometry=new T.InstancedBufferGeometry();
  geometry.index=primitive.index;
  geometry.setAttribute('position',primitive.attributes.position);
  const count=1600,initial=[],velocity=[],color=[];
  let seed=841;
  const random=()=>((seed=seed*16807%2147483647)/2147483647);
  const palette=[0xff650f,0xffb23c,0xffffff,0x4ef6e3,0xffffff];
  for(let i=0;i<count;i++){
    const side=i%2?1:-1;
    initial.push(side*(8.3+random()*.4),5.3+random(),-85+(random()-.5)*22,random()*.8);
    velocity.push(-side*(1.1+random()*7),random()*6,random()*6-3,random()*6.283);
    color.push(...new T.Color(palette[i%palette.length]).toArray());
  }
  const set=(name,data,n)=>geometry.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(data),n));
  set('origin',initial,4);set('speed',velocity,4);set('tint',color,3);
  const t={value:0};
  const material=new T.ShaderMaterial({
    uniforms:{t},side:T.DoubleSide,
    vertexShader:`
    attribute vec4 origin,speed;
    attribute vec3 tint;
    uniform float t;
    varying vec3 c;
    void main(){
      float age=t-origin.w;
      float angle=age*8.+speed.w;
      vec3 p=origin.xyz+speed.xyz*age;
      p.y-=3.4*age*age;
      p.x+=.26*sin(angle);
      p.z+=.24*cos(angle*1.1);
      vec2 fragment=position.xy*vec2(.13,.047*cos(2.5*angle));
      vec4 eye=viewMatrix*vec4(p,1.);
      // A strip crossing the low trackside lens can otherwise cover the
      // cockpit. Ease it away before it grows beyond the distant shower.
      fragment*=smoothstep(4.,9.,-eye.z);
      eye.xy+=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*fragment;
      gl_Position=projectionMatrix*eye;
      if(p.y<4.02||age<0.)gl_Position=vec4(0.,0.,2.,1.);
      c=tint*(.65+pow(abs(sin(angle*2.5)),10.)*4.);
    }`,
    fragmentShader:`
    varying vec3 c;
    void main(){
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  });
  const stream=new T.Mesh(geometry,material);
  stream.frustumCulled=false;
  stream.visible=false;
  scene.add(stream);
  return film=>{
    stream.visible=film?.kind==='finish'&&film.time>3.3;
    if(stream.visible)t.value=(film.time-3.3)*.86;
  };
}
