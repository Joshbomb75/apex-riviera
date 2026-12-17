// Open stacks at the first left, a windowed gallery around the long
// right and a tighter, copper-lined pressure hall on the return.
import {bank,sample,stationBends} from './course.js';

const ice=0x63ecff,gold=0xffac34,white=0xffedd3,amber=0xe56521;
const shell=0xe4e6ed,alloy=0x849bb4,blue=0x30415d,ink=0x132033;

export function terminal(structure,frame,sign,quality){
  const {beam,finish}=structure;
  const [left,arc,last]=stationBends;
  const sides=[-1,1];

  // The beam depth is along the road for ribs, vertical for stringers.
  // Neither should swivel when a rolled section turns through due north.
  function section(s,side){
    const f=frame(s),normal=f(0,0,1).sub(f());
    return (x,y,u,v,w,d,c,lit=false,ahead=0)=>
      beam(f(side*x,y,ahead),f(side*u,v,ahead),w,d,c,lit,0,normal);
  }
  function bay(s,t,side){
    const a=frame(s),b=frame(t),roll=bank((s+t)/2);
    return (x,y,w,h,c,lit=false)=>beam(a(side*x,y),b(side*x,y),w,h,c,lit,roll);
  }

  function countdown(bend,distances){
    for(const metres of distances){
      const s=bend.start-metres,f=frame(s),{yaw}=sample(s);
      for(const side of sides){
        const post=section(s,side);
        post(16,-1,16,7.4,1.2,1.2,blue,false,.65);
        post(16,2,13.7,4.1,.49,.69,alloy,false,.65);
        post(13,5.75,18.7,5.75,3.45,.69,ink);
        sign(metres,f(side*15.85,5.75,-.37),yaw,5.56,3.36,'#ff9a31',-bank(s));
      }
    }
  }
  countdown(left,[150,100,50]);
  countdown(last,[200,150,100,50]);

  // Skew the arrow boards inwards so the arrows read from the tangent
  // on entry and along the outer wall from halfway through each turn.
  function arrow(s,side){
    const f=frame(s),p=(x,y,z)=>f(x*side,y,z);
    beam(p(14.94,-.3,-.98),p(14.94,4,-.98),.62,.62,blue);
    beam(p(12.96,4,1.55),p(15.39,4,-1.55),.55,4.12,ink,false,0,p(0,1,0).sub(f()));
    for(const d of sides)beam(p(12.72,4,.71),p(14.78,4+d*1.52,-1.86),.68,.68,gold,true);
  }
  for(const bend of stationBends){
    for(let s=bend.start+5;s<bend.end-3;s+=bend===arc?44:24)
      arrow(s,-Math.sign(bend.radius));
  }
  finish();

  // Angled outriggers carrying the induction stacks. Keep the inside
  // shoulder low enough to see the imminent reversal through the gaps.
  for(let i=0;i<5;i++){
    const s=left.start-21+25*i;
    for(const side of sides){
      const r=section(s,side);
      const top=side>0?34:21;
      r(19,-3,19,12,5,8,ink);
      r(19,10,27,top,4.6,7.6,alloy);
      r(18,-4,26,top,2.8,9,blue);
      r(16.9,.8,24.8,top,1.2,9.4,shell);
      r(18.3,8,23.9,top,.42,9.7,gold,true);
      r(19,9,7,20,2.7,4,amber);
      r(18.4,9,6.9,19.6,.33,4.1,white,true);
      r(15.7,9,16.9,15,.87,1.3,blue);
      r(18,14,0,23,1.8,2.4,alloy);
      r(9,18.5,0,18.5,1,4.3,ink);
      r(9,17.95,0,17.95,.19,2.4,gold,true);
      r(0,19,0,23,.68,1.6,shell);
      for(let j=0;j<(side>0?5:3);j++)r(20+j,15+j*2.8,26+j,15+j*2.8,.54,5.9,ink);
      r(16.7,1,16.7,10,.33,8.1,white,true);
      if(i<4){
        const span=bay(s,s+25,side);
        span(19,1,6,2,blue);
        span(7.8,19,2.2,2.4,ink);
        span(7.8,17.76,.52,.43,white,true);
      }
    }
  }
  finish();

  // Stacked observation galleries. The outside alternates broad windows
  // with narrow service cores. On the inside, open all the way to space
  // for the second half of the turn.
  const count=24,step=(arc.end-arc.start)/count;
  sign('TURN  02',frame(arc.start)(0,18.94,-2.16),sample(arc.start).yaw,19.4,3.24,'#63ecff',-bank(arc.start));
  for(let i=0;i<count;i++){
    const s=arc.start+i*step;
    for(const side of sides){
      const r=section(s,side),span=bay(s,s+step,side);
      if(!i){
        r(28,-2,28,20,2.9,2.56,blue);
        r(28,20,18,24,3.6,2.69,shell);
        r(18,24,9,19,3.6,2.69,alloy);
        r(19,3,19,24,2.9,3.2,blue);
        r(17.25,5,17.25,19,.49,2.71,ice,true);
        r(17,19,9,15,3.69,3.23,blue);
        r(16,19,9,15,.47,3.33,ice,true);
        r(10,19,0,19,3.6,4.21,ink);
      }
      r(22,-6,22,7,5,4,blue);
      r(16,-3,23,3,1.8,6,shell);
      span(20,-1,11,3,ink);
      span(17,1.9,3,1.2,shell);
      span(16.2,2.59,.56,.36,ice,true);
      if(side>0&&i>=13)continue;
      for(const y of [4,11,18]){
        span(23,y,7,2.8,blue);
        span(19.5,y+.26,.86,1.73,alloy);
        span(19.2,y-.71,.57,.28,ice,true);
        if(i%3){
          span(26,y+3,2,6,ink);
          span(24.83,y+4.3,.69,1.38,i%4?white:gold,true);
          for(let j=0;j<6;j++){
            const rib=section(s+step*j/6,side);
            rib(24.27,y,24.27,y+6,.43,.65,ink);
            if(quality)rib(20.3,y,20.3,y+2.55,.24,.24,alloy);
          }
        }
      }
      r(19,.7,19,20,1.8,2.2,shell);
      r(18,4,18,18,.42,1.78,blue);
      r(17.65,7,17.65,16,.23,.49,ice,true);
      if(i<13){
        r(20,11,8,21,2.7,2.9,blue);
        r(20,10,8,20,.42,2.97,shell);
        r(11,19,0,19,2.27,3.2,alloy);
        r(9,17.83,0,17.83,.26,1.37,ice,true);
        span(7,20,5,2.2,ink);
        if(i%3===0)span(2,20,5,2.22,alloy);
      }else{
        r(20,19,35,33,3.8,2,blue);
        r(20,2,36,33,2.5,3,alloy);
      }
    }
    if(i%6===5)finish();
  }

  // Suspend the diagonal crossing from two cable fans. Keep an open
  // sightline to the final bank and its first pair of distance boards.
  const bridge=last.start-arc.end;
  for(const centre of [arc.end+.18*bridge,arc.end+.77*bridge]){
    for(const side of sides){
      const r=section(centre,side);
      r(23,-11,18,56,4.9,5.4,shell);
      r(22,-9,18,48,2.3,5.6,blue);
      r(24,8,19,46,.59,5.87,ice,true);
      r(18,51,18,58,5.2,6.3,amber);
      r(19.47,3,16.23,49,.78,6.01,ice,true);
      r(21,21,11,31,.64,3.21,white,true);
      r(18,58,18,59,5.2,6.3,white,true);
      r(19,32,0,32,3,3.3,blue);
      r(19,30.44,0,30.44,.57,3.47,ice,true);
      r(17.51,47,1,32,1.72,1.77,shell);
      r(17.51,46,1,31,.54,1.97,ice,true);
      r(17.38,34,17.38,42,1.76,1.34,alloy);
      r(20,22,9,32,2.1,2.65,alloy);
      for(const dir of sides){
        const a=frame(centre);
        const source=p=>a(side*18,36+2.4*p);
        const end=p=>frame(centre+dir*(10+p*8))(side*20.5,1);
        for(let j=1;j<=6;j++){
          const high=source(j),low=end(j);
          beam(high,low,.49,.49,alloy);
          const crimp=t=>high.clone().lerp(low,t);
          for(const t of [.08,.62,.87]){
            beam(crimp(t-.016),crimp(t+.016),1.29,1.29,ink);
            beam(crimp(t-.009),crimp(t+.009),1.49,1.49,ice,true);
          }
          if(j===6)beam(crimp(.1),crimp(.84),.53,.53,ice,true);
        }
        const spine=bay(centre,centre+dir*61,side);
        spine(18,-1,6,3,blue);
        spine(20.5,1,1.56,1.2,alloy);
        spine(18,1,.47,.61,ice,true);
      }
    }
  }
  finish();

  // Tighter final hall. The dark roof, warm pipes and cut corners give
  // the braking zone a different profile from the earlier high spans.
  const start=last.start-24,end=last.end-4;
  for(let i=0;i<12;i++){
    const s=start+(end-start)*i/12,t=start+(end-start)*(i+1)/12;
    for(const side of sides){
      const r=section(s,side),span=bay(s,t,side);
      if(!i){
        r(18,-2,18,8,2.8,5.39,alloy);
        r(18,8,10,15,3.2,4.51,shell);
        r(10,15,0,15,2.3,4.11,ink);
        r(15.94,8,9.34,14,.51,4.6,gold,true);
      }
      r(16,-2,16,8,2.6,2.5,blue);
      r(16,7,10,13,2.8,2.5,amber);
      r(10,13,0,13,2.45,2.7,alloy);
      r(14.59,6.15,9.33,11.41,.41,2.69,gold,true);
      r(16,7,10,13,1.23,2.58,ink);
      r(16,7,10,13,.29,2.61,amber);
      if(quality)for(let j=0;j<4;j++){
        const a=j*1.43;
        r(15.9-a,6.29+a,16.71-a,7.1+a,.21,2.62,alloy);
      }
      r(10,11.64,4.4,11.64,.32,1.51,white,true);
      span(16,1.04,3,5,blue);
      span(15,3.44,1.2,.28,alloy);
      span(18.6,7,3,11,ink);
      for(let j=0;j<4;j++)span(16.6,4.6+j*1.1,1,.82,j%2?amber:blue);
      for(let j=1;j<5;j++){
        const rib=section(s+(t-s)*j/5,side);
        rib(15.97,3.74,15.97,8.55,.8,.69,ink);
        rib(15.4,5.2,15.4,7.4,.34,.41,i%3?gold:white,true);
      }
      span(9,14.2,10.1,2.7,ink);
      span(3.55,13.41,1.21,2.71,shell);
      span(2.71,13,.64,1.7,gold,true);
      if(i%3!==2)span(1.2,13,2.41,1.17,blue);
    }
    if(i%6===5)finish();
  }
}
