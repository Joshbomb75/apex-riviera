import {createGraphics} from '../../src/graphics.js'
import {step,duration} from '../../src/session.js'
import {Client,finish,grid,keys} from './sprint.mjs'

const el=id=>document.getElementById(id)
const say=text=>el('message').textContent=text
const token=location.hash.slice(1)
const views=['COCKPIT','LOW CHASE','T-CAM','HIGH CHASE']
const settings={venue:'azur',chassis:0,livery:0,preset:0,quality:0,wet:false,view:1,motion:.65,fov:63,halo:0,blur:0}
const bindings={KeyW:keys.gas,KeyS:keys.brake,KeyA:keys.left,KeyD:keys.right,KeyR:keys.reset}
let buttons=0,ready=false,seq=0,client,graphics,sent=0,stamp=0,waiting=false,dirty=false,done=false
let lastFrame=0,lead=0,lastView=-1

async function exchange(){
  if(done)return
  if(waiting){dirty=true;return}
  waiting=true
  dirty=false
  sent=performance.now()
  try{
    const response=await fetch('/input',{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
      body:JSON.stringify(client?{seq:++seq,buttons,ready}:'sync'),signal:AbortSignal.timeout(1800)
    })
    if(response.status>=500)throw Error('Waiting for host')
    if(!response.ok){
      done=true
      say(response.status===409?'This seat is in use. Open your own link.':'Open the private link shown by the host.')
      return
    }
    const packet=await response.json()
    stamp=performance.now()
    lead=Math.min(12,Math.round((stamp-sent)/(2000*step)))
    if(!client){
      el('route').textContent=response.headers.get('X-Riviera-Route')==='relay'?'RELAY':'DIRECT'
      seq=packet.seq
      ready=packet.tick>=0
      client=new Client(graphics.track,packet.index)
      el('driver').textContent='YOU · '+grid[packet.index].toUpperCase()+' GRID'
    }
    client.reconcile(packet)
  }catch{
    buttons=0
    say('Host unavailable · Retrying…')
  }finally{
    waiting=false
    if(dirty)exchange()
  }
}

function controls(event){
  if(event.repeat)return
  if(event.type==='keydown'&&event.code==='KeyC'){
    settings.view=(settings.view+1)%views.length
    el('camera').textContent=views[settings.view]
    return
  }
  if(event.type==='keydown'&&event.code==='Enter')ready=true
  else if(event.code in bindings){
    if(event.type==='keydown')buttons|=bindings[event.code]
    else buttons&=~bindings[event.code]
  }else return
  exchange()
}

function draw(now){
  if(done)return
  requestAnimationFrame(draw)
  if(!client)return
  const dt=Math.max(0,Math.min(.1,(now-lastFrame)/1000))
  lastFrame=now
  const age=Math.max(0,now-stamp)
  const target=client.hostTick+Math.min(24,lead+Math.floor(age/(1000*step)))
  while(client.tick>=0&&client.tick<target)client.advance(buttons)
  const race=client.frame(dt),car=race.cars[0]
  const me=client.cars[client.index],other=client.cars[1-client.index]
  const separation=other.car.s-car.s
  const both=other.time!==null&&me.time!==null
  el('other').textContent=other.time!==null?duration(other.time):
    !other.online?'Waiting for driver':client.hostTick<0?(other.ready?'Ready':'On grid'):
    Math.round(Math.abs(separation))+' m '+(separation>0?'ahead':'behind')
  el('speed').textContent=(car.gear<0?'R':car.gear)+' · '+Math.round(car.speed*3.6)+' km/h'
  el('time').textContent=duration(me.time??race.time)+' · '+Math.max(0,Math.round(finish(graphics.track)-car.s))+' m left'
  say(age>600?'Host unavailable · Retrying…':
    both?(me.time===other.time?'Dead heat':me.time<other.time?'P1 · You win':'P2 · Finished')+' · '+duration(me.time):
    me.time!==null?'Finished · Waiting for rival':
    client.hostTick>=0?(client.hostTick<90?'Go!':''):
    !ready?'Press Enter when ready':!other.ready?'Ready · Waiting for rival':String(Math.ceil(-client.hostTick*step)))
  if(lastView!==settings.view||(client.hostTick>=0&&me.time===null)){
    graphics.draw(dt,now/1000,race,1,false,false)
    lastView=settings.view
  }
}

function start(){
  if(!/^[a-f0-9]{48}$/.test(token)){say('Open your private link shown by the host.');return}
  try{
    graphics=createGraphics(document.querySelector('canvas'),settings)
  }catch(error){say('Graphics unavailable · Enable WebGL 2 and reload.');throw error}
  addEventListener('resize',()=>lastView=-1)
  addEventListener('keydown',controls)
  addEventListener('keyup',controls)
  addEventListener('blur',()=>{buttons=0;exchange()})
  exchange()
  setInterval(()=>{if(!waiting&&performance.now()-sent>=45)exchange()},15)
  requestAnimationFrame(draw)
}
setTimeout(start,0)
