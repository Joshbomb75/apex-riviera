import * as T from 'three';

// Positions and velocities use visor height as their unit. A moving drop can
// collect pinned water and leave a smaller bead behind. Keep this simulation
// separate from the driver so a replay seek can't alter the live race.
const capacity=284;
const clamp=x=>Math.min(1,Math.max(0,x));
const {abs,sqrt,min,max}=Math;
export class WaterFilm{
  constructor(){
    this.beads=Array.from({length:capacity},()=>({r:0}));
    this.seed=568929;
    this.count=0;
    this.pending=0;
    // A cell is at least one maximum drop diameter wide, including at
    // ultra-wide aspect ratios. Merges need only the nine nearest buckets.
    this.grid=new Int16Array(180*36);
    this.last=null;
  }
  rand(){
    return (this.seed=this.seed*16807%2147483647)/2147483647;
  }
  reset(aspect,t){
    this.aspect=Math.min(5.5,aspect);
    this.count=0;
    this.seed=568929;
    this.pending=0;
    this.last=t;
    for(let i=0;i<126;i++)this.add(true);
  }
  add(initial,trail){
    const b=this.beads[this.count++];
    b.r=.00185+.0078*this.rand()**2.55;
    b.x=(this.rand()-.5)*this.aspect;
    b.y=this.rand()-.5;
    b.age=initial?this.rand()*1.8:0;
    b.life=2.6+this.rand()*3.1;
    b.vx=b.vy=b.path=0;
    b.seed=this.rand();
    b.satellite=!!trail;
    if(trail){
      const behind=max(.043,1.75*trail.r/max(.001,Math.hypot(trail.vx,trail.vy)));
      b.x=trail.x-trail.vx*behind;
      b.y=trail.y-trail.vy*behind;
      b.r=min(.0031,trail.r*(.13+.17*this.rand()));
      b.life=.35+this.rand()*.58;
      b.age=.07;
      // Water volume scales approximately with the cube of the radius.
      trail.r=Math.cbrt(trail.r**3-b.r**3);
    }
  }
  step(dt,t,p,aspect,quality){
    if(this.last===null || t<this.last || t-this.last>.55 || this.aspect!==min(aspect,5.5)){
      this.reset(aspect,t);
    }else if(t===this.last||dt===0)return;
    this.last=t;
    const wind=clamp(p.speed/73)**2, wake=clamp(p.draft||0);
    const limit=[0,130,212,capacity][quality];
    const target=limit*(.73+.23*wake);
    dt=min(.10,dt);
    this.pending+=dt*(21+wind*106+wake*52+max(0,target-this.count)*.52);
    const added=Math.floor(this.pending);
    this.pending-=added;
    for(let j=0;j<added&&this.count<limit*.9;j++)this.add(false);

    const beads=this.beads,grid=this.grid;
    grid.fill(-1);
    const grip=1-Math.exp(-dt*14);
    const lat=clamp((p.latG||0)*.18+.5)-.5;
    for(let i=0;i<this.count;i++){
      const b=beads[i];
      b.age+=dt;
      // Small drops stick through surface tension. Larger drops run down
      // under gravity until the flow across the helmet starts to lift them.
      if(!b.satellite)b.r=min(.014,b.r+dt*.00047*(1+wake));
      const release=b.satellite?0:clamp((b.r-.0049+wind*.003)*235);
      const dx=b.x*(.043+wind*1.24)+.018-lat*.155;
      const dy=-.115+wind*(.77+b.y*.46);
      const wobble=.012*Math.sin(t*12+b.seed*21);
      b.vx+=(release*(dx+wobble)-b.vx)*grip;
      b.vy+=(release*dy-b.vy)*grip;
      b.x+=dt*b.vx;
      b.y+=dt*b.vy;
      if(abs(b.x)>.53*this.aspect||abs(b.y)>.524||b.age>=b.life){
        b.r=0;
        continue;
      }
      if(release>0&&this.count<limit&&b.r>.005){
        b.path+=dt*sqrt(b.vx*b.vx+b.vy*b.vy);
        if(b.path>.022+b.seed*.031){
          b.path=0;
          this.add(false,b);
        }
      }

      const cell=Math.floor(b.x*30+90)+180*Math.floor(b.y*30+18);
      for(let j=cell-180;j<=cell+180;j+=180){
        for(let k=j-1;k<=j+1;k++){
          const index=grid[k];
          if(index<0)continue;
          const a=beads[index];
          const x=a.x-b.x,y=a.y-b.y;
          if(x*x+y*y>(a.r+b.r)**2)continue;
          const volume=a.r**3+b.r**3;
          const f=a.r**3/volume;
          b.x+=x*f;b.y+=y*f;
          b.vx+=(a.vx-b.vx)*f;b.vy+=(a.vy-b.vy)*f;
          b.age=max(.1,min(a.age,b.age));
          b.life=max(b.life,a.life);
          b.satellite=b.satellite&&a.satellite;
          b.r=min(.014,Math.cbrt(volume));
          a.r=0;
          grid[k]=-1;
        }
      }
      grid[cell]=i;
    }
    // Compact the fixed pool after merging so grid indices remain valid.
    for(let i=this.count-1;i>=0;i--)if(!beads[i].r){
      const spare=beads[i];
      beads[i]=beads[--this.count];
      beads[this.count]=spare;
    }
  }
}

// One instanced pass on wet cockpits only. Water samples the HDR frame and
// its light pyramid directly. No screen copies or per-pixel droplet search.
export function createVisor(renderer,source,glow){
  const state=new WaterFilm();
  const plane=new T.PlaneGeometry(2,2);
  const geo=new T.InstancedBufferGeometry();
  geo.index=plane.index;
  geo.setAttribute('position',plane.attributes.position);
  const add=name=>{
    const attr=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4);
    geo.setAttribute(name,attr.setUsage(T.DynamicDrawUsage));
    return attr;
  };
  const centre=add('centre'),flow=add('flow');
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:false,
    uniforms:{sceneColor:{value:source},glare:{value:glow},aspect:{value:1}},
    vertexShader:`
      attribute vec4 centre,flow;
      uniform float aspect;
      varying vec2 uvScreen,coord,axis;
      varying vec3 props;
      void main(){
        axis=flow.xy;
        vec2 pos=position.xy;
        pos.y*=flow.z;
        vec2 offset=mat2(axis.y,-axis.x,axis.x,axis.y)*pos;
        vec2 uv=(centre.xy+offset*centre.z)*vec2(1./aspect,1.);
        uvScreen=uv+.5;
        coord=position.xy;
        // Preserve the racing line ahead and the instruments in the wheel.
        float edge=smoothstep(.145,.49,length(uv*vec2(1.27,1.24)));
        float clear=smoothstep(.10,.28,abs(uv.x))+.34;
        float fade=(.14+.86*edge)*min(1.,clear+smoothstep(-.29,-.13,uv.y));
        props=vec3(centre.z,centre.w*fade,flow.w);
        gl_Position=vec4(uv*2.,0.,1.);
      }`,
    fragmentShader:`
      uniform sampler2D sceneColor,glare;
      uniform float aspect;
      varying vec2 uvScreen,coord,axis;
      varying vec3 props;
      void main(){
        vec2 p=coord;
        p.x*=1.-p.y*(.13+.15*props.z);
        p.x+=.05*(1.-p.y*p.y)*(props.z-.5);
        float r2=dot(p,p);
        vec2 n=mat2(axis.y,-axis.x,axis.x,axis.y)*p;
        float rim=smoothstep(.20,.82,r2);
        vec2 ray=n*vec2(1./aspect,1.);
        vec2 uv=uvScreen-ray*(.006+props.x*3.35)*(.56+.48*rim);
        vec2 d=vec2(.0008/aspect,.0008);
        vec3 refracted=texture2D(sceneColor,uv).rgb*.56;
        refracted+=.11*(texture2D(sceneColor,uv+d).rgb+texture2D(sceneColor,uv-d).rgb+
          texture2D(sceneColor,uv+vec2(-d.x,d.y)).rgb+texture2D(sceneColor,uv+vec2(d.x,-d.y)).rgb);
        // Tiny inverted images of the bright lamps in the visor, plus the
        // bright lower crescent where light focuses through the bead.
        vec3 glint=texture2D(glare,uvScreen+ray*.14).rgb;
        float focus=smoothstep(.31,.89,-n.y);
        float sparkle=1.-smoothstep(.02,.33,length(n-vec2(-.245,.42)));
        vec3 c=refracted*(.86-.67*rim)+glint*.37;
        c+=vec3(.74,.86,1.)*(.028+.29*focus+.93*sparkle);
        float opacity=props.y*(.53+.30*rim)*(1.-smoothstep(.52,1.,r2));
        gl_FragColor=vec4(c,opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geo,material);
  mesh.frustumCulled=false;
  return (view,frame)=>{
    const {camera,race,quality,t,dt}=frame;
    const a=material.uniforms.aspect.value=camera.aspect;
    state.step(dt,t,race.cars[0],a,quality);
    geo.instanceCount=state.count;
    for(let i=0;i<state.count;i++){
      const b=state.beads[i];
      const v=sqrt(b.vx*b.vx+b.vy*b.vy);
      const alpha=clamp(b.age*10)*clamp((b.life-b.age)*5);
      centre.setXYZW(i,b.x,b.y,b.r*clamp(.45+b.age*7),alpha);
      flow.setXYZW(i,v>.001?b.vx/v:0,v>.001?b.vy/v:-1,1.08+min(1.55,2.9*v),b.seed);
    }
    centre.needsUpdate=flow.needsUpdate=true;
    const autoClear=renderer.autoClear;
    renderer.autoClear=false;
    renderer.render(mesh,view);
    renderer.autoClear=autoClear;
  };
}
