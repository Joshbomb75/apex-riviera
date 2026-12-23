// Keep the road-side convention, including when looking back. Only extend a
// signal in forward driving when the same side is clear in the driver's frame.
function alongside(race,p,q,d,x,side,last){
  const {abs,sin,cos}=Math;
  if(d<=-6||d>7.5||abs(x)>=6||abs(x)<1.015)return false;
  const k=race.track.curvature(p.s+.5*d);
  // Compare station rates, allowing for the shorter path on the inside.
  const catching=p.speed*cos(p.heading)*(1-k*q.x)>q.speed*cos(q.heading)*(1-k*p.x);
  if(last!==side){
    if(d<3||abs(x)>=5||!catching)return false;
    // First light ahead of the ordinary threshold only for cars closing
    // the lateral gap within half a second at their current rates.
    const closing=side*(p.speed*sin(p.heading)-q.speed*sin(q.heading));
    if(closing<=0||abs(x)>=2.03+.5*closing)return false;
  }

  // Match Race.contact's shared tangent and 5.42 × 2.03 m bodies. Let go
  // just before clear if the other driver is opening a lead ahead.
  const ds=d*(1-.5*k*(p.x+q.x)),bend=.5*k*d;
  const a=p.yaw-bend,b=q.yaw+bend;
  if(side*(x*cos(a)-ds*sin(a))<1.015)return false;
  const span=2.71*(1+abs(cos(a-b)))+1.015*abs(sin(a-b))-(d>=3&&!catching ? .5 : 0);
  return abs(ds*cos(a)+x*sin(a))<span&&abs(ds*cos(b)+x*sin(b))<span;
}

// One bit per edge (left 1, right 2). History belongs to this view alone.
export function roadProximity(){
  const sessions=new WeakMap();
  let frame=0;
  function read(race,p,visible,now=performance.now()){
    const driving=visible&&!p.pitting&&p.gear>0;
    let state=sessions.get(race);
    if(!state){
      state={rivals:new WeakMap()};
      sessions.set(race,state);
    }
    // Forget a hidden or stale view, a cut or a changed driver. Lapped
    // cars still count. Never transfer a lit side from one rival to another.
    // Allow rounding at 10 Hz, including 12 accumulated physics steps.
    const continuous=driving&&state.frame===frame&&state.driver===p&&state.cut===race.recoveryTime&&
      now>=state.now&&now-state.now<=100+1e-6&&race.time>=state.time&&race.time-state.time<=.1+1e-9;
    frame++;
    let mask=0;
    for(const car of race.cars){
      if(car===p)continue;
      const d=race.gap(p,car),x=car.x-p.x,side=x<0?-1:1;
      let lit=d<3&&d>-6&&Math.abs(x)<5;
      if(driving&&!car.pitting&&car.gear>0){
        let prior=state.rivals.get(car);
        if(!prior){prior={};state.rivals.set(car,prior)}
        if(!lit&&continuous&&prior.frame===frame-1)lit=alongside(race,p,car,d,x,side,prior.side);
        prior.frame=frame;
        prior.side=lit?side:0;
      }
      if(lit)mask|=side<0?1:2;
    }
    if(driving){
      state.frame=frame;
      state.driver=p;
      state.cut=race.recoveryTime;
      state.now=now;
      state.time=race.time;
    }
    return mask;
  }
  read.reset=()=>{frame++};
  return read;
}
