// The road clock starts beyond the grid. All display distances are
// measured from that timing line, including the approach to a corner.
export function sectorMap(route,part,line=0,channel=0){
  const {length}=route;
  function point(d){
    const p=route.sample((d+line+length)%length);
    if(!channel)return p.pos??p;
    // The dive uses common horizontal timing planes. Offset their
    // centres along the local right axis to follow the chosen guide.
    const {x}=route.reference(d,channel);
    return {x:p.x+x*Math.cos(p.yaw),z:p.z-x*Math.sin(p.yaw)};
  }
  const sample=(a,b,fn)=>{
    const count=Math.ceil((b-a)/4);
    return Array.from({length:count+1},(_,i)=>fn(a+(b-a)*i/count));
  };
  const loop=sample(0,length,point);
  const bounds=k=>{
    const values=loop.map(p=>p[k]);
    const low=Math.min(...values),high=Math.max(...values);
    return {mid:(high+low)/2,span:high-low};
  };
  const x=bounds('x'),z=bounds('z'),rotate=z.span>x.span;
  const scale=Math.min(192/(rotate?z:x).span,70/(rotate?x:z).span);
  function project(d){
    const p=point(d),a=(p.x-x.mid)*scale,b=(p.z-z.mid)*scale;
    return rotate?[110-b,49+a]:[110+a,49+b];
  }
  const path=(a,b)=>'M'+sample(a,b,d=>project(d).map(v=>v.toFixed(2)).join(',')).join(' ');
  const {name,start,end}=part;
  const label=name+' · '+Math.round(start)+'–'+Math.round(end)+' m';
  const level=channel?' · '+Math.round(-route.reference(route.gates[1].s,channel).y)+' m deep':'';
  const [sx,sy]=project(0);
  let depth='';
  if(channel){
    const {waterIn,waterOut,reference}=route;
    const profile=(a,b)=>'M'+sample(a,b,d=>{
      const x=14+192*(d-waterIn)/(waterOut-waterIn);
      return x.toFixed(2)+','+(99-.54*reference(d,channel).y).toFixed(2);
    }).join(' ');
    const a=Math.max(start,waterIn),b=Math.min(end,waterOut);
    depth='<g fill="none"><path stroke="#688398" d="M14 99H206"/>'+
      '<path stroke="#acbed0" stroke-width="2" d="'+profile(waterIn,waterOut)+'"/>'+
      (a<b?'<path stroke="var(--a)" stroke-width="4" d="'+profile(a,b)+'"/>':'')+'</g>';
  }
  const html='<figure class="sectorMap"><svg viewBox="0 0 220 '+(channel?132:98)+'" role="img" aria-label="'+label+level+'">'+
    '<g fill="none" stroke-linejoin="round"><path stroke="#94aebe" stroke-width="2" d="'+path(0,length)+'"/>'+
    '<path stroke="var(--a)" stroke-width="5" d="'+path(start,end)+'"/></g>'+
    depth+'<circle cx="'+sx+'" cy="'+sy+'" r="3" stroke="#071626" fill="white"/>'+
    '<path class="carMark" d="M10 0L-7 7 -4 0 -7 -7Z" stroke="#04111c" stroke-width="2" fill="white"/></svg>'+
    '<figcaption>'+label+level+'</figcaption></figure>';
  function move(d){
    const [a,b]=project(d-.5),[c,e]=project(d+.5);
    document.querySelector('.sectorMap .carMark').setAttribute('transform',
      'translate('+project(d).join(' ')+') rotate('+Math.atan2(e-b,c-a)*180/Math.PI+')');
  }
  return {html,move};
}
