import {MathUtils,Vector3} from 'three'
import {shot} from './film.js'

// Hold the shot as speed builds. Blending two positions on the same rail
// avoids changing the playhead when the driver brakes or the viewer seeks.
export const speedHold=speed=>MathUtils.smoothstep(speed,28,72)

// Both rails stay parallel to the circuit, even if the body spins. The
// shoulder camera looks back at the nose with a long lens. It used to
// switch posts every 54 m, reversing the sightline as often as twice a second.
export function roadReplayCamera(camera,track,cars,p,time,trackside,safeOffset){
  const hold=speedHold(p.speed)
  let x,height,gap,angle
  if(trackside){
    // Pull in from the shoulder as the player crosses to the far side.
    // This keeps the sightline above the halo of a car running alongside.
    x=7.85-4*MathUtils.smoothstep(-p.x,0,8)
    height=5
    gap=-12-2.3*(1-hold)*Math.cos(time*Math.PI/10)
    angle=25
  }else{
    const [side,rise,back,,,,lens]=shot('replay',time)
    // At speed a single side holds for the full 30-second replay.
    x=p.x+MathUtils.lerp(side,-2*Math.sin(time*Math.PI/30),hold)
    height=MathUtils.lerp(rise,3.3,hold)
    gap=MathUtils.lerp(back,8,hold)
    angle=MathUtils.lerp(lens,45,hold)
  }
  // Reserve an elevated sightline over traffic for the entire take.
  // A last-second lift when a rival crosses the lens caused a pitch kick
  // and depended on the previous frame, including after a seek.
  if(cars.length>1)height=Math.max(height,3.85)
  const eye=track.sample(p.s-gap)
  camera.position.copy(eye.pos).addScaledVector(eye.right,safeOffset(x,8.1))
    .addScaledVector(eye.up,height)
  const here=track.sample(p.s)
  const aim=new Vector3().copy(here.pos).addScaledVector(here.right,p.x)
    .addScaledVector(here.up,trackside ? .96 : .72).addScaledVector(here.forward,trackside?0:.7)
  camera.up.set(0,1,0)
  camera.lookAt(aim)
  camera.fov=angle
  camera.updateProjectionMatrix()
}
