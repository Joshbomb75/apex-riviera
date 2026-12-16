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
  reset(aspect,t,rain=1){
    this.aspect=Math.min(5.5,aspect);
    this.count=0;
    this.seed=568929;
    this.pending=0;
    this.last=t;
    for(let i=0;i<Math.ceil(126*rain);i++)this.add(true);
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
  step(dt,t,p,aspect,quality,rain=1,damp=1){
    if(this.last===null || t<this.last || t-this.last>.55 || this.aspect!==min(aspect,5.5)){
      this.reset(aspect,t,rain);
    }else if(t===this.last||dt===0)return;
    this.last=t;
    const wind=clamp(p.speed/73)**2, wake=clamp(p.draft||0)*damp;
    const limit=[0,130,212,capacity][quality];
    const target=limit*(.73*rain+.23*wake);
    dt=min(.10,dt);
    this.pending+=dt*((21+wind*106)*rain+wake*52+max(0,target-this.count)*.52);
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
      if(!b.satellite)b.r=min(.014,b.r+dt*.00047*(rain+wake));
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

// Dirt builds with distance, spray and the wake of the preceding car.
// State is per race, so playing back a lap cannot dirty the live helmet.
export class VisorState{
  constructor(tear=0){
    this.water=new WaterFilm();
    this.peel=0;
    this.grime=0;
    this.tear=tear;
    this.epoch=0;
    this.time=0;
  }
  update(frame,settings){
    const {race,dt,t,camera,quality}=frame;
    const player=race.cars[0];
    const shower=settings.wet||!!race.surface?.weather;
    const rain=shower?(race.surface?.rain??1):0;
    const clock=race.time??t;
    const tear=settings.tear??0;
    const elapsed=clock-this.time;
    const wake=clamp(player.draft||0);
    if(tear!==this.tear){
      this.tear=tear;
      this.peel=1;
      this.grime=0;
      this.epoch=(this.epoch+1)%19;
      this.water.reset(camera.aspect,t,0);
    }else{
      this.peel=max(0,this.peel-dt*3.8);
      if(elapsed<0||elapsed>.6)this.grime=clamp(player.s/6600)*95;
      if(!this.peel&&elapsed>0&&elapsed<=.6){
        const grit=(1+wake*2.7+clamp(player.curb||0)*4)*(1-.32*rain);
        this.grime=min(160,this.grime+player.speed*elapsed*grit*.019);
      }
    }
    this.time=clock;
    if(shower&&frame.cockpit)this.water.step(dt,t,player,camera.aspect,quality,rain,race.surface?.damp??1);
  }
}

function dirtyFilm(plane){
  // One rough flake or tiny stain per quad. Keep the view of the road
  // centre and instruments relatively clear, including on ultrawides.
  const geo=new T.InstancedBufferGeometry();
  geo.index=plane.index;
  geo.setAttribute('position',plane.attributes.position);
  let seed=51431;
  const values=Float32Array.from({length:160*4},()=>(seed=seed*16807%2147483647)/2147483647);
  geo.setAttribute('seed',new T.InstancedBufferAttribute(values,4));
  const uniforms={shape:{value:new T.Vector3()}};
  const flecks=new T.Mesh(geo,new T.ShaderMaterial({
    uniforms,transparent:true,depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:`
      attribute vec4 seed;
      uniform vec3 shape;
      varying vec2 coord;
      varying vec3 props;
      void main(){
        vec2 centre=fract(seed.xy+shape.z*vec2(.237,.496))-.5;
        float outer=smoothstep(.11,.43,length(centre*vec2(1.1,1.)));
        float alpha=(.13+.87*outer)*smoothstep(-.43,-.13,centre.y);
        alpha*=clamp(shape.y-float(gl_InstanceID),0.,1.);
        vec2 p=position.xy*vec2(.32+seed.z*.68,1.);
        float a=seed.w*6.28;
        p=mat2(cos(a),sin(a),-sin(a),cos(a))*p;
        vec2 offset=(.002+pow(seed.z,5.)*.007)*p/vec2(shape.x,1.);
        coord=position.xy;
        props=vec3(alpha,seed.w,seed.z);
        gl_Position=vec4((centre+offset)*2.,0.,1.);
      }`,
    fragmentShader:`
      varying vec2 coord;
      varying vec3 props;
      void main(){
        vec2 p=coord;
        p.x+=.18*sin(5.*p.y+props.y*6.);
        p.y+=.13*sin(p.x*7.+props.z*4.);
        float r=length(p);
        float opacity=1.-smoothstep(.28,1.,r);
        vec3 shade=mix(vec3(.022,.019,.014),vec3(.29,.21,.17),props.y*props.y);
        float edge=smoothstep(.42,.78,r)*max(0.,p.y);
        gl_FragColor=vec4(shade+edge*.25,opacity*props.x*(.34+.36*props.z));
        #include <colorspace_fragment>
      }`
  }));
  const fold=new T.Mesh(plane,new T.ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:false,toneMapped:false,
    uniforms:{remaining:{value:0},src:{value:null}},
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      varying vec2 v;
      uniform float remaining;
      uniform sampler2D src;
      void main(){
        float seam=v.x+.29*(v.y-.5)-1.58*remaining+.29+.022*sin(v.y*6.);
        float ridge=1.-smoothstep(.0,.009,abs(seam));
        float band=1.-smoothstep(.0,.086,abs(seam));
        vec3 c=texture2D(src,v+vec2(band*.022,-.014*band)).rgb;
        c=c/(1.+c)+vec3(.046,.073,.09)+ridge*.48;
        gl_FragColor=vec4(c,band*.50);
        #include <colorspace_fragment>
      }`
  }));
  flecks.frustumCulled=fold.frustumCulled=false;
  function render(renderer,view,visor,aspect,texture,dirt){
    if(visor.grime>0&&dirt){
      uniforms.shape.value.set(aspect,visor.grime,visor.epoch);
      geo.instanceCount=Math.ceil(visor.grime);
      renderer.render(flecks,view);
    }
    if(visor.peel>0){
      fold.material.uniforms.remaining.value=visor.peel;
      fold.material.uniforms.src.value=texture;
      renderer.render(fold,view);
    }
  }
  function dispose(){
    geo.dispose();
    flecks.material.dispose();
    fold.material.dispose();
  }
  return {render,dispose};
}

// One instanced pass on wet cockpits only. Water samples the HDR frame and
// its light pyramid directly. No screen copies or per-pixel droplet search.
export function createVisor(renderer,source,glow){
  const states=new WeakMap();
  const plane=new T.PlaneGeometry(2,2);
  const dirt=dirtyFilm(plane);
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
  function render(view,frame,settings,texture){
    const {camera,race}=frame;
    let visor=states.get(race);
    if(!visor){
      visor=new VisorState(settings.tear);
      states.set(race,visor);
    }
    visor.update(frame,settings);
    if(!frame.cockpit||frame.menu||frame.behind)return;
    const state=visor.water;
    material.uniforms.sceneColor.value=texture;
    const a=material.uniforms.aspect.value=camera.aspect;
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
    if((settings.wet||race.surface?.weather)&&state.count)renderer.render(mesh,view);
    dirt.render(renderer,view,visor,a,texture,settings.dirt!==false);
    renderer.autoClear=autoClear;
  }
  function dispose(){
    dirt.dispose();
    geo.dispose();
    material.dispose();
    plane.dispose();
  }
  // The dive renderer can stage the exit beads without creating a
  // race state, seeding drops or advancing the live visor.
  return {render,dispose,prepareBeads:view=>renderer.render(mesh,view)};
}
