import {MathUtils,Vector3} from 'three';
import {headMotion} from '../helmet.js';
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

// Use the same seat, helmet and chase selection throughout a lap. The arm
// extends with actual deployment and the aim follows each course's pitch.
export function eventCamera(kind,course,camera,car,p,view,t,s,glance,behind=false){
  if(behind){
    rearCamera(camera,car,p.air?p.bank:0);
    camera.updateMatrixWorld();
    return;
  }
  const flight=kind==='flight',orbit=kind==='orbit',dive=kind==='dive';
  const motion=s.motion??1,zoom=motion*clamp((p.speed-18)*.049,0,4.1);
  const cabin=orbit&&p.air ? .0021*(p.thrust+.6*p.reverse)*sin(t*136)
    +.0013*(abs(p.jetX)+abs(p.jetY)+abs(p.alpha))*sin(t*97)
    +(p.capture ? .0032*sin(t*72) : 0) : 0;
  const cockpit=view===0;
  const bob=motion*(cockpit ? .43*cabin+headMotion(p,t,s.helmet)
    :cabin+.0013*p.rpm*sin(t*102)+.006*p.shock*sin(t*51)+.026*p.impact*sin(t*81));
  const {yaw,pitch}=course.sample(p.s);
  const air=!p.air ? 0 : dive ? 1 : smoothstep(p.y,.01,4);
  if(cockpit||view===2){
    const seat=(s.seat??0)/100,reach=(s.reach??0)/100;
    const helmet=cockpit&&s.helmet;
    if(cockpit)camera.position.set(clamp(-.004*p.latG*motion,-.02,.02),
      1.02+seat+bob+(helmet ? .026 : 0),.30+reach+.003*p.longG*motion+(helmet ? .038 : 0));
    else camera.position.set(0,(flight?1.54:orbit?1.78:1.85)+bob,flight ? .78 : orbit ? .89 : 1.12);
    camera.position.applyQuaternion(car.quaternion).add(car.position);
    camera.quaternion.copy(car.quaternion);
    const bend=course.curvature(p.s+p.speed*.36)*p.speed;
    const seek=p.gear<0?0:clamp(p.steer*.4+.039*bend,-.093,.093)*(s.apex??1);
    camera.rotateY(-apexOffset(seek,p.speed)*(1-air));
    let correction=.37*(p.pitch-(dive?pitch:0));
    if(p.air)correction=flight ? .55*p.alpha : orbit ? .32*(p.pitch-p.climb) : .18*p.pitch;
    camera.rotateX((cockpit?-.065-.66*seat+.17*reach:flight?-.129:-.156)
      +.005*p.longG*motion-correction);
    camera.rotateZ(-p.bank*(cockpit ? .57 : .25)+.005*p.latG*motion);
    glance.turn(camera,cockpit);
    camera.fov=(cockpit?s.fov+(helmet?3:0):68)+zoom;
  }else{
    const director=view===3,high=view===highChase;
    const open=smoothstep(flight?p.deploy:p.jets,.17,.99);
    const heading=yaw-clamp(p.heading,-.34,.34)*(p.air ? .85 : .64);
    const forward=new Vector3(-sin(heading),0,-cos(heading));
    let height,gap,lead;
    camera.position.copy(car.position);
    if(director){
      const angle=t*.57+.63;
      const lateral=sin(angle)*(6.15+(flight?4.1:1.2)*open);
      camera.position.addScaledVector(new Vector3(cos(heading),0,-sin(heading)),lateral);
      height=flight?2.52+1.08*cos(angle*.72)+open*1.53:2.12+.77*cos(angle*.72)+open*.67;
      gap=(flight?7.85+3.12*open:7.3+.51*open)*cos(angle);
      lead=.16;
    }else{
      // Extend both chase views for deployed wings, even on narrow screens.
      // High chase keeps a longer sight line without orbiting the car.
      const length=flight?max(10.59+1.77*abs(p.bank),13.1/camera.aspect)
        :max((orbit?6.23:7.08)+1.13*abs(p.bank),5.4/camera.aspect);
      height=(flight?lerp(2.26,4.36,open):lerp(2.42,2.78,open))+bob+motion*.03*p.longG;
      gap=lerp(flight?6.28:6.15,length,open)+p.speed*.003;
      lead=lerp(2.7,flight?3.46:3.28,open);
      if(high){
        height+=1.12+.36*open;
        gap+=1.6;
        lead+=1.1;
      }
    }
    camera.position.addScaledVector(forward,-gap);
    const slope=dive?sin(p.pitch):orbit?air*p.climb:0;
    camera.position.y+=height-gap*slope;
    const look=car.position.clone().addScaledVector(forward,lead);
    if(director)look.y+=.56;
    else if(flight)look.y+=.89+air*(.28+1.5*p.climb);
    else look.y+=.89+air*(orbit ? .23 : .11)+(high?lead:3.28)*slope;
    const distance=glance.orbit(car.position,camera.position,look,up,gap);
    if(!air){
      const f=course.sample(p.s-distance);
      const cross=(camera.position.x-f.x)*cos(f.yaw)-(camera.position.z-f.z)*sin(f.yaw);
      const edge=director?8.4:9.27;
      camera.position.addScaledVector(new Vector3(cos(f.yaw),0,-sin(f.yaw)),clamp(cross,-edge,edge)-cross);
      const floor=dive?f.y:orbit?-cross*sin(course.bank(p.s-distance)):0;
      camera.position.y=max(camera.position.y,1.85+floor);
      glance.clear(car.position,camera.position,look,up,gap);
      if(director){
        // When the wall shortens the orbit, lift the lens over the cockpit.
        const span=Math.hypot(camera.position.x-car.position.x,camera.position.z-car.position.z);
        camera.position.y+=5.1*(1-smoothstep(span,0,5.8));
      }
    }
    camera.up.copy(up);
    camera.lookAt(look);
    camera.rotateZ(p.bank*(director||high ? .13 : .24));
    camera.fov=director?(flight?45+11*open:44+4*open)
      :(flight?lerp(54,49,open):lerp(52,48,open))+zoom+(high?2:0);
  }
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
