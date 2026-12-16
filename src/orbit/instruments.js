import {speedUnit,speedValue} from '../speed.js'
import {differential,magnet,ports} from './systems.js'
import {distance,gates} from './course.js'
import {captureEnd,dockLimits} from './dock.js'
import {onFinal,dockForecast,dockCorrection} from './guidance.js'

// All values come from the same tape as the driver camera. Keep the gate,
// closing speed and flight vector readable with the external HUD disabled.
export function orbitalPanel(ctx,c,speed,lap,settings){
  const pressure=Math.round(differential(c))
  if(!c.air&&!pressure)return false
  const target=c.gates>=gates.length,armed=c.canopy===1
  const load=side=>Math.max(c.thrust,c.reverse,...ports(c,side))
  const left=load(-1),right=load(1)
  const final=onFinal(c)?dockForecast(c):null
  const denied=!c.air&&c.shiftDenied>0
  const alert=denied||c.reverse>.08||final?.wide||final?.warning
  const correction=dockCorrection[final?.warning]
  const accent=alert?'#ff983f':'#65f8ed'
  const mode=!c.air?(target?'VENT':'SEALED'):c.capture?'LOCK':
    c.reverse>.03?'RETRO':c.thrust>.03?'THRUST':Math.max(left,right)>.035?'VECTOR':'COAST'
  const ink='#030f1a',muted='#b2d2e8'
  ctx.save()
  ctx.textAlign='center'
  function rect(x,y,w,h,color){
    ctx.fillStyle=color
    ctx.fillRect(x,y,w,h)
  }
  function label(x,y,text,size,color='#fff'){
    ctx.fillStyle=color
    ctx.font='900 '+size+'px Arial, sans-serif'
    ctx.fillText(text,x,y)
  }
  rect(0,0,512,360,ink)
  rect(5,7,502,6,accent)
  label(115,58,mode,41,accent)
  if(correction)label(365,58,correction.toUpperCase(),32,accent)
  else label(365,58,armed?'Δ '+pressure+' kPa':'VENT',40,muted)
  rect(51,72,143,139,accent)
  if(!c.air){
    // While pressure equalises, the gearbox is already driving the tyres.
    label(123,169,c.gear<0?'R':c.gear,120,ink)
    label(123,202,c.manual?'MAN':'AUTO',29,ink)
  }else if(final||c.capture){
    const remaining=final?final.available:captureEnd(c)-distance(c.s)
    label(123,158,Math.max(0,Math.ceil(remaining)),71,ink)
    label(123,199,c.capture?'LAND M':final.inside?'LIMIT M':'DOCK M',29,ink)
  }else{
    label(123,163,target?'✓':c.gates+1,101,ink)
    label(123,201,target?'DECK':'GATE',34,ink)
  }
  label(331,176,final?speedValue(c.vz,settings):speed,132)
  label(331,209,speedUnit(settings).toUpperCase(),31,muted)
  for(const side of [-1,1]){
    const x=side===1?475:7
    const flow=c.capture?magnet(c.s):side===1?right:left
    for(let i=0;i<9;i++)rect(x,199-i*16,30,12,flow*9>i?accent:'#20435b')
  }
  const signed=n=>(Math.round(n)>0?'+':'')+Math.round(n)
  rect(5,224,502,59,'#153044')
  const heightRisk=final?.warning&&(c.y>dockLimits.maxHeight||c.y<dockLimits.minHeight)
  const rateRisk=final?.warning&&Math.abs(c.vertical)>dockLimits.maxVertical
  label(121,267,'ALT '+Math.round(c.y)+' M',38,heightRisk?accent:'#fff')
  label(386,267,signed(c.vertical)+' M/S',39,rateRisk?accent:'#fff')
  label(85,337,'LAP '+lap,37,muted)
  if(denied)label(338,337,'SHIFT DENIED',36,accent)
  else if(final){
    const d=final.projected
    label(338,337,'OFFSET '+Math.round(Math.abs(d))+' M'+(Math.abs(d)<.5?'':d<0?' L':' R'),37,accent)
  }else label(338,337,'DRIFT '+signed(c.drift*180/Math.PI)+'°',37,accent)
  ctx.restore()
  return true
}
