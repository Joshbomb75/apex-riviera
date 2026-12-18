// A fixed 380 × 216 projection for both the picker SVG and the race map.
// Use the live centreline, including the 85 m road start and the rotation
// that puts a flight corridor's long axis across the screen.
import {zonesFor} from './racecraft.js'

export function coursePlot(route){
  const road=!!route.bounds,n=road?384:400
  const start=road?85:0
  const path=Array.from({length:n+1},(_,i)=>{
    const s=i*route.length/n,p=route.sample(s)
    return road?{x:p.pos.x,y:p.pos.z,z:p.pos.y,s}:{x:-p.z,y:p.x,z:route.id==='canyon'&&s>=route.landing?p.y:route.reference(s).y,s}
  })
  const {minX,maxX,minZ,maxZ}=route.bounds??{
    minX:Math.min(...path.map(p=>p.x)),maxX:Math.max(...path.map(p=>p.x)),
    minZ:Math.min(...path.map(p=>p.y)),maxZ:Math.max(...path.map(p=>p.y))
  }
  const scale=Math.min((road?302:330)/(maxX-minX),(road?185:172)/(maxZ-minZ))
  const project=(x,y)=>[190+scale*(x-(minX+maxX)/2),(road?106:108)+scale*(y-(minZ+maxZ)/2)]
  const plot=p=>project(p.x,p.y).map(v=>v.toFixed(1))
  // Positive lateral displacement is to the driver's right. The heading
  // here is the car body, so an orbital drift doesn't turn the player icon.
  function point(s,lateral=0){
    const p=route.sample(s)
    if(road){
      const [x,y]=project(p.pos.x+p.right.x*lateral,p.pos.z+p.right.z*lateral)
      return {x,y,angle:Math.atan2(p.forward.z,p.forward.x)}
    }
    const [x,y]=project(-p.z+Math.sin(p.yaw)*lateral,p.x+Math.cos(p.yaw)*lateral)
    return {x,y,angle:-p.yaw}
  }
  const line=path.map(plot)
  const sections=road?zonesFor(route).map(({start,end})=>Array.from({length:28},(_,i)=>{
    const {x,y}=point(start+(end-start)*i/27)
    return [x.toFixed(1),y.toFixed(1)]
  })):[path.filter(p=>p.s>=route.launch&&p.s<=route.landing).map(plot)]
  // Plot both actual guides between the dive gates. They share a timing
  // plane, but the ice and gold paths can turn at different points.
  const channels=[]
  if(route.split){
    for(const branch of [1,2])channels.push(Array.from({length:97},(_,i)=>{
      const s=route.split+(route.merge-route.split)*i/96
      const {x,y}=point(s,route.reference(s,branch).x)
      return [x.toFixed(1),y.toFixed(1)]
    }))
  }
  const gates=road?[]:route.gates.map(g=>point(g.s,route.dock||route.split?g.x:0))
  const lower=route.split?point(route.gates[1].s,route.gates[1].x2):null
  return {road,path,line,sections,channels,gates,lower,point,grid:point(start),landing:road?null:point(route.landing)}
}

const width=760,height=432
const dark='#041325',white='#f6faff',mint='#40ffdb',orange='#ff9a45'
function dot(ctx,p,r,fill,stroke=dark,border=3){
  ctx.beginPath()
  ctx.arc(p.x,p.y,r,0,2*Math.PI)
  ctx.lineWidth=border
  ctx.fillStyle=fill
  ctx.fill()
  ctx.strokeStyle=stroke
  ctx.stroke()
}

// Rasterise the static route once. Only blit this layer and stamp the
// current field on updates. No SVG parsing, canvas resizing or layout work
// belongs in the 30 Hz tick.
function paintRoute(ctx,plot){
  ctx.clearRect(0,0,380,216)
  ctx.lineJoin=ctx.lineCap='round'
  function stroke(line,colour,weight){
    ctx.beginPath()
    for(const [x,y] of line)ctx.lineTo(x,y)
    ctx.lineWidth=weight
    ctx.strokeStyle=colour
    ctx.stroke()
  }
  stroke(plot.line,dark,13)
  stroke(plot.line,white,6)
  for(const section of plot.sections)stroke(section,'#84c9ff',7)
  if(plot.lower){
    for(const line of plot.channels)stroke(line,dark,7)
    stroke(plot.channels[0],'#8edbd6',3.5)
    stroke(plot.channels[1],'#ffd078',3.5)
  }
  for(const gate of plot.gates)dot(ctx,gate,6,dark,white)
  if(plot.lower)dot(ctx,plot.lower,3,'#ffd078',dark,1.25)
  if(plot.landing){
    ctx.save()
    ctx.translate(plot.landing.x,plot.landing.y)
    ctx.rotate(Math.PI/4)
    ctx.fillStyle=dark
    ctx.fillRect(-8,-8,16,16)
    ctx.fillStyle='#ffcf79'
    ctx.fillRect(-5,-5,10,10)
    ctx.restore()
  }
  const {x,y,angle}=plot.grid
  ctx.save()
  ctx.translate(x,y)
  ctx.rotate(angle)
  ctx.fillStyle=dark
  ctx.fillRect(-6,-14,12,28)
  ctx.fillStyle=white
  for(let i=0;i<4;i++)ctx.fillRect(i%2?-4:0,-12+i*6,4,6)
  ctx.restore()
}

export function raceMap(parent,canvas=document.createElement('canvas')){
  parent.querySelector(':scope > .raceMap')?.remove()
  const box=document.createElement('div'),channel=document.createElement('output')
  box.className='raceMap'
  channel.hidden=true
  box.append(canvas,channel)
  parent.append(box)
  const base=document.createElement('canvas')
  base.width=canvas.width=width
  base.height=canvas.height=height
  const bg=base.getContext('2d'),ctx=canvas.getContext('2d')
  bg.scale(2,2)
  ctx.scale(2,2)
  ctx.lineJoin='round'
  const arrow=new Path2D('M17 0 L-13 12 L-8 0 L-13 -12 Z')
  let route,plot,lastRace,lastTime=-1,cut
  return (course,race)=>{
    const p=race.cars[0],jump=p.resets??race.recoveryTime
    // At map scale the guides are close. Keep the recorded depth visible,
    // including between the first gate and the actual vertical divergence.
    if(course.split){
      const s=course.distance(p.s)
      channel.hidden=!(p.air&&s>=course.split-90&&s<=course.merge+50)
      if(!channel.hidden){
        const deep=(p.route||p.selection)===2
        const label=(deep?'Deep':'Shallow')+'  ·  '+p.depth.toFixed(1)+' m'
        if(channel.textContent!==label)channel.textContent=label
        channel.classList.toggle('deep',deep)
      }
    }
    // Throttle updates within a race without owning its live or replay
    // surface buffers while this map is hidden.
    const sameRace=lastRace?.deref()===race
    if(route!==course){
      route=course
      plot=coursePlot(course)
      paintRoute(bg,plot)
      canvas.setAttribute('aria-label',(course.name??(course.dock?'Earthrise':'Borealis Sound'))+' circuit map')
    }else if(sameRace&&jump===cut&&race.time>=lastTime&&race.time-lastTime<1/30-1e-6)return
    if(!sameRace)lastRace=new WeakRef(race)
    lastTime=race.time
    cut=jump
    ctx.clearRect(0,0,380,216)
    ctx.drawImage(base,0,0,380,216)
    const {x,y,angle}=plot.point(p.s,p.x)
    let nearby=0
    for(let i=race.cars.length-1;i>0;i--){
      const c=race.cars[i],rival=plot.point(c.s,c.x)
      dot(ctx,rival,6.7,orange)
      if(Math.hypot(rival.x-x,rival.y-y)<13)nearby++
    }
    // A whole starting grid fits inside the arrow at this scale. Keep
    // each dot on its true line and count those within one marker radius.
    if(nearby){
      const dx=x>330?-26:26,dy=y<40?26:-26
      ctx.beginPath()
      ctx.roundRect(x+dx-19,y+dy-12,38,24,12)
      ctx.fillStyle=dark
      ctx.fill()
      dot(ctx,{x:x+dx-8,y:y+dy},6,orange)
      ctx.font='bold 18px sans-serif'
      ctx.fillStyle=white
      ctx.fillText(nearby,x+dx+2,y+dy+6)
    }
    ctx.save()
    ctx.translate(x,y)
    ctx.rotate(angle+(plot.road?p.yaw:p.heading))
    ctx.strokeStyle=dark
    ctx.lineWidth=6
    ctx.stroke(arrow)
    ctx.fillStyle=mint
    ctx.fill(arrow)
    ctx.restore()
  }
}
