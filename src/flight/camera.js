import {MathUtils,Vector3} from 'three';
import {groundAngles} from './ground.js';
import {headMotion,impactSway} from '../helmet.js';
import {speedHold} from '../replayCamera.js';
import {apexOffset,rearCamera} from '../freeLook.js';

const {sin,cos,abs,max}=Math;
const {clamp,smoothstep,lerp}=MathUtils;
const up=new Vector3(0,1,0);

// Saves use the four driving indices shared with road races. Keep the
// original replay indices for Flyby and Mechanism and map only on display.
export const eventViews=['Cockpit','Low chase','T-cam','Flyby','Mechanism','High chase'];
const highChase=5;
export const drivingView=view=>view===3?highChase:view;
export const replayOnly=view=>view===3||view===4;

// Aurora is a lighting choice. Neither Borealis nor Earthrise has rain.
// Inherit the live driver settings so a pause edit reaches the next frame.
export const drySettings=settings=>Object.create(settings,{wet:{value:false}});

export function cockpitAppearance(canvas,car,cockpit,settings){
  canvas.classList.toggle('helmet',cockpit&&!!settings.helmet);
  const post=car.userData.haloPost;
  if(post)post.opacity=cockpit?[.17,1,0][settings.halo??0]:1;
}

// Average the heading change around the usual 0.36 s aim point. A
// single curvature sample flips sign in one frame at a bank or ridge reversal.
// The spatial window also gives a replay seek the same aim as a live lap.
function bendLook(course,{s,speed}){
  const delta=course.sample(s+.24*speed).yaw-course.sample(s+.48*speed).yaw;
  return Math.atan2(sin(delta),cos(delta))/.24;
}

// The orbit of a sideways glance can be wider than an underwater
// gate. Ease the lens inside the clear opening, along the guide.
// Keep the aim and the stick state intact for the return to centre.
function clearRing(course,p,eye,origin,gap){
  // The Flyby lens leads the car. Sample its station and preserve its
  // forward offset so the sweep cannot cross through the driver.
  const director=gap<0;
  const s=course.distance(director?p.s-gap:p.s);
  for(const gate of course.gates){
    const travel=abs(gate.s-s);
    if(travel>=80)continue;
    const deep=p.route===2&&gate.radius2!==undefined;
    const f=course.sample(s),c=cos(f.yaw),a=sin(f.yaw);
    const line=course.reference(s,p.route);
    const x=(eye.x-f.x)*c-(eye.z-f.z)*a-line.x;
    const y=eye.y-line.y-.6;
    const r=Math.hypot(x,y),edge=(deep?gate.radius2:gate.radius)-1.1;
    if(r<=edge-2.5)continue;
    // Soften the first metre of travel into the stop.
    const over=r-edge;
    const cut=over>=.5?over:.5*max(0,over+.5)**2;
    const fade=1-smoothstep(travel,14,80);
    const shift=cut/r;
    const dx=eye.x-origin.x,dz=eye.z-origin.z;
    // At the edge of the aperture, a side view could otherwise pass
    // through the driver. Carry the shortened arm back behind the car.
    const side=dx*c-dz*a-shift*x,back=dx*a+dz*c;
    const retreat=director?0:smoothstep(over,-2.5,0)*(1-smoothstep(abs(side),2.6,6.6))*max(0,5-back);
    eye.x+=fade*(retreat*a-shift*x*c);
    eye.z+=fade*(retreat*c+shift*x*a);
    eye.y-=fade*shift*y;
  }
}

// Use the same seat, helmet and chase selection throughout a lap. The arm
// extends with actual deployment and the aim follows each course's pitch.
export function eventCamera(kind,course,camera,car,p,view,t,s,glance,behind=false,lateralG=p.latG){
  const settling=kind==='flight'?(p.settling??0):0;
  if(behind){
    rearCamera(camera,car,p.air||settling?p.bank:0);
    camera.updateMatrixWorld();
    return;
  }
  const flight=kind==='flight',orbit=kind==='orbit',dive=kind==='dive';
  const motion=s.motion??1,zoom=motion*clamp((p.speed-18)*.049,0,4.1);
  const cabin=orbit&&p.air ? .0021*(p.thrust+.6*p.reverse)*sin(t*136)
    +.0013*(abs(p.jetX)+abs(p.jetY)+abs(p.alpha))*sin(t*97)
    +(p.capture ? .0032*sin(t*72) : 0) : 0;
  const cockpit=view===0;
  const kick=impactSway(p,motion);
  // At a station wall the road solver alternates between driving and
  // bracing the wheels. Isolate the chase arm from that one-tick load
  // reversal. Use the recorded pose so a replay seek gives the same shot.
  const deckChase=orbit&&!p.air&&(view===1||view===highChase);
  const strike=p.air ? .026*p.impact*sin(t*81) : (deckChase ? .004 : .018)*p.impact*sin(t*51);
  const bob=motion*(cockpit ? .43*cabin+headMotion(p,t,s.helmet)
    :cabin+.0013*p.rpm*sin(t*102)+.006*p.shock*sin(t*51)+strike);
  const {yaw,pitch}=course.sample(p.s);
  // The return drops below the runway. Follow the road in chase and
  // keep the cabin's pitch relative to the slope, even in a spin.
  const ridge=flight&&course.id==='canyon'&&course.distance(p.s)>=course.cutoff;
  const incline=ridge?course.rampAngle(p.s):0;
  const air=!p.air ? 0 : dive ? 1 : smoothstep(p.y,.01,4);
  if(cockpit||view===2){
    const seat=(s.seat??0)/100,reach=(s.reach??0)/100;
    const helmet=cockpit&&s.helmet;
    if(cockpit)camera.position.set(clamp(-.004*lateralG*motion,-.02,.02)+kick,
      1.02+seat+bob+(helmet ? .026 : 0),.30+reach+.003*p.longG*motion+(helmet ? .038 : 0));
    else camera.position.set(kick,(flight?1.54:orbit?1.78:1.85)+bob,flight ? .78 : orbit ? .89 : 1.12);
    camera.position.applyQuaternion(car.quaternion).add(car.position);
    camera.quaternion.copy(car.quaternion);
    const bend=ridge||orbit?bendLook(course,p):course.curvature(p.s+p.speed*.36)*p.speed;
    const seek=p.gear<0?0:clamp(p.steer*.4+.039*bend,-.093,.093)*(s.apex??1);
    camera.rotateY(-apexOffset(seek,p.speed)*(1-air));
    const deck=dive?pitch:ridge?groundAngles(course,p).pitch:0;
    let correction=.37*(p.pitch-deck);
    if(p.air)correction=flight ? .55*p.alpha : orbit ? .32*(p.pitch-p.climb) : .18*p.pitch;
    else if(settling)correction+=settling*(.55*p.landingAlpha-.37*p.landingPitch);
    camera.rotateX((cockpit?-.065-.66*seat+.17*reach:flight?-.129:-.156)
      +.005*p.longG*motion-correction);
    camera.rotateZ(-p.bank*(cockpit ? .57 : .25)+.005*lateralG*motion);
    glance.turn(camera,cockpit);
    camera.fov=(cockpit?s.fov+(helmet?3:0):68)+zoom;
  }else{
    const director=view===3,high=view===highChase;
    const open=smoothstep(flight?p.deploy:p.jets,.17,.99);
    const heading=yaw-clamp(p.heading,-.34,.34)*(director ? .28 : p.air ? .85 : .64+.21*settling);
    const forward=new Vector3(-sin(heading),0,-cos(heading));
    let height,gap,lead;
    camera.position.copy(car.position);
    if(director){
      // Keep the same forward clearance on both sides. Double the time
      // for a sweep at speed and narrow the arc around the nose.
      // Hold the fast rail over the threshold. The abrupt speed loss at
      // touchdown must not throw the lens sideways on a hard landing.
      const landing=flight?open*smoothstep(course.distance(p.s)-course.landing,-210,-10):0;
      const angle=t*.24+.63,hold=lerp(speedHold(p.speed),1,landing);
      const pan=lerp(sin(angle),.45*sin(angle*.5),hold);
      const lateral=pan*(6.15+(flight?3:1.2)*open);
      camera.position.addScaledVector(new Vector3(cos(heading),0,-sin(heading)),lateral);
      height=3.36+.48*cos(angle)+open*(flight?1.25:.42);
      gap=-(8.1+(flight?3.3:1.2)*open);
      lead=.16;
    }else{
      // Extend both chase views for deployed wings, even on narrow screens.
      // High chase keeps a longer sight line without orbiting the car.
      const length=flight?max(10.59+1.77*abs(p.bank),13.1/camera.aspect)
        :max((orbit?6.23:7.08)+1.13*abs(p.bank),5.4/camera.aspect);
      camera.position.addScaledVector(new Vector3(cos(heading),0,-sin(heading)),2*kick);
      const lift=deckChase ? .005*Math.tanh(p.longG) : .03*p.longG;
      height=(flight?lerp(2.26,4.36,open):lerp(2.42,2.78,open))+bob+motion*lift;
      gap=lerp(flight?6.28:6.15,length,open)+p.speed*.003;
      lead=lerp(2.7,flight?3.46:3.28,open);
      if(high){
        height+=1.12+.36*open;
        gap+=1.6;
        lead+=1.1;
      }
    }
    camera.position.addScaledVector(forward,-gap);
    const slope=dive?sin(p.pitch):orbit?air*p.climb:sin(incline);
    camera.position.y+=height-gap*slope;
    const look=car.position.clone().addScaledVector(forward,lead);
    if(director)look.y+=.56;
    else if(flight)look.y+=.89+air*(.28+1.5*p.climb)+lead*slope;
    else look.y+=.89+air*(orbit ? .23 : .11)+(high?lead:3.28)*slope;
    const distance=glance.orbit(car.position,camera.position,look,up,gap);
    if(dive&&air)clearRing(course,p,camera.position,car.position,gap);
    // Release the wall constraint over the first 90 m in the air. Use
    // the same ramp on approach so contact cannot snap a wide shot.
    const station=director?course.distance(p.s):0;
    const walls=director?1-smoothstep(Math.min(station-course.launch,course.landing-station),0,90):Number(!air);
    if(walls){
      const f=course.sample(p.s-distance);
      const cross=(camera.position.x-f.x)*cos(f.yaw)-(camera.position.z-f.z)*sin(f.yaw);
      const edge=director?8.4:9.27;
      camera.position.addScaledVector(new Vector3(cos(f.yaw),0,-sin(f.yaw)),walls*(clamp(cross,-edge,edge)-cross));
      const floor=dive||ridge?f.y:orbit?-cross*sin(course.bank(p.s-distance)):0;
      if(walls===1)camera.position.y=max(camera.position.y,1.85+floor);
      else camera.position.y+=walls*max(0,1.85+floor-camera.position.y);
      glance.clear(car.position,camera.position,look,up,gap);
    }
    camera.up.copy(up);
    camera.lookAt(look);
    camera.rotateZ(p.bank*(director ? .05 : high ? .13 : .24));
    camera.fov=director?(flight?49+5*open:44+2*open)
      :(flight?lerp(54,49,open):lerp(52,48,open))+zoom+(high?2:0);
  }
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
